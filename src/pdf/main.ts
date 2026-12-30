import { decompress } from "brotli/decompress";
import { fromBase64 } from "../lock.ts";
import { SITE_FONT } from "../site-format.ts";
import { pageOrigin } from "../viewer/origin.ts";
import { addressString, num, PdfFile, textString } from "./file.ts";
import { variableFont } from "./font.ts";
import type { PdfJob, PdfNews } from "./job.ts";
import { cutPages, NEVER, type Page } from "./pages.ts";
import { paintElement } from "./paint.ts";
import { layOut } from "./paper.ts";
import { Pictures } from "./pictures.ts";
import { piecesOf } from "./pieces.ts";
import { type Mark, Sheet } from "./sheet.ts";
import { Letters, type SiteFont } from "./text.ts";
import { readWoff2 } from "./woff2.ts";

/**
 * The maker of the PDF of a note. It runs in a page of its own,
 * `app/pdf.html`, which the site loads in a frame that is not seen when the
 * reader asks for a PDF, and not before. The site hands it the note, and gets
 * the file back.
 *
 * The note is laid out by the browser, as wide as the paper, and written into
 * the PDF as what it is: text as text, with the fonts of the site cut down to
 * the letters the note uses, and drawings as shapes. Only what is a picture,
 * and a sign that no font here has, as an emoji, is a picture.
 */

/** The style sheet of the paper (paper.css), and the font of code as base64: written into the script when a site is built */
declare const PAPER_CSS: string;
declare const V2S_PDF_MONO: string[];
/** The font of the site as base64, only where the site is opened from a file (`PDF_FONT`) */
declare const V2S_PDF_SANS: string | undefined;

/** The paper, A4, in the pixels of a browser, and its edges */
const PAPER = { width: 793.7, height: 1122.52, side: 60, top: 57, bottom: 66 };
const ROOM = PAPER.height - PAPER.top - PAPER.bottom;
/** From a pixel to the measure of a PDF, of which an inch has 72 */
const POINT = 0.75;

const say = (news: PdfNews): void => {
  window.parent.postMessage(news, pageOrigin());
};

/** Lets the page of the site do what waits, as showing how far this is: both run one after the other */
const channel = new MessageChannel();
let waiting: (() => void) | null = null;
channel.port1.onmessage = () => waiting?.();
let rested = performance.now();
async function rest(part: number): Promise<void> {
  if (performance.now() - rested < 40) {
    return;
  }
  say({ vaultToSitePdf: "progress", part });
  await new Promise<void>((resolve) => {
    waiting = resolve;
    channel.port2.postMessage(0);
  });
  rested = performance.now();
}

/** The font of the site, which the browser has already where it can be read */
async function siteFont(): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof V2S_PDF_SANS === "string") {
    return fromBase64(V2S_PDF_SANS);
  }
  const answer = await fetch(SITE_FONT);
  if (!answer.ok) {
    throw new Error(`the font could not be loaded (${String(answer.status)})`);
  }
  return new Uint8Array(await answer.arrayBuffer());
}

async function takeFonts(): Promise<{ sans: SiteFont; mono: SiteFont[] }> {
  const take = async (css: string, name: string, bytes: Uint8Array<ArrayBuffer>, weights: string): Promise<SiteFont> => {
    const face = new FontFace(css, bytes, { weight: weights });
    document.fonts.add(await face.load());
    await rest(0.05);
    return { css, name, font: variableFont(readWoff2(bytes, (packed) => decompress(packed))) };
  };
  const sans = await take("v2s-sans", "Pretendard", await siteFont(), "45 930");
  const mono: SiteFont[] = [];
  for (const [at, written] of V2S_PDF_MONO.entries()) {
    mono.push(await take(`v2s-mono-${String(at + 1)}`, `JetBrainsMono${["", "Extra", "LatinExt"][at] ?? ""}`, fromBase64(written), "100 800"));
  }
  return { sans, mono };
}

/** The headings as the list a reader of PDFs shows beside the pages */
function writeOutline(file: PdfFile, headings: { level: number; text: string; y: number }[], placeOf: (y: number) => string): number | null {
  if (headings.length === 0) {
    return null;
  }
  interface Entry {
    number: number;
    level: number;
    text: string;
    y: number;
    inner: Entry[];
  }
  const root: Entry = { number: file.reserve(), level: 0, text: "", y: 0, inner: [] };
  const open = [root];
  for (const heading of headings) {
    while (open[open.length - 1].level >= heading.level) {
      open.pop();
    }
    const entry = { ...heading, number: file.reserve(), inner: [] };
    open[open.length - 1].inner.push(entry);
    open.push(entry);
  }
  /** How many entries an entry shows when it is open, as all are: those under it, at every level */
  const countOf = ({ inner }: Entry): number => inner.reduce((sum, one) => sum + 1 + countOf(one), 0);
  const ends = (entry: Entry): string => {
    const { inner } = entry;
    return inner.length === 0 ? "" : `/First ${String(inner[0].number)} 0 R/Last ${String(inner[inner.length - 1].number)} 0 R/Count ${String(countOf(entry))}`;
  };
  const write = (entry: Entry): void => {
    entry.inner.forEach((one, at) => {
      const beside = (at > 0 ? `/Prev ${String(entry.inner[at - 1].number)} 0 R` : "") + (at + 1 < entry.inner.length ? `/Next ${String(entry.inner[at + 1].number)} 0 R` : "");
      file.add(`<</Title${textString(one.text)}/Parent ${String(entry.number)} 0 R${beside}${ends(one)}/Dest${placeOf(one.y)}>>`, one.number);
      write(one);
    });
  };
  write(root);
  return file.add(`<</Type/Outlines${ends(root)}>>`, root.number);
}

