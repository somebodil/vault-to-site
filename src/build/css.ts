/**
 * A style sheet read as the text it was written in.
 *
 * A browser can give the rules of a sheet back as text, but not always the
 * text that was written: Chromium gives `border-top: var(--thickness) solid`
 * back as `border-top-width: ; border-top-style: ;`, declarations without a
 * value, and a browser that reads that drops them. So the sheets are taken
 * as they were written, and only cut into rules far enough to leave out
 * what the site does not take.
 */

/** A rule as it was written: what stands before its block and the text inside the block, or a statement that ends with `;` */
interface CssRule {
  prelude: string;
  /** Null for a statement, as `@import "x";` */
  block: string | null;
}

const QUOTE = new Set(['"', "'"]);

/** The place after the string that starts at `at` */
function afterString(text: string, at: number): number {
  const quote = text.charAt(at);
  for (let i = at + 1; i < text.length; i++) {
    const sign = text.charAt(i);
    if (sign === "\\") {
      i++;
    } else if (sign === quote || sign === "\n") {
      return i + 1;
    }
  }
  return text.length;
}

/** The place after the comment that starts at `at` */
function afterComment(text: string, at: number): number {
  const end = text.indexOf("*/", at + 2);
  return end === -1 ? text.length : end + 2;
}

/**
 * The place after `url(...)` that starts at `at`, when the address in it is
 * written without quotes, else -1. Such an address can hold `;`, `{` and `/*`,
 * as one that carries a picture in itself does.
 */
function afterBareUrl(text: string, at: number): number {
  if (text.charCodeAt(at + 3) !== 40 || text.slice(at, at + 4).toLowerCase() !== "url(") {
    return -1;
  }
  let start = at + 4;
  while (start < text.length && /\s/.test(text.charAt(start))) {
    start++;
  }
  if (QUOTE.has(text.charAt(start))) {
    return -1;
  }
  const end = text.indexOf(")", start);
  return end === -1 ? text.length : end + 1;
}

/**
 * Goes through a text from `from` and calls `at` for every sign that stands
 * in the open: not in a string, a comment or an address without quotes, and
 * not after a backslash.
 * `at` answers where to go on, or -1 to end. Comments are given to `skipped`.
 */
function walk(text: string, from: number, at: (sign: string, i: number) => number, skipped?: (start: number, end: number) => void): void {
  let i = from;
  while (i < text.length) {
    const sign = text.charAt(i);
    if (sign === "/" && text.charAt(i + 1) === "*") {
      const end = afterComment(text, i);
      skipped?.(i, end);
      i = end;
    } else if (sign === "\\") {
      // The sign after a backslash is only itself: `\'` in a selector starts no string, and `\{` no block
      i += 2;
    } else if (QUOTE.has(sign)) {
      i = afterString(text, i);
    } else if ((sign === "u" || sign === "U") && afterBareUrl(text, i) !== -1) {
      i = afterBareUrl(text, i);
    } else {
      const next = at(sign, i);
      if (next === -1) {
        return;
      }
      i = next;
    }
  }
}

/** A text without its comments. A comment in a string or in an address is none. */
export function withoutComments(text: string): string {
  if (!text.includes("/*")) {
    return text;
  }
  let out = "";
  let kept = 0;
  walk(
    text,
    0,
    (_sign, i) => i + 1,
    (start, end) => {
      out += text.slice(kept, start) + " ";
      kept = end;
    },
  );
  return out + text.slice(kept);
}

/** Cuts the text of a sheet, or of the block of a rule that holds rules, into its rules */
export function splitRules(text: string): CssRule[] {
  const rules: CssRule[] = [];
  let start = 0;
  let depth = 0;
  let open = 0;
  walk(text, 0, (sign, i) => {
    if (sign === "{") {
      if (depth === 0) {
        open = i;
      }
      depth++;
    } else if (sign === "}") {
      if (depth === 0) {
        // An end without a start: what stood before it is no rule
        start = i + 1;
      } else if (--depth === 0) {
        rules.push({ prelude: withoutComments(text.slice(start, open)).trim(), block: withoutComments(text.slice(open + 1, i)) });
        start = i + 1;
      }
    } else if (sign === ";" && depth === 0) {
      const statement = withoutComments(text.slice(start, i)).trim();
      if (statement !== "") {
        rules.push({ prelude: statement, block: null });
      }
      start = i + 1;
    }
    return i + 1;
  });
  if (depth > 0) {
    // A block that is not closed ends with the sheet, as a browser reads it
    rules.push({ prelude: withoutComments(text.slice(start, open)).trim(), block: withoutComments(text.slice(open + 1)) });
  }
  return rules;
}

/** Rules whose block holds rules again */
const HOLDS_RULES = /^@(media|supports|layer|container|document|scope|starting-style)\b/i;
/** A sheet taken in. An address in quotes may follow `@import` with no space, as a sheet that was made small has it: `@import"x.css"` */
const IMPORT = /^@import(?:\s+url\(\s*(?:"[^"]*"|'[^']*'|[^)]*?)\s*\)|\s*"[^"]*"|\s*'[^']*')/i;

/**
 * The text of a sheet for the site: every rule as it was written, without
 * the line about how the file is stored, which the site says of its own, and
 * without the sheets it takes in, of which a sheet of MathJax has none.
 */
export function rewriteCss(text: string): string {
  let css = "";
  for (const { prelude, block } of splitRules(text)) {
    if (/^@charset\b/i.test(prelude) || (block === null && IMPORT.test(prelude))) {
      continue;
    }
    if (block === null) {
      css += prelude + ";\n";
    } else if (HOLDS_RULES.test(prelude)) {
      const inner = rewriteCss(block);
      if (inner.trim() !== "") {
        css += `${prelude}{\n${inner}}\n`;
      }
    } else {
      css += `${prelude}{${block}}\n`;
    }
  }
  return css;
}

/** How many rules a sheet has at its top, as a browser counts them: without the statements it does not keep as rules */
export function topRuleCount(text: string): number {
  return splitRules(text).filter((rule) => !/^@charset\b/i.test(rule.prelude)).length;
}
