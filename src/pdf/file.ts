import type { VariableFont } from "./font.ts";
import { trueTypeFont } from "./truetype.ts";

/** A number as a PDF writes it: with no more places than can be seen */
export function num(value: number): string {
  const text = value.toFixed(3);
  return text.includes(".") ? text.replace(/\.?0+$/, "").replace(/^-0$/, "0") : text;
}

/** Text that a person reads, as a title: a string of a PDF in UTF-16 */
export function textString(text: string): string {
  let hex = "FEFF";
  for (let at = 0; at < text.length; at++) {
    hex += text.charCodeAt(at).toString(16).padStart(4, "0");
  }
  return `<${hex}>`;
}

/** An address: a PDF takes only plain letters there, and a few of them have a meaning of their own */
export function addressString(address: string): string {
  let plain = address;
  try {
    plain = new URL(address).href;
  } catch {
    // As it was written
  }
  return `(${plain.replace(/[^\x20-\x7e]/g, (sign) => encodeURIComponent(sign)).replace(/[\\()]/g, "\\$&")})`;
}

/** Makes bytes smaller as a PDF reads them, with what the browser has for it */
export async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const packed = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(packed).arrayBuffer());
}

/**
 * A PDF file as it grows: numbered things that name each other by their
 * numbers. What is large is written as it comes, so that the pictures of a
 * long note are not all held as they are.
 */
export class PdfFile {
  private readonly parts: Uint8Array[] = [];
  private readonly encoder = new TextEncoder();
  /** Where each thing starts, by its number from 1 */
  private readonly places: number[] = [];
  private size = 0;

  constructor() {
    // The signs of the second line say that the file is not text
    this.put(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  }

  /** A number for a thing that is written later */
  reserve(): number {
    return this.places.push(-1);
  }

  /** Writes a thing, and gives its number */
  add(body: string, number = this.reserve()): number {
    this.places[number - 1] = this.size;
    this.put(this.encoder.encode(`${String(number)} 0 obj\n${body}\nendobj\n`));
    return number;
  }

  /** @param entries what is said of the bytes, but for how many they are */
  async addStream(entries: string, bytes: Uint8Array, isPacked = false): Promise<number> {
    const number = this.reserve();
    const packed = isPacked ? bytes : await deflate(bytes);
    this.places[number - 1] = this.size;
    this.put(this.encoder.encode(`${String(number)} 0 obj\n<<${entries}${isPacked ? "" : "/Filter/FlateDecode"}/Length ${String(packed.length)}>>\nstream\n`));
    this.put(packed);
    this.put(this.encoder.encode("\nendstream\nendobj\n"));
    return number;
  }

  /** Ends the file */
  finish(root: number, info: number): Blob {
    const start = this.size;
    const rows = this.places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("");
    const count = String(this.places.length + 1);
    this.put(this.encoder.encode(`xref\n0 ${count}\n0000000000 65535 f \n${rows}trailer\n<</Size ${count}/Root ${String(root)} 0 R/Info ${String(info)} 0 R>>\nstartxref\n${String(start)}\n%%EOF\n`));
    return new Blob(this.parts as Uint8Array<ArrayBuffer>[], { type: "application/pdf" });
  }

  private put(bytes: Uint8Array): void {
    this.parts.push(bytes);
    this.size += bytes.length;
  }
}

/** One font of the site at one weight, with the characters a note uses of it */
export class Face {
  readonly name: string;
  readonly number: number;
  private readonly font: VariableFont;
  private readonly weight: number;
  private readonly family: string;
  /** What each glyph of the PDF stands for: the first is the one for nothing */
  private readonly texts: string[] = [""];
  private readonly glyphs: number[] = [0];
  private readonly numbers = new Map<string, number>();
  private readonly widths: number[];

  constructor(file: PdfFile, name: string, font: VariableFont, family: string, weight: number) {
    this.name = name;
    this.number = file.reserve();
    this.font = font;
    this.family = family;
    this.weight = weight;
    this.widths = [0];
  }

  /**
   * The number of a glyph for a character, and its width in thousandths of
   * the size of the text. Each character has a number of its own, also where
   * the font draws two alike: the PDF says by it which one it is.
   */
  glyph(character: string): { id: number; width: number } {
    let id = this.numbers.get(character);
    if (id === undefined) {
      const glyph = this.font.glyphOf(character.codePointAt(0) ?? 0);
      id = this.texts.push(character) - 1;
      this.numbers.set(character, id);
      this.glyphs.push(glyph);
      this.widths.push(Math.round((this.font.glyphAt(glyph, this.weight).advance * 1000) / this.font.unitsPerEm));
    }
    return { id, width: this.widths[id] };
  }

  /** A sign for what is there as a picture, as an emoji: nothing is drawn, and it can be found and copied */
  silent(text: string): number {
    let id = this.numbers.get(text);
    if (id === undefined) {
      id = this.texts.push(text) - 1;
      this.numbers.set(text, id);
      this.glyphs.push(-1);
      this.widths.push(1000);
    }
    return id;
  }

  async write(file: PdfFile): Promise<void> {
    const { font, weight } = this;
    const glyphs = this.glyphs.map((glyph) => (glyph === -1 ? { xs: [], ys: [], on: [], ends: [], advance: font.unitsPerEm } : font.glyphAt(glyph, weight)));
    const bytes = trueTypeFont(glyphs, font.unitsPerEm, font.ascent, font.descent);
    const program = await file.addStream(`/Length1 ${String(bytes.length)}`, bytes);
    // Six letters before the name say that it is a part of the font
    const tag = Array.from({ length: 6 }, (_, at) => String.fromCharCode(65 + (Math.floor(this.number / 26 ** at) % 26))).join("");
    const name = `/${tag}+${this.family}-${String(Math.round(weight))}`;
    const per = (value: number): string => String(Math.round((value * 1000) / font.unitsPerEm));
    const descriptor = file.add(
      `<</Type/FontDescriptor/FontName${name}/Flags 4/FontBBox[-1000 ${per(font.descent)} 2000 ${per(font.ascent)}]/ItalicAngle 0/Ascent ${per(font.ascent)}/Descent ${per(font.descent)}/CapHeight 700/StemV ${String(Math.round(weight / 5))}/FontFile2 ${String(program)} 0 R>>`,
    );
    const inner = file.add(
      `<</Type/Font/Subtype/CIDFontType2/BaseFont${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${String(descriptor)} 0 R/DW 1000/W[0[${this.widths.join(" ")}]]/CIDToGIDMap/Identity>>`,
    );
    const hex = (value: number): string => value.toString(16).padStart(4, "0");
    const rows = this.texts.map((text, id) => `<${hex(id)}><${Array.from({ length: text.length }, (_, at) => hex(text.charCodeAt(at))).join("") || "0000"}>`);
    let map = "/CIDInit/ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>>def\n/CMapName/Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000><ffff>\nendcodespacerange\n";
    for (let at = 0; at < rows.length; at += 100) {
      const some = rows.slice(at, at + 100);
      map += `${String(some.length)} beginbfchar\n${some.join("\n")}\nendbfchar\n`;
    }
    map += "endcmap\nCMapName currentdict/CMap defineresource pop\nend\nend";
    const texts = await file.addStream("", new TextEncoder().encode(map));
    file.add(`<</Type/Font/Subtype/Type0/BaseFont${name}/Encoding/Identity-H/DescendantFonts[${String(inner)} 0 R]/ToUnicode ${String(texts)} 0 R>>`, this.number);
  }
}
