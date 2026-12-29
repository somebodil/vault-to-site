/**
 * The tests in a real Obsidian: `npm run build`, then `npm run e2e`. They run
 * it with owpr (ow-plugin-runner), which fetches the Obsidian that
 * `OBSIDIAN_VERSION` names, the latest without it, and keeps it in `.owpr`
 * in the home folder. See COMPATIBILITY.md for why and how often.
 *
 * One run of Obsidian, in a vault made for it, does all of it:
 *
 * 1. It draws each text of `cases.json` as Obsidian draws a note (probe.ts),
 *    and the site built of the same texts must have the same blocks of code,
 *    with the same code, and as many formulas on lines of their own. Where
 *    they differ, the build finds a block where this Obsidian does not
 *    (source.ts), and a note of the site would not be laid out as Obsidian
 *    lays it out.
 * 2. The site is built of a vault that has every part the build draws
 *    itself, and two blocks that a plugin draws, one on a canvas and one
 *    that never comes. Each part must be in the site as the build draws it:
 *    what Obsidian does not promise (COMPATIBILITY.md) is still there.
 * 3. A locked site is built of one note, with settings that are written
 *    right before and have no salt: the build makes one and saves it.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import esbuild from "esbuild";
import { lockKeys, masterKey, unlockText } from "../src/lock.ts";
import { type FileEntry, LOCKED_INDEX, type LockedSite, type NotePage, type SiteIndex } from "../src/site-format.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWPR = join(ROOT, "node_modules", "ow-plugin-runner", "bin", "owpr.js");
const VERSION = process.env.OBSIDIAN_VERSION ?? "latest";

/** The notes of the vault of the run, by path, besides those of the cases */
const NOTES: Record<string, string> = {
  "Code.md": [
    "# Code",
    "",
    "```js",
    "const answer = 42;",
    "```",
    "",
    "```v2s-probe-canvas",
    "a chart",
    "```",
    "",
    "```v2s-probe-nothing",
    "what nothing draws",
    "```",
    "",
  ].join("\n"),
  "Diagram.md": ["# Diagram", "", "```mermaid", "flowchart LR", "  A --> B", "```", ""].join("\n"),
  "Formulas.md": ["# Formulas", "", "In a line, $e^{i\\pi} + 1 = 0$, and on lines of its own:", "", "$$", "\\int_0^1 x^2 \\, dx = \\frac{1}{3}", "$$", ""].join("\n"),
  "Callouts.md": ["# Callouts", "", "> [!note] A note", "> What it says.", "", "> [!tip]- Folded", "> What is folded.", ""].join("\n"),
  "Lists.md": ["# Lists", "", "- [x] Done", "- [ ] Open", "- With code:", "  ```py", '  print("in a list")', "  ```", "", "> A quote with code:", "> ```", "> in a quote", "> ```", ""].join("\n"),
  "Links.md": [
    "---",
    "pdf: true",
    "position: first",
    "---",
    "# Links",
    "",
    "To [[Code]], to [[Formulas#Formulas|the formulas]], and #probe. A footnote[^1], and one in a line.^[In a line.]",
    "",
    "![[Callouts]]",
    "",
    "![[picture.svg]]",
    "",
    '<img src="picture.svg" alt="in HTML">',
    "",
    "[^1]: The footnote, with what a search finds:",
    "",
    "    ```query",
    "    answer",
    "    ```",
    "",
  ].join("\n"),
};

/** The settings of the locked site */
const LOCKED = { ticks: { on: ["Code.md"], off: [] }, format: "folder", folder: "_locked", password: "a password of the tests", pdf: "" };

/** A CSS snippet of the vault, where Obsidian keeps snippets: the build asks Obsidian where that is, which Obsidian does not promise */
const SNIPPET = ".v2s-probe-snippet { color: rebeccapurple; }\n";

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><rect width="20" height="20" fill="#3060c0"/></svg>\n';

/** What owpr gives back with `--json` */
interface RunResult {
  ok: boolean;
  obsidian: string;
  calls: { plugin: string; fn: string; ok: boolean; result?: unknown; error?: string }[];
}

/** Runs owpr: what it gives back, or why it gave nothing back */
function owpr(args: string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [OWPR, ...args], { maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
      try {
        resolve(JSON.parse(stdout) as RunResult);
      } catch {
        reject(new Error(`owpr gave back nothing to read (${error?.message ?? "no error"}): ${stderr}`));
      }
    });
  });
}

