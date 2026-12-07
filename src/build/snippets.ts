import { rewriteCss } from "./css.ts";
import { EMPTY_URL, fileOfData, URL_IN_CSS } from "./styles.ts";

/**
 * CSS snippets in a site: the style sheets of the vault that the setting
 * `snippets` names, and the classes a note asks for with the property
 * `cssclasses`, which a snippet is often written for.
 *
 * Obsidian keeps a snippet as a file in the folder `snippets` of the folder
 * of the settings of the vault, and names it by that file without `.css`.
 * The site takes the snippets the setting names, not those that are on in
 * Obsidian: a site does not depend on the Obsidian it is built in.
 */

/** The names a setting gives, separated by commas: each without `.css`, once, in the order they are written */
export function snippetNames(value: string): string[] {
  const names = value
    .split(",")
    .map((name) => name.trim().replace(/\.css$/i, "").trim())
    .filter((name) => name !== "");
  return [...new Set(names)];
}

/** Where Obsidian keeps the snippet of a name, from the root of the vault */
export function snippetPath(configDir: string, name: string): string {
  return `${configDir}/snippets/${name}.css`;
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
