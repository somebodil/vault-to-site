import { rewriteCss } from "./css.ts";
import { EMPTY_URL, fileOfData, URL_IN_CSS } from "./styles.ts";

/**
 * CSS snippets in a site: the style sheets of the vault that the setting
 * `snippets` names, and the classes a note asks for with the property
 * `cssclasses`, which a snippet is often written for.
 *
 * Obsidian keeps a snippet as a file in a folder of its own, and names it by
 * that file without `.css`. Where that folder is, Obsidian says with
 * `app.customCss.getSnippetsFolder()`, which is not part of its API: the
 * build asks it there (COMPATIBILITY.md), and where an Obsidian does not say,
 * the site goes without its snippets and the build says so. The site takes
 * the snippets the setting names, or all of that folder for `*`, not those
 * that are on in Obsidian: a site does not depend on the Obsidian it is
 * built in.
 */

/** What the setting `snippets` says for every snippet of the vault */
export const ALL_SNIPPETS = "*";

/** The names a setting gives, separated by commas: each without `.css`, once, in the order they are written */
export function snippetNames(value: string): string[] {
  const names = value
    .split(",")
    .map((name) => name.trim().replace(/\.css$/i, "").trim())
    .filter((name) => name !== "");
  return [...new Set(names)];
}

/**
 * Where Obsidian keeps the CSS snippets of the vault, from the root of the
 * vault, as it says itself with `app.customCss.getSnippetsFolder()`: null
 * where it does not say, as an Obsidian that has taken that away or changed
 * it. Not part of the API of Obsidian (COMPATIBILITY.md).
 *
 * @param app the app of Obsidian, as a plugin has it
 * @param normalize makes a path as Obsidian writes it (`normalizePath`)
 */
export function snippetFolderOf(app: object, normalize: (path: string) => string): string | null {
  try {
    const css: unknown = (app as { customCss?: unknown }).customCss;
    if (typeof css !== "object" || css === null) {
      return null;
    }
    const ask: unknown = (css as { getSnippetsFolder?: unknown }).getSnippetsFolder;
    if (typeof ask !== "function") {
      return null;
    }
    const folder: unknown = (ask as () => unknown).call(css);
    if (typeof folder !== "string") {
      return null;
    }
    const path = normalize(folder);
    return path === "" ? null : path;
  } catch {
    return null;
  }
}

/** What `chooseSnippets` reads the folder of snippets with: the adapter of the vault */
export interface SnippetFiles {
  stat(path: string): Promise<{ type: "file" | "folder" } | null>;
  list(path: string): Promise<{ files: string[] }>;
}

/** The snippets that go into a site */
export interface SnippetChoice {
  /** Their names, in the order they go in */
  names: string[];
  /** Their files, from the root of the vault, in the same order */
  paths: string[];
  /** What the setting names that goes without, names or `*`, as Obsidian did not say where its snippets are */
  without: string[];
}

/**
 * The snippets a setting takes, and their files. Names are taken in the
 * order they are written, whether there is a file of the name or not
 * (`readSnippets` fails for one that is not). `*` takes every snippet of the
 * folder, as Appearance lists them: each file right in it that ends with
 * `.css` and whose name does not start with `.`, in the order of their names,
 * and none where there is no such folder. Where Obsidian does not say where
 * its folder is, or names do not find the folder it says, what the setting
 * names goes without, and is in `without`.
 *
 * @param app the app of Obsidian, as a plugin has it (`snippetFolderOf`)
 * @param normalize makes a path as Obsidian writes it (`normalizePath`)
 */
export async function chooseSnippets(app: object, files: SnippetFiles, value: string, normalize: (path: string) => string): Promise<SnippetChoice> {
  const named = snippetNames(value);
  const isAll = named.includes(ALL_SNIPPETS);
  const none: SnippetChoice = { names: [], paths: [], without: [] };
  if (named.length === 0) {
    return none;
  }
  const folder = snippetFolderOf(app, normalize);
  const isThere = folder !== null && (await files.stat(folder))?.type === "folder";
  if (folder === null || (!isThere && !isAll)) {
    return { ...none, without: isAll ? [ALL_SNIPPETS] : named };
  }
  let names = named;
  if (isAll) {
    // A vault that has never had a snippet has no folder of them
    const listed = isThere ? (await files.list(folder)).files : [];
    names = listed
      .map((path) => path.slice(path.lastIndexOf("/") + 1))
      .filter((file) => !file.startsWith(".") && file.endsWith(".css"))
      .map((file) => file.slice(0, -".css".length))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
  return { names, paths: names.map((name) => normalize(`${folder}/${name}.css`)), without: [] };
}

/** What a build says of the snippets it went without, as the Obsidian it ran in did not say where its snippets are */
export function snippetsWithout(names: string[]): string {
  if (names.includes(ALL_SNIPPETS)) {
    return `The CSS snippets of the vault (${ALL_SNIPPETS}) went without: this Obsidian does not say where it keeps snippets.`;
  }
  const named = names.map((name) => `"${name}"`).join(", ");
  return `The CSS ${names.length === 1 ? "snippet" : "snippets"} ${named} went without: this Obsidian does not say where it keeps snippets, or that folder is not there.`;
}

/** A snippet as a style sheet of the site, and the files that were written into it */
export interface SnippetSheet {
  css: string;
  /** The name in the site, next to the sheet, and the content */
  resources: { name: string; bytes: ArrayBuffer }[];
}

/**
 * A snippet as a style sheet of the site: its rules as they were written,
 * without its comments and without the sheets it takes in (`rewriteCss`).
 *
 * The site asks nothing of the web, and an address that leads into Obsidian
 * or to a file of the device would be dead in the site: an address keeps
 * working only when what it names is written into the snippet itself
 * (`data:`), or is a place on the page (`#`).
 *
 * @param isOpen true for a site that is not locked: a large file written into the snippet, as a font, becomes a file of the site (`fileOfData`). A locked site keeps it in the sheet, which is locked.
 */
export function snippetSheet(text: string, isOpen = true): SnippetSheet {
  const resources: SnippetSheet["resources"] = [];
  const css = rewriteCss(text).replace(URL_IN_CSS, (whole, double: string | undefined, single: string | undefined, bare: string | undefined) => {
    const address = (double ?? single ?? bare ?? "").trim();
    if (address === "" || address.startsWith("#")) {
      return whole;
    }
    if (/^data:/i.test(address)) {
      const file = isOpen ? fileOfData(address) : null;
      if (file === null) {
        return whole;
      }
      if (!resources.some((one) => one.name === file.name)) {
        resources.push(file);
      }
      return `url("${file.name}")`;
    }
    return EMPTY_URL;
  });
  return { css, resources };
}

/**
 * The classes a note asks for with the property `cssclasses`: a list of
 * names, or one. A class has no space and no comma in it, so a name with
 * them is several.
 */
export function noteClasses(value: unknown): string[] {
  const items = Array.isArray(value) ? (value as unknown[]) : [value];
  const names = items
    .filter((item): item is string | number => typeof item === "string" || typeof item === "number")
    .flatMap((item) => String(item).split(/[\s,]+/))
    .filter((name) => name !== "");
  return [...new Set(names)];
}
