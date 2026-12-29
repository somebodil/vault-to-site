/**
 * The shape of what the plugin writes and the script of the site reads.
 *
 * A page opened from a file may not read other files as data. What it may do
 * there is load a script that the page itself names, and show another file in
 * a frame. So `data/index.js`, the list of what there is, is a script that
 * index.html loads and that hands the list to `window.__site`. Everything
 * else is a document of the data (`dataDocument`), loaded in a frame when it
 * is needed (`loadData` in viewer/dom.ts says how): a note,
 * `data/n/<id>.html`, a part of the text to search in, `data/s/<n>.html`, a
 * copy of a picture (`PICTURE_COPIES`), and what a locked site has locked.
 */

/** The name of a note or file, without its folder and without `.md` */
export function titleOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
}

/** The ending of the name of a file, in small letters, or empty for a name without one, as `pdf` */
export function endingOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
}

/** The files a site shows, as Obsidian does, by their endings: what a browser calls each */
const MEDIA_TYPES = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["svg", "image/svg+xml"],
  ["bmp", "image/bmp"],
  ["avif", "image/avif"],
  ["mp3", "audio/mpeg"],
  ["wav", "audio/wav"],
  ["m4a", "audio/mp4"],
  ["ogg", "audio/ogg"],
  ["flac", "audio/flac"],
  ["3gp", "audio/3gpp"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["ogv", "video/ogg"],
  ["mov", "video/quicktime"],
  ["mkv", "video/x-matroska"],
  ["pdf", "application/pdf"],
]);

/** What a browser calls a picture, a sound, a video or a PDF. Null for any other file. */
export const mediaType = (path: string): string | null => MEDIA_TYPES.get(endingOf(path)) ?? null;

/** What a file is shown as: a picture, a sound, a video or a PDF. Null for any other file, which is linked to. */
export function mediaKind(path: string): "image" | "audio" | "video" | "pdf" | null {
  const type = mediaType(path);
  return type === null ? null : type === "application/pdf" ? "pdf" : (type.slice(0, type.indexOf("/")) as "image" | "audio" | "video");
}

/** A value of a property of a note */
export type PropertyValue = string | number | boolean | null | PropertyValue[] | { [key: string]: PropertyValue };

/**
 * A property of a note: its name, its value as the words it shows, the kind
 * Obsidian shows it as (`text`, `multitext`, `number`, `checkbox`, `date`,
 * `datetime`, `tags`, `aliases`), and for a value that is a link to a note of
 * the site, or a list with such links, the address in the site that each
 * item leads to.
 */
export type PropertyEntry = [key: string, value: PropertyValue, type?: string, to?: (string | null)[]];

/** A note in the list: enough for the tree and the links, without its text */
export interface NoteEntry {
  /** Path in the vault */
  p: string;
  /** Ids of the notes of the site it links to or embeds */
  l: string[];
  /** True when the site has PDFs (`SiteIndex.pdf`) and this note is not given as one */
  x?: true;
}

/** A file that is not a note */
export interface FileEntry {
  /** Where the list of files shows it: its path in the vault, or for a file at a path of its own, that path */
  p: string;
  /** Where it is in the site, from index.html, as a path: `fileAddress` makes it an address */
  a: string;
  /**
   * For a picture of a note that is given as a PDF, in a site made to be
   * opened from a file: where its copy as a document of the data is. A page
   * opened from a file may show a picture and may not read it.
   */
  d?: string;
}

/**
 * The address of a file of the site, from index.html: its path, with each
 * part of it made fit for an address. A file at a path of its own may have
 * a name with a space, a `#` or a `%` in it, which an address would read as
 * something else.
 */
