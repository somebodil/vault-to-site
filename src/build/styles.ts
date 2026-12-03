import { rewriteCss, topRuleCount, type CssChoice } from "./css.ts";
import { extensionOf, hashOf } from "./ids.ts";

/** The style sheet of the formulas, as one sheet for the site, and the fonts it points to */
interface CapturedStyles {
  css: string;
  /** The fonts of the sheet: the name in the site, next to the sheet, and the content */
  resources: { name: string; bytes: ArrayBuffer }[];
}

/**
 * What stands in the place of an address that is taken out of a style. It gives nothing, and a browser
 * does not ask anything for it or say that it failed.
 */
export const EMPTY_URL = 'url("data:,")';
/** An address in a style, in any of the three ways it is written. `url` may be in capital letters. */
export const URL_IN_CSS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi;

/** Nothing of a sheet of MathJax is left out: it holds no names of the vault */
const KEEP_ALL: CssChoice = { drops: () => false };

/**
 * Reads the style sheet that MathJax adds to the page of Obsidian when it
 * draws a formula, with the fonts it uses: a formula is drawn as elements
 * that only that sheet places. MathJax is under the Apache License 2.0, which
 * the site carries (app/LICENSES.txt).
 *
 * Nothing else of the page is taken. The site has a look of its own
 * (viewer.css), and the style sheets of Obsidian, of a theme, of snippets and
 * of plugins belong to those who wrote them.
 *
 * A sheet points to fonts by addresses that only work inside Obsidian. Those
 * are fetched and written next to the sheet.
 */
export async function captureMath(doc: Document): Promise<CapturedStyles> {
  const parts: string[] = [];
  const wanted = new Map<string, string>();
  const made = new Set<string>();
  const resources: CapturedStyles["resources"] = [];
  const inlined = new Set<string>();
  const decoded = new Map<string, { name: string; bytes: ArrayBuffer } | null>();

  /** A text of rules with every address in it made one of the site */
  const withSiteAddresses = (text: string, base: string): string =>
    text.replace(URL_IN_CSS, (whole, double: string | undefined, single: string | undefined, bare: string | undefined) => {
      const address = (double ?? single ?? bare ?? "").trim();
      if (address.startsWith("data:")) {
        // The same font can stand in several rules: it is decoded once, and kept only for this build
        let file = decoded.get(address);
        if (file === undefined) {
          file = fileOfData(address);
          decoded.set(address, file);
        }
        if (file === null) {
          return whole;
        }
        if (!inlined.has(file.name)) {
          inlined.add(file.name);
          resources.push(file);
        }
        return `url("${file.name}")`;
      }
      // An address this function has written already, in a sheet that was taken into this one
      if (inlined.has(address) || made.has(address)) {
        return whole;
      }
      const local = localAddress(address, base, doc);
      if (local === null) {
        // The site asks nothing of the web, and an address that leads into Obsidian or to a file of the
        // device would be dead in the site and holds the path of the vault on the device
        return address === "" || address.startsWith("#") ? whole : EMPTY_URL;
      }
      let name = wanted.get(local);
      if (name === undefined) {
        const extension = extensionOf(new URL(local).pathname);
        name = "res/" + hashOf(local) + (extension === "" ? "" : "." + extension);
        wanted.set(local, name);
        made.add(name);
      }
      return `url("${name}")`;
    });

  /** A sheet from the text it was written in. A sheet it takes in is left out: MathJax takes in none. */
  const fromText = (text: string, base: string): string =>
    rewriteCss(text, KEEP_ALL)
      .filter((piece): piece is string => typeof piece === "string")
      .map((piece) => withSiteAddresses(piece, base))
      .join("");

  /**
   * A sheet from what the browser holds of it, for a sheet whose text is not
   * there or is not all of it: MathJax adds the rules for the signs it draws
   * with script. Null for a sheet that cannot be read.
   */
  const fromRules = (sheet: CSSStyleSheet): string | null => {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return null;
    }
    const text = Array.from(rules)
      .filter((rule) => !(rule instanceof CSSImportRule))
      .map((rule) => rule.cssText)
      .join("\n");
    return withSiteAddresses(text, sheet.href ?? doc.baseURI);
  };

  for (const sheet of Array.from(doc.styleSheets)) {
    if (sheet.disabled || !isMathSheet(sheet)) {
      continue;
    }
    const written = writtenText(sheet);
    const css = written === null ? fromRules(sheet) : fromText(written, sheet.href ?? doc.baseURI);
    if (css === null) {
      continue;
    }
    const media = sheet.media.mediaText;
    parts.push(media === "" || media === "all" ? css : `@media ${media}{\n${css}}\n`);
  }

  // All at once, and kept in the order they were asked for: the same build writes the same files
  const fetched = await Promise.all(
    [...wanted].map(async ([address, name]) => {
      try {
        // The address is a file that Obsidian serves to its own page, a font of MathJax.
        // `requestUrl` is for the web and cannot reach it.
        const response = await doc.defaultView?.fetch(address);
        return response?.ok === true ? { name, bytes: await response.arrayBuffer() } : null;
      } catch {
        // Without the file the browser draws the sign with another font
        return null;
      }
    }),
  );
  resources.push(...fetched.filter((file) => file !== null));
  return { css: parts.join("\n"), resources };
}

