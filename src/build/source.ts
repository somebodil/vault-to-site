/**
 * The source of a note, made ready for Obsidian to draw (render.ts).
 *
 * Obsidian draws Markdown with `MarkdownRenderer.render`, and promises what
 * it draws only as far as Markdown goes: a paragraph is a `p`, a link an `a`
 * with its address, an item of a list an `li`. How it draws what is of
 * Obsidian alone, a link to a note, an embed, a tag, a footnote, a formula, a
 * callout, a block of code, is not promised, and may change. So the build
 * does not read that back from what Obsidian drew: it finds those things in
 * the source, by what the metadata of Obsidian says of the note
 * (`getFileCache`) and by reading the source itself, and puts a token in
 * their place that Obsidian draws as plain text. What stands for each, the
 * build draws itself in the place of its token.
 *
 * - A link becomes a link of Markdown to `https://v2s.invalid/<n>`, so that
 *   its words are drawn as Obsidian draws them.
 * - What the build draws as a whole is a token in the text: `<n>` between
 *   U+E000 and U+E001, of the private use area, that no note means as text.
 *
 * Nothing here needs Obsidian: it is tested with plain Node.js.
 */

/** A part of the source, by its offsets */
export interface Span {
  from: number;
  to: number;
}

/** What the metadata of Obsidian says of a note, with offsets for positions (`metaOf` in render.ts) */
export interface NoteMeta {
  frontmatter: Span | null;
  sections: (Span & { type: string })[];
  /** Links to notes and files: `[[x]]`, `[[x|words]]`, `[words](x)` */
  links: (Span & { link: string; original: string; displayText: string })[];
  /** Embeds: `![[x]]`, `![words](x)` */
  embeds: (Span & { link: string; original: string; displayText: string })[];
  tags: Span[];
  /** The text of each footnote: `[^id]: text` with the lines that go on with it, and `^[text]` in a line */
  footnotes: (Span & { id: string })[];
  /** Each `[^id]` in the text */
  footnoteRefs: (Span & { id: string })[];
  /** The definitions of reference links: `[id]: address` */
  referenceLinks: (Span & { link: string })[];
}

/** What a token or an address of the build stands for */
export type Piece =
  /**
   * A link to a note or a file, or the address of a reference link: `link`
   * as Obsidian reads it, to be found from the note. `written` is what the
   * address of the build stands in place of in the source: the whole of a
   * wikilink, the address alone of a link of Markdown. It is put back where
   * the address is left as text, as in a block of HTML.
   */
  | { kind: "link"; link: string; written: string }
  | { kind: "embed"; link: string; displayText: string; original: string }
  | { kind: "tag"; tag: string }
  /** A reference to a footnote: its number, or null for one with no text, which is shown as it was written */
  | { kind: "footnote"; number: number | null; original: string }
  /** A formula: `isBlock` for one of its own lines, which stands in the place of a fence, `display` for one drawn as a block, which is also `$$...$$` in a line */
  | { kind: "math"; tex: string; display: boolean; isBlock: boolean }
  /** The start of a callout: it stands at the start of the first paragraph of a quote, before its title */
  | { kind: "callout"; type: string; fold: "" | "+" | "-"; metadata: string }
  /** A block of code, between fences: `lang` is the first word after the fence. `isEmpty` for one without a line, where `code` "" is one empty line. */
  | { kind: "code"; lang: string; code: string; isEmpty?: true };

/** A note made ready to draw */
export interface Prepared {
  markdown: string;
  /** What each token stands for, by its number */
  pieces: Piece[];
  /** The footnotes that are referred to, in the order of their numbers, each made ready to draw as well, with tokens into the same `pieces` */
  notes: { number: number; markdown: string }[];
}

const OPEN = "\uE000";
const CLOSE = "\uE001";
/** The address a link of the build has in the source: it ends with the number of its piece */
export const LINK_BASE = "https://v2s.invalid/";
/** A token in a text, with the number of its piece */
export const TOKEN = /\uE000(\d+)\uE001/g;

export const tokenOf = (index: number): string => `${OPEN}${String(index)}${CLOSE}`;

/** A change to the source: what stands from `from` to `to` gives way to `insert` */
interface Edit extends Span {
  /** Made when the edits are in their order, from the number of the piece it stands for */
  insert: (index: number) => string;
  piece: Piece | null;
  /** A footnote that is written as a paragraph of its own (`[^id]: ...`): it goes, and is drawn with the others at the end */
  note?: { key: string; content: Span; isInline: boolean };
}

