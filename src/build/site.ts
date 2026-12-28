import { type App, getIcon, loadPrism, normalizePath, parseLinktext, Platform, TFile } from "obsidian";
import { signatureOf } from "../select/choose.ts";
import { canLock, fromBase64, isSalt, keyedName, lock, LOCK_ROUNDS, lockKeys, lockText, masterKey, newSalt, passwordProblem, toBase64 } from "../lock.ts";
import { placeOf, type Settings } from "../settings.ts";
import {
  dataDocument,
  ICON_NAMES,
  LOCKED_INDEX,
  LOCKED_SNIPPETS,
  LOCKED_STYLES,
  type LockedSite,
  MATH_STYLES,
  type NoteEntry,
  mediaKind,
  noteAddress,
  type NotePage,
  PDF_FILE_PAGE,
  PDF_FONT,
  PDF_PAGE,
  PDF_SCRIPT,
  PICTURE_COPIES,
  type PropertyEntry,
  type PropertyValue,
  type SearchPart,
  SNIPPET_STYLES,
  SITE_FONT,
  type SiteIndex,
} from "../site-format.ts";
import { layOutFiles, OWN_PATH } from "./files.ts";
import { mentionFinder, type Mention } from "./mentions.ts";
import { FolderOutput, isSiteArchive, MARKER, markerText, type SiteOutput, ZipOutput } from "./output.ts";
import { pdfRule, planSite } from "./plan.ts";
import { siteReadme } from "./readme.ts";
import { iconOfKind, kindOfProperty } from "./kinds.ts";
import { mathStyles } from "./math.ts";
import { type Prism, prismOf } from "./prism.ts";
import { headingOf, renderNote, resourceMap, type RenderContext } from "./render.ts";
import { chooseSnippets, noteClasses, type SnippetSheet, snippetSheet } from "./snippets.ts";
import { shownValue, shownWords, soleLink } from "./words.ts";
import { severalAtATime } from "./workers.ts";

declare const VIEWER_JS: string;
declare const VIEWER_CSS: string;
declare const LICENSES_TXT: string;
/** The font of the site (SITE_FONT), as base64 */
declare const SITE_FONT_WOFF2: string;
declare const FRAME_JS: string;
/** What makes a PDF of a note (src/pdf), without the fonts, and the font of code, as base64 in the parts its author gives it in */
declare const PDF_JS: string;
declare const PDF_MONO_WOFF2: string[];

/** Named once: each mention of what the build script puts in is the whole text of it again */
const SITE_FONT_TEXT = SITE_FONT_WOFF2;

/** Called as the build goes on: how much is done, of how much, and what is being worked on */
type Progress = (done: number, total: number, label: string) => void;

interface BuildResult {
  notes: number;
  /** The other files: those the notes use, and those at a path of their own */
  files: number;
  /** The archive or the folder, from the root of the vault */
  place: string;
  bytes: number;
  millis: number;
  /** Notes that Obsidian could not draw, or that were gone from the vault when their turn came. The site says so in their place. */
  failed: { path: string; message: string }[];
  /** Notes that were taken as they were when their time ran out, with a part of them not there yet */
  unfinished: string[];
  /** Notes that a rule is meant for and whose name shows on a page of the site */
  mentions: Mention[];
  /** CSS snippets named by their names that went without, as the folder of snippets is not in the vault (`readSnippets`) */
  snippetsWithout: string[];
  /** The salt of a locked site, and null for a site that everyone can read. No secret: the site says it. */
  salt: string | null;
}

/** Thrown when the build was stopped from outside */
export class BuildStopped extends Error {}

/** A part of the text to search in is closed when it is this long, so that no single script gets large */
const NOTES_A_PART = 100;

/** What a zip archive can hold without the 64-bit form of the format. The site has some files of its own beside the notes. */
const MOST_FILES_IN_ZIP = 65_535 - 200;

/**
 * How many notes are drawn at a time. Obsidian takes long to say that a note
 * is drawn, however short the note, and nearly all of that is waiting: of
 * the time a build takes, the processor works for a third. So many are
 * drawn at a time, until the processor is what is waited for.
 *
 * Measured with 1000 notes. On a computer: 16 at a time 11.8 s, 64 at a time
 * 6.0 s, 128 at a time 4.4 s, 256 at a time 4.1 s. On an emulated phone:
 * 13.0 s, 7.1 s and 5.7 s for 16, 64 and 128, with the same memory in use.
 * What is drawn is the same for each. A phone holds fewer at a time, for the
 * notes that are large.
 */
