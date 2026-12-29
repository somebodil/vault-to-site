import { HEADINGS } from "../viewer/note.ts";
import { NEVER, type Piece, type Repeat, type Section } from "./pages.ts";

/**
 * Reads from a note that is laid out what of it is never cut, and what it
 * costs to have a page end between two of them (pages.ts). The numbers are
 * of the same scale as those of an empty foot of a page there: a page that is
 * empty by a half costs about 60.
 */

/** Between the lines of a paragraph */
const LINE = 25;
/** Between the lines of code, and before one that starts a part of it: after an empty line, and not set in */
const CODE_LINE = 12;
const CODE_PART = 3;
/** A line alone at the foot of a page or at its head */
const LONE = 400;
/** After a paragraph that ends with a colon, before what it tells of */
const COLON = 50;
/** Between two items of a list, and between two rows of a table */
const ITEM = 6;
const ROW = 6;
/** Before the second row of a table, and before its last one: a row alone */
const LONE_ROW = 40;
/** Between the text of an item and the list in it */
const INNER = 12;
/** A callout that has room on one page */
const CALLOUT = 300;
/** A block that is short and would be cut: code, a table, a quote, a note in the note */
const SHORT = 60;
/** A list that is short */
const LIST = 25;
/** What part of a page is short */
const SHORT_PART = 0.4;

/** What is one thing, however it is made */
const WHOLE = "svg, img, hr, mjx-container, .math-block, .mermaid, .v2s-paper-name";

/** The heading a block is, or holds alone */
function headingOf(block: Element): Element | null {
  return block.matches(HEADINGS) ? block : block.childElementCount === 1 && block.firstElementChild?.matches(HEADINGS) === true ? block.firstElementChild : null;
}

/** Puts together what lies side by side, as the cells of a row or the signs of a line */
function merged(pieces: Piece[]): Piece[] {
  const sorted = [...pieces].sort((a, b) => a.top - b.top || a.bottom - b.bottom);
  const made: Piece[] = [];
  for (const piece of sorted) {
    const last = made[made.length - 1] as Piece | undefined;
    if (last !== undefined && piece.top < last.bottom - Math.min(1.5, (piece.bottom - piece.top) / 4)) {
      last.bottom = Math.max(last.bottom, piece.bottom);
      last.cost = Math.max(last.cost, piece.cost);
    } else {
      made.push({ ...piece });
    }
  }
  return made;
}

/** The lines of what stands in a line: words, and what stands between them as a picture */
function linesOf(nodes: readonly Node[]): Piece[] {
  const rects: DOMRect[] = [];
  const range = document.createRange();
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      range.selectNodeContents(node);
      rects.push(...Array.from(range.getClientRects()));
    } else if (node instanceof Element) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.position === "absolute") {
        return;
      }
      if (node.matches(WHOLE) || style.display.startsWith("inline-")) {
        rects.push(node.getBoundingClientRect());
      } else {
        node.childNodes.forEach(walk);
      }
    }
  };
  nodes.forEach(walk);
  const lines: Piece[] = [];
  for (const rect of rects.filter((one) => one.height > 0 && one.width > 0).sort((a, b) => a.top - b.top)) {
    const last = lines[lines.length - 1] as Piece | undefined;
    // A sign that is set higher or lower, as the number of a footnote, belongs to the line it touches
    if (last !== undefined && rect.top < last.bottom - Math.min(rect.height, last.bottom - last.top) * 0.35) {
      last.bottom = Math.max(last.bottom, rect.bottom);
    } else {
      lines.push({ top: rect.top, bottom: rect.bottom, cost: LINE });
    }
  }
  lines.forEach((line, at) => {
    if (at === 1 || at === lines.length - 1) {
      line.cost = LONE;
    }
  });
  if (lines.length > 0) {
    lines[0].cost = 0;
  }
  return lines;
}

/** The lines of code: better cut where a part of it starts, and never with a line of it alone */
function codeLines(pre: Element): Piece[] {
  const lines = linesOf([pre]);
  /** Where the parts of it start: after an empty line, with a sign that is not set in */
  const starts: number[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
  let before = "";
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    for (const { 0: found, index } of (before + text).matchAll(/\n[ \t]*\n\S/g)) {
      const at = index + found.length - 1 - before.length;
      if (at >= 0) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        starts.push(range.getBoundingClientRect().top);
      }
    }
    before = (before + text).slice(-200);
  }
  lines.forEach((line, at) => {
    if (at > 0 && line.cost !== LONE) {
      line.cost = starts.some((top) => Math.abs(top - line.top) < 3) ? CODE_PART : CODE_LINE;
    }
  });
  return lines;
}

/** What it costs to cut an element anywhere, beside what each place in it costs */
function costInside(element: Element, height: number, room: number): number {
  const isShort = height < room * SHORT_PART;
  if (element.matches(".callout")) {
    return height <= room ? CALLOUT : 0;
  }
  if (element.matches(".metadata-container")) {
    return height <= room ? SHORT : 0;
  }
  return !isShort ? 0 : element.matches("li") ? 10 : element.matches("ul, ol") ? LIST : element.matches("pre, table, blockquote, .markdown-embed") ? SHORT : 0;
}

/** What it costs to end a page between two blocks that follow each other */
function costBetween(before: Element | null, after: Element | null, parent: Element): number {
  if (before !== null && (headingOf(before) !== null || before.matches(".callout-title, .mod-header, .inline-title, summary, .metadata-properties-heading"))) {
    return NEVER;
  }
  if (parent.matches("ul, ol")) {
    return ITEM;
  }
  if (parent.matches("li")) {
    return INNER;
  }
  const isBefore = after !== null && after.matches(".el-ul, .el-ol, .el-pre, .el-table, ul, ol, pre, table, .el-blockquote, .math-block, .mermaid, .el-div");
  return isBefore && before !== null && /[:：]\s*$/.test(before.textContent) ? COLON : 0;
}

