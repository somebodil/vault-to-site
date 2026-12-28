import type { Glyph } from "./font.ts";

/** Writes numbers as bytes, one after the other */
class Writer {
  private readonly bytes: number[] = [];

  u8(value: number): this {
    this.bytes.push(value & 0xff);
    return this;
  }

  u16(value: number): this {
    return this.u8(value >> 8).u8(value);
  }

  u32(value: number): this {
    return this.u16(value >>> 16).u16(value & 0xffff);
  }

  get length(): number {
    return this.bytes.length;
  }

  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** An outline as the table `glyf` has it: empty for a glyph without points, as a space */
function outlineBytes(glyph: Glyph): Uint8Array {
  const out = new Writer();
  if (glyph.xs.length === 0) {
    return out.done();
  }
  const xs = glyph.xs.map(Math.round);
  const ys = glyph.ys.map(Math.round);
  const least = (values: number[]): number => values.reduce((a, b) => Math.min(a, b));
  const most = (values: number[]): number => values.reduce((a, b) => Math.max(a, b));
  out.u16(glyph.ends.length).u16(least(xs)).u16(least(ys)).u16(most(xs)).u16(most(ys));
  for (const end of glyph.ends) {
    out.u16(end);
  }
  out.u16(0);
  const steps = (values: number[]): number[] => values.map((value, at) => value - (values[at - 1] ?? 0));
  const dx = steps(xs);
  const dy = steps(ys);
  // A step of less than 256 is one byte with its sign in the flag, and none at all is no byte
  dx.forEach((x, at) => {
    const y = dy[at] ?? 0;
    const flag = (glyph.on[at] === true ? 1 : 0) | (x === 0 ? 16 : Math.abs(x) < 256 ? 2 | (x > 0 ? 16 : 0) : 0) | (y === 0 ? 32 : Math.abs(y) < 256 ? 4 | (y > 0 ? 32 : 0) : 0);
    out.u8(flag);
  });
  for (const step of [...dx, NaN, ...dy]) {
    if (Number.isNaN(step) || step === 0) {
      continue;
    }
    if (Math.abs(step) < 256) {
      out.u8(Math.abs(step));
    } else {
      out.u16(step);
    }
  }
  while (out.length % 4 !== 0) {
    out.u8(0);
  }
  return out.done();
}

/**
 * A font file of some glyphs, as a PDF holds one: the glyphs are numbered as
 * they are given, and the PDF says which character each of them is.
 */
export function trueTypeFont(glyphs: readonly Glyph[], unitsPerEm: number, ascent: number, descent: number): Uint8Array {
  const outlines = glyphs.map(outlineBytes);
  const loca = new Writer();
  let place = 0;
  for (const outline of outlines) {
    loca.u32(place);
    place += outline.length;
  }
  loca.u32(place);
  const glyf = new Uint8Array(place);
  place = 0;
  for (const outline of outlines) {
    glyf.set(outline, place);
    place += outline.length;
  }
  const hmtx = new Writer();
  for (const glyph of glyphs) {
    hmtx.u16(Math.round(glyph.advance)).u16(glyph.xs.length === 0 ? 0 : Math.round(glyph.xs.reduce((a, b) => Math.min(a, b))));
  }
  const edge = (of: "xs" | "ys", pick: (a: number, b: number) => number): number => Math.round(glyphs.reduce((all, glyph) => glyph[of].reduce(pick, all), 0));
  const head = new Writer().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0x000b).u16(unitsPerEm).u32(0).u32(0).u32(0).u32(0);
  head.u16(edge("xs", Math.min)).u16(edge("ys", Math.min)).u16(edge("xs", Math.max)).u16(edge("ys", Math.max)).u16(0).u16(8).u16(2).u16(1).u16(0);
  const widest = Math.round(glyphs.reduce((all, glyph) => Math.max(all, glyph.advance), 0));
  const hhea = new Writer().u32(0x00010000).u16(ascent).u16(descent).u16(0).u16(widest).u16(0).u16(0).u16(widest).u16(1).u16(0).u16(0);
  hhea.u32(0).u32(0).u16(0).u16(glyphs.length);
  const maxp = new Writer().u32(0x00010000).u16(glyphs.length);
  maxp.u16(glyphs.reduce((all, glyph) => Math.max(all, glyph.xs.length), 0)).u16(glyphs.reduce((all, glyph) => Math.max(all, glyph.ends.length), 0));
  maxp.u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  const tables: [string, Uint8Array][] = [
    ["glyf", glyf],
    ["head", head.done()],
    ["hhea", hhea.done()],
    ["hmtx", hmtx.done()],
    ["loca", loca.done()],
    ["maxp", maxp.done()],
  ];
  const sum = (bytes: Uint8Array): number => {
    let total = 0;
    for (let at = 0; at < bytes.length; at += 4) {
      total = (total + (((bytes[at] ?? 0) << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0))) >>> 0;
    }
    return total;
  };
  const padded = (size: number): number => (size + 3) & ~3;
  const directory = new Writer().u32(0x00010000).u16(tables.length).u16(64).u16(2).u16(tables.length * 16 - 64);
  let offset = 12 + tables.length * 16;
  for (const [tag, bytes] of tables) {
    for (const letter of tag) {
      directory.u8(letter.charCodeAt(0));
    }
    directory.u32(sum(bytes)).u32(offset).u32(bytes.length);
    offset += padded(bytes.length);
  }
  const file = new Uint8Array(offset);
  file.set(directory.done());
  offset = 12 + tables.length * 16;
  let headAt = 0;
  for (const [tag, bytes] of tables) {
    file.set(bytes, offset);
    headAt = tag === "head" ? offset : headAt;
    offset += padded(bytes.length);
  }
  new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - sum(file)) >>> 0);
  return file;
}