const AT_A_TIME = Platform.isMobile ? 64 : 128;

/**
 * How wide every note is drawn, in pixels: the width of a window on a
 * computer. What is drawn to fit the width of a note, as a diagram is, comes
 * out by this and by nothing else: not by the size of the window of Obsidian,
 * which differs from device to device and from build to build, and which a
 * build with no screen does not have.
 */
const NOTE_WIDTH = 1100;

/**
 * A build writes to one place and uses the page of Obsidian to draw: there is
 * one at a time. The mark of it is kept on the window and not in this file:
 * Obsidian reads the file again when the plugin is turned off and on, and a
 * build of before that is still stopping would not be known here. It would
 * write into the site of the build after it.
 */
const BUILDING = "vaultToSiteIsBuilding";
const marks = window as unknown as Record<string, unknown>;

/**
 * Builds the site: decides what it holds, draws every note, and writes the
 * notes, the list of them, the text to search in, the style sheets, the files
 * the notes use and the script that shows it all.
 *
 * @param settings read once, when the build starts: what is changed in them while it runs changes nothing of it
 * @param reviewed the sign (`signatureOf`) of the choice the build is to hold: the one that was looked over in the dialog, or the one a program worked out. The build is not done when the vault has changed since.
 * @param needsEveryNote true for a build that nobody looks at: when a note could not be drawn, it gives up before the site takes its place
 */
export async function buildSite(
  app: App,
  settings: Settings,
  version: string,
  reviewed: string,
  progress: Progress,
  stop: { now: boolean },
  needsEveryNote = false,
): Promise<BuildResult> {
  if (marks[BUILDING] === true) {
    throw new Error("Another build is still running or stopping. Try again in a moment.");
  }
  marks[BUILDING] = true;
  try {
    // A copy: the settings of the plugin are one object that is changed in place, when a file gets another
    // name or the saved settings are read anew. A build goes by what it started with.
    const own: Settings = { ...settings, ticks: { on: [...settings.ticks.on], off: [...settings.ticks.off] } };
    return await build(app, own, version, reviewed, progress, stop, needsEveryNote);
  } finally {
    marks[BUILDING] = false;
  }
}

