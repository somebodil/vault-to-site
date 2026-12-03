import type { NoteLine } from "../lines.ts";
import type { LineSpan } from "../site-format.ts";
import { el } from "./dom.ts";

export interface LineViewHost {
  /** What scrolls the note, with the sizer of the note in it */
  scroller: HTMLElement;
  sizer: HTMLElement;
  /** The address of lines of the note that is shown */
  address(span: LineSpan): string;
  /** Says that the reader chose lines by their numbers: the address names them now, and is copied */
  pick(span: LineSpan): void;
  /** Opens what hides an element, as a folded heading or a closed callout */
  reveal(target: Element): void;
}

export interface LineView {
  /** Takes the lines of the note that was drawn, or none for a page without lines */
  set(lines: NoteLine[]): void;
  /** Marks lines, and brings the first of them into sight when asked. Null marks none. */
  mark(span: LineSpan | null, isBrought: boolean): void;
}

/** The room between a number and the note: a folded heading shows its triangle there */
const ROOM = 24;
/** The least room between a number and the left edge of what scrolls */
const EDGE = 6;
/** What the browser marks the lines with (`::highlight` in viewer.css) */
const HIGHLIGHT = "v2s-lines";
/** Every browser the site is made for has it (README, Browsers). Another one shows no mark. */
const highlights = "highlights" in CSS ? CSS.highlights : null;

/** A line as a range of the page */
function rangeOf(line: NoteLine): Range {
  const range = document.createRange();
  const [startNode, startOffset] = line.start;
  const [endNode, endOffset] = line.end;
  if (startOffset === -1) {
    range.setStartBefore(startNode);
  } else {
    range.setStart(startNode, startOffset);
  }
  if (endOffset === -1) {
    range.setEndAfter(endNode);
  } else {
    range.setEnd(endNode, endOffset);
  }
  return range;
}

/** The pictures, formulas and diagrams of a line without words: what a mark on its words would not show */
function seenOf(line: NoteLine): Element[] {
  if (line.text !== "") {
    return [];
  }
  return [line.start, line.end].filter(([, offset]) => offset === -1).map(([node]) => node as Element);
}

/**
 * The number of every line of a note, at its left, and the lines an address
 * names, marked. A number is a link to its line: a click puts the address of
 * the line in place of the one there is, and copies it.
 *
 * The numbers stand in the room at the left of the note. Where there is not
 * enough of it, as on a phone, the note is given what is missing, and no
 * more: on a wide window it keeps the place Obsidian gives it.
 *
 * The numbers are put where their lines are when the note is drawn, and
 * again when the note or the window changes its size: when a picture
 * arrives, a heading or a callout is folded, or the window is made narrower.
 */
