import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signsOf } from "./text.ts";

const texts = (text: string): string[] => signsOf(text).map((sign) => sign.text);

describe("signsOf", () => {
  it("gives each letter by itself, and what is seen as one sign as one", () => {
    assert.deepEqual(texts("a가 1"), ["a", "가", " ", "1"]);
    assert.deepEqual(texts("👨‍👩‍👧x🇰🇷"), ["👨‍👩‍👧", "x", "🇰🇷"]);
    assert.deepEqual(texts("หนึ่ง").join(""), "หนึ่ง");
  });

  it("keeps the letters of a word together where their shapes depend on each other", () => {
    assert.deepEqual(texts("نص عربي، a"), ["نص", " ", "عربي", "،", " ", "a"]);
  });

  it("says where each sign starts", () => {
    for (const text of ["plain 글", "👍🏽 نص عربي, हिन्दी 1️⃣ end"]) {
      for (const sign of signsOf(text)) {
        assert.equal(text.slice(sign.at, sign.at + sign.text.length), sign.text);
      }
    }
  });
});
