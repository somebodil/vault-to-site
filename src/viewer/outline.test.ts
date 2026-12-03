import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { outlineTree, type OutlineItem } from "./outline.ts";

/** The tree as text: each heading with its place in the list, and the headings under it */
function shape(items: OutlineItem[]): unknown[] {
  return items.map((item) => (item.children.length === 0 ? `${String(item.at)} ${item.text}` : [`${String(item.at)} ${item.text}`, shape(item.children)]));
}

describe("outlineTree", () => {
  it("puts a heading under the one before it that is less deep", () => {
    const tree = outlineTree([
      [2, "A"],
      [3, "A1"],
      [3, "A2"],
      [4, "A2a"],
      [2, "B"],
      [3, "B1"],
    ]);
    assert.deepEqual(shape(tree), [
      ["0 A", ["1 A1", ["2 A2", ["3 A2a"]]]],
      ["4 B", ["5 B1"]],
    ]);
  });

  it("keeps a heading that skips a level under the one before it", () => {
    assert.deepEqual(shape(outlineTree([[1, "Top"], [4, "Deep"], [2, "Second"]])), [["0 Top", ["1 Deep", "2 Second"]]]);
  });

  it("starts at the top again with a heading as high as the first, or higher", () => {
    assert.deepEqual(shape(outlineTree([[3, "Low"], [4, "Lower"], [2, "High"], [3, "Under high"]])), [["0 Low", ["1 Lower"]], ["2 High", ["3 Under high"]]]);
  });

  it("keeps headings with the same text apart, by their place", () => {
    assert.deepEqual(shape(outlineTree([[2, "Same"], [3, "Same"], [2, "Same"]])), [["0 Same", ["1 Same"]], "2 Same"]);
  });

  it("is empty for a note without headings", () => {
    assert.deepEqual(outlineTree([]), []);
  });
});
