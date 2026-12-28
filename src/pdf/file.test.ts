import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inflateSync } from "node:zlib";
import { readColor } from "./color.ts";
import { addressString, num, PdfFile, textString } from "./file.ts";

describe("what a PDF is written with", () => {
  it("writes numbers without places that say nothing", () => {
    assert.deepEqual([1, 0.5, 1.2346, -0.0001, 100, 0].map(num), ["1", "0.5", "1.235", "0", "100", "0"]);
  });

  it("writes text a person reads as UTF-16", () => {
    assert.equal(textString("A가"), "<FEFF0041ac00>");
    assert.equal(textString("😀"), "<FEFFd83dde00>");
  });

  it("writes an address in plain letters, and marks those that have a meaning", () => {
    assert.equal(addressString("https://example.org/가?a=(1)"), "(https://example.org/%EA%B0%80?a=\\(1\\))");
    assert.equal(addressString("not an address )"), "(not an address \\))");
  });

  it("reads the colors a browser says", () => {
    assert.deepEqual(readColor("rgb(255, 0, 51)"), [1, 0, 0.2, 1]);
    assert.deepEqual(readColor("rgba(0, 0, 0, 0.25)"), [0, 0, 0, 0.25]);
    assert.deepEqual(readColor("color(srgb 0.1 0.2 0.3 / 0.5)"), [0.1, 0.2, 0.3, 0.5]);
  });
});

describe("PdfFile", () => {
  it("says where each thing starts, also one whose number was taken before it was written", async () => {
    const file = new PdfFile();
    const later = file.reserve();
    const stream = await file.addStream("/Kind/Test", new TextEncoder().encode("some text"));
    const info = file.add("<</Producer(x)>>");
    file.add("<</Type/Catalog>>", later);
    const written = Buffer.from(await file.finish(later, info).arrayBuffer());
    const text = written.toString("latin1");
    assert.ok(text.startsWith("%PDF-1.7\n") && text.endsWith("%%EOF\n"));
    const table = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    assert.ok(text.startsWith("xref\n0 4\n", table));
    const places = Array.from(text.slice(table).matchAll(/(\d{10}) 00000 n /g), ([, place]) => Number(place));
    [later, stream, info].forEach((number) => assert.ok(text.startsWith(`${String(number)} 0 obj\n`, places[number - 1]), `the place of ${String(number)}`));
    const length = Number(/\/Length (\d+)/.exec(text)?.[1]);
    const start = text.indexOf("stream\n") + "stream\n".length;
    assert.equal(inflateSync(written.subarray(start, start + length)).toString(), "some text");
  });
});
