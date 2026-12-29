import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addressOf, definitionAddress, escapeMarkdown, findBlocks, findCallouts, findMath, LINK_BASE, type NoteMeta, type Piece, prepareSource, type Span, tokenOf } from "./source.ts";

/** A note, and what Obsidian 1.15.1 said of it (the offsets of `getFileCache`) */
const NOTE = `---
tags: [a]
---
# Title

Text with [[Other|alias]] and [md link](Other.md) and #tag and [^1] and ^[inline note] and [ref link][r].
Math $x^2$ inline and ==mark== and %%comment%%.

> [!note]+ Callout [[Other]]
> Body line
> > [!tip] Inner
> > inner body

- [ ] task one
- [x] task two
    - child

![[Other#Part]]
![[pic.png|300]]

\`\`\`js
const a = 1;
\`\`\`

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

$$
E = mc^2
$$

[^1]: The note.

[r]: https://example.com
`;

const META: NoteMeta = {
  frontmatter: { from: 0, to: 17 },
  sections: [
    { type: "yaml", from: 0, to: 17 },
    { type: "heading", from: 18, to: 25 },
    { type: "paragraph", from: 27, to: 180 },
    { type: "callout", from: 182, to: 254 },
    { type: "list", from: 256, to: 297 },
    { type: "paragraph", from: 299, to: 331 },
    { type: "code", from: 333, to: 355 },
    { type: "code", from: 357, to: 394 },
    { type: "math", from: 396, to: 410 },
    { type: "footnoteDefinition", from: 412, to: 427 },
    { type: "definition", from: 429, to: 453 },
  ],
  links: [
    { link: "Other", original: "[[Other|alias]]", displayText: "alias", from: 37, to: 52 },
    { link: "Other.md", original: "[md link](Other.md)", displayText: "md link", from: 57, to: 76 },
    { link: "Other", original: "[[Other]]", displayText: "Other", from: 201, to: 210 },
  ],
  embeds: [
    { link: "Other#Part", original: "![[Other#Part]]", displayText: "Other > Part", from: 299, to: 314 },
    { link: "pic.png", original: "![[pic.png|300]]", displayText: "300", from: 315, to: 331 },
  ],
  tags: [{ from: 81, to: 85 }],
  footnotes: [
    { id: "[inline1", from: 101, to: 112 },
    { id: "1", from: 412, to: 427 },
  ],
  footnoteRefs: [{ id: "1", from: 90, to: 94 }],
  referenceLinks: [{ link: "https://example.com", from: 429, to: 453 }],
};

/** A note that Obsidian says nothing of */
const EMPTY: NoteMeta = { frontmatter: null, sections: [], links: [], embeds: [], tags: [], footnotes: [], footnoteRefs: [], referenceLinks: [] };

/** The pieces of a note by their kind, in their order */
const kinds = (pieces: Piece[]): string[] => pieces.map((piece) => piece.kind);

