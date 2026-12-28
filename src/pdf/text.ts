import { type Color, readColor } from "./color.ts";
import { Face, num, type PdfFile } from "./file.ts";
import type { VariableFont } from "./font.ts";
import type { Pictures } from "./pictures.ts";
import type { Mark, Picture } from "./sheet.ts";

/** A font of the PDF: its name in a style sheet, and its name in the PDF */
export interface SiteFont {
  css: string;
  name: string;
  font: VariableFont;
}

/** How a text looks: what its element says, once for all of its words */
export interface Look {
  /** The size of the letters as they are seen: a drawing may be shown smaller than it was drawn */
  size: number;
  weight: number;
  isItalic: boolean;
  isMono: boolean;
  color: Color;
  /** How the letters are written over: all large, all small, or as they are */
  letters: string;
  /** Digits as wide as each other, as in a table */
  isTabular: boolean;
  /** The lines through and under it, with those of the elements around it */
  lines: ReadonlySet<string>;
  /** The font as the element has it, for a sign that is drawn by the browser */
  css: string;
}

/** What text is written with: the fonts, and what is made of them for this PDF */
export class Letters {
  private readonly faces = new Map<string, Face>();
  private readonly drawn = new Map<string, { picture: Picture | null; width: number; height: number; left: number; up: number }>();
  private readonly glyphs = new Map<number, [mono: SiteFont | null, sans: SiteFont | null]>();
  private readonly file: PdfFile;
  private readonly pictures: Pictures;
  private readonly sans: readonly SiteFont[];
  private readonly mono: readonly SiteFont[];
  /** What is to be done before the pages are painted: a sign that is a picture is put into the PDF */
  readonly jobs: (() => Promise<void>)[] = [];

  /** @param mono the fonts of code, in the order the page looks for a sign in them; the one of the text comes after them */
  constructor(file: PdfFile, pictures: Pictures, sans: SiteFont, mono: readonly SiteFont[]) {
    this.file = file;
    this.pictures = pictures;
    this.sans = [sans, ...mono];
    this.mono = [...mono, sans];
  }

  /** The font that has a sign, as the browser finds it: the first in the list of the element. Null for a sign that none has. */
  fontOf(text: string, isMono: boolean): SiteFont | null {
    const code = text.codePointAt(0) ?? 0;
    if (text.length > (code > 0xffff ? 2 : 1)) {
      // More signs than one that are seen as one, as an emoji of a family: no font here puts them together
      return null;
    }
    let found = this.glyphs.get(code);
    if (found === undefined) {
      const first = (fonts: readonly SiteFont[]): SiteFont | null => fonts.find(({ font }) => font.glyphOf(code) !== 0) ?? null;
      found = [first(this.mono), first(this.sans)];
      this.glyphs.set(code, found);
    }
    return found[isMono ? 0 : 1];
  }

  faceOf(font: SiteFont, weight: number): Face {
    const own = font.font.weightWithin(weight);
    const key = `${font.name} ${String(own)}`;
    let face = this.faces.get(key);
    if (face === undefined) {
      face = new Face(this.file, `F${String(this.faces.size)}`, font.font, font.name, own);
      this.faces.set(key, face);
    }
    return face;
  }

  /** What a sign without a font here is drawn as: a picture the browser makes of it, as an emoji, once for each size */
  drawing(text: string, look: Look, room: number): { picture: Picture | null; width: number; height: number; left: number; up: number } {
    const key = [text, look.css, look.size, look.color, Math.round(room * 4)].join("|");
    let made = this.drawn.get(key);
    if (made === undefined) {
      const fine = 4;
      const edge = Math.ceil(look.size);
      const canvas = new OffscreenCanvas((edge * 2 + Math.ceil(look.size * 1.6 * [...text].length)) * fine, edge * 3 * fine);
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      const sign = { picture: null as Picture | null, width: canvas.width / fine, height: canvas.height / fine, left: edge, up: edge * 2 };
      made = sign;
      this.drawn.set(key, made);
      if (pen !== null) {
        const [red, green, blue, alpha] = look.color;
        const fontOf = (size: number): string => look.css.replace(/\d[\d.]*px/, `${String(size)}px`);
        pen.font = fontOf(look.size * fine);
        // A Mac shows an emoji larger, for its letters, when they are small: as large as the page has it, not as the canvas would
        const larger = room / (pen.measureText(text).width / fine || room);
        pen.font = fontOf(look.size * fine * Math.min(1.35, Math.max(1, larger)));
        pen.fillStyle = `rgba(${[red, green, blue].map((value) => String(Math.round(value * 255))).join(", ")}, ${String(alpha)})`;
        pen.fillText(text, sign.left * fine, sign.up * fine);
        this.jobs.push(async () => {
          sign.picture = await this.pictures.add(canvas, null, canvas.width, canvas.height);
          canvas.width = canvas.height = 0;
        });
      }
    }
    return made;
  }

