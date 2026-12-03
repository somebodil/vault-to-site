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
  /** Shows the number of every line, or only of the line under the pointer */
  number(isEvery: boolean): void;
}

/** Where a line is, from the top of what scrolls: all of it, and its first row */
interface Place {
  top: number;
  bottom: number;
  rowTop: number;
  rowHeight: number;
}

/** The room between a number and the note: a folded heading shows its triangle there */
const ROOM = 24;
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
 * The numbers of the lines of a note, at their left, and the lines an
 * address names, marked. A number is a link to its line: a click puts the
 * address of the line in place of the one there is, and copies it.
 *
 * Where a line is is read from the page when a number is to be shown, and
 * read again only when the note changes its size: when a picture arrives, a
 * heading is folded, or the window is made narrower.
 */
export function lineView(host: LineViewHost): LineView {
  const { scroller, sizer } = host;
  let lines: NoteLine[] = [];
  /** False until where the lines are is read, and again when it may have changed */
  let isMeasured = false;
  /** The lines that are seen, in the order of their tops, with their numbers */
  let seen: { line: number; place: Place }[] = [];
  let isEvery = false;
  let marked: LineSpan | null = null;
  /** The line a click without Shift chose: the other end of the lines that Shift chooses */
  let anchor: number | null = null;
  let markedSeen: Element[] = [];
  /** Where the numbers end, from the left of what scrolls, and how wide the widest is */
  const column = { right: 0, width: 0 };

  const layer = el("div", { cls: "v2s-line-numbers", attr: { "aria-hidden": "true" } });
  const pointer = el("a", { cls: "v2s-line-number" });
  scroller.appendChild(layer);

  /** Where what scrolls starts on the screen, as it is scrolled now */
  const origin = (): { x: number; y: number } => {
    const box = scroller.getBoundingClientRect();
    return { x: box.left + scroller.clientLeft - scroller.scrollLeft, y: box.top + scroller.clientTop - scroller.scrollTop };
  };

  /** Reads where the lines are, unless nothing has moved since */
  const measure = (): void => {
    if (isMeasured) {
      return;
    }
    isMeasured = true;
    const at = origin();
    seen = lines.flatMap((line, index) => {
      let top = Infinity;
      let bottom = -Infinity;
      let row: DOMRect | null = null;
      for (const rect of Array.from(rangeOf(line).getClientRects())) {
        if (rect.width === 0 && rect.height === 0) {
          continue;
        }
        row ??= rect;
        top = Math.min(top, rect.top);
        bottom = Math.max(bottom, rect.bottom);
      }
      // A line that is hidden, as under a folded heading, has no place
      return row === null ? [] : [{ line: index + 1, place: { top: top - at.y, bottom: bottom - at.y, rowTop: row.top - at.y, rowHeight: row.height } }];
    });
    seen.sort((a, b) => a.place.top - b.place.top);
    // The numbers end before the note, leaving room for what a heading shows at its left
    const style = getComputedStyle(sizer);
    const content = sizer.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) - at.x;
    column.right = Math.max(content - ROOM, column.width + 2);
  };

  /** How wide the widest number of the note is. With every number shown, the note makes room for them at its left. */
  const widen = (): void => {
    const probe = el("span", { cls: "v2s-line-number", text: "8".repeat(String(lines.length).length) });
    layer.appendChild(probe);
    column.width = probe.getBoundingClientRect().width;
    probe.remove();
    scroller.style.setProperty("--v2s-gutter", `${String(Math.ceil(column.width + ROOM + 8))}px`);
  };

  /** The number of a line that is seen, at the left of its first row */
  const numberEl = (line: number, place: Place, number: HTMLElement = el("a", { cls: "v2s-line-number" })): HTMLElement => {
    number.textContent = String(line);
    number.setAttribute("href", host.address([line, line]));
    number.setAttribute("data-line", String(line));
    number.classList.toggle("is-marked", marked !== null && line >= marked[0] && line <= marked[1]);
    number.style.top = `${String(place.rowTop)}px`;
    number.style.height = `${String(place.rowHeight)}px`;
    number.style.lineHeight = `${String(place.rowHeight)}px`;
    number.style.left = `${String(column.right - column.width)}px`;
    number.style.width = `${String(column.width)}px`;
    return number;
  };

  /** Every number of a line that is seen, where its line is now */
  const drawEvery = (): void => {
    if (!isEvery || lines.length === 0) {
      layer.replaceChildren();
      return;
    }
    measure();
    layer.replaceChildren(...seen.map(({ line, place }) => numberEl(line, place)));
  };

  // A note that changes its size has its lines elsewhere. Read again once for all that changed in a moment.
  let waiting = 0;
  new ResizeObserver(() => {
    isMeasured = false;
    if (isEvery && waiting === 0) {
      waiting = window.requestAnimationFrame(() => {
        waiting = 0;
        drawEvery();
      });
    }
  }).observe(sizer);

  // The number of the line under the pointer, when not every number is shown: read at most once a frame
  let pointerY: number | null = null;
  let frame = 0;
  const showPointer = (): void => {
    frame = 0;
    if (pointerY === null || isEvery || lines.length === 0) {
      return;
    }
    measure();
    const y = pointerY - origin().y;
    // The last line that starts above the pointer, when the pointer is on it
    let low = 0;
    let high = seen.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if ((seen[middle]?.place.top ?? 0) <= y) {
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    const under = seen[high];
    if (under === undefined || y > under.place.bottom) {
      pointer.remove();
      return;
    }
    layer.appendChild(numberEl(under.line, under.place, pointer));
  };
  scroller.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      pointerY = event.clientY;
      frame ||= window.requestAnimationFrame(showPointer);
    },
    { passive: true },
  );
  scroller.addEventListener("pointerleave", () => {
    pointerY = null;
    if (!isEvery) {
      pointer.remove();
    }
  });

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
      isMeasured = false;
      anchor = null;
      layer.replaceChildren();
      widen();
      if (isEvery && lines.length > 0) {
        // Once the note is laid out
        window.requestAnimationFrame(drawEvery);
      }
    },
    mark(span, isBrought) {
      unmark();
      if (span === null || span[0] > lines.length) {
        if (isEvery) {
          drawEvery();
        }
        return;
      }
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
      if (isEvery) {
        layer.querySelectorAll("[data-line]").forEach((number) => {
          const line = Number(number.getAttribute("data-line"));
          number.classList.toggle("is-marked", marked !== null && line >= marked[0] && line <= marked[1]);
        });
      }
    },
    number(every) {
      isEvery = every;
      scroller.classList.toggle("v2s-numbered", every);
      pointer.remove();
      isMeasured = false;
      if (every) {
        widen();
      }
      drawEvery();
    },
  };
}
