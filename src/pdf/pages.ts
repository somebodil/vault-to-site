/**
 * Where a note is cut into pages. Nothing here touches the page of the
 * browser, so it is tested with plain Node.js.
 *
 * A note comes as pieces, from its top to its foot, that are never cut: a
 * line of text, a row of a table, a picture. Each says what it costs to have
 * a page end before it: nothing between two paragraphs, more between the
 * lines of one, and `NEVER` after a heading. The cuts are those that cost the
 * least for the whole note, together with what the room costs that they leave
 * empty at the foot of the pages.
 */

/** A cut that is made only where there is no other way */
export const NEVER = 1_000_000;

export interface Piece {
  /** Where it starts and ends, from the top of the note */
  top: number;
  bottom: number;
  /** What it costs to start a page with it */
  cost: number;
}

/** What a heading stands over: from its own piece up to the piece after the last one */
export interface Section {
  from: number;
  to: number;
}

/** A table whose head is said again on each page it goes on: a page that starts with one of these pieces has it on top */
export interface Repeat {
  from: number;
  to: number;
  top: number;
  bottom: number;
}

/** What a page shows of the note, and what is said again above it */
export interface Page {
  top: number;
  bottom: number;
  repeat: Repeat | null;
}

/**
 * What it costs to cut a section that has room on one page: as much as a
 * page that stays empty by more than a half. A small section costs more: a
 * page that starts with it is hardly emptier.
 */
const CUT_SECTION = 90;
const CUT_SMALL = 60;
/**
 * The cost of the part of a page that stays empty at its foot. Toward a half
 * and from there on, each part costs more than the one before. It is more in the
 * middle of something than before a heading, where a page may well end.
 */
const emptyCost = (part: number, isBeforeSection: boolean): number => (isBeforeSection ? 30 : 60) * part + 1800 * Math.max(0, part - 0.4) ** 2;

/** @param height the room of a page */
export function cutPages(pieces: readonly Piece[], sections: readonly Section[], repeats: readonly Repeat[], height: number): Page[] {
  const count = pieces.length;
  if (count === 0) {
    return [{ top: 0, bottom: 0, repeat: null }];
  }
  /** What it costs to start a page with each piece: its own cost, and that of every section it cuts that has room on one page */
  const costs = pieces.map((piece) => piece.cost);
  for (const { from, to } of sections) {
    const part = (pieces[to - 1].bottom - pieces[from].top) / height;
    if (part <= 1) {
      for (let at = from + 1; at < to; at++) {
        costs[at] += CUT_SECTION + CUT_SMALL * (1 - part);
      }
    }
  }
  const startsSection = new Set(sections.map(({ from }) => from));
  const repeatAt = new Array<Repeat | null>(count).fill(null);
  for (const repeat of repeats) {
    for (let at = repeat.from; at < repeat.to; at++) {
      repeatAt[at] = repeat;
    }
  }
  /** For the note from each piece on: the least it costs, and the piece the page after its first page starts with */
  const least = new Array<number>(count + 1).fill(0);
  const next = new Array<number>(count + 1).fill(count);
  for (let from = count - 1; from >= 0; from--) {
    const repeat = repeatAt[from];
    const room = height - (repeat === null ? 0 : repeat.bottom - repeat.top);
    least[from] = Infinity;
    for (let to = from + 1; to <= count; to++) {
      const used = pieces[to - 1].bottom - pieces[from].top;
      // A piece that is taller than a page is on a page of its own, and is cut there
      if (used > room && to > from + 1) {
        break;
      }
      const empty = Math.max(0, 1 - used / room);
      const cost = to === count ? 0 : emptyCost(empty, startsSection.has(to)) + costs[to] + least[to];
      // Of two that cost the same, the one that fills this page more
      if (cost <= least[from]) {
        least[from] = cost;
        next[from] = to;
      }
    }
  }
  const pages: Page[] = [];
  for (let from = 0; from < count; from = next[from]) {
    const { top } = pieces[from];
    const { bottom } = pieces[next[from] - 1];
    const repeat = repeatAt[from];
    const room = height - (repeat === null ? 0 : repeat.bottom - repeat.top);
    for (let start = top; start === top || start < bottom - 1; start += room) {
      pages.push({ top: start, bottom: Math.min(bottom, start + room), repeat });
    }
  }
  return pages;
}