describe("prepareSource", () => {
  const prepared = prepareSource(NOTE, META);
  const { markdown, pieces } = prepared;
  const at = (kind: Piece["kind"]): number => pieces.findIndex((piece) => piece.kind === kind);

  it("checks that the offsets are those of the note: of an inline footnote, only its words", () => {
    assert.equal(NOTE.slice(37, 52), "[[Other|alias]]");
    assert.equal(NOTE.slice(101, 112), "inline note");
    assert.equal(NOTE.slice(412, 427), "[^1]: The note.");
  });

  it("takes an inline footnote that is given with its signs as well", () => {
    const whole = prepareSource(NOTE, { ...META, footnotes: [{ id: "[inline1", from: 99, to: 113 }, ...META.footnotes.slice(1)] });
    assert.deepEqual(whole.notes, prepared.notes);
    assert.equal(whole.markdown, markdown);
  });

  it("leaves the properties out, and has a piece for each thing in the order of the note", () => {
    assert.ok(markdown.startsWith("# Title\n"));
    assert.deepEqual(kinds(pieces), ["link", "link", "tag", "footnote", "footnote", "math", "callout", "link", "callout", "embed", "embed", "code", "code", "math", "link"]);
  });

  it("makes a wikilink a link of Markdown with the words Obsidian shows, and keeps the words of a link of Markdown", () => {
    assert.ok(markdown.includes(`Text with [alias](${LINK_BASE}0) and [md link](${LINK_BASE}1) and ${tokenOf(2)}`));
    assert.deepEqual(pieces[0], { kind: "link", link: "Other", written: "[[Other|alias]]" });
    assert.deepEqual(pieces[1], { kind: "link", link: "Other.md", written: "Other.md" });
  });

  it("numbers the footnotes as they are first referred to, an inline one as well, and leaves out what defines them", () => {
    assert.deepEqual(pieces[3], { kind: "footnote", number: 1, original: "[^1]" });
    assert.deepEqual(pieces[4], { kind: "footnote", number: 2, original: "^[inline note]" });
    assert.deepEqual(prepared.notes, [
      { number: 1, markdown: "The note." },
      { number: 2, markdown: "inline note" },
    ]);
    assert.doesNotMatch(markdown, /The note\./);
  });

  it("gives a reference link the address of the build, where it is defined", () => {
    assert.ok(markdown.includes(`[r]: ${LINK_BASE}14`));
    assert.deepEqual(pieces[14], { kind: "link", link: "https://example.com", written: "https://example.com" });
    assert.ok(markdown.includes("[ref link][r]"));
  });

  it("finds a formula in a line and one that stands as a block", () => {
    assert.deepEqual(pieces[at("math")], { kind: "math", tex: "x^2", display: false, isBlock: false });
    assert.deepEqual(pieces[13], { kind: "math", tex: "E = mc^2", display: true, isBlock: true });
    assert.ok(markdown.includes(`Math ${tokenOf(5)} inline`));
  });

  it("makes the first line of a callout its title, as a paragraph of its own, in a callout too", () => {
    assert.deepEqual(pieces[6], { kind: "callout", type: "note", fold: "+", metadata: "" });
    assert.deepEqual(pieces[8], { kind: "callout", type: "tip", fold: "", metadata: "" });
    assert.ok(markdown.includes(`> ${tokenOf(6)} Callout [Other](${LINK_BASE}7)\n>\n> Body line\n> > ${tokenOf(8)} Inner\n> >\n> > inner body`));
  });

  it("keeps a block of code, and a formula of its own lines, a fence of as many lines, without a language, with its token as its first line", () => {
    assert.deepEqual(pieces[11], { kind: "code", lang: "js", code: "const a = 1;" });
    assert.deepEqual(pieces[12], { kind: "code", lang: "mermaid", code: "flowchart LR\n  A --> B" });
    assert.ok(markdown.includes(`\n\n\`\`\`\n${tokenOf(11)}\n.\n\`\`\`\n\n\`\`\`\n${tokenOf(12)}\n.\n.\n\`\`\`\n\n\`\`\`\n${tokenOf(13)}\n.\n\`\`\`\n`));
  });

  it("finds no formula in a block of HTML, and one in a heading and a table only in its line and its cell", () => {
    const text = "<div>\n$$x$$\n</div>\n\n# h $y\nz$\n\n| $a|b$ | $c\\|d$ |\n|---|---|\n";
    const heading = text.indexOf("# h");
    const table = text.indexOf("| $a");
    const meta: NoteMeta = { ...EMPTY, sections: [{ type: "html", from: 0, to: 17 }, { type: "heading", from: heading, to: heading + 6 }, { type: "paragraph", from: heading + 7, to: heading + 9 }, { type: "table", from: table, to: text.length - 1 }] };
    assert.deepEqual(prepareSource(text, meta).pieces, [{ kind: "math", tex: "c\\|d", display: false, isBlock: false }]);
  });

  it("takes a block of code that is indented as code without a language, a fence in it as a line of its code", () => {
    const text = "Text\n\n    ```js\n    x\n\n    ```\nafter\n\n```py\ny\n```\n";
    const at = text.indexOf("```py");
    const meta: NoteMeta = { ...EMPTY, sections: [{ type: "code", from: 6, to: text.indexOf("\nafter") }, { type: "code", from: at, to: text.length - 1 }] };
    const { pieces, markdown } = prepareSource(text, meta);
    assert.deepEqual(pieces, [
      { kind: "code", lang: "", code: "```js\nx\n\n```" },
      { kind: "code", lang: "py", code: "y" },
    ]);
    assert.equal(markdown, `Text\n\n    ${tokenOf(0)}\n    .\n\n    .\nafter\n\n\`\`\`\n${tokenOf(1)}\n.\n\`\`\`\n`);
  });

  it("draws only the part of a note it is given, as for an embed of a heading", () => {
    const part = prepareSource(NOTE, META, { from: 182, to: 254 });
    assert.deepEqual(kinds(part.pieces), ["callout", "link", "callout"]);
    assert.ok(part.markdown.startsWith(`> ${tokenOf(0)} Callout`));
  });

  it("takes nothing out of a block of code or a formula of its own lines, and draws what is in the text of a footnote", () => {
    const text = "Intro [^a] and $x$.\n\n[^a]: Says [[B]] and $y$ with #t.\n\n- item\n  ```js\n  #u [[C]] [^a]\n  ```\n> $$\n> [[D]]\n> $$\n\nAfter [[E]].\n";
    const span = (words: string, from = 0): Span => ({ from: text.indexOf(words, from), to: text.indexOf(words, from) + words.length });
    const link = (name: string, from = 0) => ({ ...span(`[[${name}]]`, from), link: name, original: `[[${name}]]`, displayText: name });
    const fence = text.indexOf("```js");
    const meta: NoteMeta = {
      ...EMPTY,
      links: [link("B"), link("C"), link("D"), link("E")],
      tags: [span("#t"), span("#u")],
      footnotes: [{ ...span("[^a]: Says [[B]] and $y$ with #t."), id: "a" }],
      footnoteRefs: [
        { ...span("[^a]"), id: "a" },
        { ...span("[^a]", fence), id: "a" },
      ],
    };
    const { pieces, notes } = prepareSource(text, meta);
    assert.deepEqual(pieces, [
      { kind: "footnote", number: 1, original: "[^a]" },
      { kind: "math", tex: "x", display: false, isBlock: false },
      { kind: "link", link: "B", written: "[[B]]" },
      { kind: "math", tex: "y", display: false, isBlock: false },
      { kind: "tag", tag: "#t" },
      { kind: "code", lang: "js", code: "#u [[C]] [^a]" },
      { kind: "math", tex: "[[D]]", display: true, isBlock: true },
      { kind: "link", link: "E", written: "[[E]]" },
    ]);
    assert.deepEqual(notes, [{ number: 1, markdown: `Says [B](${LINK_BASE}2) and ${tokenOf(3)} with ${tokenOf(4)}.` }]);
  });

  it("takes out a block of code in the text of a footnote, on its first line too", () => {
    const first = "[^a]: Says\n\n    ```query\n    secret\n    ```\n    after\n    - item\n      ```js\n      x\n      ```";
    const second = "[^b]: ```base\n    y\n    ```";
    const text = `Intro [^a] and [^b].\n\n${first}\n${second}\n\nEnd\n\n    \`\`\`\n`;
    const span = (words: string): Span => ({ from: text.indexOf(words), to: text.indexOf(words) + words.length });
    const { pieces, notes } = prepareSource(text, {
      ...EMPTY,
      footnotes: [
        { ...span(first), id: "a" },
        { ...span(second), id: "b" },
      ],
      footnoteRefs: [
        { ...span("[^a]"), id: "a" },
        { ...span("[^b]"), id: "b" },
      ],
    });
    assert.deepEqual(pieces.slice(2), [
      { kind: "code", lang: "query", code: "secret" },
      { kind: "code", lang: "js", code: "x" },
      { kind: "code", lang: "base", code: "y" },
    ]);
    assert.deepEqual(
      notes.map((note) => note.markdown),
      [`Says\n\n\`\`\`\n${tokenOf(2)}\n.\n\`\`\`\nafter\n- item\n  \`\`\`\n  ${tokenOf(3)}\n  .\n  \`\`\``, `\`\`\`\n${tokenOf(4)}\n.\n\`\`\``],
    );
  });

  it("leaves what looks like a callout in a block of HTML as it is", () => {
    const text = "<div>\n> [!note] x\n</div>\n\n> [!tip] y\n";
    const { pieces } = prepareSource(text, { ...EMPTY, sections: [{ type: "html", from: 0, to: text.indexOf("\n\n") }] });
    assert.deepEqual(pieces, [{ kind: "callout", type: "tip", fold: "", metadata: "" }]);
  });
});

