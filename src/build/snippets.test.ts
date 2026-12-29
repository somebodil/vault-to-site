import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseSnippets, noteClasses, type SnippetFiles, snippetFolderOf, snippetNames, snippetSheet, snippetsWithout } from "./snippets.ts";
import { EMPTY_URL } from "./styles.ts";

/** As `normalizePath` of Obsidian makes a path: no slash at its ends, and one between its parts */
const normalize = (path: string): string => path.replace(/\/+/g, "/").replace(/^\/|\/$/g, "");

/** An app whose Obsidian says it keeps snippets in `.obsidian/snippets` */
const APP = { customCss: { getSnippetsFolder: () => ".obsidian/snippets" } };

/** A vault of these files, from its root, with the folders they are in */
function vaultOf(paths: string[]): SnippetFiles {
  const folders = new Set(paths.flatMap((path) => path.split("/").slice(0, -1).map((_, at, parts) => parts.slice(0, at + 1).join("/"))));
  return {
    stat: (path) => Promise.resolve(paths.includes(path) ? { type: "file" } : folders.has(path) ? { type: "folder" } : null),
    list: (folder) => Promise.resolve({ files: paths.filter((path) => path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes("/")) }),
  };
}

describe("chooseSnippets", () => {
  const vault = vaultOf([".obsidian/snippets/wide.css", ".obsidian/snippets/a-first.css", ".obsidian/snippets/.hidden.css", ".obsidian/snippets/notes.txt", ".obsidian/snippets/sub/inner.css"]);

  it("takes none where the setting names none", async () => {
    assert.deepEqual(await chooseSnippets(APP, vault, " , ", normalize), { names: [], paths: [], without: [] });
  });

  it("takes the names as they are written, from the folder Obsidian says, whether they are there or not", async () => {
    assert.deepEqual(await chooseSnippets(APP, vault, "wide, gone.css", normalize), {
      names: ["wide", "gone"],
      paths: [".obsidian/snippets/wide.css", ".obsidian/snippets/gone.css"],
      without: [],
    });
  });

  it("takes for * every snippet of the folder as Appearance lists them, in the order of their names", async () => {
    assert.deepEqual(await chooseSnippets(APP, vault, "*", normalize), {
      names: ["a-first", "wide"],
      paths: [".obsidian/snippets/a-first.css", ".obsidian/snippets/wide.css"],
      without: [],
    });
    assert.deepEqual((await chooseSnippets(APP, vault, "wide, *", normalize)).names, ["a-first", "wide"]);
  });

  it("takes for * none where the vault has no folder of snippets", async () => {
    assert.deepEqual(await chooseSnippets(APP, vaultOf(["Note.md"]), "*", normalize), { names: [], paths: [], without: [] });
  });

  it("goes without what is named where Obsidian does not say where its snippets are, or names find no folder", async () => {
    assert.deepEqual(await chooseSnippets({}, vault, "wide", normalize), { names: [], paths: [], without: ["wide"] });
    assert.deepEqual(await chooseSnippets({}, vault, "*", normalize), { names: [], paths: [], without: ["*"] });
    assert.deepEqual(await chooseSnippets(APP, vaultOf(["Note.md"]), "wide", normalize), { names: [], paths: [], without: ["wide"] });
  });
});

describe("snippetNames", () => {
  it("reads names separated by commas, with or without .css, each once", () => {
    assert.deepEqual(snippetNames("wide-tables, fixed-cols.css ,, wide-tables.CSS"), ["wide-tables", "fixed-cols"]);
    assert.deepEqual(snippetNames(""), []);
    assert.deepEqual(snippetNames(" , "), []);
  });
});

describe("snippetFolderOf", () => {
  it("asks Obsidian where it keeps snippets, as it says", () => {
    const customCss = {
      configDir: ".config",
      getSnippetsFolder(this: { configDir: string }): string {
        return `${this.configDir}/snippets/`;
      },
    };
    assert.equal(snippetFolderOf({ customCss }, normalize), ".config/snippets");
  });

  it("has no folder where Obsidian does not say, or says what is no path", () => {
    assert.equal(snippetFolderOf({}, normalize), null);
    assert.equal(snippetFolderOf({ customCss: null }, normalize), null);
    assert.equal(snippetFolderOf({ customCss: {} }, normalize), null);
    assert.equal(snippetFolderOf({ customCss: { getSnippetsFolder: ".obsidian/snippets" } }, normalize), null);
    assert.equal(snippetFolderOf({ customCss: { getSnippetsFolder: () => 42 } }, normalize), null);
    assert.equal(snippetFolderOf({ customCss: { getSnippetsFolder: () => "/" } }, normalize), null);
    assert.equal(
      snippetFolderOf(
        {
          customCss: {
            getSnippetsFolder: () => {
              throw new Error("changed");
            },
          },
        },
        normalize,
      ),
      null,
    );
  });
});

describe("snippetsWithout", () => {
  it("names the snippets that went without", () => {
    assert.equal(snippetsWithout(["a", "b"]), 'The CSS snippets "a", "b" went without: this Obsidian does not say where it keeps snippets, or that folder is not there.');
    assert.match(snippetsWithout(["a"]), /^The CSS snippet "a" went without/);
    assert.equal(snippetsWithout(["*"]), "The CSS snippets of the vault (*) went without: this Obsidian does not say where it keeps snippets.");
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
    const { css } = snippetSheet('.a { background: url("https://example.com/x.png") } .b { background: url(app://abc/Users/me/x.png) } .c { background: url(data:image/png;base64,iVBORw0KGgo=) } .d { filter: url(#blur) } .e { background: image-set("https://example.com/y.png" 1x) }');
    assert.equal(css.split(EMPTY_URL).length - 1, 3);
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
