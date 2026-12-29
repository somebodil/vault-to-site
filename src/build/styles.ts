import { fromBase64 } from "../lock.ts";
import { hashOf } from "./ids.ts";

/**
 * What stands in the place of an address that is taken out of a style. It gives nothing, and a browser
 * does not ask anything for it or say that it failed.
 */
export const EMPTY_URL = 'url("data:,")';
/** An address in a style, in any of the three ways it is written. `url` may be in capital letters. */
export const URL_IN_CSS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi;

/** `image-set(...)`, whose pictures may be addresses in quotes alone, without `url`. A part in brackets in it, as `url(...)` or `type(...)`, is taken whole. */
const IMAGE_SET = /image-set\((?:[^()"']|"[^"]*"|'[^']*'|\((?:[^()"']|"[^"]*"|'[^']*')*\))*\)/gi;
const BRACKETS_OR_TEXT = /\((?:[^()"']|"[^"]*"|'[^']*')*\)|"[^"]*"|'[^']*'/g;

/** A style with every address of an `image-set` written with `url`, so that `URL_IN_CSS` finds it */
export function withUrls(css: string): string {
  return css.replace(IMAGE_SET, (set) => "image-set(" + set.slice("image-set(".length, -1).replace(BRACKETS_OR_TEXT, (part) => (part.startsWith("(") ? part : `url(${part})`)) + ")");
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
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(address.slice(comma + 1));
  } catch {
    return null;
  }
  // Named by its length and by a part of its start and its end: the same file in two rules is written once
  return { name: `res/${hashOf(String(address.length) + address.slice(comma + 1, comma + 400) + address.slice(-400))}.${kind}`, bytes: bytes.buffer };
}