/**
 * Makes the source of a note, or of a part of it, ready to draw.
 *
 * @param range the part of the note to draw, as for an embed of a heading: the whole note without its properties when there is none
 */
export function prepareSource(text: string, meta: NoteMeta, range?: Span): Prepared {
  const body: Span = range ?? { from: bodyStart(text, meta.frontmatter), to: text.length };
  const inside = (span: Span): boolean => span.from >= body.from && span.to <= body.to;
  const edits: Edit[] = [];

  // Blocks of code and formulas of their own lines first: nothing in them is a link, a tag or a formula of a
  // line. Obsidian says where each block of code is that is not in a quote or a list. One whose first line is
  // no fence is indented, and a fence or `$$` in it is a line of its code.
  const codeSections = meta.sections.filter((section) => section.type === "code");
  const indented = codeSections.filter((block) => {
    const start = text.lastIndexOf("\n", block.from - 1) + 1;
    return !/^ {0,3}(?:`{3,}|~{3,})/.test(text.slice(start, start + 100));
  });
  const paragraphNotes = meta.footnotes.filter((note) => text.startsWith("[^", note.from));
  const blocks = findBlocks(text, body, paragraphNotes).filter((block) => !indented.some((code) => block.from >= code.from && block.from < code.to));
  for (const block of blocks) {
    const piece: Piece =
      block.kind === "math" ? { kind: "math", tex: block.content, display: true, isBlock: true } : block.isEmpty ? { kind: "code", lang: block.lang, code: "", isEmpty: true } : { kind: "code", lang: block.lang, code: block.content };
    edits.push({ from: block.from, to: block.to, piece, insert: (n) => block.stub(tokenOf(n)) });
  }
  // A block of code that is indented is code without a language, and stays one, with the token in place of
  // its first line and a dot in place of every other line that is not blank
  for (const block of indented) {
    const from = text.lastIndexOf("\n", block.from - 1) + 1;
    if (!inside({ from, to: block.to })) {
      continue;
    }
    const lines = text.slice(from, block.to).split("\n");
    const code = lines
      .map((line) => line.replace(/^(?: {1,4}|\t)/, ""))
      .join("\n")
      .replace(/\s+$/, "");
    const stub = (token: string): string => lines.map((line, at) => (at > 0 && isBlank(line) ? line : (/^\s*/.exec(line)?.[0] ?? "") + (at === 0 ? token : "."))).join("\n");
    edits.push({ from, to: block.to, piece: { kind: "code", lang: "", code }, insert: (n) => stub(tokenOf(n)) });
  }
  // The blocks are in the order of the note and do not overlap: of those that start before a span, only the last can reach into it
  const isInBlock = (span: Span): boolean => (blocks[firstFrom(blocks, span.from + 1) - 1]?.to ?? -1) > span.from;
  const ownLines: Span[] = [...blocks, ...codeSections];

  for (const note of meta.footnotes) {
    if (!inside(note) || isInBlock(note)) {
      continue;
    }
    // Obsidian 1.15 gives an inline footnote as its words, without `^[` and `]`: as all of it, too, should that change
    const inline = text.startsWith("^[", note.from) ? { from: note.from, to: note.to } : text.startsWith("^[", note.from - 2) && text.charAt(note.to) === "]" ? { from: note.from - 2, to: note.to + 1 } : null;
    if (inline !== null) {
      edits.push({ ...inline, piece: null, insert: tokenOf, note: { key: `^${String(inline.from)}`, content: { from: inline.from + 2, to: inline.to - 1 }, isInline: true } });
    } else {
      const colon = text.indexOf("]:", note.from);
      const start = colon === -1 || colon >= note.to ? note.to : colon + 2;
      edits.push({ from: note.from, to: note.to, piece: null, insert: () => "", note: { key: note.id, content: { from: start, to: note.to }, isInline: false } });
    }
  }
  for (const ref of meta.footnoteRefs) {
    if (inside(ref) && !isInBlock(ref)) {
      edits.push({ from: ref.from, to: ref.to, piece: { kind: "footnote", number: null, original: text.slice(ref.from, ref.to) }, insert: tokenOf, note: { key: ref.id, content: ref, isInline: false } });
    }
  }
  for (const link of meta.links) {
    if (!inside(link) || isInBlock(link)) {
      continue;
    }
    if (link.original.startsWith("[[")) {
      const piece: Piece = { kind: "link", link: link.link, written: text.slice(link.from, link.to) };
      edits.push({ from: link.from, to: link.to, piece, insert: (n) => `[${escapeMarkdown(link.displayText)}](${LINK_BASE}${String(n)})` });
    } else {
      // Only the address: the words of the link stay, and are drawn as Obsidian draws them
      const address = addressOf(link.original);
      if (address !== null) {
        const from = link.from + address.from;
        const to = link.from + address.to;
        edits.push({ from, to, piece: { kind: "link", link: link.link, written: text.slice(from, to) }, insert: (n) => `${LINK_BASE}${String(n)}` });
      }
    }
  }
  for (const embed of meta.embeds) {
    if (inside(embed) && !isInBlock(embed)) {
      edits.push({ from: embed.from, to: embed.to, piece: { kind: "embed", link: embed.link, displayText: embed.displayText, original: embed.original }, insert: tokenOf });
    }
  }
  for (const tag of meta.tags) {
    if (inside(tag) && !isInBlock(tag)) {
      edits.push({ from: tag.from, to: tag.to, piece: { kind: "tag", tag: text.slice(tag.from, tag.to) }, insert: tokenOf });
    }
  }
  for (const definition of meta.referenceLinks) {
    if (!inside(definition) || isInBlock(definition)) {
      continue;
    }
    const address = definitionAddress(text.slice(definition.from, definition.to));
    if (address !== null) {
      const from = definition.from + address.from;
      const to = definition.from + address.to;
      edits.push({ from, to, piece: { kind: "link", link: definition.link, written: text.slice(from, to) }, insert: (n) => `${LINK_BASE}${String(n)}` });
    }
  }
  // Formulas in lines, where nothing else is: not in code, not in a block of HTML, where Markdown is not read,
  // and not in what is taken out whole, as a tag. The text of a footnote is no such thing: it is drawn, and a
  // formula in it as well.
  const html = meta.sections.filter((section) => section.type === "html");
  const taken: Span[] = [...ownLines, ...html, ...edits.filter((edit) => edit.piece !== null)];
  for (const math of findMath(text, body, taken, meta.sections)) {
    edits.push({ from: math.from, to: math.to, piece: { kind: "math", tex: math.tex, display: math.display, isBlock: false }, insert: tokenOf });
  }
  for (const callout of findCallouts(text, body, [...ownLines, ...html])) {
    edits.push({ from: callout.from, to: callout.to, piece: { kind: "callout", type: callout.type, fold: callout.fold, metadata: callout.metadata }, insert: tokenOf });
    // The title is a paragraph of its own: the lines after it are the content
    edits.push({ from: callout.lineEnd, to: callout.lineEnd, piece: null, insert: () => "\n" + callout.prefix.trimEnd() });
  }

  // In the order of the note: a token has a lower number than one after it, and the footnotes are numbered as they are first referred to
  edits.sort((a, b) => a.from - b.from || b.to - a.to);
  const pieces: Piece[] = [];
  const numbers = new Map<string, number>();
  const definitions = new Map<string, Edit>();
  for (const edit of edits) {
    if (edit.note !== undefined && edit.piece === null && !edit.note.isInline) {
      definitions.set(edit.note.key, edit);
    }
  }
  /** What each edit puts in, by its place in `edits` */
  const inserts: string[] = [];
  for (const edit of edits) {
    if (edit.note?.isInline === true) {
      // An inline footnote is a reference and its text at once
      definitions.set(edit.note.key, edit);
      edit.piece = { kind: "footnote", number: null, original: text.slice(edit.from, edit.to) };
    }
    if (edit.piece?.kind === "footnote" && edit.note !== undefined && definitions.has(edit.note.key)) {
      if (!numbers.has(edit.note.key)) {
        numbers.set(edit.note.key, numbers.size + 1);
      }
      edit.piece.number = numbers.get(edit.note.key) ?? null;
    }
    if (edit.piece !== null) {
      pieces.push(edit.piece);
    }
    inserts.push(edit.insert(edit.piece === null ? -1 : pieces.length - 1));
  }
  /** The text of a span, with the edits that lie inside it made */
  const apply = (span: Span): string => {
    let out = "";
    let at = span.from;
    // Only the edits that start in the span: they are in the order of where they start
    for (let i = firstFrom(edits, span.from); i < edits.length && edits[i].from <= span.to; i++) {
      const edit = edits[i];
      if (edit.from < at || edit.to > span.to) {
        continue;
      }
      out += text.slice(at, edit.from) + inserts[i];
      at = Math.max(at, edit.to);
    }
    return out + text.slice(at, span.to);
  };
  const notes = [...numbers].map(([key, number]) => {
    const definition = definitions.get(key);
    const markdown = definition?.note === undefined ? "" : definition.note.isInline ? apply(definition.note.content) : dedentNote(apply(definition.note.content));
    return { number, markdown };
  });
  return { markdown: apply(body), pieces, notes };
}

/** Where the text of a note starts: after its properties and the line break after them */
function bodyStart(text: string, frontmatter: Span | null): number {
  if (frontmatter === null) {
    return 0;
  }
  return text.charAt(frontmatter.to) === "\n" ? frontmatter.to + 1 : frontmatter.to;
}

/** Of spans in the order of where they start, the place of the first that starts at `from` or after it */
function firstFrom(spans: readonly Span[], from: number): number {
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (spans[middle].from < from) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** A text with every sign that Markdown could read as something other than a letter written as itself */
export function escapeMarkdown(words: string): string {
  return words.replace(/[!-/:-@[-`{-~]/g, (sign) => "\\" + sign).replace(/\n/g, " ");
}

/**
 * Where the address of a link of Markdown is, in what it was written as:
 * `[words](address "title")`. Null when it is not such a link.
 */
export function addressOf(original: string): Span | null {
  if (!original.startsWith("[")) {
    return null;
  }
  let depth = 0;
  for (let at = 0; at < original.length; at++) {
    const sign = original.charAt(at);
    if (sign === "\\") {
      at++;
    } else if (sign === "[") {
      depth++;
    } else if (sign === "]" && --depth === 0) {
      if (original.charAt(at + 1) !== "(" || !original.endsWith(")")) {
        return null;
      }
      return { from: at + 2, to: original.length - 1 };
    }
  }
  return null;
}

/** Where the address is in the definition of a reference link: `[id]: address "title"` */
export function definitionAddress(definition: string): Span | null {
  const found = /^\s*\[(?:\\.|[^\]\\])+\]:[ \t]*\n?[ \t]*(<[^>\n]*>|\S+)/.exec(definition);
  if (found === null || found[1] === undefined) {
    return null;
  }
  const to = found[0].length;
  return { from: to - found[1].length, to };
}

/** The text of a footnote that is written as a paragraph: its later lines lose the indent that makes them part of it */
function dedentNote(content: string): string {
  return content
    .replace(/^[ \t]+/, "")
    .split("\n")
    .map((line, at) => (at === 0 ? line : line.replace(/^(?: {1,4}|\t)/, "")))
    .join("\n")
    .trimEnd();
}

/** The start of a line: the quote marks before it, and the indent after them */
interface LineStart {
  /** How many quotes it is in */
  depth: number;
  /** The quote marks, as written */
  quotes: string;
  /** The spaces after them */
  indent: string;
}

function lineStart(line: string): LineStart {
  const found = /^((?:[ \t]*>[ \t]?)*)([ \t]*)/.exec(line);
  const quotes = found?.[1] ?? "";
  return { depth: (quotes.match(/>/g) ?? []).length, quotes, indent: found?.[2] ?? "" };
}

/** A line of a span of the text, with where it starts */
interface Line {
  from: number;
  /** Without its line break */
  text: string;
}

function linesOf(text: string, span: Span): Line[] {
  const lines: Line[] = [];
  let at = span.from;
  while (at <= span.to) {
    const end = text.indexOf("\n", at);
    const stop = end === -1 || end > span.to ? span.to : end;
    lines.push({ from: at, text: text.slice(at, stop) });
    if (stop >= span.to) {
      break;
    }
    at = stop + 1;
  }
  return lines;
}

/** A line without its quote marks, as many as `depth`: how many of them it had, and what is after them */
function unquote(line: string, depth: number): { found: number; rest: string } {
  let rest = line;
  let found = 0;
  while (found < depth) {
    const mark = /^[ \t]*>[ \t]?/.exec(rest);
    if (mark === null) {
      break;
    }
    rest = rest.slice(mark[0].length);
    found++;
  }
  return { found, rest };
}

/** The column an indent reaches from `from`: a tab reaches the next multiple of 4 */
function widthOf(indent: string, from = 0): number {
  let width = from;
  for (const sign of indent) {
    width = sign === "\t" ? width + 4 - (width % 4) : width + 1;
  }
  return width;
}

/** A line without its indent as far as `width` columns, a tab that goes past them taken whole, and then without as many spaces as `spaces` */
function unindent(line: string, width: number, spaces: number): string {
  let column = 0;
  let cut = 0;
  while (column < width && (line.charAt(cut) === " " || line.charAt(cut) === "\t")) {
    column = widthOf(line.charAt(cut), column);
    cut++;
  }
  for (let left = spaces; left > 0 && line.charAt(cut) === " "; left--) {
    cut++;
  }
  return line.slice(cut);
}

const isBlank = (line: string): boolean => /^[ \t>]*$/.test(line);

/** True when a line, without its indent, starts an item of a list */
const startsItem = (words: string): boolean => /^(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/.test(words);

/**
 * True when a line, without its indent, breaks off what is before it where
 * it is indented less than its item: a heading, a rule, an item of a list or
 * a fence. Any other line goes on with the text of a paragraph, and with a
 * block of code or a formula as well: Obsidian reads it so.
 */
const breaksOff = (words: string): boolean => startsItem(words) || /^(?:#{1,6}(?:[ \t]|$)|`{3,}[^`]*$|~{3,}|(?:\*[ \t]*){3,}$|(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$)/.test(words);

/** An item of a list: the column of its mark, and the column that what is in it starts at, in as many quotes as `depth` */
interface Item {
  mark: number;
  column: number;
  depth: number;
}

/** How far the later lines of a footnote are indented, which makes them part of it */
const NOTE_INDENT = 4;

/** What stands as a block of its own lines, and is drawn in the place of a fence: a block of code, or a formula */
interface Block extends Span {
  kind: "code" | "math";
  /** The language of code: the first word after its fence */
  lang: string;
  /** The code, or the TeX of the formula, without the quote marks and the indent of its lines */
  content: string;
  /** True for a fence without a line: its content "" is not one empty line */
  isEmpty: boolean;
  /**
   * What the block becomes in the source to draw: a fence, without a
   * language, with the token as its first line and a dot in place of every
   * other line that is not blank. Obsidian lays the note out around it as
   * around the block itself: how many lines it has, and which are blank,
   * decides where a paragraph ends and whether the items of a list are
   * paragraphs. A formula of its own lines is laid out as a fence is: it
   * breaks off a paragraph, and keeps an item of a list as it is. What
   * Obsidian draws of the fence, the build replaces.
   */
  stub: (token: string) => string;
}

/**
 * The blocks of code between fences, and the formulas that stand as blocks,
 * in quotes and in lists too, also one that starts on the line of the mark of
 * an item (`- ```js`, `- $$`). Whichever starts first holds what is in it: a
 * fence in a formula is TeX, `$$` in a fence is code. Where each starts and
 * ends is where Obsidian has it, which is mostly as CommonMark has it:
 *
 * - A fence is indented 0-3 spaces more than what is in its item, if it is in
 *   one: one indented more is code, or goes on with the text before it. Its
 *   lines lose as many spaces as it is indented, and it ends with a fence of
 *   the same sign that is at least as long, indented 0-3 spaces as well.
 * - A formula starts with a line that starts with `$$` and has no other
 *   `$$`, with a line after it: `$$a$$` stands in a line. It ends with the
 *   line that ends with `$$` and has no other `$$` before it, as `b$$`, and
 *   goes over blank lines. A line of `$$` that is indented less than the
 *   text of an item before it is in the item.
 *
 * Either ends where its quote or the item of its list ends, if nothing ends
 * it before, or where the text ends. Unlike CommonMark, Obsidian goes on with
 * the block over a line out of the quote or indented less than the item, as
 * over a line that goes on with a paragraph: it ends only with a line that
 * breaks off a paragraph there (`breaksOff`), and in an item, with a line
 * after a blank line.
 *
 * The text of a footnote is as an item of a list that is indented 4 spaces.
 *
 * @param footnotes the footnotes that are written as a paragraph, `[^id]: ...`, as the metadata of Obsidian gives them
 */
export function findBlocks(text: string, span: Span, footnotes: readonly Span[] = []): Block[] {
  const lines = linesOf(text, span);
  const blocks: Block[] = [];
  // The items of lists that the line before is in, the innermost last
  let items: Item[] = [];
  // Whether the line before is text, which a line indented less than its item goes on with
  let isText = false;
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at];
    const start = lineStart(line.text);
    // A quote that ends takes its lists with it
    items = items.filter((item) => item.depth <= start.depth);
    if (isBlank(line.text)) {
      isText = false;
      continue;
    }
    const width = widthOf(start.indent);
    const rest = line.text.slice(start.quotes.length + start.indent.length);
    // The items that the line is not in: those it is indented less than, unless it goes on with their text
    if (!isText || breaksOff(rest)) {
      while (items.length > 0 && items[items.length - 1].depth === start.depth && items[items.length - 1].column > width) {
        items.pop();
      }
    }
    // And those it starts, with what is in them on the same line
    let column = width;
    let marks = "";
    const label = /^\[\^[^\]]*\]:[ \t]*/.exec(rest)?.[0];
    if (label !== undefined && footnotes.some((note) => note.from >= line.from && note.from < line.from + line.text.length)) {
      column = NOTE_INDENT;
      items.push({ mark: width, column, depth: start.depth });
      marks = label;
    }
    for (const found of rest.slice(marks.length).matchAll(/([-+*]|\d{1,9}[.)])([ \t]+)/gy)) {
      const after = column + (found[1] ?? "").length;
      const reached = widthOf(found[2] ?? "", after);
      items.push({ mark: column, column: reached - after > 4 ? after + 1 : reached, depth: start.depth });
      column = reached;
      marks += found[0];
    }
    isText = true;
    const head = rest.slice(marks.length);
    const opener = /^(`{3,}|~{3,})(.*)$/.exec(head);
    const isFence = opener !== null && !(opener[1]?.startsWith("`") === true && (opener[2] ?? "").includes("`"));
    if (!isFence && !(head.startsWith("$$") && !head.includes("$$", 2))) {
      continue;
    }
    const item = items[items.length - 1]?.depth === start.depth ? items[items.length - 1] : undefined;
    const container = item?.column ?? 0;
    // How many spaces the first line is indented, past what is in its item: a formula that goes on with the text of its item is in it
    const offset = Math.max(0, column - container);
    if (offset > 3) {
      continue;
    }
    const mark = isFence ? (opener[1] ?? "```") : "```";
    const closing = isFence ? new RegExp(`^${mark.charAt(0) === "`" ? "`" : "~"}{${String(mark.length)},}[ \\t]*$`) : null;
    // The block in the lines of its quote and its item, without their indent
    const wordsOf = (other: string): string => unindent(unquote(other, start.depth).rest, container, offset);
    const inner: string[] = [];
    let end = at;
    let isClosed = false;
    let isLazyClose = false;
    // Blank lines, which are in the block if what comes after them is
    const blank: string[] = [];
    let next = at + 1;
    for (; next < lines.length; next++) {
      const { found, rest: after } = unquote(lines[next].text, start.depth);
      const indent = /^[ \t]*/.exec(after)?.[0] ?? "";
      const words = wordsOf(lines[next].text);
      if (indent.length === after.length) {
        // A blank line out of the quote ends it
        if (found < start.depth) {
          break;
        }
        blank.push(words);
        continue;
      }
      const otherWidth = widthOf(indent);
      const isOut = otherWidth < container;
      const isLazy = isOut || found < start.depth;
      if (isLazy && (breaksOff(after.slice(indent.length)) || (isOut && blank.length > 0))) {
        // What is blank before stays in the quote, or with the item if the next one of its list comes after it
        if (item === undefined || (found === start.depth && startsItem(after.slice(indent.length)) && otherWidth >= item.mark)) {
          inner.push(...blank);
          end = next - 1;
        }
        blank.length = 0;
        break;
      }
      inner.push(...blank);
      blank.length = 0;
      end = next;
      if (closing === null ? mathCloses(words) : !isLazy && otherWidth - container <= 3 && closing.test(after.slice(indent.length))) {
        isClosed = true;
        isLazyClose = isLazy;
        if (closing === null) {
          inner.push(words.slice(0, words.indexOf("$$")));
        }
        break;
      }
      inner.push(words);
    }
    // Blank lines where the text ends. What is after its last line break is a line of the block only after a blank line, as Obsidian has it.
    if (next === lines.length && blank.length > 0) {
      const isAfterBreak = lines[lines.length - 1].from === span.to && span.to > span.from;
      inner.push(...(blank.length === 1 && isAfterBreak ? [] : blank));
      end = lines.length - 1;
    }
    // A formula needs a line after its first: in a quote or a list, one that is not blank
    const isOnTop = start.depth === 0 && container === 0;
    if (!isFence && !(isOnTop ? end > at : isClosed || inner.some((words) => words.trim() !== ""))) {
      continue;
    }
    const last = lines[end];
    const from = line.from + start.quotes.length + start.indent.length + marks.length;
    const to = last.from + last.text.length;
    // A fence that stands where its first line does stays in the item; one that ends a formula on a line out of it is set in it
    const inItem = (fence: string): string => start.quotes + " ".repeat(container) + fence;
    const stubLines = lines.slice(at + 1, end + 1).map((other, k) => {
      const isClosing = at + 1 + k === end && isClosed;
      if (isBlank(other.text) || (isClosing && isFence)) {
        return other.text;
      }
      if (isClosing && isLazyClose) {
        return inItem(mark);
      }
      return other.text.slice(0, other.text.length - wordsOf(other.text).length) + (isClosing ? mark : ".");
    });
    const opening = " ".repeat(Math.max(0, container - column)) + mark;
    const stub = (token: string): string => [opening, start.quotes + " ".repeat(container + offset) + token, ...stubLines].join("\n");
    if (isFence) {
      blocks.push({ kind: "code", from, to, lang: (opener[2] ?? "").trim().split(/\s+/)[0] ?? "", content: inner.join("\n"), isEmpty: inner.length === 0, stub });
    } else {
      blocks.push({ kind: "math", from, to, lang: "", content: [head.slice(2), ...inner].join("\n").trim(), isEmpty: false, stub });
    }
    isText = false;
    at = end;
  }
  return blocks;
}

/** True when a line ends a formula that stands as a block: it ends with `$$`, and has no other `$$` before it (`$$$` too) */
function mathCloses(words: string): boolean {
  const first = words.indexOf("$$");
  return first !== -1 && /^\$*[ \t]*$/.test(words.slice(first + 2));
}

interface Math extends Span {
  tex: string;
  display: boolean;
}

/**
 * The formulas in the lines of a text, where Obsidian finds them: `$...$`,
 * and `$$...$$` that is drawn as a block in the line. Not in code, not after
 * a backslash, and not in what `skip` says, as a formula that stands as a
 * block (`findBlocks`). Neither goes past the end of its paragraph, nor past
 * the end of its line in a heading, or of its cell in a table.
 *
 * - `$` that opens is not followed by a space. `$` that closes does not
 *   follow a space and is not followed by a digit: past one that does, the
 *   formula goes on. `$5 and $10` is no formula, and `$5 and $10 and x$` is
 *   one.
 * - Where no `$$` closes, the first `$` is a sign, and the second may open
 *   a formula: `$$x$` is `$` and the formula `x`.
 *
 * @param sections the sections of the note, as the metadata of Obsidian gives them: its headings and tables
 */
export function findMath(text: string, span: Span, skip: readonly Span[], sections: readonly (Span & { type: string })[] = []): Math[] {
  const found: Math[] = [];
  const sorted = [...skip].sort((a, b) => a.from - b.from);
  /** The sections a formula stays in the line or the cell of */
  const oneLine = sections.filter((section) => section.type === "table" || section.type === "heading");
  let next = 0;
  let at = span.from;
  while (at < span.to) {
    // Over what is skipped
    while (next < sorted.length && sorted[next].to <= at) {
      next++;
    }
    const skipped = sorted[next];
    if (skipped !== undefined && skipped.from <= at) {
      at = skipped.to;
      continue;
    }
    const sign = text.charAt(at);
    if (sign === "\\") {
      at += 2;
    } else if (sign === "`") {
      const run = /^`+/.exec(text.slice(at, at + 50))?.[0].length ?? 1;
      const end = codeSpanEnd(text, at + run, run, span.to);
      at = end === -1 ? at + run : end;
    } else if (sign === "$") {
      const display = text.charAt(at + 1) === "$";
      const open = display ? 2 : 1;
      const section = oneLine.find((other) => at >= other.from && at < other.to);
      const end = mathEnd(text, at + open, Math.min(span.to, section?.to ?? span.to), display, section?.type ?? "");
      // A formula does not reach into what is skipped: of what lies ahead, `skipped` starts first
      if (end === -1 || (skipped !== undefined && skipped.from < end + open)) {
        at++;
        continue;
      }
      found.push({ from: at, to: end + open, tex: text.slice(at + open, end), display });
      at = end + open;
    } else {
      at++;
    }
  }
  return found;
}

/** Where the code span that opened with `run` backticks closes: after its closing backticks, or -1 */
function codeSpanEnd(text: string, from: number, run: number, to: number): number {
  let at = from;
  while (at < to) {
    if (text.startsWith("\n", at) && isBlankAfter(text, at, to)) {
      return -1;
    }
    if (text.charAt(at) === "`") {
      const length = /^`+/.exec(text.slice(at, at + 50))?.[0].length ?? 1;
      if (length === run) {
        return at + length;
      }
      at += length;
    } else {
      at++;
    }
  }
  return -1;
}

/** True when the line after the line break at `at` is blank: a paragraph ends there */
function isBlankAfter(text: string, at: number, to: number): boolean {
  const end = text.indexOf("\n", at + 1);
  return isBlank(text.slice(at + 1, end === -1 || end > to ? to : end));
}

/**
 * Where the formula that opens before `from` closes: at its closing `$` or
 * `$$`, or -1
 *
 * @param section the kind of section it is in, if it is one of a line: `table` or `heading`
 */
function mathEnd(text: string, from: number, to: number, display: boolean, section: string): number {
  if (!display && /\s/.test(text.charAt(from))) {
    return -1;
  }
  const depth = lineStart(text.slice(text.lastIndexOf("\n", from - 1) + 1, from)).depth;
  for (let at = from; at < to; at++) {
    const sign = text.charAt(at);
    if (sign === "\\") {
      at++;
    } else if (sign === "\n") {
      if (section !== "" || endsParagraph(text, at + 1, depth, to)) {
        return -1;
      }
    } else if (sign === "|" && section === "table") {
      return -1;
    } else if (sign === "$" && (display ? text.charAt(at + 1) === "$" : !/\s/.test(text.charAt(at - 1)) && !/\d/.test(text.charAt(at + 1)))) {
      return at;
    }
  }
  return -1;
}

/**
 * True when the line that starts at `from` does not go on with a paragraph
 * in `depth` quotes: it is blank, or starts another block. A line in fewer
 * quotes goes on with it, as Markdown has it.
 */
function endsParagraph(text: string, from: number, depth: number, to: number): boolean {
  const end = text.indexOf("\n", from);
  const line = text.slice(from, end === -1 || end > to ? to : end);
  if (lineStart(line).depth > depth) {
    return true;
  }
  const rest = unquote(line, depth).rest;
  return isBlank(rest) || /^[ \t]{0,3}(?:[-+*][ \t]|\d{1,9}[.)][ \t]|#{1,6}(?:[ \t]|$)|>|`{3,}|~{3,})/.test(rest);
}

