/**
 * Find in files: the lines of the notes that have a query. The texts of a
 * large site arrive in parts, and a search of all of them takes longer than a
 * keystroke may wait, so a search is done a little at a time: it looks at the
 * parts that are there, in their order, lists what it found, and goes on with
 * a part when it arrives. A keystroke that changes the query drops it.
 *
 * Nothing here touches the page, so it is tested with plain Node.js.
 */

import type { Haystack } from "./find.ts";
import { Matcher, sameQuery, type Range, type TextQuery } from "./matcher.ts";

/** A line of a note that has the query */
export interface LineMatch {
  hay: Haystack;
  /**
   * Its place among the lines of the text, from 0. Below `hay.lines` it is a
   * line of the note, whose number in the note is one more; from there on it
   * is a property.
   */
  line: number;
  /** The line, as it is shown */
  text: string;
  /** Where its first match is. A result is shown with the matches around it. */
  first: Range;
}

/** The notes of a part of the text: undefined while it is on its way, null when it could not be loaded */
export type Part = readonly Haystack[] | null | undefined;

/**
 * True if a search for a query needs to look only at the notes that a search
 * for the query of before found: what has the one has the other. That is so
 * for the same query, and for a plain query typed on from the one of before.
 */
export function isNarrower(query: TextQuery, before: TextQuery): boolean {
  if (sameQuery(query, before)) {
    return true;
  }
  return !query.regex && !before.regex && query.matchCase === before.matchCase && before.text.trim() !== "" && query.text.includes(before.text);
}

/**
 * A search for the lines that have a query, in the order of the notes and of
 * their lines. A line is listed once, however many matches it has. The first
 * matching lines are listed; once the list is full, the rest are only
 * counted, which takes less. A line without words, as a picture is, is not
 * one that is found.
 */
export class TextSearch {
  /** The first matching lines that were found so far, up to the limit */
  readonly matches: LineMatch[] = [];
  /** How many matching lines were found so far */
  total = 0;
  /** The notes that have the query, in order. A search for a narrower query needs to look at no other note. */
  readonly found: Haystack[] = [];
  /** True when a part of the text could not be loaded, so the search did not see all of the notes */
  isPartial = false;
  /** True while the search waits for a part of the text that is on its way */
  isWaiting = false;
  /** The note that was looked at last */
  last: Haystack | null = null;
  readonly matcher: Matcher;
  private readonly partOf: (part: number) => Part;
  private readonly partCount: number;
  private readonly isLeftOut: (hay: Haystack) => boolean;
  private readonly limit: number;
  /** Where the search is: the part, and the note in it */
  private part = 0;
  private at = 0;

  /**
   * @param partOf the notes of each part of the text, asked again whenever the search goes on
   * @param isLeftOut true for a note that is not to be looked at
   * @param limit how many matching lines to list
   */
  constructor(matcher: Matcher, partOf: (part: number) => Part, partCount: number, isLeftOut: (hay: Haystack) => boolean, limit: number) {
    this.matcher = matcher;
    this.partOf = partOf;
    this.partCount = matcher.isEmpty ? 0 : partCount;
    this.isLeftOut = isLeftOut;
    this.limit = limit;
  }

  get query(): TextQuery {
    return this.matcher.query;
  }

  /** True once every note was looked at */
  get done(): boolean {
    return this.part >= this.partCount;
  }

  /**
   * Looks at note after note, until all are done, it is time for a pause, or
   * the next part is not there yet.
   *
   * @param isTimeForPause asked after each note. Left out, the search runs as far as it can.
   */
  run(isTimeForPause?: () => boolean): void {
    while (this.part < this.partCount) {
      const notes = this.partOf(this.part);
      this.isWaiting = notes === undefined;
      if (notes === undefined) {
        return;
      }
      if (notes === null || this.at >= notes.length) {
        this.isPartial ||= notes === null;
        this.part++;
        this.at = 0;
        continue;
      }
      const hay = notes[this.at++];
      if (hay !== undefined && !this.isLeftOut(hay)) {
        this.last = hay;
        this.look(hay);
      }
      if (isTimeForPause?.() === true) {
        return;
      }
    }
  }