export function lineView(host: LineViewHost): LineView {
  const { scroller, sizer } = host;
  let lines: NoteLine[] = [];
  let marked: LineSpan | null = null;
  /** The line a click without Shift chose: the other end of the lines that Shift chooses */
  let anchor: number | null = null;
  let markedSeen: Element[] = [];
  /** How wide the widest number of the note is */
  let width = 0;
  /** The room given to the note at its left for the numbers, in pixels */
  let given = 0;

  const layer = el("div", { cls: "v2s-line-numbers", attr: { "aria-hidden": "true" } });
  scroller.appendChild(layer);

  const isMarked = (line: number): boolean => marked !== null && line >= marked[0] && line <= marked[1];

  /** Where what scrolls starts on the screen, as it is scrolled now */
  const origin = (): { x: number; y: number } => {
    const box = scroller.getBoundingClientRect();
    return { x: box.left + scroller.clientLeft - scroller.scrollLeft, y: box.top + scroller.clientTop - scroller.scrollTop };
  };

  /**
   * Gives the note the room the numbers need at its left, past what it has.
   * The note keeps its width (its box is sized with its padding), so where
   * it starts does not change with this room.
   */
  const fit = (): void => {
    const need = lines.length === 0 ? 0 : Math.max(0, Math.ceil(EDGE + width + ROOM - (sizer.getBoundingClientRect().left - origin().x)));
    if (need !== given) {
      given = need;
      scroller.style.setProperty("--v2s-gutter", `${String(need)}px`);
      scroller.classList.toggle("v2s-numbered", need > 0);
    }
  };

  /** Every number of a line that is seen, at the left of its first row */
  const draw = (): void => {
    fit();
    if (lines.length === 0) {
      layer.replaceChildren();
      return;
    }
    const at = origin();
    const style = getComputedStyle(sizer);
    const right = sizer.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) - at.x - ROOM;
    const left = `${String(Math.max(right - width, EDGE))}px`;
    const numbers: HTMLElement[] = [];
    lines.forEach((line, index) => {
      // A line that is hidden, as under a folded heading, has no row and no number
      const row = Array.from(rangeOf(line).getClientRects()).find((rect) => rect.width > 0 || rect.height > 0);
      if (row === undefined) {
        return;
      }
      const number = index + 1;
      const link = el("a", { cls: "v2s-line-number", text: String(number), attr: { href: host.address([number, number]), "data-line": String(number), tabindex: "-1" } });
      link.classList.toggle("is-marked", isMarked(number));
      link.style.top = `${String(row.top - at.y)}px`;
      link.style.height = `${String(row.height)}px`;
      link.style.lineHeight = `${String(row.height)}px`;
      link.style.left = left;
      link.style.width = `${String(width)}px`;
      numbers.push(link);
    });
    layer.replaceChildren(...numbers);
  };

  // A note or a window that changes its size has its lines elsewhere: drawn again once for all that changed in a moment
  let waiting = 0;
  const redraw = (): void => {
    waiting ||= window.requestAnimationFrame(() => {
      waiting = 0;
      draw();
    });
  };
  const resized = new ResizeObserver(redraw);
  // The box of the note with its padding: the room given at its left does not change it, and asks for nothing
  resized.observe(sizer, { box: "border-box" });
  resized.observe(scroller);

  layer.addEventListener("click", (event) => {
    const number = event.target instanceof Element ? event.target.closest("[data-line]") : null;
    // With a key held that opens a link elsewhere, the link does what a link does
    if (number === null || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const line = Number(number.getAttribute("data-line"));
    const from = event.shiftKey && anchor !== null ? anchor : line;
    if (!event.shiftKey || anchor === null) {
      anchor = line;
    }
    host.pick([Math.min(from, line), Math.max(from, line)]);
    number.classList.add("is-copied");
    window.setTimeout(() => number.classList.remove("is-copied"), 1200);
  });

  const unmark = (): void => {
    highlights?.delete(HIGHLIGHT);
    markedSeen.forEach((seen) => seen.classList.remove("v2s-line-seen"));
    markedSeen = [];
    marked = null;
  };

  return {
    set(next) {
      unmark();
      lines = next;
      anchor = null;
      layer.replaceChildren();
      // As wide as the widest number, in the font of the numbers
      const probe = el("span", { cls: "v2s-line-number", text: "8".repeat(String(lines.length).length) });
      layer.appendChild(probe);
      width = probe.getBoundingClientRect().width;
      probe.remove();
      // The room now, so that a line brought into sight stays where it was brought; the numbers once the note is laid out
      fit();
      if (lines.length > 0) {
        redraw();
      }
    },
    mark(span, isBrought) {
      unmark();
      if (span !== null && span[0] <= lines.length) {
        marked = [span[0], Math.min(span[1], lines.length)];
        anchor ??= marked[0];
        const ranges: Range[] = [];
        for (const line of lines.slice(marked[0] - 1, marked[1])) {
          const seen = seenOf(line);
          if (seen.length > 0) {
            seen.forEach((element) => element.classList.add("v2s-line-seen"));
            markedSeen.push(...seen);
          } else {
            ranges.push(rangeOf(line));
          }
        }
        if (ranges.length > 0) {
          highlights?.set(HIGHLIGHT, new Highlight(...ranges));
        }
        const first = lines[marked[0] - 1];
        if (isBrought && first !== undefined) {
          const [node] = first.start;
          const element = node instanceof Element ? node : node.parentElement;
          if (element !== null) {
            host.reveal(element);
          }
          // A third down the window, as a line that a search found
          const top = rangeOf(first).getBoundingClientRect().top;
          scroller.scrollTop += top - scroller.getBoundingClientRect().top - scroller.clientHeight / 3;
        }
      }
      layer.querySelectorAll("[data-line]").forEach((number) => number.classList.toggle("is-marked", isMarked(Number(number.getAttribute("data-line")))));
    },
  };
}
