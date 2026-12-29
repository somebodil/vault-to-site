import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileOfData, URL_IN_CSS, withUrls } from "./styles.ts";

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

describe("withUrls", () => {
  it("writes each address of an image-set with url, and leaves everything else", () => {
    assert.equal(withUrls(`a{b:image-set("x.png" 1x, 'y.png' 2x)}`), `a{b:image-set(url("x.png") 1x, url('y.png') 2x)}`);
    const same = 'a{b:-webkit-image-set(url("x.png") 1x, url(y.png) type("image/png") 2x);content:"image-set"} c{d:image-set(linear-gradient(red, blue) 1x}';
    assert.equal(withUrls(same), same);
  });
});