/**
 * True for the sheet MathJax puts into the page: a `<style>` it names
 * `MJX-CHTML-styles`, or one with nothing but rules for its elements and its
 * fonts. Its elements are named `mjx-…`, its fonts `MJX-…`.
 */
export function isMathSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode;
  if (!(owner instanceof Element) || owner.localName !== "style") {
    return false;
  }
  if (/^MJX-/i.test(owner.id)) {
    return true;
  }
  let rules: CSSRule[];
  try {
    rules = Array.from(sheet.cssRules);
  } catch {
    return false;
  }
  return rules.length > 0 && rules.every((rule) => isMathRule(rule.cssText));
}

/** A rule of the sheet of MathJax, by its text: one for its elements, or a font of its own */
export function isMathRule(text: string): boolean {
  const open = text.indexOf("{");
  const head = (open === -1 ? text : text.slice(0, open)).trim();
  if (/^@font-face$/i.test(head)) {
    return /font-family\s*:\s*["']?MJX/i.test(text);
  }
  return head !== "" && head.split(",").every((selector) => /\bmjx-|\.MJX|MathJax/.test(selector));
}

/**
 * The text a sheet was written in. Null when it is not there or is not what
 * the browser holds: script can add rules to a sheet after it was written,
 * and then the sheet has more rules than its text.
 */
function writtenText(sheet: CSSStyleSheet): string | null {
  let held: number;
  try {
    held = sheet.cssRules.length;
  } catch {
    return null;
  }
  const text = sheet.ownerNode?.textContent ?? "";
  return text.trim() === "" || topRuleCount(text) < held ? null : text;
}

/** From this length on, a file that is written into a sheet is taken out of it */
const LONG_DATA = 20_000;
const DATA_KINDS: Record<string, string> = {
  "font/ttf": "ttf",
  "font/truetype": "ttf",
  "application/x-font-ttf": "ttf",
  "font/otf": "otf",
  "font/opentype": "otf",
  "font/woff": "woff",
  "font/woff2": "woff2",
  "application/font-woff": "woff",
  "application/font-woff2": "woff2",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * A large file that a sheet holds as text, as a font of several megabytes,
 * becomes a file of the site. As text it is a third larger, and the browser
 * would read all of it again on every start. Null for a small one, or one of
 * a kind that is not known: it stays where it is.
 */
export function fileOfData(address: string): { name: string; bytes: ArrayBuffer } | null {
  if (address.length < LONG_DATA) {
    return null;
  }
  const comma = address.indexOf(",");
  const head = comma === -1 ? "" : address.slice(5, comma).toLowerCase();
  const kind = DATA_KINDS[head.split(";")[0] ?? ""];
  if (kind === undefined || !head.endsWith(";base64")) {
    return null;
  }
  let binary: string;
  try {
    binary = atob(address.slice(comma + 1));
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  // Named by its length and by a part of its start and its end: the same file in two rules is written once
  return { name: `res/${hashOf(String(address.length) + address.slice(comma + 1, comma + 400) + address.slice(-400))}.${kind}`, bytes: bytes.buffer };
}

/** The full address of a file that Obsidian serves itself, or null for what is inline or on the web */
function localAddress(address: string, base: string, doc: Document): string | null {
  if (address === "" || address.startsWith("data:") || address.startsWith("#")) {
    return null;
  }
  if (address.startsWith("blob:")) {
    // Made by the page itself: the page can read it
    return address;
  }
  try {
    const url = new URL(address, base);
    return url.origin === new URL(doc.baseURI).origin ? url.href : null;
  } catch {
    return null;
  }
}
