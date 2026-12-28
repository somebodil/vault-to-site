import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { decompress } from "brotli/decompress";
import { variableFont, type VariableFont } from "./font.ts";
import { trueTypeFont } from "./truetype.ts";
import { Reader, readWoff2 } from "./woff2.ts";

const read = (path: string): VariableFont => variableFont(readWoff2(new Uint8Array(readFileSync(new URL(path, import.meta.url))), (packed) => decompress(packed)));
const sans = read("../viewer/fonts/PretendardVariable.woff2");
const mono = read("fonts/JetBrainsMono-latin.woff2");

/** The width of a glyph and the box its points lie in */
function boxOf(font: VariableFont, sign: string, weight: number): number[] {
  const { xs, ys, advance } = font.glyphAt(font.glyphOf(sign.codePointAt(0) ?? 0), weight);
  return [advance, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function assertNear(got: readonly number[], want: readonly number[]): void {
  assert.equal(got.length, want.length);
  got.forEach((value, at) => assert.ok(Math.abs(value - (want[at] ?? NaN)) < 0.6, `${String(got)} is not ${String(want)}`));
}

describe("the fonts of a PDF", () => {
  it("have the measures the font has", () => {
    assert.deepEqual([sans.unitsPerEm, sans.ascent, sans.descent], [2048, 1950, -494]);
    assert.deepEqual([mono.unitsPerEm, mono.ascent, mono.descent], [1000, 1020, -300]);
  });

  // The numbers are those of fontTools, which makes a font of one weight from the same files
  it("draw a glyph at the weight the file has it in", () => {
    assertNear(boxOf(sans, "A", 400), [1322, 36, 0, 1286, 1448]);
    assertNear(boxOf(sans, "가", 400), [1770, 84, -162, 1736, 1616]);
    assertNear(boxOf(mono, "A", 400), [600, 50, 0, 550, 730]);
  });

  it("draw a glyph at a weight between two", () => {
    assertNear(boxOf(sans, "A", 700), [1470, 41.66, 0, 1428.64, 1448]);
    assertNear(boxOf(sans, "가", 700), [1770, 35.32, -181.25, 1747.32, 1637.51]);
    assertNear(boxOf(mono, "A", 700), [600, 35.37, 0, 564.63, 730]);
  });

  it("have no glyph for a sign that is not in them, and take the nearest weight", () => {
    assert.equal(sans.glyphOf(0x1f600), 0);
    assert.equal(mono.glyphOf("가".codePointAt(0) ?? 0), 0);
    assert.equal(sans.weightWithin(2000), 930);
    assert.equal(sans.weightWithin(1), 45);
  });
});

describe("trueTypeFont", () => {
  it("has the tables a PDF needs, each where its list says", () => {
    const glyphs = ["", "A", "가"].map((sign) => sans.glyphAt(sign === "" ? 0 : sans.glyphOf(sign.codePointAt(0) ?? 0), 400));
    const bytes = trueTypeFont(glyphs, sans.unitsPerEm, sans.ascent, sans.descent);
    const at = new Reader(bytes);
    assert.equal(at.u32(), 0x00010000);
    const count = at.u16();
    at.at = 12;
    const places = new Map<string, [number, number]>();
    for (let table = 0; table < count; table++) {
      const tag = String.fromCharCode(at.u8(), at.u8(), at.u8(), at.u8());
      at.u32();
      places.set(tag, [at.u32(), at.u32()]);
    }
    for (const tag of ["glyf", "head", "hhea", "hmtx", "loca", "maxp"]) {
      const [start, length] = places.get(tag) ?? [NaN, NaN];
      assert.ok(start + length <= bytes.length, `${tag} is in the file`);
    }
    assert.equal(new Reader(bytes, (places.get("maxp")?.[0] ?? 0) + 4).u16(), 3);
    assert.equal(new Reader(bytes, (places.get("hmtx")?.[0] ?? 0) + 4).u16(), 1322, "the width of the second glyph");
  });
});