async function build(
  app: App,
  settings: Settings,
  version: string,
  reviewed: string,
  progress: Progress,
  stop: { now: boolean },
  needsEveryNote: boolean,
): Promise<BuildResult> {
  const start = Date.now();
  const { choice } = planSite(app, settings);
  if (signatureOf(choice) !== reviewed) {
    // Said for both: the one who looked the list over in the dialog, and a program, whose list was worked out a moment ago
    throw new Error("The vault has changed since the list of what goes into the site was made: other notes or files would go in now. Make the list again: look it over again, or run again.");
  }
  if (settings.format === "zip" && choice.notes.length + choice.files.length > MOST_FILES_IN_ZIP) {
    throw new Error("The site has too many files for one zip archive. Build it as a folder.");
  }
  // A site with a password is locked: every note and file of it, and the list of them (lock.ts)
  let locks: { keys: Awaited<ReturnType<typeof lockKeys>>; salt: string } | null = null;
  let keyed: ((path: string) => string) | undefined;
  if (settings.password !== "") {
    const problem = passwordProblem(settings.password);
    if (problem !== null) {
      throw new Error(problem);
    }
    if (!canLock()) {
      throw new Error("This device has nothing to lock a site with. Build without a password, or on another device.");
    }
    if (settings.salt !== "" && !isSalt(settings.salt)) {
      throw new Error('The salt of the lock cannot be read: it is 16 bytes or more, written as base64. Leave "salt" empty to have a new one made.');
    }
    const salt = settings.salt !== "" ? settings.salt : newSalt();
    const keys = await lockKeys(await masterKey(settings.password, salt, LOCK_ROUNDS));
    locks = { keys, salt };
    // The names of the files are made of their paths with a key: the names of a site that is not locked can be
    // made by anyone, who would so learn whether a path they think of is in the site
    const paths = [...choice.notes, ...choice.files, ...choice.extra.map((file) => OWN_PATH + file.to)];
    const names = new Map(await Promise.all(paths.map(async (path) => [path, await keyedName(keys, path)] as const)));
    keyed = (path) => names.get(path) ?? "";
  }
  const sealed = locks;
  // Read before anything is written: a snippet that is named and not there is no look to leave out in silence
  const snippets = await readSnippets(app, settings.snippets, sealed === null);
  const layout = layOutFiles(choice.notes, choice.files, choice.extra, keyed);
  const idOf = (path: string): string => layout.ids.get(path) ?? "";

  const noteIds = new Map(choice.notes.map((path) => [path, idOf(path)]));
  const assets = layout.addresses;

  const place = placeOf(settings, normalizePath);
  // A locked site has no file at a path of its own: there, everyone could read it
  const ownFiles = sealed === null ? choice.extra : [];
  const extraPaths = ownFiles.map((file) => file.to);
  // An archive at the place may give way when a build of this plugin wrote it, which is known by what the
  // archive holds. Any other file there is somebody's, and is refused.
  const isOwnArchive = settings.format === "zip" && (await isSiteArchive(app.vault.adapter, place));
  const output: SiteOutput = settings.format === "zip" ? new ZipOutput(app.vault.adapter, place, isOwnArchive) : new FolderOutput(app.vault.adapter, place, extraPaths);
  await output.prepare();
  /** Writes a document of the data: locked, in a locked site */
  const writeData = async (path: string, data: NotePage | SearchPart): Promise<void> => {
    await output.text(path, dataDocument(sealed === null ? data : await lockText(sealed.keys, path, JSON.stringify(data))));
  };

  const total = choice.notes.length + layout.copies.length + ownFiles.length + 1;
  let done = 0;
  const check = (): void => {
    if (stop.now) {
      throw new BuildStopped("The build was stopped.");
    }
  };

  const doc = activeDocument;
  // Made here, and put on the page only right before the work that takes it away again on every way out
  const stage = createDiv({ cls: "vault-to-site-stage" });
  stage.setCssProps({ "--vault-to-site-stage-width": `${String(NOTE_WIDTH)}px` });
  const viewClass = VIEW_CLASSES;
  const prism = await lentPrism();
  const context: RenderContext = { app, noteIds, assets, resourceToPath: resourceMap(app), stage, viewClass, made: new Set(assets.values()), prism };
  const failed: BuildResult["failed"] = [];
  const unfinished: string[] = [];
  const mentions = mentionFinder(choice.guarded);
  // The words of the notes, for the search, in parts. A part is a run of notes that follow each other, and
  // it is written as soon as its notes are drawn: the words of a large vault are not all held at once, also
  // not while one slow note is waited for. The same vault gives the same parts, whatever order the notes
  // are done in, so that a site kept in a repository changes only where the notes have changed.
  const partCount = Math.ceil(choice.notes.length / NOTES_A_PART);
  const openParts = new Map<number, { texts: SearchPart; left: number }>();
  /** Takes what a note gives to the search */
  const settle = async (at: number, words: SearchPart[number]): Promise<void> => {
    const number = Math.floor(at / NOTES_A_PART);
    let part = openParts.get(number);
    if (part === undefined) {
      const size = Math.min(NOTES_A_PART, choice.notes.length - number * NOTES_A_PART);
      part = { texts: new Array<SearchPart[number]>(size), left: size };
      openParts.set(number, part);
    }
    part.texts[at - number * NOTES_A_PART] = words;
    if (--part.left === 0) {
      openParts.delete(number);
      await writeData(`data/s/${String(number)}.html`, part.texts);
    }
  };
  const entries: ([string, NoteEntry] | undefined)[] = [];
  // The notes the reader can save as a PDF: what makes it goes into the site only when there is one
  const isPdf = pdfRule(app, settings);
  const hasPdfs = choice.notes.some(isPdf);
  // A page opened from a file cannot read a picture, only show it: a site that comes as one file, and so is made
  // to be opened from one, has a copy that can be read of each picture of these notes. A locked site has only such.
  const copiesPictures = settings.format === "zip" && sealed === null;
  const pathOfAsset = new Map([...assets].map(([path, address]) => [address, path]));
  const pictures = new Set<string>();

  /** The kinds of property the notes of the site have: each has its sign beside the name of the property */
  const kinds = new Set<string>();
  const propertyOf = (key: string, value: PropertyValue, source: string): PropertyEntry => {
    const kind = kindOfProperty(key, value);
    kinds.add(kind);
    // A value that is a link to a note of the site leads there, as it does in Obsidian
    const to = (Array.isArray(value) ? value : [value]).map((item) => {
      const linked = typeof item === "string" ? soleLink(item) : null;
      const { path, subpath } = parseLinktext(linked ?? "");
      const target = linked === null ? null : path === "" ? source : app.metadataCache.getFirstLinkpathDest(path, source)?.path;
      const id = target === null || target === undefined ? undefined : noteIds.get(target);
      return id === undefined ? null : noteAddress(id, headingOf(subpath));
    });
    return to.some((address) => address !== null) ? [key, shownValue(value), kind, to] : [key, shownValue(value), kind];
  };

  const drawNote = async (at: number): Promise<void> => {
    const path = choice.notes[at];
    // Null for a note that got another name or was deleted since the list was made. It is not passed over
    // in silence: it is a note that could not be drawn, and has the page that says so.
    const found = app.vault.getAbstractFileByPath(path);
    const file = found instanceof TFile ? found : null;
    progress(done, total, path);
    const id = idOf(path);
    const cache = file === null ? null : app.metadataCache.getFileCache(file);
    // A property or a heading reaches the site as it was written, not as Obsidian draws it: its links are shown as their words
    const page: NotePage = {
      html: "",
      props: Object.entries(cache?.frontmatter ?? {})
        .filter(([key]) => key !== "position")
        .map(([key, value]) => propertyOf(key, value as PropertyValue, path)),
      h: (cache?.headings ?? []).map((heading) => [heading.level, shownWords(heading.heading)]),
    };
    const classes = noteClasses(cache?.frontmatter?.cssclasses);
    if (classes.length > 0) {
      page.c = classes;
    }
    let words = "";
    let lineCount = 0;
    try {
      if (file === null) {
        throw new Error("It is no longer in the vault.");
      }
      const rendered = await renderNote(file, await app.vault.cachedRead(file), context);
      page.html = rendered.html;
      words = rendered.text;
      lineCount = rendered.lines;
      if (!rendered.isWhole) {
        unfinished.push(path);
      }
    } catch (error) {
      console.error(error);
      failed.push({ path, message: error instanceof Error ? error.message : String(error) });
      page.html = '<p class="v2s-empty">This note could not be drawn when the site was built.</p>';
    }
    await writeData(`data/n/${id}.html`, page);

    // The properties are shown above the note, so they are words of the page as well. They come after the
    // lines of the note, so that a line that the search finds there has the number of its line in the note.
    const properties = page.props.map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
    const text = [words, ...properties].join("\n");
    mentions.add(path, text);
    await settle(at, [id, text, lineCount]);
    const links = Object.keys(app.metadataCache.resolvedLinks[path] ?? {})
      .map((to) => noteIds.get(to))
      .filter((to): to is string => to !== undefined && to !== id);
    const givesPdf = isPdf(path);
    entries[at] = [id, hasPdfs && !givesPdf ? { p: path, l: links, x: true } : { p: path, l: links }];
    if (givesPdf && copiesPictures) {
      for (const [, address] of page.html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)) {
        const picture = pathOfAsset.get(address);
        if (picture !== undefined && mediaKind(picture) === "image") {
          pictures.add(picture);
        }
      }
    }
    done++;
  };

  doc.body.appendChild(stage);
  try {
    try {
      // The first file of a site: an archive is known as one of the plugin by how it starts (`isSiteArchive`).
      // The extra files are named in it: the next build takes away those it does not write again.
      await output.text(MARKER, markerText(version, extraPaths));
      await output.text(".nojekyll", "");
      // For the one who gets the site without having built it
      // A locked site does not say the name of the vault
      await output.text("README.txt", siteReadme(sealed === null ? app.vault.getName() : "", sealed !== null, hasPdfs));

      await severalAtATime(choice.notes.length, AT_A_TIME, async (at) => {
        check();
        await drawNote(at);
      });
      check();
      if (needsEveryNote && failed.length > 0) {
        // Before the site takes its place: nobody would see the page that says a note could not be drawn
        failed.sort((a, b) => a.path.localeCompare(b.path));
        throw new Error(`${String(failed.length)} notes could not be drawn: ${failed.map((one) => `${one.path} (${one.message})`).join("; ")}. The site was not finished.`);
      }

      progress(done, total, "Styles");
      // The sheet of the formulas, which the MathJax of the plugin draws (math.ts). In the cascade layer below
      // that of the site (viewer.css): the site styles the box of a formula over what MathJax says, and a
      // snippet, which is in no layer, styles it over both.
      const mathCss = `@layer v2s-math {\n${mathStyles()}}\n`;
      if (sealed === null) {
        await output.text(MATH_STYLES, mathCss);
      } else {
        // Locked as the notes are, as it was when it said which signs the formulas use
        await output.text(LOCKED_STYLES, dataDocument(await lockText(sealed.keys, LOCKED_STYLES, mathCss)));
      }
      if (snippets.css !== "") {
        // After the sheet of the site, so that a snippet can change what it says. Locked as the notes are: it is written for them.
        if (sealed === null) {
          await output.text(SNIPPET_STYLES, snippets.css);
        } else {
          await output.text(LOCKED_SNIPPETS, dataDocument(await lockText(sealed.keys, LOCKED_SNIPPETS, snippets.css)));
        }
      }
      for (const resource of snippets.resources) {
        await output.binary("app/" + resource.name, resource.bytes);
      }
      done++;
    } finally {
      stage.remove();
    }

    // A file at a path of its own that the notes use as well is copied once, below, to that path
    await severalAtATime(layout.copies.length, output.copiesAtATime, async (at) => {
      check();
      const [from, to] = layout.copies[at];
      progress(done, total, from);
      if (sealed === null) {
        await output.copy(from, to);
      } else {
        const bytes = new Uint8Array(await app.vault.adapter.readBinary(from));
        await output.text(to, dataDocument(toBase64(await lock(sealed.keys, to, bytes))));
      }
      done++;
    });
    for (const file of ownFiles) {
      check();
      progress(done, total, file.from);
      await output.copy(file.from, file.to);
      done++;
    }

    for (const path of [...pictures].sort()) {
      check();
      const id = idOf(path);
      const place = `${PICTURE_COPIES}${id}.html`;
      await output.text(place, dataDocument(toBase64(new Uint8Array(await app.vault.adapter.readBinary(path)))));
      layout.entries[id].d = place;
    }

    const icons: Record<string, string> = {};
    for (const name of ICON_NAMES) {
      const icon = getIcon(name);
      if (icon !== null) {
        icons[name] = icon.outerHTML;
      }
    }
    for (const kind of kinds) {
      const icon = getIcon(iconOfKind(kind));
      if (icon !== null) {
        icons[`property-${kind}`] = icon.outerHTML;
      }
    }
    const notes: Record<string, NoteEntry> = Object.fromEntries(entries.filter((entry) => entry !== undefined));
    const index: SiteIndex = {
      name: app.vault.getName(),
      notes,
      files: layout.entries,
      searchParts: partCount,
      snippets: snippets.css !== "",
      viewClass,
      icons,
    };
    if (hasPdfs) {
      index.pdf = true;
    }
    if (sealed === null) {
      await output.text("data/index.js", `__site.index(${JSON.stringify(index)});\n`);
    } else {
      const locked: LockedSite = { v: 1, salt: sealed.salt, rounds: LOCK_ROUNDS, index: await lockText(sealed.keys, LOCKED_INDEX, JSON.stringify(index)) };
      await output.text("data/index.js", `__site.locked(${JSON.stringify(locked)});\n`);
    }
    await output.text("app/viewer.css", VIEWER_CSS);
    // Not locked, as the sheet that names it: it holds nothing of the notes
    await output.binary(SITE_FONT, fromBase64(SITE_FONT_TEXT).buffer);
    await output.text("app/LICENSES.txt", LICENSES_TXT);
    await output.text("app/viewer.js", VIEWER_JS);
    await output.text("app/frame.js", FRAME_JS);
    if (hasPdfs) {
      await output.text(PDF_PAGE, pdfHtml(PDF_SCRIPT));
      await output.text(PDF_FILE_PAGE, pdfHtml(PDF_FONT, PDF_SCRIPT));
      await output.text(PDF_SCRIPT, `const V2S_PDF_MONO=${JSON.stringify(PDF_MONO_WOFF2)};\n${PDF_JS}`);
      await output.text(PDF_FONT, `const V2S_PDF_SANS="${SITE_FONT_TEXT}";\n`);
    }
    // The page itself comes last: a folder without it is not taken for a site
    await output.text("index.html", indexHtml(sealed === null ? index.name : null, snippets.css !== ""));
    check();
    progress(total, total, "Writing");
    // Only now does the site take its place: until then there is
    // nothing of this build at its place, and what someone puts there in the meantime is theirs
    const written = await output.finish();
    progress(total, total, "");

    return {
      notes: choice.notes.length,
      files: layout.copies.length + ownFiles.length,
      place: written.place,
      bytes: written.bytes,
      millis: Date.now() - start,
      failed: failed.sort((a, b) => a.path.localeCompare(b.path)),
      unfinished: unfinished.sort(),
      mentions: mentions.found(),
      snippetsWithout: snippets.without,
      salt: sealed?.salt ?? null,
    };
  } catch (error) {
    await output.abort().catch(() => undefined);
    throw error;
  }
}

