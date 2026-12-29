import { zipPath } from "./build/output.ts";
import { renameExtra } from "./select/extra.ts";
import { DEFAULT_PROPERTY_RULES } from "./select/properties.ts";
import { movedPath, NO_TICKS, renameTicks, type Ticks } from "./select/ticks.ts";

/** A site is written as one zip archive, or as a folder */
type Format = "zip" | "folder";

/** What the plugin keeps between sessions */
export interface Settings {
  /** The folders and files that are ticked */
  ticks: Ticks;
  /** Regular expressions, separated by commas: a path one of them matches is left out */
  exclude: string;
  /**
   * Regular expressions, separated by commas: when there is one, only a
   * note whose path one of them matches goes in. Empty for every ticked note.
   */
  include: string;
  /** `key: value` a line: a note with one of these properties is left out. A value between slashes is a regular expression. */
  properties: string;
  /**
   * `key: value` a line: when there is one, only a note with one of these
   * properties goes in, as `publish: true`. Empty for every ticked note.
   */
  only: string;
  /**
   * `path in the site: path in the vault` a line: a file that is put into
   * the site at a path of its own, as `Resume.pdf: Papers/Resume.pdf`. It
   * goes in whatever the ticks and the rules say.
   */
  extra: string;
  /**
   * Names of CSS snippets of the vault, separated by commas, as `wide-tables`,
   * or `*` for all of them (snippets.ts): each is read from the folder where
   * Obsidian says it keeps snippets, and the site puts it after its own style
   * sheet. Empty for none.
   * The site does not take the snippets that are on in Obsidian: a site does
   * not depend on the Obsidian it is built in.
   */
  snippets: string;
  /**
   * Regular expressions, separated by commas: a note whose path one of them
   * matches can be saved as a PDF by the reader of the site. `.` is every
   * note. Empty for none, and then the site does not hold what makes a PDF,
   * unless `pdfProperties` names notes.
   */
  pdf: string;
  /** `key: value` a line: a note with one of these properties can be saved as a PDF as well */
  pdfProperties: string;
  format: Format;
  /** The archive a site is written to, from the root of the vault */
  zip: string;
  /** The folder a site is written to, from the root of the vault */
  folder: string;
  /** The password a site is locked with (lock.ts). Empty for a site that everyone can read. */
  password: string;
  /**
   * The salt of the locked site, as base64. Made by the first build that
   * locks, and kept: with the same password and the same salt, a file that
   * has not changed is the same locked file in the next build.
   */
  salt: string;
}

export const DEFAULT_SETTINGS: Settings = {
  ticks: NO_TICKS,
  exclude: "",
  include: "",
  properties: DEFAULT_PROPERTY_RULES,
  only: "",
  extra: "",
  snippets: "",
  pdf: ".",
  pdfProperties: "",
  format: "zip",
  // One file in plain sight: it can be shared from a phone, and Obsidian does not list a file it cannot open
  zip: "vault-to-site.zip",
  // Obsidian does not show a folder whose name starts with a dot, so the pictures of the site do not turn up among those of the vault
  folder: ".vault-to-site",
  password: "",
  salt: "",
};

/**
 * Where a build with these settings writes, from the root of the vault: the
 * archive with `.zip` at its end, or the folder.
 *
 * @param normal makes a path as it is written in a setting into the form the vault has
 */
export function placeOf(settings: Settings, normal: (path: string) => string = (path) => path): string {
  return settings.format === "zip" ? zipPath(normal(settings.zip)) : normal(settings.folder);
}

/**
 * The settings after a folder or file of the vault got another name.
 *
 * - A tick stays with what it was set on.
 * - The place of the next build moves only with a folder above it. An
 *   archive or a site folder that was itself renamed or moved was put aside:
 *   the next build writes a new one where the setting says.
 *
 * A rename that changes nothing gives back the settings it was given, the
 * same object: Obsidian tells of every file in a folder that is moved, and
 * so it is seen at no cost that there is nothing to save.
 *
 * @param isOntoGone see `renameTicks`
 * @param normal makes a path as it is written in a setting into the form the vault has
 */
export function followRename(settings: Settings, from: string, to: string, isOntoGone = false, normal: (path: string) => string = (path) => path): Settings {
  const moved = (path: string): string => movedPath(path, from, to);
  const under = (path: string): string => (path === from ? path : moved(path));
  const zip = zipPath(normal(settings.zip));
  const folder = normal(settings.folder);
  const next: Settings = {
    ...settings,
    ticks: renameTicks(settings.ticks, from, to, isOntoGone),
    extra: renameExtra(settings.extra, moved, normal),
    zip: under(zip) === zip ? settings.zip : under(zip),
    folder: under(folder) === folder ? settings.folder : under(folder),
  };
  const isSame =
    samePaths(next.ticks.on, settings.ticks.on) &&
    samePaths(next.ticks.off, settings.ticks.off) &&
    next.extra === settings.extra &&
    next.zip === settings.zip &&
    next.folder === settings.folder;
  return isSame ? settings : next;
}

function samePaths(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((path, at) => path === other[at]);
}

