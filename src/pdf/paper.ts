import { readNoteAddress } from "../site-format.ts";
import { el } from "../viewer/dom.ts";
import { classesOf, findHeading, noteBlocks, noteNodes, propertiesView } from "../viewer/note.ts";
import type { PdfJob } from "./job.ts";
import type { Target } from "./sheet.ts";

/**
 * Lays a note out as wide as the paper is, in this frame: with the style
 * sheets of the site, light, with all that can be folded open, and with
 * nothing of it that is only for a screen. What the browser has laid out is
 * then read, line by line (paint.ts).
 */

/** The smallest a table is made to fit the paper, as a part of its size. One that is wider still has its words broken. */
const SMALLEST = 0.62;
/** And the smallest it is made to keep its words whole */
const WHOLE_WORDS = 0.84;
/** A word this long is broken where it has to be, before a table is made smaller for it */
const LONG_WORD = /[^\s]{28,}/;

const HEADINGS = "h1, h2, h3, h4, h5, h6";

export interface Paper {
  /** Holds the blocks of the note */
  note: HTMLElement;
  sourceOf: (image: HTMLImageElement) => Blob | null;
  targetOf: (link: Element) => Target | null;
  headings: { level: number; text: string; element: HTMLElement }[];
}

/** An address as it is written on an element of the note, or empty */
const addressOf = (element: Element, name: string): string => element.getAttribute(name) ?? "";

async function takeSheets(job: PdfJob, own: string): Promise<void> {
  const loading: Promise<void>[] = [];
  for (const sheet of job.sheets) {
    if ("text" in sheet) {
      document.head.appendChild(el("style", { text: sheet.text }));
      continue;
    }
    const link = el("link", { attr: { rel: "stylesheet", href: sheet.address } });
    // One that does not come is no reason to have no PDF
    loading.push(
      new Promise((resolve) => {
        link.addEventListener("load", () => resolve());
        link.addEventListener("error", () => resolve());
      }),
    );
    document.head.appendChild(link);
  }
  document.head.appendChild(el("style", { text: own }));
  await Promise.all(loading);
}

/** What stands for something that paper cannot hold: its name, which leads to it where the site can be opened */
function nameBox(name: string, address: string): HTMLElement {
  return el("span", { cls: "v2s-paper-name" }, [address === "" ? document.createTextNode(name) : el("a", { text: name, attr: { href: address } })]);
}

/**
 * What is no picture, and a picture that cannot be read, gets its name. The
 * pictures lose their address here, before they are on this page and it asks
 * for them, and get what they show with what this gives back.
 */
function takeMedia(note: HTMLElement, job: PdfJob, sources: Map<HTMLImageElement, Blob>): () => Promise<unknown> {
  const showing: (() => Promise<unknown>)[] = [];
  const urls = new Map<Blob, string>();
  const nameOf = (element: Element, address: string): string => {
    const said = job.names.get(address) ?? element.getAttribute("title") ?? element.getAttribute("alt") ?? "";
    return said !== "" ? said : address.startsWith("data:") ? "" : address;
  };
  for (const element of Array.from(note.querySelectorAll("img, audio, video, iframe, webview"))) {
    const address = addressOf(element, "src") || addressOf(element.querySelector("source") ?? element, "src");
    if (element instanceof HTMLImageElement) {
      const source = job.pictures.get(address);
      if (source !== undefined || address.startsWith("data:")) {
        element.removeAttribute("src");
        element.removeAttribute("srcset");
        element.removeAttribute("loading");
        showing.push(() => {
          if (source !== undefined) {
            sources.set(element, source);
            urls.set(source, urls.get(source) ?? URL.createObjectURL(source));
          }
          element.src = source === undefined ? address : (urls.get(source) ?? "");
          return element.decode().catch(() => {
            element.replaceWith(nameBox(nameOf(element, address), ""));
          });
        });
        continue;
      }
    }
    const name = nameOf(element, address);
    if (address === "" || name === "") {
      element.remove();
    } else {
      element.replaceWith(nameBox(name, address));
    }
  }
  return () => Promise.all(showing.map((show) => show()));
}

