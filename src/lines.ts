/**
 * The lines of a note, as the site counts them: the build for the text to
 * search in, and the script of the site for an address that names a line.
 * Both count the same note as Obsidian drew it, so a line has the same number
 * in both, on every screen.
 *
 * A line is what a reader sees as one: a paragraph up to a line break, a
 * heading, an item of a list, a row of a table, a row of a block of code, a
 * picture, a formula or a diagram that stands alone. Not a line as a narrow
 * window wraps it: that would change with the window.
 *
 * Nothing here needs a browser: the nodes are only read, so this is tested
 * with plain Node.js.
 */

/** Where a line starts or ends: a text node and an offset in it, or an element as a whole (offset -1) */
export type LinePoint = [node: Node, offset: number];

export interface NoteLine {
  /** Its words, with each run of spaces made one. Empty for a picture, a formula or a diagram, and for an empty row of code. */
  text: string;
  start: LinePoint;
  end: LinePoint;
}

const ELEMENT = 1;
const TEXT = 3;

/** What ends a line before it and after it */
const BLOCKS = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "blockquote", "div", "table", "ul", "ol", "dl", "dt", "dd", "hr", "br", "section", "figure", "figcaption", "details", "summary"]);
/** What has no words to search for: drawings, formulas as they are drawn, buttons, and what was emptied */
const WORDLESS = new Set(["svg", "style", "script", "mjx-container", "button", "iframe", "img", "audio", "video", "canvas"]);
/** Of those, what a reader sees as something of the note: a line by itself when it stands alone. An icon is not. */
const SEEN = new Set(["svg", "mjx-container", "iframe", "img", "audio", "video", "canvas"]);

const isSeen = (element: Element, name: string): boolean => SEEN.has(name) && !(name === "svg" && /(^|\s)svg-icon(\s|$)/.test(element.getAttribute("class") ?? ""));

/** The first element of this name inside a node */
function inside(node: Node, name: string): Element | null {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === ELEMENT) {
      const found = (child as Element).localName.toLowerCase() === name ? (child as Element) : inside(child, name);
      if (found !== null) {
        return found;
      }
    }
  }
  return null;
}

/** The text nodes inside a node, in order */
function textNodes(node: Node, into: Node[]): Node[] {
  node.childNodes.forEach((child) => {
    if (child.nodeType === TEXT) {
      into.push(child);
    } else if (child.nodeType === ELEMENT) {
      textNodes(child, into);
    }
  });
  return into;
}

/** The lines of what these nodes show, in order: the nodes of a note, one after the other, as Obsidian drew it */
export function noteLines(nodes: Iterable<Node>): NoteLine[] {
  const lines: NoteLine[] = [];
  let text = "";
  let start: LinePoint | null = null;
  let end: LinePoint | null = null;
  let isSeenAlone = false;
  const close = (): void => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (start !== null && end !== null && (clean !== "" || isSeenAlone)) {
      lines.push({ text: clean, start, end });
    }
    text = "";
    start = null;
    end = null;
    isSeenAlone = false;
  };
  /** The rows of a block of code, the empty ones too, but not the empty one after its last line break */
  const codeRows = (code: Node): void => {
    const pieces = textNodes(code, []);
    let node = 0;
    let at = 0;
    /** The point `length` letters on from where the last one was asked for */
    const advance = (length: number): LinePoint | null => {
      let left = length;
      for (; node < pieces.length; node++, at = 0) {
        const size = (pieces[node]?.nodeValue ?? "").length;
        if (at + left <= size && (left > 0 || at < size)) {
          at += left;
          return [pieces[node], at];
        }
        left -= size - at;
      }
      return null;
    };
    const rows = pieces.map((piece) => piece.nodeValue ?? "").join("").split("\n");
    if (rows.length > 1 && rows[rows.length - 1] === "") {
      rows.pop();
    }
    for (const row of rows) {
      const from = advance(0);
      // An empty row is seen by the line break that ends it
      const to = advance(Math.max(row.length, 1));
      if (from !== null) {
        lines.push({ text: row.trimEnd(), start: from, end: to ?? from });
      }
      // Past the line break, when it was not the end of an empty row already
      if (row.length > 0) {
        advance(1);
      }
    }
  };
  const walk = (node: Node): void => {
    if (node.nodeType === TEXT) {
      const value = node.nodeValue ?? "";
      text += value;
      const first = value.search(/\S/);
      if (first !== -1) {
        start ??= [node, first];
        end = [node, value.trimEnd().length];
      }
      return;
    }
    if (node.nodeType !== ELEMENT) {
      return;
    }
    const element = node as Element;
    const name = element.localName.toLowerCase();
    if (WORDLESS.has(name)) {
      if (isSeen(element, name)) {
        isSeenAlone = true;
        start ??= [element, -1];
        end = [element, -1];
      }
      return;
    }
    if (name === "pre") {
      close();
      codeRows(inside(element, "code") ?? element);
      return;
    }
    const isBlock = BLOCKS.has(name);
    if (isBlock) {
      close();
    }
    element.childNodes.forEach(walk);
    if (isBlock) {
      close();
    } else if (name === "td" || name === "th") {
      text += " ";
    }
  };
  for (const node of nodes) {
    walk(node);
  }
  close();
  return lines;
}

/**
 * Reads a note back as the build wrote it: as XML, so that a block inside a
 * paragraph stays there. Should a browser refuse the XML, the note is read
 * as HTML, which shows the same words with some of the nesting lost. It is
 * read into a document of its own, where nothing of it runs and nothing is
 * fetched. The build counts the lines of a note in what this gives, as the
 * site does.
 */
export function readNote(xml: string): Element {
  const parsed = new DOMParser().parseFromString(`<div xmlns="http://www.w3.org/1999/xhtml">${xml}</div>`, "application/xhtml+xml");
  const root = parsed.documentElement;
  if (root.localName === "div" && parsed.getElementsByTagName("parsererror").length === 0) {
    return root;
  }
  return new DOMParser().parseFromString(xml, "text/html").body;
}
