import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foldedNameScore, foldName, missingParts } from "./find.ts";

describe("the parts of the texts", () => {
  it("names the parts that are not there, also behind the last one that is", () => {
    const parts: unknown[] = [];
    assert.deepEqual(missingParts(parts, 3), [0, 1, 2]);
    parts[2] = [];
    assert.deepEqual(missingParts(parts, 3), [0, 1]);
    parts[0] = [];
    parts[1] = [];
    assert.deepEqual(missingParts(parts, 3), []);
    assert.deepEqual(missingParts([], 0), []);
  });
});

describe("foldedNameScore", () => {
  /** As the search asks: what was typed is trimmed, and both are folded */
  const score = (typed: string, name: string): number => foldedNameScore(foldName(typed.trim()), foldName(name));

  it("puts the whole name first, then the start, a word, the middle, and letters in order", () => {
    const scores = ["Setup", "Setup guide", "My setup", "Presetup", "S-e-t-u-p"].map((name) => score("setup", name));
    assert.deepEqual(scores, [5, 4, 3, 2, 1]);
  });

  it("is 0 for a name without the letters, and for nothing typed", () => {
    assert.equal(score("xyz", "Setup"), 0);
    assert.equal(score("  ", "Setup"), 0);
  });

  it("finds a name in another script", () => {
    assert.equal(score("한글", "한글 노트"), 4);
  });
});