/** The sign before each item of a list, as an element: a dot, its number, or the box of a task */
function signLists(note: HTMLElement): void {
  for (const list of Array.from(note.querySelectorAll("ul, ol"))) {
    const items = Array.from(list.children).filter((child) => child.localName === "li");
    let deep = 0;
    for (let above = list.parentElement?.closest("ul, ol"); above !== null && above !== undefined; above = above.parentElement?.closest("ul, ol")) {
      deep += above.localName === "ul" ? 1 : 0;
    }
    const isBack = list.hasAttribute("reversed");
    let number = Number(list.getAttribute("start") ?? (isBack ? items.length : 1));
    for (const item of items) {
      const box = item.querySelector<HTMLInputElement>(":scope > input[type='checkbox'], :scope > p:first-child > input[type='checkbox']");
      if (box !== null) {
        box.replaceWith(taskSign(box.checked));
        continue;
      }
      if (list.localName === "ul") {
        item.prepend(el("span", { cls: `v2s-paper-dot mod-${String(Math.min(deep, 2) + 1)}` }));
        continue;
      }
      number = item.hasAttribute("value") ? Number(item.getAttribute("value")) : number;
      item.prepend(el("span", { cls: "v2s-paper-sign", text: `${countedAs(number, list.getAttribute("type") ?? "1")}.` }));
      number += isBack ? -1 : 1;
    }
  }
}

/** A number as a list written in HTML may count: `a`, `A`, `i` or `I` */
function countedAs(number: number, kind: string): string {
  let said = String(number);
  if (kind.toLowerCase() === "a" && number > 0) {
    said = "";
    for (let left = number; left > 0; left = Math.floor((left - 1) / 26)) {
      said = String.fromCharCode(97 + ((left - 1) % 26)) + said;
    }
  } else if (kind.toLowerCase() === "i" && number > 0 && number < 4000) {
    const signs: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    said = "";
    let left = number;
    for (const [value, sign] of signs) {
      said += sign.repeat(Math.floor(left / value));
      left %= value;
    }
  }
  return kind === "A" || kind === "I" ? said.toUpperCase() : said;
}

/** A small drawing of the paper's own */
function sign(name: string, drawing: string): Node {
  const read = new DOMParser().parseFromString(`<svg class="${name}" viewBox="0 0 16 16">${drawing}</svg>`, "text/html");
  return document.adoptNode(read.body.firstChild as Node);
}

const taskSign = (isDone: boolean): Node =>
  sign("v2s-paper-task", isDone
    ? '<circle cx="8" cy="8" r="7.2" style="fill:var(--v2s-accent)"/><path d="M4.8 8.3l2.2 2.2 4.3-4.8" style="fill:none;stroke:#fff;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round"/>'
    : '<circle cx="8" cy="8" r="7.2" style="fill:none;stroke:var(--v2s-text-3);stroke-width:1.4"/>');

/** The values of the properties stand in fields of a form, whose words cannot be read from the page: they become text */
function plainFields(note: HTMLElement): void {
  for (const field of Array.from(note.querySelectorAll("input"))) {
    if (field.type === "checkbox") {
      field.replaceWith(document.createTextNode(field.checked ? "✓" : "–"));
    } else {
      field.replaceWith(el("span", { text: field.getAttribute("value") ?? "" }));
    }
  }
}

/** What of the style of `::before` and `::after` an element takes that stands for one */
const TAKEN = [
  ..."color font-family font-size font-weight font-style line-height letter-spacing text-transform text-decoration-line text-align white-space opacity background-color display position top right bottom left width height vertical-align".split(" "),
  ...["top", "right", "bottom", "left"].flatMap((side) => [`margin-${side}`, `padding-${side}`, `border-${side}-width`, `border-${side}-style`, `border-${side}-color`]),
  ..."border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius box-sizing".split(" "),
];

/**
 * What a style sheet adds before and after an element (`::before`), as an
 * element: a browser says nothing of where it stands. And every text gets a
 * font that the PDF can hold, also where a snippet names another.
 */
