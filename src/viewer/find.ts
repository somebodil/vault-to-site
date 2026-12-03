/** Finding notes by name, and the texts that Find in files looks through. Nothing here touches the page, so it is tested with plain Node.js. */

/** A text in lower case, as names and texts are compared: made once for a name, not at every key */
export const foldName = (text: string): string => text.toLowerCase();

/**
 * How well a name fits what was typed: 0 for not at all, more for better.
 * The whole name is best, then a name that starts with it, a word that starts
 * with it, the letters next to each other anywhere, and last the letters in
 * order with others between them. Both are folded already (`foldName`), and
 * what was typed is trimmed.
 */
export function foldedNameScore(q: string, n: string): number {
  if (q === "") {
    return 0;
  }
  if (n === q) {
    return 5;
  }
  if (n.startsWith(q)) {
    return 4;
  }
  const at = n.indexOf(q);
  if (at > 0) {
    return /[\s\-_/.]/.test(n.charAt(at - 1)) ? 3 : 2;
  }
  let from = 0;
  for (const char of q) {
    if (char === " ") {
      continue;
    }
    const found = n.indexOf(char, from);
    if (found === -1) {
      return 0;
    }
    from = found + 1;
  }
  return 1;
}

/** The text of a note, as Find in files looks through it (text-search.ts) */
export interface Haystack {
  id: string;
  /** Its lines, each a line of the note as the site counts them (lines.ts), and after them its properties */
  text: string;
  /** How many of its first lines are lines of the note: what follows them is not on a line of its own */
  lines: number;
}

/**
 * The numbers of the parts of the texts that are not there, of as many parts
 * as the site has: the ones to ask for. A part is kept at its number.
 */
export function missingParts(parts: readonly unknown[], count: number): number[] {
  const missing: number[] = [];
  for (let part = 0; part < count; part++) {
    if (parts[part] === undefined) {
      missing.push(part);
    }
  }
  return missing;
}