export interface Cut {
  pieces: Piece[];
  sections: Section[];
  repeats: Repeat[];
}

/** @param room how high a page is */
export function piecesOf(note: Element, room: number): Cut {
  const heads: { top: number; bottom: number; end: number }[] = [];

  const tableOf = (table: Element): Piece[] => {
    const rows = Array.from(table.querySelectorAll("tr")).filter((row) => row.closest("table") === table);
    const head = table.querySelector(":scope > thead");
    const pieces: Piece[] = [];
    let afterHead = 0;
    for (const row of rows) {
      const { top, bottom, height } = row.getBoundingClientRect();
      const isHead = head?.contains(row) === true;
      if (height > room * SHORT_PART && !isHead) {
        // A row that is higher than a page has room for is cut between the lines of its cells
        const lines = merged(Array.from(row.children).flatMap((cell) => blockOf(cell)));
        if (lines.length > 0) {
          lines[0].top = Math.min(top, lines[0].top);
          lines[0].cost = ROW;
          lines[lines.length - 1].bottom = Math.max(bottom, lines[lines.length - 1].bottom);
          pieces.push(...lines.map((line, at) => (at === 0 ? line : { ...line, cost: line.cost + LINE })));
        }
      } else {
        pieces.push({ top, bottom, cost: pieces.length > 0 && afterHead === pieces.length ? NEVER : ROW });
      }
      afterHead = isHead ? pieces.length : afterHead;
    }
    for (const at of new Set([afterHead + 1, pieces.length - 1])) {
      if (at > 0 && at < pieces.length) {
        pieces[at].cost = Math.max(pieces[at].cost, LONE_ROW);
      }
    }
    const box = table.getBoundingClientRect();
    if (head !== null && afterHead > 0) {
      const own = head.getBoundingClientRect();
      if (own.height < room / 4) {
        heads.push({ top: own.top, bottom: own.bottom, end: box.bottom });
      }
    }
    return pieces;
  };

  /** What of an element is never cut, from its top to its foot */
  const blockOf = (element: Element): Piece[] => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    if (style.display === "none" || style.position === "absolute" || box.height === 0) {
      return [];
    }
    if (element.matches(WHOLE)) {
      // Of a diagram or a formula, what is drawn, without the room around it
      const { top, bottom } = (element.matches("div") ? (element.querySelector("svg") ?? element) : element).getBoundingClientRect();
      return [{ top, bottom, cost: 0 }];
    }
    let pieces: Piece[] = [];
    if (element.localName === "table") {
      pieces = tableOf(element);
    } else if (element.localName === "pre") {
      pieces = codeLines(element);
    } else {
      /** What follows each other in a line, until a block comes */
      let inline: Node[] = [];
      let before: Element | null = null;
      const isBeside = style.display.includes("flex") || style.display.includes("grid");
      const take = (own: Piece[], after: Element | null): void => {
        if (own.length > 0) {
          if (pieces.length > 0) {
            own[0].cost = Math.max(own[0].cost, costBetween(before, after, element));
          }
          pieces.push(...own);
        }
      };
      const flush = (): void => {
        if (inline.length > 0) {
          const lines = linesOf(inline);
          take(lines, null);
          inline = [];
        }
      };
      for (const child of Array.from(element.childNodes)) {
        if (child instanceof Element) {
          const { display, position } = getComputedStyle(child);
          if (display === "none" || position === "absolute") {
            continue;
          }
          if (!display.startsWith("inline")) {
            flush();
            take(blockOf(child), child);
            before = child;
            continue;
          }
        }
        inline.push(child);
      }
      flush();
      pieces = isBeside ? merged(pieces) : pieces;
    }
    if (pieces.length === 0) {
      return [];
    }
    const cost = costInside(element, box.height, room);
    if (cost > 0) {
      pieces.forEach((piece, at) => {
        piece.cost += at === 0 ? 0 : cost;
      });
    }
    // The ground and the edges of a box belong to its first piece and to its last
    if (style.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderBottomWidth) > 0) {
      pieces[0].top = Math.min(pieces[0].top, box.top);
      pieces[pieces.length - 1].bottom = Math.max(pieces[pieces.length - 1].bottom, box.bottom);
    }
    return pieces;
  };

  const blocks = Array.from(note.children);
  const pieces: Piece[] = [];
  const starts: { at: number; level: number }[] = [];
  let before: Element | null = null;
  for (const block of blocks) {
    const own = blockOf(block);
    if (own.length === 0) {
      continue;
    }
    if (pieces.length > 0) {
      own[0].cost = Math.max(own[0].cost, costBetween(before, block, note));
    }
    const heading = headingOf(block);
    if (heading !== null) {
      starts.push({ at: pieces.length, level: Number(heading.localName.charAt(1)) });
    }
    pieces.push(...own);
    before = block;
  }
  const whole = merged(pieces);
  // What was put together has other numbers: a section is found again by where it starts
  const pieceAt = (top: number): number => {
    const found = whole.findIndex((piece) => piece.bottom > top + 0.5);
    return found === -1 ? whole.length : found;
  };
  const sections = starts.map(({ at, level }, index): Section => {
    const next = starts.slice(index + 1).find((other) => other.level <= level);
    return { from: pieceAt(pieces[at].top), to: next === undefined ? whole.length : pieceAt(pieces[next.at].top) };
  });
  return {
    pieces: whole,
    sections: sections.filter(({ from, to }) => to > from),
    repeats: heads.map(({ top, bottom, end }) => ({ from: pieceAt(bottom), to: pieceAt(end), top, bottom })),
  };
}