/**
 * The CSS snippets the setting takes (`chooseSnippets`), as one sheet for
 * the site, in their order, from the folder where Obsidian says it keeps
 * them. A name that is not a snippet there makes the build fail, and is
 * named. Where Obsidian does not say, the site goes without them, and what
 * the setting names is in `without`: what Obsidian does not promise does not
 * make a build fail.
 *
 * @param isOpen true for a site that is not locked (`snippetSheet`)
 */
async function readSnippets(app: App, value: string, isOpen: boolean): Promise<SnippetSheet & { without: string[] }> {
  const adapter = app.vault.adapter;
  const { names, paths, without } = await chooseSnippets(app, adapter, value, normalizePath);
  const parts: string[] = [];
  const resources = new Map<string, ArrayBuffer>();
  for (const [at, path] of paths.entries()) {
    const name = names[at] ?? path;
    if ((await adapter.stat(path))?.type !== "file") {
      throw new Error(`There is no CSS snippet "${name}" in the vault: it would be ${path}.`);
    }
    const sheet = snippetSheet(await adapter.read(path), isOpen);
    parts.push(`/* ${name.replaceAll("*/", "* /")} */\n${sheet.css}`);
    for (const resource of sheet.resources) {
      resources.set(resource.name, resource.bytes);
    }
  }
  return { css: parts.join("\n"), resources: [...resources].map(([name, bytes]) => ({ name, bytes })), without };
}

