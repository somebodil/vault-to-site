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
 * the snippets the setting names, not those that are on in Obsidian: a site
 * does not depend on the Obsidian it is built in.
 */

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

/** What a build says of the snippets it went without, as the Obsidian it ran in did not say where its snippets are */
export function snippetsWithout(names: string[]): string {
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