  private look(hay: Haystack): void {
    const { scan } = this.matcher;
    if (scan === null) {
      this.lookAtEachLine(hay);
      return;
    }
    const { text } = hay;
    scan.lastIndex = 0;
    let line = 0;
    // Where the line that is being looked at starts
    let lineStart = 0;
    while (this.matches.length < this.limit) {
      const found = scan.exec(text);
      if (found === null) {
        return;
      }
      // The line breaks up to the match are counted to know its line
      for (let lineBreak = text.indexOf("\n", lineStart); lineBreak !== -1 && lineBreak < found.index; lineBreak = text.indexOf("\n", lineStart)) {
        line++;
        lineStart = lineBreak + 1;
      }
      const lineEnd = text.indexOf("\n", found.index);
      this.list(hay, line, text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd));
      // On after this line, so that it is listed once
      if (lineEnd === -1) {
        return;
      }
      line++;
      lineStart = lineEnd + 1;
      scan.lastIndex = lineStart;
    }
    // The list is full. A line that is only counted needs no number and no text.
    while (scan.test(text)) {
      this.count(hay);
      const lineEnd = text.indexOf("\n", scan.lastIndex);
      if (lineEnd === -1) {
        return;
      }
      scan.lastIndex = lineEnd + 1;
    }
  }

  /** Tries a regular expression on each line by itself */
  private lookAtEachLine(hay: Haystack): void {
    const { text } = hay;
    let line = 0;
    for (let start = 0; start <= text.length; line++) {
      const lineBreak = text.indexOf("\n", start);
      const end = lineBreak === -1 ? text.length : lineBreak;
      // A line without words is a picture, a formula or a diagram: nothing of it is text
      if (end > start) {
        const lineText = text.slice(start, end);
        if (this.matches.length < this.limit) {
          this.list(hay, line, lineText);
        } else if (this.matcher.test(lineText)) {
          this.count(hay);
        }
      }
      if (lineBreak === -1) {
        return;
      }
      start = lineBreak + 1;
    }
  }

  /** Lists a line if it has a match. What the scan of a plain query finds always has one. */
  private list(hay: Haystack, line: number, text: string): void {
    const first = this.matcher.first(text);
    if (first === null) {
      return;
    }
    this.count(hay);
    this.matches.push({ hay, line, text, first });
  }

  private count(hay: Haystack): void {
    if (this.found[this.found.length - 1] !== hay) {
      this.found.push(hay);
    }
    this.total++;
  }
}

/** Why a query has no results to show */
export type Problem =
  /** The query is a regular expression that is not valid */
  | { kind: "invalid"; reason: string }
  /** The regular expression took too long in a note */
  | { kind: "slow"; id: string }
  /** Matching the regular expression failed, as it can on a line that is too long for the pattern */
  | { kind: "failed"; reason: string };

/** The results for a query: its search, which may still be going on, or why there are none */
export type Results = { search: TextSearch } | { problem: Problem };

/** What a search is run for */
export interface RunnerHost {
  /** The notes of each part of the text, as they are now */
  partOf(part: number): Part;
  partCount: number;
  /** True for a note that is not to be looked at */
  isLeftOut(hay: Haystack): boolean;
  /** Draws the results again: there are more, or the search is over. The list asks for them. */
  listAgain(): void;
}

/** How long a part of a search goes on before it makes room for a keystroke and for the page to be painted */
const SEARCH_PART_MS = 10;
/**
 * How long at least before a list that is not full yet is drawn again with
 * what was found since. Drawing it takes longer than a part of the search, so
 * doing it after every part would hold the search up.
 */
const LIST_AGAIN_MS = 100;
/**
 * How long a regular expression may take in one note. One that tries many ways
 * to match can take minutes, and nothing can stop it while it runs: it is
 * given up after the first note that takes this long, not tried on all of them.
 */
const SLOW_MS = 1000;