describe("findBlocks", () => {
  it("finds a fence in a quote and in a list, without the quote marks and the indent of its lines", () => {
    const text = "> ```js\n> x\n>   y\n> ```\n\n- item\n  ~~~py\n  z\n  ~~~\n";
    const fences = findBlocks(text, { from: 0, to: text.length });
    assert.deepEqual(
      fences.map((fence) => [fence.lang, fence.content, text.slice(fence.from, fence.to)]),
      [
        ["js", "x\n  y", "```js\n> x\n>   y\n> ```"],
        ["py", "z", "~~~py\n  z\n  ~~~"],
      ],
    );
  });

  it("ends a fence that is not closed where its quote ends, and goes on with it over a line out of the quote that goes on with a paragraph", () => {
    const text = "> ```\n> a\nafter\n\n> ```\n> b\n# h";
    assert.deepEqual(
      findBlocks(text, { from: 0, to: text.length }).map((fence) => [fence.content, text.slice(fence.from, fence.to)]),
      [
        ["a\nafter", "```\n> a\nafter"],
        ["b", "```\n> b"],
      ],
    );
  });

  it("finds a fence on the line of the mark of an item, and ends one that is not closed where its item ends", () => {
    const text = "- ```js\n  x\n  ```\n- a\n  ```\n  y\n\nnext";
    const fences = findBlocks(text, { from: 0, to: text.length });
    assert.deepEqual(
      fences.map((fence) => [fence.lang, fence.content, text.slice(fence.from, fence.to)]),
      [
        ["js", "x", "```js\n  x\n  ```"],
        ["", "y", "```\n  y"],
      ],
    );
  });

  it("keeps the lines of a fence, in a quote and in a list, with its blank lines: Obsidian lays the note out by them", () => {
    const text = "- a\n  ~~~~py\n  x\n\n    y\n  ~~~~\n- ```\n  z\n\n> ```\n> w\n>\n> ```\nnext";
    assert.equal(prepareSource(text, EMPTY).markdown, `- a\n  ~~~~\n  ${tokenOf(0)}\n  .\n\n  .\n  ~~~~\n- \`\`\`\n  ${tokenOf(1)}\n  .\n\n> \`\`\`\n> ${tokenOf(2)}\n> .\n>\n> \`\`\`\nnext`);
  });

  it("makes a formula of its own lines a fence of as many lines, which breaks off a paragraph", () => {
    const text = "para\n$$\na\n\nb\n$$\nmore\n- x\n  $$a\n  b$$\n> $$\n> c";
    assert.equal(prepareSource(text, EMPTY).markdown, `para\n\`\`\`\n${tokenOf(0)}\n.\n\n.\n\`\`\`\nmore\n- x\n  \`\`\`\n  ${tokenOf(1)}\n  \`\`\`\n> \`\`\`\n> ${tokenOf(2)}\n> .`);
  });

  it("keeps a block in its item, also a formula that goes on with the text of its item, and ends on a line out of it", () => {
    const text = "- a\n$$\nx\n$$\nafter\n- b\n  - c\n  $$\n  y\n  $$";
    assert.equal(prepareSource(text, EMPTY).markdown, `- a\n  \`\`\`\n  ${tokenOf(0)}\n.\n  \`\`\`\nafter\n- b\n  - c\n    \`\`\`\n    ${tokenOf(1)}\n  .\n    \`\`\``);
  });

  it("finds where a fence starts and ends, and what is in it, as Obsidian draws it", () => {
    // The code of each fence of a text, as Obsidian 1.15.1 and 1.12.7 drew it
    const cases: [string, string[]][] = [
      // It ends with a fence indented 0-3 spaces past what is in its item, a tab as 4
      ["```\na\n    ```\nb\n```", ["a\n    ```\nb"]],
      ["```\na\n   ```\nb", ["a"]],
      ["```\na\n\t```\nb\n```", ["a\n\t```\nb"]],
      ["> ```\n> a\n>     ```\n> b\n> ```", ["a\n    ```\nb"]],
      ["1. a\n   ```\n   code\n       ```\n   ```", ["code\n    ```"]],
      ["- a\n  ```\n  code\n\t```\n- b", ["code"]],
      // It is indented 0-3 spaces as well, and its lines lose as many: one indented more is code, or goes on with the text before it
      ["para\n    ```\ncode\n```", [""]],
      ["- a\n\n      ```\n      code\n      ```", []],
      ["- a\n     ```\n     code\n     ```", ["code"]],
      ["  ```\n code\n   x\n  ```", ["code\n x"]],
      ["  ```\n\tcode\n  ```", ["\tcode"]],
      ["- a\n\t- b\n\t\t```\n\t\tcode\n\t\t```\n\t- c", ["code"]],
      // A line out of its item goes on with it, unless it breaks off a paragraph or comes after a blank line
      ["- a\n  ```\n  y\n next\nmore", ["y\nnext\nmore"]],
      ["- a\n  ```\n  y\n> q", ["y\n> q"]],
      ["- a\n  ```\n  code\n```", ["code", ""]],
      ["- a\n  ```\n  y\n# h", ["y"]],
      ["- a\n  ```\n  y\n2) b", ["y"]],
      ["- a\n  ```\n  code\n\nb", ["code"]],
      ["- a\n  ```\n  code\n\n- b", ["code\n"]],
      ["- a\n  - c\n    ```\n    y\n\n- b", ["y"]],
      ["> - a\n>   ```\n>   y\nnext", ["y\nnext"]],
      ["> ```\n> a\n>\nb", ["a\n\nb"]],
    ];
    for (const [text, expected] of cases) {
      assert.deepEqual(
        findBlocks(text, { from: 0, to: text.length }).map((block) => block.content),
        expected,
        text,
      );
    }
  });

  it("tells a fence without a line from one with an empty line: Obsidian draws the first empty", () => {
    const text = "```\n```\n\n```\n\n```\n";
    assert.deepEqual(prepareSource(text, EMPTY).pieces, [
      { kind: "code", lang: "", code: "", isEmpty: true },
      { kind: "code", lang: "", code: "" },
    ]);
  });

  it("takes what starts first: a fence in a formula is TeX, and `$$` in a fence is code", () => {
    const text = "$$\n```\ncode\n```\n$$\n\n```\n$$\n```\n";
    assert.deepEqual(
      findBlocks(text, { from: 0, to: text.length }).map((block) => [block.kind, block.content]),
      [
        ["math", "```\ncode\n```"],
        ["code", "$$"],
      ],
    );
  });
});

