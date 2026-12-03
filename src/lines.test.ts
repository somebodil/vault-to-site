import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { noteLines } from "./lines.ts";

/** Nodes with only what `noteLines` reads of them: there is no page in plain Node.js */
interface Fake {
  nodeType: number;
  nodeValue: string | null;
  localName?: string;
  childNodes: Fake[];
  getAttribute?: (name: string) => string | null;
}

const text = (value: string): Fake => ({ nodeType: 3, nodeValue: value, childNodes: [] });

/** An element: `name` or `name.class` */
const h = (tag: string, ...children: (Fake | string)[]): Fake => {
  const [name = "", cls = null] = tag.split(".");
  return {
    nodeType: 1,
    nodeValue: null,
    localName: name,
    childNodes: children.map((child) => (typeof child === "string" ? text(child) : child)),
    getAttribute: (attribute) => (attribute === "class" ? cls : null),
  };
};

const lines = (...nodes: Fake[]): string[] => noteLines(nodes as unknown as Node[]).map((line) => line.text);

describe("noteLines", () => {
  it("counts a line for each paragraph, heading, item and line break, with its spaces made one", () => {
    assert.deepEqual(lines(h("h1", "Setup"), text("\n"), h("p", "Copy  the ", h("strong", "files"), "."), h("p", "one", h("br"), "two"), h("ul", h("li", "a"), h("li", "b"))), [
      "Setup",
      "Copy the files.",
      "one",
      "two",
      "a",
      "b",
    ]);
  });

  it("counts an item with a list inside it as its own line before the items of that list", () => {
    assert.deepEqual(lines(h("ul", h("li", "top", h("ul", h("li", "inner"))), h("li", "next"))), ["top", "inner", "next"]);
  });

  it("counts a row of a table as one line, its cells apart", () => {
    assert.deepEqual(lines(h("table", h("tr", h("th", "a"), h("th", "b")), h("tr", h("td", "1"), h("td", "2")))), ["a b", "1 2"]);
  });

  it("counts every row of a block of code, the empty ones too, but not the end after its last line break", () => {
    assert.deepEqual(lines(h("pre", h("code", "first\n\n", h("span", "  third"), "  \n"))), ["first", "", "  third"]);
    assert.deepEqual(lines(h("pre", h("code", "one"))), ["one"]);
    assert.deepEqual(lines(h("pre", h("code", ""))), []);
  });

  it("does not count the button of a block of code", () => {
    assert.deepEqual(lines(h("pre", h("code", "x\n"), h("button.copy-code-button", h("svg.svg-icon")))), ["x"]);
  });

  it("counts a picture, a formula or a diagram that stands alone, but not an icon", () => {
    assert.deepEqual(lines(h("p", h("img")), h("div.math-block", h("mjx-container")), h("div.mermaid", h("svg"))), ["", "", ""]);
    assert.deepEqual(lines(h("div.callout", h("div.callout-title", h("div.callout-icon", h("svg.svg-icon lucide-info")), h("div.callout-title-inner", "Note")))), ["Note"]);
    assert.deepEqual(lines(h("p", "see ", h("img"), " here")), ["see here"]);
  });

  it("counts nothing for what shows nothing", () => {
    assert.deepEqual(lines(h("p", "  "), h("div"), h("style", "p { }")), []);
  });

  it("says where each line starts and ends, without the spaces around it", () => {
    const words = text("  two words ");
    const picture = h("img");
    const [line, alone] = noteLines([h("p", words), h("p", picture)] as unknown as Node[]);
    assert.deepEqual(line?.start, [words, 2]);
    assert.deepEqual(line?.end, [words, 11]);
    assert.deepEqual(alone?.start, [picture, -1]);
    assert.deepEqual(alone?.end, [picture, -1]);
  });

  it("says where each row of code is, across the pieces a highlighted block is made of", () => {
    const first = text("let a");
    const second = text(" = 1;\n\nb\n");
    const rows = noteLines([h("pre", h("code", h("span", first), second))] as unknown as Node[]);
    assert.deepEqual(
      rows.map((row) => [row.text, row.start, row.end]),
      [
        ["let a = 1;", [first, 0], [second, 5]],
        // An empty row is the line break that ends it
        ["", [second, 6], [second, 7]],
        ["b", [second, 7], [second, 8]],
      ],
    );
  });
});