/**
 * The classes of the view of a note in the site: headings and lists fold, the
 * lines that guide the eye along a list are shown, and so are the properties,
 * as in an Obsidian that is set as it comes. They are the site's own and not
 * read from the settings of the Obsidian that builds it: a site does not
 * depend on where it was built. How wide a note is, the reader of the site
 * sets: a note is drawn at the whole width, and the site limits it to a line
 * of readable length only when the reader asks for it.
 */
const VIEW_CLASSES = "allow-fold-headings allow-fold-lists show-indentation-guide show-properties";

/**
 * The page that makes a PDF. Its addresses are those of the page of the site,
 * so that a note finds what it names in both. It is a part of the site and
 * not a page to show, so a search engine is asked to leave it out.
 */
const pdfHtml = (...scripts: string[]): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<base href="../">
</head>
<body>
${scripts.map((script) => `<script src="${script}"></script>`).join("\n")}
</body>
</html>
`;

/** The colors of code: the Prism Obsidian lends, or null where it lends none, or none the build knows (prism.ts) */
async function lentPrism(): Promise<Prism | null> {
  try {
    return prismOf(await loadPrism());
  } catch {
    return null;
  }
}

/**
 * The page the site opens with. Its language is English, as the site is,
 * whatever language Obsidian is set to: a site does not depend on the
 * Obsidian it was built in.
 *
 * @param name the name of the vault, or null for a locked site: its page says nothing of the vault, and has the style sheets of the formulas and of the snippets only once it is opened
 * @param hasSnippets true for a site with CSS snippets
 */
function indexHtml(name: string | null, hasSnippets: boolean): string {
  const title = (name ?? "Locked").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const sheet = name === null ? "" : `<link rel="stylesheet" href="${MATH_STYLES}">\n`;
  const snippets = name === null || !hasSnippets ? "" : `\n<link rel="stylesheet" href="${SNIPPET_STYLES}">`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="icon" href="data:,">
${sheet}<link rel="stylesheet" href="app/viewer.css">${snippets}
</head>
<body>
<noscript>This page needs JavaScript to show the notes.</noscript>
<script src="app/viewer.js"></script>
<script src="data/index.js"></script>
</body>
</html>
`;
}
