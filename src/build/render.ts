import { type App, type CachedMetadata, Component, getIcon, MarkdownRenderer, parseLinktext, resolveSubpath, type TFile } from "obsidian";
import { noteLines, readNote } from "../lines.ts";
import { mediaKind, noteAddress, titleOf } from "../site-format.ts";
import { nameOf } from "../select/ticks.ts";
import { mathDrawer, type MathNode } from "./math.ts";
import { type CodePart, codeParts, type Prism } from "./prism.ts";
import { LINK_BASE, type NoteMeta, type Piece, type Prepared, prepareSource, type Span, TOKEN } from "./source.ts";
import { EMPTY_URL } from "./styles.ts";
import { shownWords } from "./words.ts";

/** What the drawing of a note needs to know of the site */
export interface RenderContext {
  app: App;
  /** The notes of the site: path to id */
  noteIds: ReadonlyMap<string, string>;
  /** The other files of the site: path to where they are in the site */
  assets: ReadonlyMap<string, string>;
  /** The file of the vault that an address inside Obsidian shows, or null */
  resourceToPath: (url: string) => string | null;
  /** An element of the page of Obsidian, out of sight, to draw in */
  stage: HTMLElement;
  /** The addresses in `assets`, as a set: an address of the site is one of these */
  made: ReadonlySet<string>;
  /** The classes of the view of a note in the site, which an embedded note has as well */
  viewClass: string;
  /** The Prism Obsidian lends, which colors code; null where it lent none the build knows (prism.ts) */
  prism: Prism | null;
}

/** A note as the site holds it */
interface Rendered {
  /** The note, drawn for the site, as XML: see `serialize` */
  html: string;
  /** False when the time for a note ran out while a part of it had not arrived */
  isWhole: boolean;
  /** The words of it, a line of text for each of its lines (lines.ts): what the search of the site looks through */
  text: string;
  /** How many lines it has */
  lines: number;
}

/** The drawing of one note, with the notes it embeds */
interface Drawing {
  context: RenderContext;
  /** What everything Obsidian draws for the note belongs to: unloaded when the note is done */
  component: Component;
  /** Draws the formulas of the note, those of its embeds as well, in their order */
  math: ReturnType<typeof mathDrawer>;
  /** The id of the note in the site: it starts the ids of its footnotes */
  id: string;
  /** How many parts have been drawn: the note, and each note it embeds */
  parts: number;
  isWhole: boolean;
}

/** On what the build has made itself while a note is drawn: a link or a picture with an address of the site already */
const MADE = "data-v2s-made";
/** On what was emptied because it is not part of the site */
const LEFT_OUT = "v2s-left-out";
/** How deep notes are drawn inside each other by embeds. Deeper, an embed is a link to its note. */
const MOST_EMBEDS_DEEP = 5;

/**
 * Draws a note for the site.
 *
 * Obsidian draws the Markdown of the note (`MarkdownRenderer.render`), and
 * the build relies on what it promises of that: a paragraph, a list, a
 * heading, a link with its address. What is Obsidian's own, a link to a note,
 * an embed, a tag, a footnote, a formula, a callout, a block of code, is
 * found in the source (source.ts) and drawn by the build in the place of its
 * token. So the site does not change when Obsidian changes how it draws
 * them.
 *
 * Nothing that points outside the site is kept: a link, an embed or a
 * picture leads somewhere only when that is part of the site.
 */
export async function renderNote(file: TFile, text: string, context: RenderContext): Promise<Rendered> {
  const component = new Component();
  component.load();
  const drawing: Drawing = { context, component, math: mathDrawer(), id: context.noteIds.get(file.path) ?? "", parts: 0, isWhole: true };
  try {
    const host = await drawPart(drawing, file, text, null, [placeOf(file.path, "")]);
    try {
      await pictureCanvases(host);
      finish(host, context);
      const html = serialize(host);
      // Counted in the note as the site reads it back, so that the search and the site count the same lines
      const lines = noteLines(readNote(html).childNodes);
      return { html, isWhole: drawing.isWhole, text: lines.map((line) => line.text).join("\n"), lines: lines.length };
    } finally {
      host.remove();
    }
  } finally {
    component.unload();
  }
}

/** How often, and how many times at most, what is on the canvases of a note is looked at, until it stays the same */
const CANVAS_WAIT = 100;
const CANVAS_LOOKS = 20;

/**
 * Makes each canvas the picture it shows, as one that a plugin draws a chart
 * on: what is drawn on a canvas is not part of the page, and the site would
 * show it empty. What is on them is taken once it stays the same, as a chart
 * that moves into place stops, and after two seconds at most. A canvas that
 * may not be read, which has a picture of another site on it, stays as it is.
 */