/** The settings that are text, as it is typed */
const TEXTS = ["exclude", "include", "properties", "only", "extra", "snippets", "pdf", "pdfProperties"] as const;
export type TextSetting = (typeof TEXTS)[number];

const GIVEN_TEXTS: readonly string[] = [...TEXTS, "password", "salt"];
const GIVEN_PATHS: readonly string[] = ["zip", "folder"];

/**
 * What is wrong with the settings of a build with no dialog, said for the
 * one who wrote them: nothing when every one of them is a setting, and of
 * the kind that is read.
 *
 * `readSettings` takes the default for what it cannot read, which is right
 * for what the plugin saved itself. Here it would be a rule that is passed
 * over in silence: with `"exlude"` for `"exclude"`, or a list where text is
 * read, the site would be built without the rule, and nobody looks it over.
 *
 * @param given what the file holds, as Obsidian read it: null when there is no file, and undefined for one that is not JSON
 */
export function givenProblems(given: unknown): string[] {
  if (given === null) {
    return [];
  }
  if (typeof given !== "object" || Array.isArray(given)) {
    return ["The settings, data.json, are not a JSON object."];
  }
  const problems: string[] = [];
  for (const [key, value] of Object.entries(given as Record<string, unknown>)) {
    if (key === "ticks") {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        problems.push('"ticks" has to be an object with the lists "on" and "off", as {"on": [""]}.');
        continue;
      }
      for (const [list, paths] of Object.entries(value)) {
        if (list !== "on" && list !== "off") {
          problems.push(`"ticks.${list}" is not a setting: "ticks" has the lists "on" and "off".`);
        } else if (!Array.isArray(paths) || !paths.every((path) => typeof path === "string")) {
          problems.push(`"ticks.${list}" has to be a list of paths, each as text: [""] is the whole vault.`);
        }
      }
    } else if (GIVEN_TEXTS.includes(key)) {
      if (typeof value !== "string") {
        problems.push(`"${key}" has to be text, as it is typed in the dialog.`);
      }
    } else if (GIVEN_PATHS.includes(key)) {
      if (typeof value !== "string" || value.trim() === "") {
        problems.push(`"${key}" has to be a path, as text.`);
      }
    } else if (key === "format") {
      if (value !== "zip" && value !== "folder") {
        problems.push('"format" has to be "zip" or "folder".');
      }
    } else {
      problems.push(`"${key}" is not a setting: the settings are ticks, exclude, include, properties, only, extra, snippets, pdf, pdfProperties, format, zip, folder, password and salt.`);
    }
  }
  return problems;
}

/**
 * The ticks of a build with no dialog, each path in the form the vault
 * has its paths in, and what is wrong with them: a path that is no folder
 * and no file of the vault.
 *
 * A tick is compared with a path as it is written. `Private/`, `/Private`
 * or a name with its letters taken apart is a tick that is meant for
 * nothing, and so is a path with a mistake in it: the folder that was to be
 * left out stays in, and nobody looks the site over.
 *
 * @param normal makes a path as it is written into the form the vault has
 * @param has true for a folder or file of the vault. The whole vault, the empty path, is not asked for.
 */
export function givenTicks(ticks: Ticks, normal: (path: string) => string, has: (path: string) => boolean): { ticks: Ticks; problems: string[] } {
  const problems: string[] = [];
  const read = (list: "on" | "off"): string[] => {
    const paths = ticks[list].map((written) => {
      // The whole vault is the empty path, also when it is written as a slash: made normal, both are a slash
      const path = written === "" ? "" : normal(written);
      return path === "/" ? "" : path;
    });
    for (const [at, path] of paths.entries()) {
      if (path !== "" && !has(path)) {
        problems.push(`"ticks.${list}" names "${ticks[list][at] ?? path}", which is not a folder or file of the vault.`);
      }
    }
    return [...new Set(paths)].sort();
  };
  return { ticks: { on: read("on"), off: read("off") }, problems };
}

/** Reads what was saved, and takes the default for what is missing or of the wrong kind */
export function readSettings(saved: unknown): Settings {
  const data = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
  const text = (key: TextSetting): string => {
    const value = data[key];
    return typeof value === "string" ? value : DEFAULT_SETTINGS[key];
  };
  const path = (key: "zip" | "folder"): string => {
    const value = data[key];
    return typeof value === "string" && value.trim() !== "" ? value.trim() : DEFAULT_SETTINGS[key];
  };
  const paths = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : []);
  const ticks = (typeof data.ticks === "object" && data.ticks !== null ? data.ticks : {}) as Record<string, unknown>;
  return {
    ticks: { on: paths(ticks.on), off: paths(ticks.off) },
    exclude: text("exclude"),
    include: text("include"),
    properties: text("properties"),
    only: text("only"),
    extra: text("extra"),
    snippets: text("snippets"),
    pdf: text("pdf"),
    pdfProperties: text("pdfProperties"),
    format: data.format === "folder" ? "folder" : "zip",
    zip: path("zip"),
    folder: path("folder"),
    password: typeof data.password === "string" ? data.password : "",
    salt: typeof data.salt === "string" ? data.salt.trim() : "",
  };
}