/** The least a picture is made smaller to have room on the page before, as a part of its size */
const SMALLER = 0.6;
/** What part of a page may stay empty with no picture made smaller for it */
const EMPTY_ENOUGH = 0.25;

/**
 * Cuts the note into pages. A picture or a diagram that has just no room on
 * a page, and would leave a good part of it empty, is made smaller to fit
 * there: each changes what comes after it, so the note is cut again. So is one
 * that is as high as a page, to have room under its heading.
 */
function cutNote(note: HTMLElement): Page[] {
  const cut = (): Page[] => {
    const { pieces, sections, repeats } = piecesOf(note, ROOM);
    return cutPages(pieces, sections, repeats, ROOM);
  };
  const drawn = new Set(note.querySelectorAll<HTMLElement | SVGElement>("img, .mermaid > svg"));
  const shrink = (one: HTMLElement | SVGElement, room: number): void => {
    // Once each: what still has no room then is not made smaller again
    drawn.delete(one);
    one.style.setProperty("max-height", `${String(Math.floor(room) - 1)}px`, "important");
  };
  const { pieces } = piecesOf(note, ROOM);
  const headed: [HTMLElement | SVGElement, number][] = [];
  for (const one of drawn) {
    const box = one.getBoundingClientRect();
    const own = pieces.findIndex((piece) => piece.top < box.top + 1 && piece.bottom > box.bottom - 1);
    let first = own;
    while (first > 0 && pieces[first].cost >= NEVER) {
      first--;
    }
    if (first < own) {
      const room = ROOM - (pieces[own].bottom - pieces[first].top - box.height);
      if (room < box.height && room >= box.height * SMALLER) {
        headed.push([one, room]);
      }
    }
  }
  headed.forEach(([one, room]) => shrink(one, room));
  let pages = cut();
  for (let at = 0; at + 1 < pages.length; at++) {
    const { top, bottom, repeat } = pages[at];
    const next = pages[at + 1].top;
    const left = ROOM - (next - top);
    if (repeat !== null || ROOM - (bottom - top) < ROOM * EMPTY_ENOUGH) {
      continue;
    }
    for (const one of drawn) {
      const box = one.getBoundingClientRect();
      if (Math.abs(box.top - next) < 2 && left < box.height && left >= box.height * SMALLER) {
        shrink(one, left);
        pages = cut();
        break;
      }
    }
  }
  return pages;
}