describe("findMath", () => {
  /**
   * The formulas of a text, as prepareSource finds them: each as `kind:tex`, `B` for one of its own lines,
   * `D` for `$$...$$` in a line and `M` for `$...$`. Each case is what Obsidian 1.15.1 drew of the text.
   */
  const formulas = (text: string, sections: (Span & { type: string })[] = []): string[] => {
    const span = { from: 0, to: text.length };
    const blocks = findBlocks(text, span);
    const inLines = findMath(text, span, blocks, sections).map((found) => `${found.display ? "D" : "M"}:${found.tex}`);
    return [...blocks.filter((block) => block.kind === "math").map((block) => `B:${block.content}`), ...inLines];
  };
  const check = (cases: [string, string[]][]): void => {
    for (const [text, expected] of cases) {
      assert.deepEqual(formulas(text), expected, text);
    }
  };

  it("finds a formula in a line as Obsidian does, and not money, escaped signs or code", () => {
    check([
      ["a $x$ b $$y$$ c", ["M:x", "D:y"]],
      ["costs $5 and $10 now", []],
      ["$5 and $10 here. Escaped \\$x$.", ["M:5 and $10 here. Escaped \\$x"]],
      ["$x $ y$", ["M:x $ y"]],
      ["$x$2 and $y$", ["M:x$2 and $y"]],
      ["$ x$ and $x$", ["M:x"]],
      ["$  $", []],
      ["$a$b$c$", ["M:a", "M:c"]],
      ["$x$$y$", ["M:x", "M:y"]],
      ["$$x$", ["M:x"]],
      ["$x$$", ["M:x"]],
      ["a$x$b", ["M:x"]],
      ["\\\\$x$", ["M:x"]],
      ["$x\\$y$", ["M:x\\$y"]],
      ["$\\$$", ["M:\\$"]],
      ["`$` and $x$", ["M:x"]],
      ["``a $b`` $c$", ["M:c"]],
      ["text $$ x $$ text", ["D: x "]],
      ["$$ $$", ["D: "]],
      ["$$a$$ b $$c$$", ["D:a", "D:c"]],
      ["$$a$$\n$$b$$", ["D:a", "D:b"]],
      ["a $$b $ c$$ d", ["D:b $ c"]],
      ["a $$x$$2", ["D:x"]],
      ["a $$x y", []],
      ["a $$x$ y", ["M:x"]],
      ["1. $$a$$", ["D:a"]],
      ["$x$ and $$y$$ and $z$", ["M:x", "D:y", "M:z"]],
    ]);
  });

  it("goes over a line break of a paragraph, and not past its end", () => {
    check([
      ["a $x\ny$ b", ["M:x\ny"]],
      ["a $x\n    y$", ["M:x\n    y"]],
      ["a $$\nb\n$$ c", ["D:\nb\n"]],
      ["a $x\n\ny$ b", []],
      ["a $$\nb\n\n$$ c", []],
      ["a $x\n- b$", []],
      ["a $x\n# b$", []],
      ["$a\n> b$", []],
    ]);
  });

  it("stays in its line in a heading, and in its cell in a table", () => {
    const table = "| $a|b$ | $c\\|d$ | $$e$$ |\n|---|---|---|\n| 1 | 2 | 3 |";
    assert.deepEqual(formulas(table, [{ type: "table", from: 0, to: table.length }]), ["M:c\\|d", "D:e"]);
    const heading = "# h $$x$$ $y\nz$";
    assert.deepEqual(formulas(heading, [{ type: "heading", from: 0, to: 12 }]), ["D:x"]);
  });

  it("finds a formula of its own lines as Obsidian does: over blank lines, to the line that ends with `$$`", () => {
    check([
      ["$$\na\n\nb\n$$", ["B:a\n\nb"]],
      ["para\n$$\na\n$$\nmore", ["B:a"]],
      ["$$a\nb$$\nc", ["B:a\nb"]],
      ["$$a\nb$$ after\n\nnext para", ["B:a\nb$$ after\n\nnext para"]],
      ["$$\na\n$$ trailing", ["B:a\n$$ trailing"]],
      ["$$a\nb $$ c $$", ["B:a\nb $$ c $$"]],
      ["$$\na\n$$ $$", ["B:a\n$$ $$"]],
      ["$$\na\n$$$", ["B:a"]],
      ["$$a\nb\\$$", ["B:a\nb\\"]],
      ["$$\na\n  $$  ", ["B:a"]],
      ["$$a\n- b\n$$", ["B:a\n- b"]],
      ["$$a\n> b\n$$", ["B:a\n> b"]],
      ["$$x\ny", ["B:x\ny"]],
      ["$$x\n", ["B:x"]],
      ["$$\n", ["B:"]],
      ["$$x", []],
      ["$$", []],
      ["$$a$$ b\nc$$", ["D:a"]],
      ["a $$\nb\n$$ c\nd", ["B:c\nd"]],
      ["$x\n$$\ny$", ["B:y$"]],
      ["a $x$\n$$\nb\n$$", ["B:b", "M:x"]],
    ]);
  });

  it("finds a formula of its own lines in a quote and in a list, to where the quote or the item ends", () => {
    check([
      ["> $$\n> a \\\\\n> b\n> $$", ["B:a \\\\\nb"]],
      ["> $$a\n> b$$", ["B:a\nb"]],
      ["> $$\n> a\n\nout $$", ["B:a"]],
      ["> $$x\n\nafter", []],
      ["- $$\n  a\n  $$", ["B:a"]],
      ["- $$\n  a\n- b $$", ["B:a"]],
      ["- x\n  $$\n  a\n\n  b\n  $$\n- y", ["B:a\n\nb"]],
      ["  $$\n  a\n  $$", ["B:a"]],
      ["  $$\n\nx", ["B:x"]],
      ["- a\n$$\nx\n$$\nafter", ["B:x"]],
      ["- a\n  $$\n  y\nnext\n  $$", ["B:y\nnext"]],
      ["- a\n  $$\nx\n# h", ["B:x"]],
    ]);
  });

  it("does not go into what is skipped", () => {
    const text = "$a [[x$y]] b$";
    assert.deepEqual(findMath(text, { from: 0, to: text.length }, [{ from: 3, to: 10 }]), []);
  });
});