  allFaces(): Face[] {
    return [...this.faces.values()];
  }
}

/** Text that is only signs which stand by themselves, each a letter of its own: nothing of it is put together */
const PLAIN = /^[\t\n\r\u0020-\u02ff\u0370-\u03ff\u0400-\u0482\u2010-\u2027\u2030-\u205e\u20a0-\u20bf\u2100-\u218b\u2190-\u2193\u2200-\u22ff\u2500-\u25a0\u3000-\u3029\u3040-\u3096\u30a0-\u318e\u3400-\u9fff\uac00-\ud7a3\uff00-\uff9d]*$/;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Letters whose shape depends on those beside them, as in Arabic: a word of them is drawn as one */
const JOINED = /^(?=[\p{L}\p{M}])[\u0600-\u07ff\u0840-\u08ff\u1800-\u18af\ufb50-\ufdff\ufe70-\ufefc]/u;

/** The signs of a text as a person counts them, each with where it starts. Letters that join are one sign as far as they do. */
export function signsOf(text: string): { text: string; at: number }[] {
  if (PLAIN.test(text)) {
    return Array.from({ length: text.length }, (_, at) => ({ text: text.charAt(at), at }));
  }
  const signs: { text: string; at: number }[] = [];
  let isJoined = false;
  for (const { segment, index } of segmenter.segment(text)) {
    const joins = JOINED.test(segment);
    if (joins && isJoined) {
      signs[signs.length - 1].text += segment;
    } else {
      signs.push({ text: segment, at: index });
    }
    isJoined = joins;
  }
  return signs;
}

/** A line of a text, or the part of it that one element has: its signs, each with its place */
export interface Run {
  top: number;
  bottom: number;
  signs: { text: string; x: number; width: number }[];
}

/** The lines of a text as the browser laid them out */
function runsOf(node: Text): Run[] {
  const runs: Run[] = [];
  const range = node.ownerDocument.createRange();
  let run: Run | null = null;
  for (const { text, at } of signsOf(node.data)) {
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    const rects = range.getClientRects();
    // A sign at the start of a line may have a place without width at the end of the line before as well
    let rect: DOMRect | null = null;
    for (const one of rects) {
      rect = one.width > 0 ? one : rect;
    }
    if (rect === null) {
      continue;
    }
    if (run === null || Math.abs(rect.top - run.top) > 1) {
      run = { top: rect.top, bottom: rect.bottom, signs: [] };
      runs.push(run);
    }
    run.signs.push({ text, x: rect.left, width: rect.width });
  }
  return runs;
}

/** How far a slanted letter leans, as browsers slant a font that has no slanted letters of its own */
const LEAN = 0.25;

/**
 * The marks of a text: each line of it as letters at the places where the
 * browser has them, so that a line is as wide in the PDF as on the page.
 *
 * @param baseline how far below the top of a line of this look its letters stand
 */
export function textMarks(node: Text, look: Look, letters: Letters, baseline: number): Mark[] {
  return runsOf(node).map((run) => lineMark(run, run.top + baseline, look, letters));
}