interface Callout extends Span {
  type: string;
  fold: "" | "+" | "-";
  metadata: string;
  /** Where its first line ends */
  lineEnd: number;
  /** The quote marks and the indent before it */
  prefix: string;
}

/** The callouts of a text: a quote whose first line starts with `[!type]`, `[!type]+`, `[!type]-` or `[!type|metadata]` */
export function findCallouts(text: string, span: Span, code: readonly Span[]): Callout[] {
  const lines = linesOf(text, span);
  const found: Callout[] = [];
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at];
    // Asked first, as it is quick: most lines are no callout
    if (!line.text.includes("[!") || code.some((block) => line.from < block.to && line.from + line.text.length > block.from)) {
      continue;
    }
    const start = lineStart(line.text);
    if (start.depth === 0) {
      continue;
    }
    const previous = lines[at - 1];
    // The first line of a quote: a callout is not in the middle of one
    if (previous !== undefined && !/^[ \t]*$/.test(previous.text) && lineStart(previous.text).depth >= start.depth) {
      continue;
    }
    const prefixLength = start.quotes.length + start.indent.length;
    const marker = /^\[!([^\]|]+?)(?:\|([^\]]*))?\]([+-]?)/.exec(line.text.slice(prefixLength));
    if (marker === null) {
      continue;
    }
    found.push({
      from: line.from + prefixLength,
      to: line.from + prefixLength + marker[0].length,
      type: (marker[1] ?? "").trim().toLowerCase(),
      metadata: (marker[2] ?? "").trim(),
      fold: (marker[3] ?? "") as "" | "+" | "-",
      lineEnd: line.from + line.text.length,
      prefix: line.text.slice(0, start.quotes.length),
    });
  }
  return found;
}