/** What is wrong with a regular expression, as the error that the pattern gave tells it */
function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // "Invalid regular expression: /(/giu: Unterminated group"
  return message.slice(message.lastIndexOf(": ") + 1).trim();
}

/**
 * Runs the search of the dialog, a part at a time, with room for whatever
 * else comes up in between, and lists again as it finds more.
 */
export class SearchRunner {
  private readonly host: RunnerHost;
  /** How many matching lines a search lists */
  private readonly limit: number;
  private current: TextSearch | null = null;
  /** A query that was given up, and why. It is not tried again until it changes. */
  private givenUp: { query: TextQuery; problem: Problem } | null = null;
  /** How many matches of the search the list has, and when it got them */
  private listed = 0;
  private listedAt = 0;
  /** Calls what is to be done next after whatever else is waiting, as a keystroke */
  private readonly channel = new MessageChannel();
  private isNextPartCalled = false;

  constructor(host: RunnerHost, limit: number) {
    this.host = host;
    this.limit = limit;
    this.channel.port1.onmessage = () => {
      this.isNextPartCalled = false;
      this.continueSearch();
    };
  }

  /**
   * The results for a query. The first time a query is asked for, its search
   * starts, and it goes on by itself: the list is drawn again when it finds
   * more, and asks for the results then.
   */
  resultsFor(query: TextQuery): Results {
    if (this.givenUp !== null && !sameQuery(this.givenUp.query, query)) {
      this.givenUp = null;
    }
    if (this.givenUp !== null) {
      return { problem: this.givenUp.problem };
    }
    let search = this.current;
    if (search === null || !sameQuery(search.query, query)) {
      let matcher: Matcher;
      try {
        matcher = new Matcher(query);
      } catch (error: unknown) {
        this.current = null;
        return { problem: { kind: "invalid", reason: reasonOf(error) } };
      }
      search = this.searchOn(search, matcher);
      this.current = search;
      this.listed = 0;
      this.searchPart(search);
      if (this.givenUp !== null) {
        // The regular expression failed at once
        return this.resultsFor(query);
      }
    }
    this.listed = search.matches.length;
    this.listedAt = performance.now();
    return { search };
  }

  /** A part of the text arrived, or could not be loaded: a search that waits for it goes on */
  arrived(): void {
    const search = this.current;
    if (search?.isWaiting === true) {
      this.searchPart(search);
      this.listIfDue(search);
    }
  }

  /** The notes to look at changed: the next search starts anew, and looks at the notes it left out before */
  lookAgain(): void {
    this.current = null;
    this.givenUp = null;
  }

  /** Stops searching, as when the dialog closes */
  stop(): void {
    this.current = null;
    this.channel.port1.close();
  }

  /**
   * A new search. When the search of before was over and found everything
   * the new one can, only the notes it found are looked at.
   */
  private searchOn(before: TextSearch | null, matcher: Matcher): TextSearch {
    const { host } = this;
    if (before !== null && before.done && !before.isPartial && isNarrower(matcher.query, before.query)) {
      const found = before.found;
      return new TextSearch(matcher, () => found, 1, () => false, this.limit);
    }
    return new TextSearch(matcher, (part) => host.partOf(part), host.partCount, (hay) => host.isLeftOut(hay), this.limit);
  }

  private continueSearch(): void {
    const search = this.current;
    if (search === null || search.done) {
      return;
    }
    this.searchPart(search);
    this.listIfDue(search);
  }

  /** Lists again when there is more to list and it is time, or once the search is over */
  private listIfDue(search: TextSearch): void {
    if (this.current !== search && this.givenUp === null) {
      return;
    }
    const hasMore = search.matches.length > this.listed;
    const isTime = search.done || search.matches.length >= this.limit || performance.now() - this.listedAt >= LIST_AGAIN_MS;
    if (this.givenUp !== null || (hasMore && isTime) || search.done) {
      this.host.listAgain();
    }
  }

