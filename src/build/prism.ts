/**
 * The colors of code. Obsidian lends the Prism it colors code with
 * (`loadPrism`), but does not promise what that is: a newer Obsidian could
 * lend another one, or nothing. So the build takes it only as far as it is
 * the Prism it knows, and draws code without colors where it is not. A
 * change there never makes a note fail. It knows nothing about Obsidian, so
 * its tests run with plain Node.js.
 */

/** What the build uses of Prism: the languages it knows, and how it splits code into its parts */
export interface Prism {
  languages: Record<string, unknown>;
  tokenize(text: string, grammar: unknown): unknown;
}

/** A part of code: its text, or a token with its kinds, as `keyword`, and what is in it */
export type CodePart = string | { kinds: string[]; content: CodePart[] };

/** What Obsidian lent, when it is a Prism as the build knows one; null for anything else */
export function prismOf(lent: unknown): Prism | null {
  if (typeof lent !== "object" || lent === null) {
    return null;
  }
  const { languages, tokenize } = lent as { languages?: unknown; tokenize?: unknown };
  return typeof languages === "object" && languages !== null && typeof tokenize === "function" ? (lent as Prism) : null;
}

/**
 * The code in its parts, as Prism splits it in its language: one part, the
 * code as it is, where there is no Prism, where Prism does not know the
 * language, and where what it gives back is not what Prism gives, or is not
 * the code as it was written.
 */
export function codeParts(code: string, lang: string, prism: Prism | null): CodePart[] {
  if (prism === null || lang === "") {
    return [code];
  }
  try {
    const grammar = prism.languages[lang.toLowerCase()];
    if (typeof grammar !== "object" || grammar === null) {
      return [code];
    }
    const parts = partsOf(prism.tokenize(code, grammar));
    return parts !== null && textOf(parts) === code ? parts : [code];
  } catch {
    // A language Prism cannot read this code in
    return [code];
  }
}

/** Tokens as Prism gives them, as parts; null when they are not that */
function partsOf(tokens: unknown): CodePart[] | null {
  const parts: CodePart[] = [];
  for (const token of Array.isArray(tokens) ? (tokens as unknown[]) : [tokens]) {
    if (typeof token === "string") {
      parts.push(token);
      continue;
    }
    if (typeof token !== "object" || token === null) {
      return null;
    }
    const { type, alias, content } = token as { type?: unknown; alias?: unknown; content?: unknown };
    const aliases: unknown[] = alias === undefined ? [] : Array.isArray(alias) ? (alias as unknown[]) : [alias];
    const inner = partsOf(content);
    if (typeof type !== "string" || !aliases.every((one): one is string => typeof one === "string") || inner === null) {
      return null;
    }
    parts.push({ kinds: [type, ...aliases], content: inner });
  }
  return parts;
}

/** The text of parts, as it was written */
function textOf(parts: CodePart[]): string {
  return parts.map((part) => (typeof part === "string" ? part : textOf(part.content))).join("");
}