function plainStyles(note: HTMLElement): void {
  const changes: (() => void)[] = [];
  for (const element of Array.from(note.querySelectorAll<HTMLElement | SVGElement>("*"))) {
    const style = getComputedStyle(element);
    const [first] = style.fontFamily.split(",");
    if (!first.includes("v2s-")) {
      const isMono = /mono|courier|consolas|menlo/i.test(first);
      changes.push(() => element.style.setProperty("font-family", isMono ? "var(--v2s-mono)" : "var(--v2s-font)", "important"));
    }
    if (!(element instanceof HTMLElement)) {
      continue;
    }
    for (const side of ["::before", "::after"] as const) {
      const added = getComputedStyle(element, side);
      const text = /^"((?:[^"\\]|\\.)*)"$/.exec(added.content)?.[1];
      if (text === undefined || added.display === "none") {
        continue;
      }
      const stand = el("span", { text: text.replace(/\\(["\\])/g, "$1") });
      for (const name of TAKEN) {
        const value = added.getPropertyValue(name);
        // The size of a box in a line is that of its words
        if (!((name === "width" || name === "height") && added.display === "inline")) {
          stand.style.setProperty(name, value);
        }
      }
      changes.push(() => {
        element.classList.add("v2s-paper-was");
        element[side === "::before" ? "prepend" : "append"](stand);
      });
    }
  }
  changes.forEach((change) => change());
}

/** A column that is this wide at most, with every cell on one line, is short */
const SHORT_COLUMN = 130;

/**
 * Keeps the words of short columns on one line, where the long ones have to
 * go on in the next line anyway. A browser gives each column a part of the
 * width by how long its text is, and so a number and a name beside a long
 * text would be broken for a gain of nothing.
 */
function keepShortColumns(table: HTMLTableElement, room: number): void {
  const rows = Array.from(table.rows);
  if (rows.some((row) => Array.from(row.cells).some((cell) => cell.colSpan > 1 || cell.rowSpan > 1))) {
    return;
  }
  table.classList.add("v2s-paper-free");
  const widths = Array.from(rows[0]?.cells ?? []).map((cell) => cell.getBoundingClientRect().width);
  const isWide = table.getBoundingClientRect().width > room;
  table.classList.remove("v2s-paper-free");
  const isShort = widths.map((width) => width <= SHORT_COLUMN);
  const short = widths.reduce((sum, width, at) => sum + (isShort[at] ? width : 0), 0);
  if (!isWide || short > room * 0.6 || isShort.every(Boolean)) {
    return;
  }
  for (const row of rows) {
    Array.from(row.cells).forEach((cell, at) => {
      cell.classList.toggle("v2s-paper-short", isShort[at]);
    });
  }
}

/** Tables that are wider than the paper: long words are broken, then all of it is made smaller */
function fitTables(note: HTMLElement): void {
  for (const table of Array.from(note.querySelectorAll("table"))) {
    const holder = table.parentElement;
    if (holder === null) {
      continue;
    }
    keepShortColumns(table, holder.getBoundingClientRect().width);
    const isWide = (): boolean => table.getBoundingClientRect().width > holder.getBoundingClientRect().width + 1;
    if (!isWide()) {
      continue;
    }
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (LONG_WORD.test(node.nodeValue ?? "")) {
        node.parentElement?.classList.add("v2s-paper-long");
      }
    }
    const fitTo = (least: number): void => {
      for (let fit = 0.95; isWide() && fit >= least; fit -= 0.05) {
        table.style.setProperty("--v2s-paper-fit", String(fit));
      }
    };
    fitTo(WHOLE_WORDS);
    if (isWide()) {
      // Korean words are broken before the table is made small for them
      table.classList.add("v2s-paper-loose");
      table.style.removeProperty("--v2s-paper-fit");
      fitTo(SMALLEST);
    }
    if (isWide()) {
      table.classList.add("v2s-paper-long");
    }
  }
}

/** A diagram that says how wide it is at most, as those of an older Obsidian do, is no wider on paper */
function fitDiagrams(note: HTMLElement): void {
  for (const diagram of Array.from(note.querySelectorAll<SVGElement>(".mermaid > svg"))) {
    const most = diagram.style.maxWidth;
    if (most.endsWith("px")) {
      diagram.style.setProperty("max-width", `min(100%, ${most})`, "important");
    }
  }
}

/** A formula that is wider than the paper is drawn smaller: it cannot go on in the next line */
function fitFormulas(note: HTMLElement): void {
  for (const formula of Array.from(note.querySelectorAll<SVGElement>("mjx-container > svg"))) {
    const holder = formula.closest(".math-block, p, li, td, th, div");
    const { width, height } = formula.getBoundingClientRect();
    const room = holder?.getBoundingClientRect().width ?? 0;
    if (room > 0 && width > room) {
      if (!formula.hasAttribute("viewBox")) {
        // One that is as wide as the note, as with a number at its side, is drawn in pixels: these are its own from here on
        formula.setAttribute("viewBox", `0 0 ${String(width)} ${String(height)}`);
        formula.closest("mjx-container")?.removeAttribute("style");
        formula.classList.add("v2s-paper-fit");
      }
      formula.style.setProperty("width", `${String(room)}px`);
      formula.style.setProperty("height", `${String((height * room) / width)}px`);
    }
  }
}

/** A long text of one element in parts: a browser takes the longer to say where a sign stands, the more lines its text has */
function splitTexts(note: HTMLElement): void {
  const walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
  const long: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if ((node as Text).length > 1500) {
      long.push(node as Text);
    }
  }
  for (let text of long) {
    while (text.length > 1500) {
      const at = text.data.lastIndexOf("\n", 1200);
      const space = at > 200 ? at + 1 : text.data.lastIndexOf(" ", 1200) + 1;
      if (space < 200) {
        break;
      }
      text = text.splitText(space);
    }
  }
}

