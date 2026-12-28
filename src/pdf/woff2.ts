/**
 * Reads a font in WOFF2, the form a site has its fonts in, for the PDF: its
 * tables, and the outlines of its glyphs, which WOFF2 keeps in a form of its
 * own. An outline is read when it is asked for: a note uses a few hundred of
 * the many thousand glyphs of a font.
 *
 * What the letters mean is in the recommendation of the W3C (WOFF File Format
 * 2.0): https://www.w3.org/TR/WOFF2/
 */

/** Reads numbers from bytes, one after the other */
export class Reader {
  at: number;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array, at = 0) {
    this.bytes = bytes;
    this.at = at;
  }

  u8(): number {
    return this.bytes[this.at++] ?? 0;
  }

  i8(): number {
    return (this.u8() << 24) >> 24;
  }

  u16(): number {
    return (this.u8() << 8) | this.u8();
  }

  i16(): number {
    return (this.u16() << 16) >> 16;
  }

  u32(): number {
    return this.u16() * 0x10000 + this.u16();
  }

  /** A number of one to three bytes, as WOFF2 writes a count (255UInt16) */
  count(): number {
    const first = this.u8();
    return first === 253 ? this.u16() : first === 254 ? this.u8() + 506 : first === 255 ? this.u8() + 253 : first;
  }

  /** A number of one to five bytes, as WOFF2 writes a length (UIntBase128) */
  length(): number {
    let value = 0;
    for (let at = 0; at < 5; at++) {
      const byte = this.u8();
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) {
        break;
      }
    }
    return value;
  }
}

/** The tables WOFF2 names by a number, in the order of the numbers */
const TAGS =
  "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill".split(" ");

/** A part of an outline that is another glyph, moved and maybe scaled */
export interface Component {
  glyph: number;
  /** a b c d of its scale, and how far it is moved */
  scale: [number, number, number, number];
  x: number;
  y: number;
}

/** An outline as the font has it. The points of all contours follow each other. */
export interface Outline {
  xs: number[];
  ys: number[];
  /** True for a point on the curve, false for one that bends it */
  on: boolean[];
  /** The number of the last point of each contour */
  ends: number[];
  /** For a glyph that is made of others: then it has no points of its own */
  components: Component[] | null;
}

export interface FontFile {
  /** The tables as they are, but for `glyf`, `loca` and `hmtx` */
  tables: Map<string, Uint8Array>;
  glyphCount: number;
  /** The width of a glyph */
  advance(glyph: number): number;
  outline(glyph: number): Outline;
}

/** The sizes of the bytes that say where a point is, by the flag of the point */
const pointBytes = (flag: number): number => (flag < 84 ? 1 : flag < 120 ? 2 : flag < 124 ? 3 : 4);

const SCALE_ONE = 0x0008;
const MORE = 0x0020;
const SCALE_TWO = 0x0040;
const SCALE_FOUR = 0x0080;
const WORDS = 0x0001;
const ARE_XY = 0x0002;
const HAS_INSTRUCTIONS = 0x0100;

function readComponents(at: Reader): { components: Component[]; hasInstructions: boolean } {
  const components: Component[] = [];
  let flags = 0;
  let hasInstructions = false;
  const f2dot14 = (): number => at.i16() / 16384;
  do {
    flags = at.u16();
    const glyph = at.u16();
    const isWords = (flags & WORDS) !== 0;
    const x = isWords ? at.i16() : at.i8();
    const y = isWords ? at.i16() : at.i8();
    const scale: Component["scale"] = [1, 0, 0, 1];
    if ((flags & SCALE_ONE) !== 0) {
      scale[0] = scale[3] = f2dot14();
    } else if ((flags & SCALE_TWO) !== 0) {
      scale[0] = f2dot14();
      scale[3] = f2dot14();
    } else if ((flags & SCALE_FOUR) !== 0) {
      scale[0] = f2dot14();
      scale[1] = f2dot14();
      scale[2] = f2dot14();
      scale[3] = f2dot14();
    }
    hasInstructions ||= (flags & HAS_INSTRUCTIONS) !== 0;
    // Placed by a point of the glyph and not by a distance: no font of the site does it
    components.push({ glyph, scale, x: (flags & ARE_XY) !== 0 ? x : 0, y: (flags & ARE_XY) !== 0 ? y : 0 });
  } while ((flags & MORE) !== 0);
  return { components, hasInstructions };
}

/**
 * The outlines of the table `glyf` as WOFF2 writes it: the kinds of numbers
 * of all glyphs lie apart, each kind in a stream. Where each glyph starts in
 * each stream is found once, for all of them.
 */