describe("findCallouts", () => {
  it("finds a callout only at the start of a quote", () => {
    const text = "> [!warning|wide]- Title\n> body\n>\n> [!note] not one\n\n  > [!tip]\n";
    const found = findCallouts(text, { from: 0, to: text.length }, []);
    assert.deepEqual(
      found.map((callout) => [callout.type, callout.fold, callout.metadata, callout.prefix]),
      [
        ["warning", "-", "wide", "> "],
        ["tip", "", "", "  > "],
      ],
    );
  });
});

describe("addressOf and definitionAddress", () => {
  it("finds the address of a link of Markdown, after words with brackets in them", () => {
    const original = "[a [b] c](Folder/Note.md \"title\")";
    const span = addressOf(original);
    assert.equal(original.slice(span?.from, span?.to), 'Folder/Note.md "title"');
    assert.equal(addressOf("[[x]]"), null);
  });

  it("finds the address of the definition of a reference link", () => {
    const text = "[r]: <Folder/a b.md> 'title'";
    const span = definitionAddress(text);
    assert.equal(text.slice(span?.from, span?.to), "<Folder/a b.md>");
  });
});

describe("escapeMarkdown", () => {
  it("writes every sign as itself", () => {
    assert.equal(escapeMarkdown("a*b_c [x] $y$ ==z=="), "a\\*b\\_c \\[x\\] \\$y\\$ \\=\\=z\\=\\=");
  });
});