/** @param own the style sheet of the paper */
export async function layOut(job: PdfJob, own: string, width: number, edge: number, most: number): Promise<Paper> {
  await takeSheets(job, own);
  const { body } = document;
  body.className = "v2s theme-light";
  body.style.setProperty("--v2s-paper-width", `${String(width)}px`);
  body.style.setProperty("--v2s-paper-edge", `${String(edge)}px`);
  body.style.setProperty("--v2s-paper-most", `${String(most)}px`);

  const header = el("div", { cls: "mod-header mod-ui" }, [el("div", { cls: "inline-title", text: job.title })]);
  if (job.note.props.length > 0) {
    header.appendChild(propertiesView(job.note.props, job.icons));
  }
  const sources = new Map<HTMLImageElement, Blob>();
  // Taken before the note is on this page: what it names is not to be asked for again
  const holder = document.implementation.createHTMLDocument("").createElement("div");
  holder.append(header, ...noteBlocks(noteNodes(job.note.html, false)));
  signLists(holder);
  plainFields(holder);
  const showMedia = takeMedia(holder, job, sources);
  const note = el("div", { cls: "markdown-preview-sizer markdown-preview-section" }, Array.from(holder.childNodes));
  for (const details of Array.from(note.querySelectorAll("details"))) {
    details.open = true;
    details.querySelector(":scope > summary")?.prepend(sign("v2s-paper-open", '<path d="M2 4h12l-6 9z" style="fill:var(--v2s-text-3)"/>'));
  }
  const view = el("div", { cls: `markdown-preview-view markdown-rendered ${job.viewClass} ${classesOf(job.note).join(" ")}` }, [note]);
  body.appendChild(el("div", { cls: "v2s-app v2s-paper" }, [view]));
  await showMedia();
  // The fonts of what is shown now, which the frame was given before
  await document.fonts.ready;
  plainStyles(note);
  fitTables(note);
  fitFormulas(note);
  fitDiagrams(note);
  splitTexts(note);

  const own1 = Array.from(note.querySelectorAll<HTMLElement>(HEADINGS)).filter((heading) => heading.closest(".markdown-embed") === null);
  const textOf = (heading: HTMLElement): string => heading.getAttribute("data-heading") ?? heading.textContent.trim();
  const yOf = (element: Element): number => element.getBoundingClientRect().top;
  return {
    note,
    sourceOf: (image) => sources.get(image) ?? null,
    headings: own1.map((heading) => ({ level: Number(heading.localName.charAt(1)), text: textOf(heading), element: heading })),
    targetOf: (link) => {
      const address = (addressOf(link, "href") || addressOf(link, "xlink:href")).trim();
      if (address.startsWith("#/")) {
        const place = readNoteAddress(address);
        if (place.id === job.id) {
          const heading = place.heading === "" ? null : findHeading(own1, textOf, place.heading);
          return { y: heading === null ? 0 : yOf(heading) };
        }
        return job.site === null ? null : { address: job.site + address };
      }
      if (address.startsWith("#")) {
        const place = address.length > 1 ? note.querySelector(`[id="${CSS.escape(address.slice(1))}"]`) : null;
        return place === null ? null : { y: yOf(place) };
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(address)) {
        // What only this device can open says something of the device
        return /^(file|blob|data|javascript|app|capacitor|obsidian):/i.test(address) ? null : { address };
      }
      return address === "" || job.site === null || !job.hasFiles ? null : { address: new URL(address, job.site).href };
    },
  };
}