/** The mark of one line. @param y where its letters stand */
export function lineMark({ top, bottom, signs }: Run, y: number, look: Look, letters: Letters): Mark {
  const { size } = look;
  const parts: { face: Face; x: number; signs: { id: number; width: number; x: number }[]; isSilent: boolean }[] = [];
  const pictures: { drawing: ReturnType<Letters["drawing"]>; x: number }[] = [];
  for (const sign of signs) {
    // A letter written as its parts, as a Mac names files, is the one sign the font has for it
    const own = sign.text.normalize("NFC");
    const written = look.letters === "uppercase" ? own.toUpperCase() : look.letters === "lowercase" ? own.toLowerCase() : own;
    const texts = written !== own && written.length !== own.length ? [...written] : [/^[\s\u00a0]$/.test(written) ? " " : written];
    texts.forEach((text, index) => {
      let { x } = sign;
      const width = sign.width / texts.length;
      x += width * index;
      const found = letters.fontOf(text, look.isMono);
      const face = letters.faceOf(found ?? letters.fontOf(" ", look.isMono) as SiteFont, look.weight);
      const isSilent = found === null;
      let part = parts[parts.length - 1] as (typeof parts)[number] | undefined;
      if (part?.face !== face || part.isSilent !== isSilent) {
        part = { face, x, signs: [], isSilent };
        parts.push(part);
      }
      if (isSilent) {
        part.signs.push({ id: face.silent(text), width: 1000, x });
        pictures.push({ drawing: letters.drawing(text, look, width), x });
        return;
      }
      const glyph = face.glyph(text);
      // A digit that is given the room of the widest stands in the middle of it
      const room = look.isTabular && /^\d$/.test(text) ? (width - (glyph.width * size) / 1000) / 2 : 0;
      part.signs.push({ ...glyph, x: x + room });
    });
  }
  const [first, last] = [signs[0], signs[signs.length - 1]];
  return {
    top,
    bottom,
    paint(sheet) {
      for (const { drawing, x } of pictures) {
        if (drawing.picture !== null) {
          sheet.picture(drawing.picture, x - drawing.left, y - drawing.up, drawing.width, drawing.height);
        }
      }
      sheet.apart(() => {
        sheet.fillWith(look.color);
        sheet.say("BT");
        for (const part of parts) {
          sheet.faces.add(part.face);
          const start = part.signs[0].x;
          sheet.say(`/${part.face.name} 1 Tf ${part.isSilent ? "3" : "0"} Tr ${num(size)} 0 ${num(look.isItalic ? size * LEAN : 0)} ${num(-size)} ${num(start)} ${num(y - sheet.shift)} Tm`);
          let row = "[<";
          let at = start;
          for (const { id, width, x } of part.signs) {
            // In thousandths of the size: how far the next letter is from where the one before ended
            const off = Math.round(((at - x) * 1000) / size);
            if (off !== 0) {
              row += `>${String(off)}<`;
            }
            row += id.toString(16).padStart(4, "0");
            at += ((width - off) * size) / 1000;
          }
          sheet.say(`${row}>] TJ`);
        }
        sheet.say("ET");
        const thick = Math.max(0.6, size / 16);
        for (const line of look.lines) {
          const height = line === "line-through" ? y - size * 0.3 : line === "overline" ? top : y + size * 0.14;
          sheet.say(`${num(first.x)} ${num(height - sheet.shift)} ${num(last.x + last.width - first.x)} ${num(thick)} re f`);
        }
      });
    },
  };
}

/** The look of the text of an element */
export function lookOf(style: CSSStyleDeclaration, scale: number, alpha: number, lines: ReadonlySet<string>, fill = style.color): Look {
  const size = parseFloat(style.fontSize) * scale;
  const [red, green, blue, own] = readColor(fill);
  return {
    size,
    weight: Number(style.fontWeight) || 400,
    isItalic: style.fontStyle !== "normal",
    isMono: (style.fontFamily.split(",")[0] ?? "").includes("mono"),
    color: [red, green, blue, own * alpha],
    letters: style.textTransform,
    isTabular: style.fontVariantNumeric.includes("tabular-nums"),
    lines,
    css: `${style.fontStyle} ${style.fontWeight} ${String(size)}px ${style.fontFamily}`,
  };
}