async function make(job: PdfJob): Promise<Blob> {
  const { sans, mono } = await takeFonts();
  const paper = await layOut(job, PAPER_CSS, PAPER.width - PAPER.side * 2, PAPER.side, ROOM - 4);
  await rest(0.2);

  const file = new PdfFile();
  const pictures = new Pictures(file);
  const letters = new Letters(file, pictures, sans, mono);
  const marks: Mark[] = [];
  const jobs: (() => Promise<void>)[] = [];
  const pages = cutNote(paper.note);
  const blocks = Array.from(paper.note.children);
  for (const [at, block] of blocks.entries()) {
    paintElement(block, { letters, pictures, jobs, sourceOf: paper.sourceOf, targetOf: paper.targetOf }, marks);
    await rest(0.2 + (0.4 * at) / blocks.length);
  }
  const all = [...jobs, ...letters.jobs];
  for (const [at, one] of all.entries()) {
    await one();
    await rest(0.6 + (0.2 * at) / all.length);
  }

  const tree = file.reserve();
  const numbers = pages.map(() => file.reserve());
  /** A place of the note as a place of the PDF: its page, and how far up it is there */
  const placeOf = (y: number): string => {
    const found = pages.findIndex((page) => page.bottom > y + 1);
    const at = found === -1 ? pages.length - 1 : found;
    const page = pages[at];
    const head = page.repeat === null ? 0 : page.repeat.bottom - page.repeat.top;
    const down = Math.max(0, PAPER.top + head + Math.max(0, y - page.top) - 12);
    return `[${String(numbers[at])} 0 R/XYZ 0 ${num((PAPER.height - down) * POINT)} null]`;
  };

  const alphas = new Map<number, number>();
  for (const [at, page] of pages.entries()) {
    const sheet = new Sheet();
    const head = page.repeat === null ? 0 : page.repeat.bottom - page.repeat.top;
    /** Paints the marks between two places of the note, `down` from the top of the page */
    const paint = (top: number, bottom: number, down: number): void => {
      [sheet.top, sheet.bottom, sheet.shift] = [top, bottom, top - down];
      for (const mark of marks) {
        if (mark.bottom > top + 0.75 && mark.top < bottom - 0.75) {
          mark.paint(sheet);
        }
      }
    };
    sheet.say(`${num(POINT)} 0 0 ${num(-POINT)} 0 ${num(PAPER.height * POINT)} cm`);
    if (page.repeat !== null) {
      paint(page.repeat.top, page.repeat.bottom, PAPER.top);
    }
    paint(page.top, page.bottom, PAPER.top + head);
    if (pages.length > 1) {
      paintNumber(sheet, letters, sans, `${String(at + 1)} / ${String(pages.length)}`);
    }
    await rest(0.8 + (0.12 * at) / pages.length);

    for (const alpha of sheet.alphas) {
      if (!alphas.has(alpha)) {
        alphas.set(alpha, file.add(`<</ca ${num(alpha / 1000)}/CA ${num(alpha / 1000)}>>`));
      }
    }
    const content = await file.addStream("", new TextEncoder().encode(sheet.content));
    const links = sheet.links.map(({ x, y, width, height, target }) => {
      const box = [x, PAPER.height - y - height, x + width, PAPER.height - y].map((value) => num(value * POINT)).join(" ");
      const lead = "address" in target ? `/A<</S/URI/URI${addressString(target.address)}>>` : `/Dest${placeOf(target.y)}`;
      return `${String(file.add(`<</Type/Annot/Subtype/Link/Rect[${box}]/Border[0 0 0]${lead}>>`))} 0 R`;
    });
    const named = (kind: string, list: string[]): string => (list.length === 0 ? "" : `/${kind}<<${list.join("")}>>`);
    const resources =
      named("Font", [...sheet.faces].map((face) => `/${face.name} ${String(face.number)} 0 R`)) +
      named("XObject", [...sheet.pictures].map((picture) => `/${picture.name} ${String(picture.number)} 0 R`)) +
      named("ExtGState", [...sheet.alphas].map((alpha) => `/A${String(alpha)} ${String(alphas.get(alpha))} 0 R`));
    file.add(
      `<</Type/Page/Parent ${String(tree)} 0 R/MediaBox[0 0 ${num(PAPER.width * POINT)} ${num(PAPER.height * POINT)}]/Contents ${String(content)} 0 R/Resources<<${resources}>>${links.length === 0 ? "" : `/Annots[${links.join(" ")}]`}>>`,
      numbers[at],
    );
  }
  file.add(`<</Type/Pages/Count ${String(pages.length)}/Kids[${numbers.map((number) => `${String(number)} 0 R`).join(" ")}]>>`, tree);
  for (const face of letters.allFaces()) {
    await face.write(file);
    await rest(0.95);
  }
  const outline = writeOutline(
    file,
    paper.headings.map(({ level, text, element }) => ({ level, text, y: element.getBoundingClientRect().top })),
    placeOf,
  );
  const root = file.add(`<</Type/Catalog/Pages ${String(tree)} 0 R${outline === null ? "" : `/Outlines ${String(outline)} 0 R`}/ViewerPreferences<</DisplayDocTitle true>>>>`);
  // Nothing of the device or of who made it: the name of the note, and what wrote the file
  const info = file.add(`<</Title${textString(job.title)}/Producer(vault-to-site)>>`);
  return file.finish(root, info);
}

function paintNumber(sheet: Sheet, letters: Letters, font: SiteFont, text: string): void {
  const face = letters.faceOf(font, 400);
  sheet.faces.add(face);
  const size = 10.5;
  const glyphs = [...text].map((sign) => face.glyph(sign));
  const width = glyphs.reduce((sum, glyph) => sum + (glyph.width * size) / 1000, 0);
  sheet.apart(() => {
    sheet.fillWith([0.557, 0.557, 0.576, 1]);
    sheet.say(`BT /${face.name} 1 Tf ${num(size)} 0 0 ${num(-size)} ${num((PAPER.width - width) / 2)} ${num(PAPER.height - 34)} Tm <${glyphs.map(({ id }) => id.toString(16).padStart(4, "0")).join("")}> Tj ET`);
  });
}

window.addEventListener("message", (event) => {
  // From the page of this site only: another site that holds this page in a frame could hand it a note with a
  // script, which would run as one of this site. A page from a file has no origin, and no site can frame it.
  if (event.source !== window.parent || (window.location.protocol !== "file:" && event.origin !== window.location.origin)) {
    return;
  }
  const job = (event.data as { vaultToSitePdfJob?: PdfJob } | null)?.vaultToSitePdfJob;
  if (job === undefined) {
    return;
  }
  make(job).then(
    (made) => say({ vaultToSitePdf: "done", file: made }),
    (error: unknown) => {
      console.error(error);
      say({ vaultToSitePdf: "failed", why: error instanceof Error ? error.message : String(error) });
    },
  );
});
say({ vaultToSitePdf: "ready" });