  /**
   * Does a part of a search: it stops after a moment, and the next part comes
   * after whatever came up meanwhile. A search that waits for a part of the
   * text goes on when it arrives.
   */
  private searchPart(search: TextSearch): void {
    const start = performance.now();
    const end = start + SEARCH_PART_MS;
    let noteStart = start;
    try {
      search.run(() => {
        const now = performance.now();
        if (search.query.regex && now - noteStart >= SLOW_MS && search.last !== null) {
          throw new SlowNote(search.last.id);
        }
        noteStart = now;
        return now >= end;
      });
    } catch (error: unknown) {
      this.givenUp = { query: search.query, problem: error instanceof SlowNote ? { kind: "slow", id: error.id } : { kind: "failed", reason: reasonOf(error) } };
      this.current = null;
      return;
    }
    if (!search.done && !search.isWaiting && !this.isNextPartCalled) {
      this.isNextPartCalled = true;
      this.channel.port2.postMessage(null);
    }
  }
}

/** Thrown from a search when a regular expression took too long in a note */
class SlowNote extends Error {
  readonly id: string;
  constructor(id: string) {
    super("slow");
    this.id = id;
  }
}

/** A part of a note: the lines from `first` on */
export interface Excerpt {
  /** The place of the first line among the lines of the text, from 0 */
  first: number;
  lines: string[];
}

/**
 * The lines around a line of a note: of the note for a line of it, and of
 * the properties for a property.
 */
export function excerpt(hay: Haystack, line: number, radius: number): Excerpt {
  const all = hay.text.split("\n");
  const isNote = line < hay.lines;
  const from = isNote ? 0 : hay.lines;
  const to = isNote ? Math.min(hay.lines, all.length) : all.length;
  const first = Math.max(from, line - radius);
  return { first, lines: all.slice(first, Math.min(to, line + radius + 1)) };
}

/** A line as a result shows it, with the parts of it that stand out */
export interface Snippet {
  text: string;
  ranges: Range[];
}

/** How much of a cut line is shown before the match */
const SNIPPET_LEAD = 40;
const ELLIPSIS = "…";

/** True for the second half of a character outside the basic plane */
function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Shortens a line to show it: cut so that the first match is in sight if it is
 * far into a long line, and without the indentation unless told to keep it.
 *
 * A match that a cut goes through is shown whole, as is one that starts in the
 * indentation. Only a match that is longer than the line that is shown is cut.
 * Where the line is cut, an ellipsis stands for what is left out.
 *
 * @param ranges the matches, in order
 * @param length how many characters of the line to show
 */
export function toSnippet(line: string, ranges: readonly Range[], length: number, keepIndentation = false): Snippet {
  const indentation = keepIndentation ? 0 : line.length - line.trimStart().length;
  const firstMatch = ranges[0]?.start ?? indentation;
  // A short line that is shown gets a lead that leaves room for the match
  const lead = Math.min(SNIPPET_LEAD, Math.floor(length / 2));
  const isCut = firstMatch - indentation > length - lead;
  let start = isCut ? firstMatch - lead : indentation;
  const crossing = ranges.find((range) => range.start < start && range.end > start);
  if (crossing !== undefined) {
    start = crossing.start;
  }
  if (start > 0 && isLowSurrogate(line.charCodeAt(start))) {
    // Not half a character
    start--;
  }
  let end = Math.min(start + length, line.length);
  const cut = ranges.find((range) => range.start < end && range.end > end);
  if (cut !== undefined && cut.end - start <= 2 * length) {
    end = cut.end;
  }
  if (end < line.length && isLowSurrogate(line.charCodeAt(end))) {
    end++;
  }
  // The indentation that is left out has no ellipsis
  const prefix = start > indentation ? ELLIPSIS : "";
  const suffix = end < line.length ? ELLIPSIS : "";
  const shift = prefix.length - start;
  return {
    text: prefix + line.slice(start, end) + suffix,
    ranges: ranges
      .filter((range) => (range.start === range.end ? range.start >= start && range.start <= end : range.end > start && range.start < end))
      .map((range) => ({ start: Math.max(range.start, start) + shift, end: Math.min(range.end, end) + shift })),
  };
}