async function pictureCanvases(host: HTMLElement): Promise<void> {
  const canvases = Array.from(host.querySelectorAll("canvas"));
  if (canvases.length === 0) {
    return;
  }
  const read = (canvas: HTMLCanvasElement): string | null => {
    try {
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  };
  let seen = canvases.map(read);
  for (let looks = 0; looks < CANVAS_LOOKS; looks++) {
    await new Promise((resolve) => window.setTimeout(resolve, CANVAS_WAIT));
    const now = canvases.map(read);
    const isSame = now.every((picture, at) => picture === seen[at]);
    seen = now;
    if (isSame) {
      break;
    }
  }
  canvases.forEach((canvas, at) => {
    const picture = seen[at];
    if (picture === null || picture === undefined) {
      return;
    }
    const img = createEl("img", { attr: { src: picture } });
    for (const name of ["class", "style", "role", "aria-label"]) {
      const value = canvas.getAttribute(name);
      if (value !== null) {
        img.setAttribute(name, value);
      }
    }
    // As large as it was shown; a canvas that was not shown, as large as it was drawn
    if (canvas.style.width === "") {
      const isShown = canvas.clientWidth > 0;
      img.setAttrs({ width: isShown ? canvas.clientWidth : canvas.width, height: isShown ? canvas.clientHeight : canvas.height });
    }
    canvas.replaceWith(img);
  });
}

/** A note, or a part of it, as a place an embed shows: an embed of a place it is drawn inside of would be drawn without end */
const placeOf = (path: string, subpath: string): string => `${path}#${subpath}`;

/**
 * Draws a note, or the part of it that `range` says, with the notes it
 * embeds. Returns an element of the stage that holds it, for the caller to
 * take it from and remove.
 */
async function drawPart(drawing: Drawing, file: TFile, text: string, range: Span | null, chain: readonly string[]): Promise<HTMLElement> {
  const { app, stage } = drawing.context;
  const cache = app.metadataCache.getFileCache(file);
  const meta = metaOf(cache, text);
  const prepared = prepareSource(text, meta, range ?? undefined);
  const body = range ?? { from: meta.frontmatter?.to ?? 0, to: text.length };
  // The ids of the footnotes of a part are its own: a note can show another, and itself, more than once
  const key = drawing.parts === 0 ? drawing.id : `${drawing.id}-${String(drawing.parts)}`;
  drawing.parts++;

  // The blocks of code and the footnotes are drawn each by itself, while the rest is drawn
  const codes = Promise.all(prepared.pieces.map((piece) => (piece.kind === "code" ? drawCode(drawing, piece, file.path) : Promise.resolve(null))));
  codes.catch(() => undefined);
  const notes = prepared.notes.length > 0 ? drawNotes(drawing, prepared, file.path, key) : Promise.resolve(null);
  notes.catch(() => undefined);
  const host = stage.createDiv();
  try {
    await drawMarkdown(drawing, prepared.markdown, host, file.path);
    normalizeBreaks(host);
    nameHeadings(host, cache, body);
    markTasks(host, cache, body);
    const section = await notes;
    if (section !== null) {
      host.appendChild(section);
    }
    await placePieces(drawing, host, prepared.pieces, await codes, file.path, key, chain);
    return host;
  } catch (error) {
    host.remove();
    throw error;
  }
}

/**
 * What the metadata of Obsidian says of a note, with offsets for places.
 * Thrown when it was read from another text than this: the note has changed
 * since, and Obsidian has not read it again yet.
 */
function metaOf(cache: CachedMetadata | null, text: string): NoteMeta {
  const span = (item: { position: { start: { offset: number }; end: { offset: number } } }): Span => ({ from: item.position.start.offset, to: item.position.end.offset });
  const linked = (link: { link: string; original: string; displayText?: string; position: { start: { offset: number }; end: { offset: number } } }) => ({
    ...span(link),
    link: link.link,
    original: link.original,
    displayText: link.displayText ?? link.link,
  });
  const meta: NoteMeta = {
    frontmatter: cache?.frontmatterPosition === undefined ? null : span({ position: cache.frontmatterPosition }),
    sections: (cache?.sections ?? []).map((section) => ({ ...span(section), type: section.type })),
    links: (cache?.links ?? []).map(linked),
    embeds: (cache?.embeds ?? []).map(linked),
    tags: (cache?.tags ?? []).map((tag) => ({ ...span(tag), tag: tag.tag })),
    footnotes: (cache?.footnotes ?? []).map((note) => ({ ...span(note), id: note.id })),
    footnoteRefs: (cache?.footnoteRefs ?? []).map((ref) => ({ ...span(ref), id: ref.id })),
    referenceLinks: (cache?.referenceLinks ?? []).map((definition) => ({ ...span(definition), id: definition.id, link: definition.link })),
  };
  if ([...meta.links, ...meta.embeds].some((link) => text.slice(link.from, link.to) !== link.original)) {
    throw new Error("Obsidian has not read the note since it last changed. Build again in a moment.");
  }
  return meta;
}

/** Has Obsidian draw Markdown into `el`, and waits until what it drew stops changing */
async function drawMarkdown(drawing: Drawing, markdown: string, el: HTMLElement, sourcePath: string): Promise<void> {
  await inTime(MarkdownRenderer.render(drawing.context.app, markdown, el, sourcePath, drawing.component));
  // What a plugin adds to a paragraph after it is drawn, as a query in a line
  await quiet(el, () => false, 60);
}

/** The longest Obsidian is given to draw one thing. Another plugin that never answers would hold the build for good. */
const LONGEST_DRAW = 60_000;

function inTime(drawing: Promise<void>): Promise<void> {
  let timer = 0;
  const late = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error("Obsidian did not finish drawing it."));
    }, LONGEST_DRAW);
  });
  return Promise.race([drawing, late]).finally(() => window.clearTimeout(timer));
}

/**
 * Waits until `el` stops changing: what a plugin draws arrives after the
 * drawing has ended. `isWaiting` says that something has not arrived yet, as
 * a diagram without its picture.
 *
 * @param wait how long without a change is taken as the end, in milliseconds
 * @returns false when the time ran out while something was waited for
 */
function quiet(el: HTMLElement, isWaiting: () => boolean, wait: number): Promise<boolean> {
  // How long what is waited for may take. Counted in looks, not on the clock: while many notes are drawn at
  // a time, a look comes late, and a diagram that Obsidian has not got to yet is not given up.
  const MOST_LOOKS = Math.ceil(4000 / wait);
  const LONGEST = 30_000;
  let looks = 0;
  return new Promise((resolve) => {
    let timer = 0;
    const finish = (): void => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.clearTimeout(last);
      resolve(!isWaiting());
    };
    const look = (): void => {
      if (isWaiting() && ++looks < MOST_LOOKS) {
        timer = window.setTimeout(look, wait);
        return;
      }
      finish();
    };
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, wait);
    });
    observer.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    timer = window.setTimeout(look, wait);
    const last = window.setTimeout(finish, LONGEST);
  });
}

/** What a break of a line does not need a `<br>` next to: the start or the end of a block, or a break already */
const BREAKS = new Set(["br", "p", "div", "ul", "ol", "li", "blockquote", "pre", "table", "thead", "tbody", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "section", "details", "summary", "figure", "figcaption", "dl", "dt", "dd"]);
/** Where a break of a line is part of what is written */
const VERBATIM = "pre, code, textarea, script, style, svg, mjx-container";

/**
 * Makes every break of a line inside a paragraph a break in the page, as
 * Obsidian shows a note as it comes. With "Strict line breaks" set, Obsidian
 * draws such a break as a space; a site does not depend on the settings of
 * the Obsidian that built it.
 */
function normalizeBreaks(root: HTMLElement): void {
  const texts: Text[] = [];
  const walker = activeDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue?.includes("\n") === true && node.parentElement?.closest(VERBATIM) === null) {
      texts.push(node as Text);
    }
  }
  const isBreak = (node: Node | null): boolean => node === null || (node.nodeType === Node.ELEMENT_NODE && BREAKS.has((node as Element).localName));
  for (const text of texts) {
    const lines = text.data.split("\n");
    const nodes: (Node | string)[] = [];
    lines.forEach((line, at) => {
      if (at > 0) {
        const isAtStart = at === 1 && lines[0] === "";
        const isAtEnd = at === lines.length - 1 && line === "";
        if (!((isAtStart && isBreak(text.previousSibling)) || (isAtEnd && isBreak(text.nextSibling)))) {
          nodes.push(createEl("br"));
        }
        nodes.push("\n");
      }
      if (line !== "") {
        nodes.push(line);
      }
    });
    text.replaceWith(...nodes);
  }
}