export function fileAddress(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export interface SiteIndex {
  /** Name of the vault */
  name: string;
  notes: Record<string, NoteEntry>;
  files: Record<string, FileEntry>;
  /** How many parts the text to search in has */
  searchParts: number;
  /** True when the site has CSS snippets: a site that is not locked links them from its page, a locked one has them in `LOCKED_SNIPPETS` */
  snippets: boolean;
  /** The classes of the view of a note, as the ones that let headings and lists fold: the same for every site (`VIEW_CLASSES` in build/site.ts) */
  viewClass: string;
  /** Icons as SVG, by name: those of Lucide that Obsidian has (ISC License, app/LICENSES.txt) */
  icons: Record<string, string>;
  /** True when notes can be saved as a PDF: the site has what makes one (`PDF_PAGE`) */
  pdf?: true;
}

/** One note, as the build drew it */
export interface NotePage {
  /** The note as XML (XHTML): it is read back exactly as it was drawn, which HTML is not */
  html: string;
  /** The properties, in the order of the note */
  props: PropertyEntry[];
  /** Headings, for the outline: level and text */
  h: [level: number, text: string][];
  /** The classes the note asks for with the property `cssclasses`, for the CSS snippets of the site. Not there for none. */
  c?: string[];
}

/**
 * A part of the text to search in: the id of a note, its text, and how many
 * lines of the text are lines of the note. A line of the text is a line of
 * the note with the same number (lines.ts). The properties of the note follow
 * them.
 */
export type SearchPart = [id: string, text: string, lines: number][];

/**
 * What `data/index.js` holds of a site that is locked with a password
 * (lock.ts). Nothing of the vault is in it: not its name, and no path.
 */
export interface LockedSite {
  v: 1;
  /** The salt of the site, as base64 */
  salt: string;
  /** Rounds of PBKDF2 that make the key of the password */
  rounds: number;
  /** The list of what there is (`SiteIndex`) as JSON, locked, as base64 */
  index: string;
}

/** The path the list of a locked site is locked with */
export const LOCKED_INDEX = "data/index.js";
/** The font of the site, Pretendard, which the plugin carries: viewer.css names it by where it is from that sheet */
export const SITE_FONT = "app/fonts/PretendardVariable.woff2";
/** The style sheet of the formulas, which MathJax gives for the SVG it draws them as: the same in every site */
export const MATH_STYLES = "app/math.css";
/** Where a locked site has the style sheet of the formulas: a document of the data, locked as the notes are */
export const LOCKED_STYLES = "data/c/0.html";
/** The CSS snippets of the site, after its own style sheet, with the fonts written into them next to it in `app/res/` */
export const SNIPPET_STYLES = "app/snippets.css";
/** Where a locked site has its CSS snippets: a document of the data, as a snippet is written for the notes */
export const LOCKED_SNIPPETS = "data/c/1.html";
/** The folder a locked site has its pictures and other files in, each a document of the data */
export const LOCKED_FILES = "data/a/";

/** The page that makes a PDF of a note, loaded in a frame when the reader asks for one (src/pdf), and its script. Only in a site that gives notes as PDFs. */
export const PDF_PAGE = "app/pdf.html";
export const PDF_SCRIPT = "app/pdf.js";
/**
 * The same page for a site that is opened from a file, with the font of the
 * site as a script: a page opened from a file may not read the font, and on a
 * web server the browser has it already.
 */
export const PDF_FILE_PAGE = "app/pdf-file.html";
export const PDF_FONT = "app/pdf-font.js";
/** The folder of the copies of pictures (`FileEntry.d`) */
export const PICTURE_COPIES = "data/p/";

/** What the script of the list of what there is, `data/index.js`, calls */
export interface SiteGlobal {
  index(index: SiteIndex): void;
  locked(site: LockedSite): void;
}

/**
 * A document of the data: a small page that holds `data` as JSON, and hands
 * it to the page of the site with the script `app/frame.js`. It lies two
 * folders down from the top of the site, in a folder of `data`. A search
 * engine is asked to leave it out: it is a part of a page, not one to show.
 *
 * In a locked site it holds text: what it would hold, or a file, locked and
 * written as base64.
 */
export function dataDocument(data: NotePage | SearchPart | string): string {
  // Every `<` written as an escape, which JSON reads as the same sign: nothing in it can end the element it is in, as `</script>` would
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!doctype html>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<script type="application/json">${json}</script>
<script src="../../app/frame.js"></script>
`;
}

/** A link to a note inside the site, as the address after index.html */
export function noteAddress(id: string, heading?: string): string {
  return "#/" + id + (heading === undefined || heading === "" ? "" : "/" + encodeURIComponent(heading));
}

/** Lines of a note, by their numbers from 1 (lines.ts): the first and the last, which are the same for one line */
export type LineSpan = [from: number, to: number];

/**
 * A link to lines of a note: `#/<id>:L12`, or `#/<id>:L12-L20`. An id is
 * made of letters, digits and dashes (ids.ts), and a heading after it is
 * written with `encodeURIComponent`: neither can make this.
 */
export function lineAddress(id: string, [from, to]: LineSpan): string {
  return `#/${id}:L${String(from)}` + (to > from ? `-L${String(to)}` : "");
}

/** A place in a note: the id of the note, a heading, which is empty for none, and lines, which are null for none */
export interface NotePlace {
  id: string;
  heading: string;
  lines: LineSpan | null;
}

/** An address with its signs as they are, as a space for `%20`: as it was written, when it cannot be read so */
export function decoded(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** Reads an address that `noteAddress` or `lineAddress` wrote */
export function readNoteAddress(address: string): NotePlace {
  const [, first = "", ...rest] = address.split("/");
  const named = /^(.*):L(\d+)(?:-L?(\d+))?$/.exec(first);
  if (named === null) {
    return { id: decoded(first), heading: decoded(rest.join("/")), lines: null };
  }
  const one = Number(named[2]);
  const other = named[3] === undefined ? one : Number(named[3]);
  return { id: decoded(named[1] ?? ""), heading: "", lines: one > 0 && other > 0 ? [Math.min(one, other), Math.max(one, other)] : null };
}

/** The names of the icons the site takes from Obsidian */
export const ICON_NAMES = [
  "chevron-down",
  "maximize-2",
  "search",
  "sidebar-left",
  "sidebar-right",
  "sun",
  "moon",
  "x",
  "git-fork",
  "settings",
  "circle-plus",
  "rotate-ccw",
  "file-search",
  "case-sensitive",
  "regex",
  "ban",
  "chevrons-down-up",
  "chevrons-up-down",
  "file-down",
] as const;
