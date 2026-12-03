import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileOfData, isMathRule, URL_IN_CSS } from "./styles.ts";

describe("fileOfData", () => {
  const bytes = Buffer.from(Array.from({ length: 30_000 }, (_, i) => (i * 7919) & 0xff));
  const font = "data:font/truetype;base64," + bytes.toString("base64");

  it("makes a file of a large font that is written into a sheet", () => {
    const file = fileOfData(font);
    assert.ok(file !== null);
    assert.match(file.name, /^res\/[0-9a-z]+\.ttf$/);
    assert.deepEqual(Buffer.from(file.bytes), bytes);
  });

  it("gives the same file the same name, and another file another", () => {
    assert.equal(fileOfData(font)?.name, fileOfData(font)?.name);
    const other = "data:font/truetype;base64," + Buffer.from(bytes.map((b) => b ^ 1)).toString("base64");
    assert.notEqual(fileOfData(font)?.name, fileOfData(other)?.name);
  });

  it("leaves a small one, and one of an unknown kind, where it is", () => {
    assert.equal(fileOfData("data:image/png;base64,iVBORw0KGgo="), null);
    assert.equal(fileOfData("data:application/octet-stream;base64," + bytes.toString("base64")), null);
    assert.equal(fileOfData("data:image/svg+xml;utf8," + "x".repeat(30_000)), null);
  });
});

describe("isMathRule", () => {
  it("takes the rules of the elements and the fonts of MathJax", () => {
    assert.equal(isMathRule('mjx-container[jax="CHTML"] { line-height: 0; }'), true);
    assert.equal(isMathRule('mjx-c.mjx-c1D45B::before { padding: 0.442em 0.6em 0px 0px; content: "n"; }'), true);
    assert.equal(isMathRule(".MJX-TEX, mjx-mi { font-family: MJX-TEX-I; }"), true);
    assert.equal(isMathRule('@font-face { font-family: MJX-TEX-I; src: url("app://obsidian.md/lib/mathjax/x.woff2") format("woff2"); }'), true);
  });

  it("leaves a rule of anything else, and a font of another", () => {
    assert.equal(isMathRule(".markdown-rendered p { margin: 0; }"), false);
    assert.equal(isMathRule("mjx-container, .callout { color: red; }"), false);
    assert.equal(isMathRule('@font-face { font-family: "Pretendard"; src: url("x.woff2"); }'), false);
    assert.equal(isMathRule("body { --mjx-size: 1; }"), false);
  });
});

describe("URL_IN_CSS", () => {
  it("finds an address however `url` is written", () => {
    const found: string[] = [];
    const css = 'a{b:URL("app://local/Users/me/Vault/x.png")} c{d:Url( y.png )} e{f:url(\'z.png\')}';
    const left = css.replace(URL_IN_CSS, (_whole, double: string | undefined, single: string | undefined, bare: string | undefined) => {
      found.push((double ?? single ?? bare ?? "").trim());
      return "url(-)";
    });
    assert.deepEqual(found, ["app://local/Users/me/Vault/x.png", "y.png", "z.png"]);
    assert.equal(left, "a{b:url(-)} c{d:url(-)} e{f:url(-)}");
  });
});