function outlines(table: Uint8Array): { glyphCount: number; outline: (glyph: number) => Outline } {
  const head = new Reader(table);
  head.at = 4;
  const glyphCount = head.u16();
  head.at = 8;
  const sizes = Array.from({ length: 7 }, () => head.u32());
  const starts: number[] = [];
  let next = head.at;
  for (const size of sizes) {
    starts.push(next);
    next += size;
  }
  const [contoursAt = 0, pointsAt = 0, flagsAt = 0, glyphsAt = 0, compositesAt = 0] = starts;
  const contours = new Int16Array(glyphCount);
  const places = [new Uint32Array(glyphCount), new Uint32Array(glyphCount), new Uint32Array(glyphCount)] as const;
  const [ownPoints, ownFlags, ownGlyph] = places;
  const counts = new Reader(table, contoursAt);
  const points = new Reader(table, pointsAt);
  const triplets = new Reader(table, glyphsAt);
  const composites = new Reader(table, compositesAt);
  let flags = flagsAt;
  for (let glyph = 0; glyph < glyphCount; glyph++) {
    const count = counts.i16();
    contours[glyph] = count;
    if (count === 0) {
      continue;
    }
    if (count < 0) {
      ownGlyph[glyph] = composites.at;
      if (readComponents(composites).hasInstructions) {
        triplets.count();
      }
      continue;
    }
    ownPoints[glyph] = points.at;
    ownFlags[glyph] = flags;
    ownGlyph[glyph] = triplets.at;
    let total = 0;
    for (let contour = 0; contour < count; contour++) {
      total += points.count();
    }
    for (let point = 0; point < total; point++) {
      triplets.at += pointBytes((table[flags++] ?? 0) & 0x7f);
    }
    triplets.count();
  }

  const outline = (glyph: number): Outline => {
    const made: Outline = { xs: [], ys: [], on: [], ends: [], components: null };
    const count = contours[glyph] ?? 0;
    if (count < 0) {
      made.components = readComponents(new Reader(table, ownGlyph[glyph])).components;
      return made;
    }
    const lengths = new Reader(table, ownPoints[glyph]);
    const at = new Reader(table, ownGlyph[glyph]);
    let flagAt = ownFlags[glyph] ?? 0;
    let total = 0;
    for (let contour = 0; contour < count; contour++) {
      total += lengths.count();
      made.ends.push(total - 1);
    }
    let x = 0;
    let y = 0;
    const signed = (flag: number, value: number): number => ((flag & 1) !== 0 ? value : -value);
    for (let point = 0; point < total; point++) {
      const whole = table[flagAt++] ?? 0;
      const flag = whole & 0x7f;
      const first = at.u8();
      if (flag < 10) {
        y += signed(flag, ((flag & 14) << 7) + first);
      } else if (flag < 20) {
        x += signed(flag, (((flag - 10) & 14) << 7) + first);
      } else if (flag < 84) {
        const base = flag - 20;
        x += signed(flag, 1 + (base & 0x30) + (first >> 4));
        y += signed(flag >> 1, 1 + ((base & 0x0c) << 2) + (first & 0x0f));
      } else if (flag < 120) {
        const base = flag - 84;
        x += signed(flag, 1 + (Math.floor(base / 12) << 8) + first);
        y += signed(flag >> 1, 1 + ((base % 12 >> 2) << 8) + at.u8());
      } else if (flag < 124) {
        const second = at.u8();
        x += signed(flag, (first << 4) + (second >> 4));
        y += signed(flag >> 1, ((second & 0x0f) << 8) + at.u8());
      } else {
        x += signed(flag, (first << 8) + at.u8());
        y += signed(flag >> 1, at.u16());
      }
      made.xs.push(x);
      made.ys.push(y);
      made.on.push(whole >> 7 === 0);
    }
    return made;
  };
  return { glyphCount, outline };
}

/** @param unpack undoes the compression of WOFF2, which is Brotli */
export function readWoff2(bytes: Uint8Array, unpack: (packed: Uint8Array) => Uint8Array): FontFile {
  const at = new Reader(bytes);
  if (at.u32() !== 0x774f4632) {
    throw new Error("The font is not WOFF2.");
  }
  at.at = 12;
  const tableCount = at.u16();
  at.at = 20;
  const packedSize = at.u32();
  at.at = 48;
  const entries: { tag: string; size: number; isChanged: boolean }[] = [];
  for (let table = 0; table < tableCount; table++) {
    const flags = at.u8();
    const known = flags & 0x3f;
    const tag = known === 0x3f ? String.fromCharCode(at.u8(), at.u8(), at.u8(), at.u8()) : (TAGS[known] ?? "").replace("_", " ");
    const version = flags >> 6;
    const isChanged = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    const size = at.length();
    entries.push({ tag, size: isChanged ? at.length() : size, isChanged });
  }
  const whole = unpack(bytes.subarray(at.at, at.at + packedSize));
  const tables = new Map<string, Uint8Array>();
  let start = 0;
  let isGlyfChanged = false;
  let isWidthsChanged = false;
  for (const { tag, size, isChanged } of entries) {
    tables.set(tag, whole.subarray(start, start + size));
    start += size;
    isGlyfChanged ||= tag === "glyf" && isChanged;
    isWidthsChanged ||= tag === "hmtx" && isChanged;
  }
  const glyf = tables.get("glyf");
  const widths = tables.get("hmtx");
  const hhea = tables.get("hhea");
  if (glyf === undefined || !isGlyfChanged || widths === undefined || hhea === undefined) {
    throw new Error("The font has no outlines that can be read.");
  }
  const { glyphCount, outline } = outlines(glyf);
  const widthCount = new Reader(hhea, 34).u16();
  return {
    tables,
    glyphCount,
    outline,
    advance(glyph) {
      const own = Math.min(glyph, widthCount - 1);
      // Written with the room at the left of each glyph, or without
      return new Reader(widths, isWidthsChanged ? 1 + own * 2 : own * 4).u16();
    },
  };
}
