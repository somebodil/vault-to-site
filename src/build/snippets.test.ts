import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { noteClasses, snippetNames, snippetPath, snippetSheet } from "./snippets.ts";
import { EMPTY_URL } from "./styles.ts";

describe("snippetNames", () => {
  it("reads names separated by commas, with or without .css, each once", () => {
    assert.deepEqual(snippetNames("wide-tables, fixed-cols.css ,, wide-tables.CSS"), ["wide-tables", "fixed-cols"]);
    assert.deepEqual(snippetNames(""), []);
    assert.deepEqual(snippetNames(" , "), []);
  });

  it("finds a snippet where Obsidian keeps it", () => {
    assert.equal(snippetPath(".obsidian", "fixed-cols"), ".obsidian/snippets/fixed-cols.css");
  });
});

describe("snippetSheet", () => {
  it("keeps the rules as they were written, without comments and without the sheets they take in", () => {
    const { css, resources } = snippetSheet('@import url("https://fonts.example/a.css");\n/* wide */\n.fixed-cols table { table-layout: fixed; /* all */ width: 100%; }\n@media (max-width: 600px) { .fixed-cols td { width: auto } }');
    assert.doesNotMatch(css, /@import|wide|all/);
    assert.match(css, /\.fixed-cols table\{ table-layout: fixed;\s+width: 100%; \}/);
    assert.match(css, /@media \(max-width: 600px\)\{\n\.fixed-cols td\{ width: auto \}\n\}/);
    assert.deepEqual(resources, []);
  });

  it("takes out an address that leads out of the site, and keeps what is written into the snippet", () => {
    const { css } = snippetSheet('.a { background: url("https://example.com/x.png") } .b { background: url(app://abc/Users/me/x.png) } .c { background: url(data:image/png;base64,iVBORw0KGgo=) } .d { filter: url(#blur) }');
    assert.equal(css.split(EMPTY_URL).length - 1, 2);
    assert.doesNotMatch(css, /example\.com|Users/);
    assert.match(css, /url\(data:image\/png;base64,iVBORw0KGgo=\)/);
    assert.match(css, /url\(#blur\)/);
  });

  it("makes a file of a large font, once for every rule that uses it", () => {
    const font = "data:font/woff2;base64," + Buffer.from(Array.from({ length: 30_000 }, (_, i) => (i * 31) & 0xff)).toString("base64");
    const { css, resources } = snippetSheet(`@font-face { font-family: A; src: url("${font}") } @font-face { font-family: B; src: url('${font}') }`);
    assert.equal(resources.length, 1);
    assert.match(resources[0]?.name ?? "", /^res\/[0-9a-z]+\.woff2$/);
    assert.equal(css.split(`url("${resources[0]?.name ?? ""}")`).length - 1, 2);
  });

  it("keeps a large font in the sheet of a locked site, which is locked with it", () => {
    const font = "data:font/woff2;base64," + Buffer.from(Array.from({ length: 30_000 }, (_, i) => (i * 31) & 0xff)).toString("base64");
    const { css, resources } = snippetSheet(`@font-face { font-family: A; src: url("${font}") }`, false);
    assert.deepEqual(resources, []);
    assert.ok(css.includes(font));
  });
});

describe("noteClasses", () => {
  it("reads a list, or one name, and makes several of a name with spaces or commas", () => {
    assert.deepEqual(noteClasses(["fixed-cols", "wide"]), ["fixed-cols", "wide"]);
    assert.deepEqual(noteClasses("fixed-cols"), ["fixed-cols"]);
    assert.deepEqual(noteClasses("a b, c"), ["a", "b", "c"]);
    assert.deepEqual(noteClasses(["a", "a", 2, null, { x: 1 }, ""]), ["a", "2"]);
    assert.deepEqual(noteClasses(undefined), []);
  });
});