/** Text of HTML or XML, with its characters written as such */
function unescape(markup: string): string {
  const named: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " };
  return markup
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) =>
      name.startsWith("#x") || name.startsWith("#X") ? String.fromCodePoint(parseInt(name.slice(2), 16)) : name.startsWith("#") ? String.fromCodePoint(Number(name.slice(1))) : (named[name] ?? whole),
    );
}

/** The blocks of code of a note, each its code, and how many formulas on lines of their own it has */
function blocksOf(markup: string): { codes: string[]; formulas: number } {
  const codes = Array.from(markup.matchAll(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>/g), (found) => unescape(found[1] ?? ""));
  return { codes, formulas: (markup.match(/class="math math-block/g) ?? []).length };
}

describe(`vault-to-site in Obsidian ${VERSION}`, () => {
  let work = "";
  let result: RunResult;
  let index: SiteIndex;
  let cases: string[];
  let differs: Record<string, string>;
  /** The CSS snippets of the site, as it has them in `app/snippets.css` */
  let snippets = "";
  /** The list of the locked site, as it has it in `data/index.js` */
  let lockedIndex = "";
  /** The files of `app` that make a PDF: of the site, and of the locked one */
  let pdfFiles: string[] = [];
  let lockedPdfFiles: string[] = [];
  const pageOf = new Map<string, NotePage>();

  before(async () => {
    assert.ok(existsSync(join(ROOT, "main.js")), "main.js is built first: npm run build");
    ({ cases, differs = {} } = JSON.parse(await readFile(join(ROOT, "test", "cases.json"), "utf8")) as { cases: string[]; differs?: Record<string, string> });
    work = await mkdtemp(join(tmpdir(), "v2s-e2e-"));
    const vault = join(work, "vault");
    await mkdir(join(vault, "Cases"), { recursive: true });
    for (const [path, text] of Object.entries(NOTES)) {
      await writeFile(join(vault, path), text);
    }
    await writeFile(join(vault, "picture.svg"), PICTURE);
    // Two snippets, and files of the folder that Appearance does not list as snippets
    await mkdir(join(vault, ".obsidian", "snippets", "sub"), { recursive: true });
    await writeFile(join(vault, ".obsidian", "snippets", "v2s-probe.css"), SNIPPET);
    await writeFile(join(vault, ".obsidian", "snippets", "a-first.css"), ".v2s-first { color: teal; }\n");
    for (const other of [".hidden.css", "notes.txt", "sub/inner.css"]) {
      await writeFile(join(vault, ".obsidian", "snippets", other), ".v2s-not-a-snippet { color: red; }\n");
    }
    for (const [at, text] of cases.entries()) {
      await writeFile(join(vault, "Cases", `Case ${String(at).padStart(2, "0")}.md`), text);
    }
    const probe = join(work, "probe");
    await esbuild.build({ entryPoints: [join(ROOT, "test", "probe.ts")], bundle: true, format: "cjs", platform: "browser", external: ["obsidian"], outfile: join(probe, "main.js"), logLevel: "silent" });
    await writeFile(
      join(probe, "manifest.json"),
      JSON.stringify({ id: "v2s-probe", name: "v2s probe", version: "1.0.0", minAppVersion: "1.12.3", description: "For the tests of vault-to-site.", author: "vault-to-site", isDesktopOnly: false }),
    );
    const settings = join(work, "settings.json");
    await writeFile(settings, JSON.stringify({ ticks: { on: [""] }, format: "folder", folder: "_site", snippets: "*", pdf: "^Code\\.md$", pdfProperties: "pdf: true" }));
    const args = join(work, "args.json");
    await writeFile(args, JSON.stringify({ cases, locked: LOCKED }));
    // The probe first, so that its blocks are there when the site is built
    result = await owpr([
      ...["--vault", vault, "--trust", "--json", "--obsidian-version", VERSION, "--args-file", args, "--settings", `vault-to-site=${settings}`],
      ...["--run", probe, "v2sProbe.draw", "--run", ROOT, "vaultToSite.buildSaved", "--run", probe, "v2sProbe.canvasPicture", "--run", probe, "v2sProbe.buildRightAfterWriting"],
    ]);
    if (existsSync(join(vault, "_locked", "data", "index.js"))) {
      lockedIndex = await readFile(join(vault, "_locked", "data", "index.js"), "utf8");
    }
    const pdfFilesOf = async (place: string): Promise<string[]> => (existsSync(join(place, "app")) ? (await readdir(join(place, "app"))).filter((name) => name.startsWith("pdf")).sort() : ["no site"]);
    const site = join(vault, "_site");
    pdfFiles = await pdfFilesOf(site);
    lockedPdfFiles = await pdfFilesOf(join(vault, "_locked"));
    if (existsSync(join(site, "app", "snippets.css"))) {
      snippets = await readFile(join(site, "app", "snippets.css"), "utf8");
    }
    if (existsSync(join(site, "data", "index.js"))) {
      const script = await readFile(join(site, "data", "index.js"), "utf8");
      index = JSON.parse(script.slice(script.indexOf("{"), script.lastIndexOf("}") + 1)) as SiteIndex;
      for (const [id, note] of Object.entries(index.notes)) {
        const page = await readFile(join(site, "data", "n", `${id}.html`), "utf8");
        const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "null";
        pageOf.set(note.p, JSON.parse(json) as NotePage);
      }
    }
  });

  after(async () => {
    if (work !== "") {
      await rm(work, { recursive: true, force: true });
    }
  });

  /** The note at the path, as the site has it */
  const html = (path: string): string => {
    const page = pageOf.get(path);
    assert.ok(page !== undefined, `${path} is in the site`);
    return page.html;
  };

  /** The address of a note of the site, by its path */
  const addressOf = (path: string): string => `#/${Object.entries(index.notes).find(([, note]) => note.p === path)?.[0] ?? "none"}`;

  it("builds the site, and says which note had a part that did not come", () => {
    assert.equal(result.ok, true, JSON.stringify(result.calls, null, 2).slice(0, 4000));
    const said = String(result.calls[1]?.result);
    // The block that nothing draws, and no other part
    assert.match(said, /had a part that did not arrive in time.*: Code\.md$/m, said);
    assert.equal(pageOf.size, Object.keys(NOTES).length + cases.length);
  });

  it("takes for * every snippet of the folder where Obsidian says it keeps them, in the order of their names", () => {
    const said = String(result.calls[1]?.result);
    assert.doesNotMatch(said, /went without/, said);
    assert.ok(snippets.includes("/* a-first */"), snippets);
    assert.ok(snippets.indexOf("/* a-first */") < snippets.indexOf("/* v2s-probe */"), snippets);
    assert.match(snippets, /\.v2s-probe-snippet\s*\{\s*color:\s*rebeccapurple;?\s*\}/);
    assert.doesNotMatch(snippets, /v2s-not-a-snippet/, "a file that Appearance does not list as a snippet");
  });

  it("finds the blocks of code and the formulas where Obsidian finds them", () => {
    const drawn = result.calls[0]?.result as string[];
    const wrong: string[] = [];
    for (const [at, text] of cases.entries()) {
      if (differs[String(at)] !== undefined) {
        continue;
      }
      const want = blocksOf(drawn[at] ?? "");
      const got = blocksOf(html(`Cases/Case ${String(at).padStart(2, "0")}.md`));
      if (JSON.stringify(want) !== JSON.stringify(got)) {
        wrong.push(`${String(at)} ${JSON.stringify(text)}\n    Obsidian: ${JSON.stringify(want)}\n    site:     ${JSON.stringify(got)}`);
      }
    }
    assert.deepEqual(wrong, [], `${String(wrong.length)} of ${String(cases.length)} cases differ:\n${wrong.join("\n")}`);
  });

  it("colors code, with the Prism Obsidian lends", () => {
    const code = html("Code.md");
    assert.match(code, /<pre[^>]* class="language-js"><code class="language-js"><span class="token keyword">const<\/span>/);
    assert.match(code, /class="copy-code-button"/);
  });

  it("draws a block of a plugin on a canvas as its picture", () => {
    const code = html("Code.md");
    assert.doesNotMatch(code, /<canvas/);
    const picture = String(result.calls[2]?.result);
    assert.match(picture, /^data:image\/png;base64,/);
    assert.ok(code.includes(`<img src="${picture}"`), "the canvas as it ended, as a picture");
  });

  it("shows the code of a block of which nothing came", () => {
    assert.match(html("Code.md"), /<pre[^>]* class="language-v2s-probe-nothing"><code class="language-v2s-probe-nothing">what nothing draws\n<\/code>/);
  });

  it("has the diagram as Obsidian drew it", () => {
    assert.match(html("Diagram.md"), /<div[^>]* class="mermaid"><svg/);
  });

  it("draws the formulas", () => {
    const formulas = html("Formulas.md");
    assert.match(formulas, /class="math math-inline"[\s\S]*?<svg/);
    assert.match(formulas, /class="math math-block"[\s\S]*?<svg/);
  });

  it("draws the callouts, with their icons", () => {
    const callouts = html("Callouts.md");
    assert.match(callouts, /<div[^>]* class="callout[^"]*" data-callout="note"/);
    assert.match(callouts, /<div[^>]* class="callout[^"]*" data-callout="tip" data-callout-fold="-"/);
    assert.equal((callouts.match(/<div class="callout-icon"><svg/g) ?? []).length, 2);
  });

  it("draws tasks, and code in a list and in a quote", () => {
    const lists = html("Lists.md");
    assert.match(lists, /<li[^>]* class="task-list-item is-checked"/);
    assert.match(lists, /<li[^>]* data-task="x"/);
    assert.match(lists, /<li[^>]*>(?:(?!<\/li>)[\s\S])*<pre class="language-py">/);
    assert.match(lists, /<blockquote[^>]*>(?:(?!<\/blockquote>)[\s\S])*<pre><code>in a quote/);
  });

  it("leads links, tags, footnotes, embeds and pictures to their places in the site", () => {
    const links = html("Links.md");
    assert.ok(links.includes(`href="${addressOf("Code.md")}"`), "the link to a note");
    assert.ok(links.includes(`href="${addressOf("Formulas.md")}/Formulas"`), "the link to a heading");
    assert.match(links, /<a class="tag"[^>]*data-v2s-tag="#probe"/);
    assert.equal((links.match(/<sup class="footnote-ref"/g) ?? []).length, 2);
    assert.match(links, /<span class="internal-embed markdown-embed[^"]*"[^>]*>[\s\S]*data-callout="note"/);
    const picture = Object.values(index.files).find((file: FileEntry) => file.p === "picture.svg");
    assert.ok(picture !== undefined, "the picture is in the site");
    assert.equal((links.match(new RegExp(`<img[^>]* src="${picture.a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "g")) ?? []).length, 2, "the embed and the picture of HTML");
  });

  it("shows a property of any name, and empties a block of Obsidian's own in a footnote as well", () => {
    assert.deepEqual(pageOf.get("Links.md")?.props.map(([key, value]) => [key, value]), [
      ["pdf", true],
      ["position", "first"],
    ]);
    assert.match(html("Links.md"), /<div[^>]* class="block-language-query v2s-left-out"[^>]*><\/div>/);
  });

  it("gives as PDFs the notes that a path or a property names, and has what makes them only where there is one", () => {
    assert.equal(index.pdf, true);
    assert.deepEqual(Object.values(index.notes).filter((note) => note.x !== true).map((note) => note.p).sort(), ["Code.md", "Links.md"]);
    assert.deepEqual(pdfFiles, ["pdf-file.html", "pdf-font.js", "pdf.html", "pdf.js"]);
    assert.deepEqual(lockedPdfFiles, []);
  });

  it("locks a site, and saves the salt it made next to the settings the file had", async () => {
    const saved = result.calls[3]?.result as typeof LOCKED & { salt: string };
    assert.deepEqual({ ticks: saved.ticks, format: saved.format, folder: saved.folder, password: saved.password, pdf: saved.pdf }, LOCKED);
    const site = JSON.parse(lockedIndex.slice(lockedIndex.indexOf("{"), lockedIndex.lastIndexOf("}") + 1)) as LockedSite;
    assert.equal(site.salt, saved.salt);
    const keys = await lockKeys(await masterKey(LOCKED.password, site.salt, site.rounds));
    const opened = JSON.parse(await unlockText(keys, LOCKED_INDEX, site.index)) as SiteIndex;
    assert.deepEqual(Object.values(opened.notes).map((note) => note.p), ["Code.md"]);
  });

  it("leaves nothing of its own work in a note", () => {
    for (const [path, page] of pageOf) {
      assert.ok(!page.html.includes("\uE000"), `${path} has a token left`);
      assert.ok(!page.html.includes("v2s.invalid"), `${path} has an address of the build left`);
      assert.ok(!page.html.includes("v2s-empty"), `${path} could not be drawn`);
    }
  });
});