/**
 * Gives every heading the text it was written with, as `data-heading`: the
 * site finds a heading by it, and the list of headings of a note comes from
 * the metadata of Obsidian (site.ts). A heading the metadata lists is one
 * outside quotes and lists, in the order of the note; another, as one in a
 * callout, has its words.
 */
function nameHeadings(host: HTMLElement, cache: CachedMetadata | null, body: Span): void {
  const all = Array.from(host.querySelectorAll("h1, h2, h3, h4, h5, h6"));
  const own = all.filter((heading) => heading.parentElement === host);
  const listed = (cache?.headings ?? []).filter((heading) => heading.position.start.offset >= body.from && heading.position.end.offset <= body.to);
  const isSame = own.length === listed.length && own.every((heading, at) => heading.localName === `h${String(listed[at]?.level)}`);
  for (const heading of all) {
    const at = own.indexOf(heading);
    const written = isSame && at !== -1 ? listed[at]?.heading : undefined;
    heading.setAttribute("data-heading", written === undefined ? (heading.textContent ?? "").trim() : shownWords(written));
  }
}

/**
 * Marks the items of lists that are tasks, with the sign in their box as it
 * was written: `[x]`, and also `[-]` or `[?]`, which a theme or a snippet
 * can draw in a way of its own. The metadata of Obsidian lists every item of
 * a list, in the order of the note. Where what was drawn has other items, as
 * a list written in HTML, a box that is ticked is `x`.
 */
function markTasks(host: HTMLElement, cache: CachedMetadata | null, body: Span): void {
  const items = Array.from(host.querySelectorAll("li"));
  const boxes = items.map((item) => item.querySelector<HTMLInputElement>(":scope > input[type='checkbox'], :scope > p:first-child > input[type='checkbox']:first-child"));
  const listed = (cache?.listItems ?? []).filter((item) => item.position.start.offset >= body.from && item.position.end.offset <= body.to);
  const isSame = items.length === listed.length && boxes.every((box, at) => (box !== null) === (listed[at]?.task !== undefined));
  items.forEach((item, at) => {
    const box = boxes[at];
    const task = isSame ? listed[at]?.task : box === null ? undefined : box.checked ? "x" : " ";
    if (task === undefined || box === null) {
      return;
    }
    const isChecked = task !== " ";
    item.addClass("task-list-item");
    item.toggleClass("is-checked", isChecked);
    item.setAttribute("data-task", isChecked ? task : "");
    item.parentElement?.addClass("contains-task-list");
    box.addClass("task-list-item-checkbox");
    box.toggleAttribute("checked", isChecked);
  });
}

/**
 * Draws the footnotes of a part, to go after it, in the order of their
 * numbers. Each is drawn by itself, all at the same time: Obsidian takes a
 * while to draw one, and each is waited on a while after that (`drawMarkdown`).
 */
async function drawNotes(drawing: Drawing, prepared: Prepared, sourcePath: string, key: string): Promise<HTMLElement> {
  // How many references there are to each, by its number
  const references = new Map<number, number>();
  for (const piece of prepared.pieces) {
    if (piece.kind === "footnote" && piece.number !== null) {
      references.set(piece.number, (references.get(piece.number) ?? 0) + 1);
    }
  }
  const drawn = prepared.notes.map((note) => drawAside(drawing, note.markdown, sourcePath));
  for (const nodes of drawn) {
    nodes.catch(() => undefined);
  }
  const section = createEl("section", { cls: "footnotes" });
  section.createEl("hr");
  const list = section.createEl("ol");
  for (const [at, note] of prepared.notes.entries()) {
    const id = `fn-${String(note.number)}-${key}`;
    const item = list.createEl("li", { attr: { id, "data-footnote-id": id } });
    // In their order: of the footnotes that could not be drawn, the first fails the part
    item.append(...(await drawn[at]));
    // The way back to each place it is referred to, at the end of its last paragraph
    const last = item.lastElementChild;
    for (let again = 0; again < Math.max(1, references.get(note.number) ?? 0); again++) {
      (last?.localName === "p" ? last : item).createEl("a", { cls: "footnote-backref footnote-link", text: "↩︎", attr: { href: `#${footnoteRefId(note.number, again, key)}` } });
    }
  }
  return section;
}

/** Has Obsidian draw Markdown out of sight, by itself, and gives what it drew */
async function drawAside(drawing: Drawing, markdown: string, sourcePath: string): Promise<ChildNode[]> {
  const box = drawing.context.stage.createDiv();
  try {
    await drawMarkdown(drawing, markdown, box, sourcePath);
    normalizeBreaks(box);
    return Array.from(box.childNodes);
  } finally {
    box.remove();
  }
}

/** Languages whose block Obsidian draws from other notes: the lines a search finds, the notes of a base */
const LEFT_OUT_CODE = new Set(["query", "base"]);

/**
 * Draws a block of code. Obsidian draws it first, by itself: what is a
 * diagram or the block of a plugin, it draws as such, and that is taken as
 * it is. What it draws as plain code is drawn here, with the colors of Prism
 * and a button that copies it, and so is a block of which nothing at all has
 * come in time: a site shows its code, not an empty place.
 */
