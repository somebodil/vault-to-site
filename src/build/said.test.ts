import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { count, unfinishedNotes } from "./said.ts";

describe("what a build says", () => {
  it("counts one in the singular, and none and more in the plural", () => {
    assert.deepEqual([0, 1, 2].map((n) => count(n, "other file")), ["0 other files", "1 other file", "2 other files"]);
  });

  it("names the notes with a part that did not arrive", () => {
    assert.match(unfinishedNotes(["a.md"]), /^1 note had a part .*: a\.md$/);
    assert.match(unfinishedNotes(["a.md", "b.md"]), /^2 notes had a part .*: a\.md, b\.md$/);
  });
});