async function drawCode(drawing: Drawing, piece: Extract<Piece, { kind: "code" }>, sourcePath: string): Promise<HTMLElement> {
  const lang = piece.lang;
  if (LEFT_OUT_CODE.has(lang.toLowerCase())) {
    const block = createDiv({ cls: `block-language-${lang}` });
    emptyOut(block);
    return block;
  }
  const box = drawing.context.stage.createDiv();
  try {
    // Of backticks, or of tildes for a language with a backtick in it, which may not follow backticks. Longer than any
    // run of the same mark in the code, so that the code cannot end it.
    const mark = lang.includes("`") ? "~" : "`";
    const fence = mark.repeat(Math.max(3, ...Array.from(piece.code.matchAll(mark === "~" ? /~+/g : /`+/g), (run) => run[0].length + 1)));
    const lines = piece.isEmpty === true ? "" : `${piece.code}\n`;
    await inTime(MarkdownRenderer.render(drawing.context.app, `${fence}${lang}\n${lines}${fence}`, box, sourcePath, drawing.component));
    if (box.childElementCount === 1 && box.firstElementChild?.localName === "pre") {
      return codeBlock(piece, drawing.context.prism);
    }
    const isDiagram = lang === "mermaid";
    const showsNothing = (): boolean => (box.textContent ?? "").trim() === "" && box.querySelector("svg, img, canvas, iframe, video, audio") === null;
    const isWaiting = (): boolean => (isDiagram ? box.querySelector("svg") === null : showsNothing());
    if (!(await quiet(box, isWaiting, 120))) {
      drawing.isWhole = false;
    }
    // Nothing came, not even a box with something in it: at most the empty box Obsidian makes for the block
    if (showsNothing() && box.querySelectorAll("*").length <= 1) {
      return codeBlock(piece, drawing.context.prism);
    }
    const block = createDiv({ cls: isDiagram ? "mermaid" : `block-language-${lang}` });
    // What Obsidian drew is put in a block of the build's own. A single box around it is left out.
    const only = box.firstElementChild;
    const inner = box.childElementCount === 1 && only !== null && Array.from(box.childNodes).every((node) => node === only || (node.textContent ?? "").trim() === "") ? only : box;
    block.append(...Array.from(inner.childNodes));
    return block;
  } finally {
    box.remove();
  }
}

/** A block of plain code, as Obsidian shows one: its words colored by Prism, with a button that copies it */
function codeBlock(piece: Extract<Piece, { kind: "code" }>, prism: Prism | null): HTMLElement {
  const cls = piece.lang === "" ? undefined : `language-${piece.lang}`;
  const pre = createEl("pre", { cls });
  const code = pre.createEl("code", { cls });
  appendParts(code, codeParts(piece.code, piece.lang, prism));
  if (piece.isEmpty !== true) {
    code.appendText("\n");
  }
  const copy = pre.createEl("button", { cls: "copy-code-button", attr: { "aria-label": "Copy" } });
  const icon = getIcon("copy");
  if (icon === null) {
    copy.setText("Copy");
  } else {
    copy.appendChild(icon);
  }
  return pre;
}

function appendParts(el: HTMLElement, parts: CodePart[]): void {
  for (const part of parts) {
    if (typeof part === "string") {
      el.appendText(part);
    } else {
      appendParts(el.createSpan({ cls: ["token", ...part.kinds].join(" ") }), part.content);
    }
  }
}

/** Every token in the text of `root`, each made a text of its own, in the order of the page */
function splitTokens(root: HTMLElement): { piece: number; node: Text }[] {
  const texts: Text[] = [];
  const walker = activeDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue?.includes("\uE000") === true) {
      texts.push(node as Text);
    }
  }
  const found: { piece: number; node: Text }[] = [];
  for (const text of texts) {
    const nodes = text.data
      .split(/(\uE000\d+\uE001)/)
      .filter((part) => part !== "")
      .map((part) => {
        const node = activeDocument.createTextNode(part);
        const number = /^\uE000(\d+)\uE001$/.exec(part)?.[1];
        if (number !== undefined) {
          found.push({ piece: Number(number), node });
        }
        return node;
      });
    text.replaceWith(...nodes);
  }
  return found;
}

/** Puts in the place of each token and each address of the build what it stands for */
async function placePieces(drawing: Drawing, host: HTMLElement, pieces: Piece[], codes: (HTMLElement | null)[], sourcePath: string, key: string, chain: readonly string[]): Promise<void> {
  const { context } = drawing;
  putBackWritten(host, pieces);
  for (const words of Array.from(host.querySelectorAll(`a[href^="${LINK_BASE}"]`))) {
    const piece = pieces[Number((words.getAttribute("href") ?? "").slice(LINK_BASE.length))];
    if (piece?.kind === "link") {
      words.replaceWith(linkTo(piece, words, sourcePath, context));
    } else {
      words.replaceWith(...Array.from(words.childNodes));
    }
  }
  const embeds: { node: Text; piece: Extract<Piece, { kind: "embed" }> }[] = [];
  const callouts: { node: Text; piece: Extract<Piece, { kind: "callout" }> }[] = [];
  const referred = new Map<number, number>();
  for (const { piece: number, node } of splitTokens(host)) {
    const piece = pieces[number];
    if (piece === undefined) {
      node.remove();
    } else if (piece.kind === "tag") {
      node.replaceWith(createEl("a", { cls: "tag", text: piece.tag, attr: { "data-v2s-tag": piece.tag } }));
    } else if (piece.kind === "footnote") {
      node.replaceWith(piece.number === null ? piece.original : footnoteRef({ ...piece, number: piece.number }, key, referred));
    } else if (piece.kind === "math") {
      // A formula of its own lines is a block in the place of its fence. One in a line stays there, as a block
      // too if it is written `$$...$$`: Obsidian draws no break of the line after that one.
      const box = piece.isBlock ? createDiv({ cls: "math math-block" }) : createSpan({ cls: piece.display ? "math math-block" : "math math-inline" });
      box.appendChild(mathElement(drawing.math(piece.tex, piece.display), false));
      if (piece.isBlock) {
        placeInFence(host, node, box);
      } else {
        node.replaceWith(box);
        if (piece.display) {
          dropBreakAfter(box);
        }
      }
    } else if (piece.kind === "code") {
      placeInFence(host, node, codes[number] ?? createDiv());
    } else if (piece.kind === "embed") {
      embeds.push({ node, piece });
    } else if (piece.kind === "callout") {
      callouts.push({ node, piece });
    } else {
      node.replaceWith(piece.written);
    }
  }
  for (const { node, piece } of callouts) {
    makeCallout(node, piece);
  }
  // What a plugin drew, and what Obsidian drew that the metadata does not list. Before the embeds, which are done with that already.
  tidyOthers(host, sourcePath, context);
  // A token that stands in an attribute, as in the heading of a section, is what it stands for as text
  host.querySelectorAll("*").forEach((el) => {
    for (const attribute of Array.from(el.attributes)) {
      if (attribute.value.includes("\uE000")) {
        el.setAttribute(attribute.name, attribute.value.replace(TOKEN, (_whole, number: string) => writtenOf(pieces[Number(number)])));
      }
    }
  });
  // One after the other, in the order of the note: the formulas of an embedded note follow those before it
  for (const { node, piece } of embeds) {
    node.replaceWith(await drawEmbed(drawing, piece, sourcePath, chain));
  }
}

/** A piece as it was written, where it can only stand as text */
function writtenOf(piece: Piece | undefined): string {
  switch (piece?.kind) {
    case undefined:
      return "";
    case "link":
      return piece.written;
    case "embed":
      return piece.original;
    case "tag":
      return piece.tag;
    case "footnote":
      return piece.original;
    case "math":
      return piece.display ? `$$${piece.tex}$$` : `$${piece.tex}$`;
    case "callout":
      return `[!${piece.type}]${piece.fold}`;
    case "code":
      return piece.code;
  }
}

/**
 * Puts back what a link was written as, where Obsidian left the address of
 * the build as text: in a block of HTML, Markdown is not read.
 */
function putBackWritten(host: HTMLElement, pieces: Piece[]): void {
  const base = LINK_BASE.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const standIn = new RegExp(`\\[(?:\\\\.|[^\\]\\\\\\n])*\\]\\(${base}(\\d+)\\)|${base}(\\d+)`, "g");
  const walker = activeDocument.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue?.includes(LINK_BASE) === true) {
      node.nodeValue = node.nodeValue.replace(standIn, (whole, inLink: string | undefined, alone: string | undefined) => {
        const number = inLink ?? alone ?? "";
        const piece = pieces[Number(number)];
        if (piece?.kind !== "link") {
          return whole;
        }
        return inLink !== undefined && piece.written.startsWith("[[") ? piece.written : whole.replace(LINK_BASE + number, () => piece.written);
      });
    }
  }
}

/** True for an address with a scheme, as `https:` or `mailto:`: one that is not a path of the vault */
const hasScheme = (address: string): boolean => /^[a-z][a-z0-9+.-]*:/i.test(address);

/** The file a link of a note leads to, or null */
function fileOf(link: string, sourcePath: string, app: App): TFile | null {
  if (link === "") {
    return app.vault.getFileByPath(sourcePath);
  }
  const found = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
  if (found !== null || !link.includes("%")) {
    return found;
  }
  // A link of Markdown has its spaces written as %20
  try {
    return app.metadataCache.getFirstLinkpathDest(decodeURIComponent(link), sourcePath);
  } catch {
    return null;
  }
}

/** A link with the words of `words`: to a note of the site, to a file of it, out of the site, or to nothing that the site has */
function linkTo(piece: Extract<Piece, { kind: "link" }>, words: Element, sourcePath: string, context: RenderContext): HTMLElement {
  const link = createEl("a", { attr: { [MADE]: "" } });
  link.append(...Array.from(words.childNodes));
  if (hasScheme(piece.link)) {
    // What leads into Obsidian or to a file of the device loses its address at the end (`dropInnerAddresses`)
    link.addClass("external-link");
    link.setAttrs({ href: piece.link, target: "_blank", rel: "noopener" });
    return link;
  }
  link.addClass("internal-link");
  leadTo(link, piece.link, sourcePath, context);
  return link;
}

/** Has a link lead where `linktext` leads in the vault when that is part of the site, to a note or a file, and nowhere otherwise */
function leadTo(link: HTMLElement, linktext: string, sourcePath: string, context: RenderContext): void {
  const { path, subpath } = parseLinktext(linktext);
  const target = fileOf(path, sourcePath, context.app)?.path;
  const noteId = target === undefined ? undefined : context.noteIds.get(target);
  const asset = target === undefined ? undefined : context.assets.get(target);
  if (noteId !== undefined) {
    link.setAttribute("href", noteAddress(noteId, headingOf(subpath)));
  } else if (asset !== undefined) {
    link.setAttrs({ href: asset, target: "_blank" });
  } else {
    // The words of the link are part of the note and stay. Where it led does not.
    link.addClass("is-unresolved");
  }
}

/** The heading a link ends with. A link to a block has none: it leads to the note. */
export function headingOf(subpath: string): string {
  if (subpath === "" || subpath.includes("^")) {
    return "";
  }
  return subpath.slice(subpath.lastIndexOf("#") + 1);
}

/**
 * A reference to a footnote, as Obsidian draws one. One that refers to it
 * again is numbered on: `[1-1]`, `[1-2]`.
 */
function footnoteRef(piece: Extract<Piece, { kind: "footnote" }> & { number: number }, key: string, referred: Map<number, number>): HTMLElement {
  const { number } = piece;
  const again = referred.get(number) ?? 0;
  referred.set(number, again + 1);
  const id = footnoteRefId(number, again, key);
  const ref = createEl("sup", { cls: "footnote-ref", attr: { id, "data-footnote-id": id } });
  // Its name as written, `2` of `[^2]`
  const name = /^\[\^(.*)\]$/.exec(piece.original)?.[1] ?? String(number);
  ref.createEl("a", { cls: "footnote-link", text: `[${String(number)}${again === 0 ? "" : `-${String(again)}`}]`, attr: { href: `#fn-${String(number)}-${key}`, "data-footref": name } });
  return ref;
}

/** The id of a reference to a footnote, of the one that refers to it for the time after `again` others */
const footnoteRefId = (number: number, again: number, key: string): string => `fnref-${String(number)}${again === 0 ? "" : `-${String(again)}`}-${key}`;

/** Puts a block in the place of the fence that stands for it, whose first line is its token (source.ts) */
function placeInFence(host: HTMLElement, node: Text, block: HTMLElement): void {
  const fence = node.parentElement?.closest("pre");
  if (fence !== null && fence !== undefined && host.contains(fence)) {
    fence.replaceWith(block);
  } else {
    placeBlock(node, block);
  }
}

/** Takes away the break of the line right after a formula in a line, and the line break of the text after it */
function dropBreakAfter(box: HTMLElement): void {
  const next = box.nextSibling;
  if (next?.nodeName !== "BR") {
    return;
  }
  const after = next.nextSibling;
  next.remove();
  if (after?.nodeType === Node.TEXT_NODE && (after.nodeValue ?? "").startsWith("\n")) {
    after.nodeValue = (after.nodeValue ?? "").slice(1);
    if (after.nodeValue === "") {
      after.remove();
    }
  }
}

/** True for a break of a line, and for a text that is only room */
const isBlankNode = (node: ChildNode | null): node is ChildNode => node !== null && (node.nodeName === "BR" || (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === ""));

/** The paragraph a token is all of, or null */
function paragraphOf(node: Text): HTMLElement | null {
  const parent = node.parentElement;
  return parent?.localName === "p" && Array.from(parent.childNodes).every((other) => other === node || isBlankNode(other)) ? parent : null;
}

/**
 * Puts a block of code where its token is, as a block: in the source, it
 * was on lines of its own, as in an item of a list right after its text. A
 * token that is all of its paragraph gives the paragraph up. One inside a
 * paragraph ends it, and what follows it is a paragraph of its own. The
 * breaks of the lines next to it go.
 */
function placeBlock(node: Text, block: HTMLElement): void {
  const paragraph = paragraphOf(node);
  if (paragraph !== null) {
    paragraph.replaceWith(block);
    return;
  }
  const parent = node.parentElement;
  if (parent?.localName === "p") {
    const rest = createEl("p");
    for (const attribute of Array.from(parent.attributes)) {
      rest.setAttribute(attribute.name, attribute.value);
    }
    while (node.nextSibling !== null) {
      rest.appendChild(node.nextSibling);
    }
    node.remove();
    while (isBlankNode(parent.lastChild)) {
      parent.lastChild.remove();
    }
    while (isBlankNode(rest.firstChild)) {
      rest.firstChild.remove();
    }
    parent.after(block);
    if (rest.hasChildNodes()) {
      block.after(rest);
    }
    if (!parent.hasChildNodes()) {
      parent.remove();
    }
    return;
  }
  for (const step of ["previousSibling", "nextSibling"] as const) {
    let other = node[step];
    while (other !== null && other.nodeType === Node.TEXT_NODE && (other.textContent ?? "").trim() === "") {
      other = other[step];
    }
    if (other?.nodeName === "BR") {
      other.remove();
    }
  }
  node.replaceWith(block);
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** A formula as MathJax drew it (math.ts), as elements of the page */
function mathElement(node: MathNode, isSvg: boolean): Node {
  if (typeof node === "string") {
    return activeDocument.createTextNode(node);
  }
  const inSvg = isSvg || node.name === "svg";
  const el = inSvg ? activeDocument.createElementNS(SVG_NS, node.name) : activeDocument.createElement(node.name);
  for (const [name, value] of node.attributes) {
    // The namespace is the element's own
    if (name !== "xmlns" && !name.startsWith("xmlns:")) {
      el.setAttribute(name, value);
    }
  }
  for (const child of node.children) {
    el.appendChild(mathElement(child, inSvg));
  }
  return el;
}

/** The icon of each kind of callout, as Obsidian's documentation shows them: the Lucide names, the later name first */
const CALLOUT_ICONS: [string[], string[]][] = [
  [["note"], ["pencil"]],
  [["abstract", "summary", "tldr"], ["clipboard-list"]],
  [["info"], ["info"]],
  [["todo"], ["circle-check", "check-circle-2"]],
  [["tip", "hint", "important"], ["flame"]],
  [["success", "check", "done"], ["check"]],
  [["question", "help", "faq"], ["circle-help", "help-circle"]],
  [["warning", "caution", "attention"], ["triangle-alert", "alert-triangle"]],
  [["failure", "fail", "missing"], ["x"]],
  [["danger", "error"], ["zap"]],
  [["bug"], ["bug"]],
  [["example"], ["list"]],
  [["quote", "cite"], ["quote"]],
];

function calloutIcon(type: string): SVGSVGElement | null {
  const names = CALLOUT_ICONS.find(([types]) => types.includes(type))?.[1] ?? ["pencil"];
  for (const name of names) {
    const icon = getIcon(name);
    if (icon !== null) {
      return icon;
    }
  }
  return null;
}

/**
 * Makes the quote whose first paragraph starts with the token a callout:
 * that paragraph is its title, the rest what it holds. A token that is not at
 * the start of a quote is what it was written as.
 */
function makeCallout(node: Text, piece: Extract<Piece, { kind: "callout" }>): void {
  const first = node.parentElement;
  const quote = first?.parentElement;
  if (first === null || quote === null || quote === undefined || quote.localName !== "blockquote" || quote.firstElementChild !== first || first.firstChild !== node) {
    node.replaceWith(writtenOf(piece));
    return;
  }
  node.remove();
  const callout = createDiv({ cls: "callout", attr: { "data-callout": piece.type, "data-callout-fold": piece.fold, "data-callout-metadata": piece.metadata } });
  callout.toggleClass("is-collapsible", piece.fold !== "");
  callout.toggleClass("is-collapsed", piece.fold === "-");
  const title = callout.createDiv({ cls: "callout-title" });
  const icon = calloutIcon(piece.type);
  const iconBox = title.createDiv({ cls: "callout-icon" });
  if (icon !== null) {
    iconBox.appendChild(icon);
  }
  const inner = title.createDiv({ cls: "callout-title-inner" });
  const start = first.firstChild;
  if (start?.nodeType === Node.TEXT_NODE) {
    start.textContent = (start.textContent ?? "").trimStart();
  }
  if ((first.textContent ?? "").trim() === "" && first.querySelector("img, svg, mjx-container") === null) {
    inner.setText(piece.type.charAt(0).toUpperCase() + piece.type.slice(1));
  } else {
    inner.append(...Array.from(first.childNodes));
  }
  if (piece.fold !== "") {
    const fold = title.createDiv({ cls: "callout-fold" });
    fold.toggleClass("is-collapsed", piece.fold === "-");
    const chevron = getIcon("chevron-down");
    if (chevron !== null) {
      fold.appendChild(chevron);
    }
  }
  first.remove();
  const content = callout.createDiv({ cls: "callout-content" });
  content.append(...Array.from(quote.childNodes));
  if (piece.fold === "-") {
    content.hide();
  }
  quote.replaceWith(callout);
}

/** What an embed of a note, a picture or another file is drawn as */
async function drawEmbed(drawing: Drawing, piece: Extract<Piece, { kind: "embed" }>, sourcePath: string, chain: readonly string[]): Promise<HTMLElement> {
  const { app, noteIds, assets, viewClass } = drawing.context;
  const { path, subpath } = parseLinktext(piece.link);
  const target = fileOf(path, sourcePath, app);
  const leftOut = (cls: string): HTMLElement => {
    const embed = createSpan({ cls: `internal-embed ${cls}` });
    emptyOut(embed);
    return embed;
  };
  if (target === null) {
    // A file that is not there is an attachment that is empty, as Obsidian draws it; a note, one that is not made
    return leftOut(/\.(?!md$)[^./]+$/i.test(path) ? "file-embed mod-empty-attachment" : "markdown-embed inline-embed is-unresolved");
  }
  if (target.extension === "md") {
    const id = noteIds.get(target.path);
    if (id === undefined) {
      return leftOut("markdown-embed inline-embed");
    }
    const embed = createSpan({ cls: "internal-embed markdown-embed inline-embed is-loaded", attr: { src: piece.link, alt: piece.displayText, "data-v2s-open": id } });
    embed.createDiv({ cls: "embed-title markdown-embed-title" });
    const view = embed.createDiv({ cls: "markdown-embed-content" }).createDiv({ cls: `markdown-preview-view markdown-rendered ${viewClass}` });
    const cache = app.metadataCache.getFileCache(target);
    const found = subpath === "" || cache === null ? null : resolveSubpath(cache, subpath);
    // Of a part that is not there, Obsidian shows the whole note
    const place = placeOf(target.path, found === null ? "" : subpath);
    if (chain.includes(place) || chain.length > MOST_EMBEDS_DEEP) {
      // An embed of a place it is inside of, or one too deep: a link to the note
      view.createEl("p").createEl("a", { cls: "internal-link", text: titleOf(target.path), attr: { href: noteAddress(id, found === null ? "" : headingOf(subpath)), [MADE]: "" } });
      return embed;
    }
    const text = await app.vault.cachedRead(target);
    const range = found === null ? null : { from: found.start.offset, to: found.end?.offset ?? text.length };
    const part = await drawPart(drawing, target, text, range, [...chain, place]);
    view.append(...Array.from(part.childNodes));
    part.remove();
    return embed;
  }
  const asset = assets.get(target.path);
  if (asset === undefined) {
    return leftOut("file-embed");
  }
  const name = nameOf(target.path);
  const kind = mediaKind(target.path);
  if (kind === "image") {
    // `![[picture.png|300]]`, `![[picture.png|300x200]]`, `![words|300](picture.png)`
    const size = /^(?:(.*)\|)?(\d+)(?:x(\d+))?$/.exec(piece.displayText);
    const alt = size === null ? piece.displayText : (size[1] ?? name);
    const sized: Record<string, string> = size === null ? {} : { width: size[2] ?? "", ...(size[3] === undefined ? {} : { height: size[3] }) };
    const embed = createSpan({ cls: "internal-embed media-embed image-embed is-loaded", attr: { src: piece.link, alt, ...sized } });
    embed.createEl("img", { attr: { src: asset, alt, ...sized, [MADE]: "" } });
    return embed;
  }
  if (kind === "audio" || kind === "video") {
    const embed = createSpan({ cls: `internal-embed media-embed ${kind}-embed is-loaded`, attr: { src: piece.link, alt: piece.displayText } });
    embed.createEl(kind, { attr: { src: asset, controls: "", ...(kind === "audio" ? { controlslist: "nodownload" } : {}), [MADE]: "" } });
    return embed;
  }
  if (kind === "pdf") {
    // Obsidian shows a PDF with a viewer of its own. A browser has one too.
    const embed = createSpan({ cls: "internal-embed pdf-embed is-loaded", attr: { src: piece.link, alt: piece.displayText } });
    embed.createEl("iframe", { cls: "v2s-pdf", attr: { src: asset, title: name, [MADE]: "" } });
    return embed;
  }
  // A canvas, a base or another file: it is part of the site, so there is a link to it
  const embed = createSpan({ cls: "internal-embed file-embed mod-generic is-loaded" });
  embed.createEl("a", { cls: "internal-link", text: name, attr: { href: asset, target: "_blank", [MADE]: "" } });
  return embed;
}

/**
 * Makes what the build has not drawn itself fit for the site: the links and
 * pictures that a plugin draws, as in a table of a query, and those that
 * Obsidian draws without the metadata listing them. A link leads where it
 * leads in the vault when that is part of the site, and nowhere otherwise.
 */
function tidyOthers(host: HTMLElement, sourcePath: string, context: RenderContext): void {
  for (const link of Array.from(host.querySelectorAll<HTMLElement>(`a.internal-link:not([${MADE}]), a[data-href]:not([${MADE}])`))) {
    const linktext = link.getAttribute("data-href") ?? link.getAttribute("href") ?? "";
    for (const name of ["href", "data-href", "target", "rel", "aria-label", "title", "data-tooltip-position"]) {
      link.removeAttribute(name);
    }
    link.setAttribute(MADE, "");
    link.addClass("internal-link");
    leadTo(link, linktext, sourcePath, context);
  }
  for (const tag of Array.from(host.querySelectorAll(`a.tag:not([${MADE}])`))) {
    tag.setAttribute("data-v2s-tag", tag.textContent ?? "");
    tag.removeAttribute("href");
  }
  for (const link of Array.from(host.querySelectorAll(`a[href]:not([${MADE}])`))) {
    if (hasScheme(link.getAttribute("href") ?? "")) {
      link.addClass("external-link");
      link.setAttrs({ target: "_blank", rel: "noopener" });
    }
  }
  for (const el of Array.from(host.querySelectorAll<HTMLElement>(`img[src]:not([${MADE}]), audio[src]:not([${MADE}]), video[src]:not([${MADE}]), source[src]:not([${MADE}])`))) {
    const src = el.getAttribute("src") ?? "";
    const path = context.resourceToPath(src);
    const asset = path === null ? undefined : context.assets.get(path);
    el.setAttribute(MADE, "");
    if (asset !== undefined) {
      el.setAttribute("src", asset);
    } else if (path !== null || !isFromTheWeb(src)) {
      emptyOut(el);
    }
  }
}

/** A picture that a note takes from the web stays where it is. Anything else that is not a file of the site goes. */
function isFromTheWeb(src: string): boolean {
  if (src.startsWith("data:")) {
    return true;
  }
  try {
    const url = new URL(src);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin !== window.location.origin;
  } catch {
    return false;
  }
}

/** The last of it, for the whole note with what it embeds: nothing is left that could run script or lead out of the site unasked */
function finish(host: HTMLElement, context: RenderContext): void {
  disarm(host);
  dropOtherAddresses(host, context);
  dropInnerAddresses(host);
  host.querySelectorAll(`[${MADE}]`).forEach((el) => el.removeAttribute(MADE));
}

/** Characters that XML does not allow. A note can hold them; the site leaves them out. */
// eslint-disable-next-line no-control-regex -- the control characters are what is looked for
const NOT_IN_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/**
 * Writes what was drawn as XML, not as HTML.
 *
 * An embedded note is a block inside a paragraph, as Obsidian draws it too.
 * Made with script that is fine, but written as HTML and read again by a
 * browser, the paragraph ends where the block starts, and the embed is empty
 * with its text after it. XML is read back exactly as it was written.
 */
function serialize(host: HTMLElement): string {
  const serializer = new XMLSerializer();
  let xml = "";
  host.childNodes.forEach((node) => {
    xml += serializer.serializeToString(node);
  });
  return xml.replace(NOT_IN_XML, "");
}

/**
 * Takes out what could run script or reach outside the page. Obsidian cleans
 * what it draws already; this is for what a plugin may add after that.
 */
function disarm(host: HTMLElement): void {
  host.querySelectorAll("script, base, meta, link, object, embed, applet").forEach((el) => el.remove());
  host.querySelectorAll("*").forEach((el) => {
    for (const attribute of Array.from(el.attributes)) {
      const name = attribute.name.toLowerCase();
      const isAddress = name === "href" || name === "src" || name === "xlink:href" || name === "action" || name === "formaction";
      if (name.startsWith("on") || name === "srcdoc" || (isAddress && /^\s*(javascript|vbscript):/i.test(attribute.value))) {
        el.removeAttribute(attribute.name);
      }
    }
  });
}

/**
 * An address that leads into the running Obsidian or to a file of the
 * device. `obsidian://` is one of them: it opens a note by the name of the
 * vault and the path of the note.
 */
const INNER_AT_START = /^\s*(app|capacitor|file|obsidian):/i;
/** The same further inside a value, as in a style or in a list of pictures of several sizes */
const INNER_INSIDE = /(^|[\s"'(,])(app|capacitor|file|obsidian):\/\/|\/_capacitor_file_\//i;
/** Attributes whose whole value is one address. An address of the web may hold another address as a part of it, and is left alone. */
const ONE_ADDRESS = new Set(["href", "src", "poster", "data", "action", "formaction", "cite", "xlink:href"]);

/**
 * Takes out every address that only works inside Obsidian. The pictures and
 * links of the site have theirs already; what is left of this kind would be
 * dead in the site, and it holds the path of the vault on the device.
 */
function dropInnerAddresses(host: HTMLElement): void {
  host.querySelectorAll("*").forEach((el) => {
    for (const attribute of Array.from(el.attributes)) {
      const isOne = ONE_ADDRESS.has(attribute.name.toLowerCase());
      if (isOne ? INNER_AT_START.test(attribute.value) || attribute.value.includes("/_capacitor_file_/") : INNER_INSIDE.test(attribute.value)) {
        el.removeAttribute(attribute.name);
      }
    }
  });
}

/** An address with a scheme, as `https:` or `mailto:`, that does not lead into Obsidian, to a file of the device, or to script */
const OUTER_ADDRESS = /^\s*(?!(?:app|capacitor|file|obsidian|javascript|vbscript|data|blob):)[a-z][a-z0-9+.-]*:/i;
/** Every attribute of HTML and of a drawing whose value is an address */
const ADDRESS_ATTRIBUTES = new Set([
  "href",
  "xlink:href",
  "src",
  "poster",
  "data",
  "action",
  "formaction",
  "cite",
  "background",
  "longdesc",
  "ping",
  "manifest",
  "codebase",
  "archive",
  "lowsrc",
  "dynsrc",
  "icon",
]);
/** Attributes that hold a list of pictures of several sizes */
const ADDRESS_LISTS = new Set(["srcset", "imagesrcset"]);
/** What draws a picture or plays a sound from its `src`, as a picture inside a drawing does from its `href`: there, one that is written into the page itself is as good as one of the web */
const MEDIA = new Set(["IMG", "AUDIO", "VIDEO", "SOURCE"]);
const URL_IN_STYLE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;

/**
 * Takes away every address that is not one of the site and does not lead out
 * of it. The links and pictures of the site have their addresses by now.
 * What is left with an address without a scheme was written as HTML, as
 * `<a href="Folder/Note.md">` or a picture in a `style`: a path of the vault,
 * which may be the path of a note that is kept out.
 *
 * An address of the site is one the build has made, and nothing that only
 * looks like one: a vault can have a folder with the name the site gives its
 * files.
 */
function dropOtherAddresses(host: HTMLElement, context: RenderContext): void {
  const { made } = context;
  const isGood = (address: string): boolean => {
    const plain = address.trim();
    return plain.startsWith("#") || made.has(plain.split("#")[0] ?? "") || OUTER_ADDRESS.test(plain);
  };
  const isPicture = (address: string): boolean => /^\s*data:(image|audio|video)\//i.test(address);
  host.querySelectorAll("*").forEach((el) => {
    for (const attribute of Array.from(el.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name === "src" && el.classList.contains("internal-embed")) {
        // What an embed was written with. The embeds of what is not in the site have lost it already,
        // and rules of themes and snippets pick an embed by it, as one that puts a picture to the side.
        continue;
      }
      if (ADDRESS_ATTRIBUTES.has(name)) {
        const drawsIt = name === "src" ? MEDIA.has(el.tagName) : el.localName === "image" && name.endsWith("href");
        if (isGood(attribute.value) || (drawsIt && isPicture(attribute.value))) {
          continue;
        }
        el.removeAttribute(attribute.name);
        if (el.tagName === "A") {
          el.removeAttribute("aria-label");
          el.removeAttribute("title");
          el.classList.add("is-unresolved");
        }
      } else if (ADDRESS_LISTS.has(name)) {
        // Each of them has to be good
        const addresses = attribute.value.split(",").map((part) => part.trim().split(/\s+/)[0] ?? "");
        if (!addresses.every((address) => isGood(address) || isPicture(address))) {
          el.removeAttribute(attribute.name);
        }
      } else if (name === "style" && attribute.value.toLowerCase().includes("url(")) {
        el.setAttribute(
          attribute.name,
          attribute.value.replace(URL_IN_STYLE, (whole, double: string | undefined, single: string | undefined, bare: string | undefined) => {
            const address = double ?? single ?? bare ?? "";
            return /^\s*https?:/i.test(address) || isPicture(address) ? whole : EMPTY_URL;
          }),
        );
      }
    }
  });
}

function emptyOut(el: Element): void {
  el.replaceChildren();
  for (const name of ["src", "alt", "href", "data-href", "aria-label", "title"]) {
    el.removeAttribute(name);
  }
  el.classList.add(LEFT_OUT);
}

/**
 * Makes the way back from the address Obsidian gives a file to the file.
 * An address has a number after a question mark that changes with the file.
 */
export function resourceMap(app: App): (url: string) => string | null {
  const paths = new Map<string, string>();
  const key = (url: string): string => {
    const plain = url.split("?")[0] ?? "";
    try {
      return decodeURIComponent(plain);
    } catch {
      return plain;
    }
  };
  for (const file of app.vault.getFiles()) {
    paths.set(key(app.vault.getResourcePath(file)), file.path);
  }
  return (url) => paths.get(key(url)) ?? null;
}
