import { mediaKind, readNoteAddress, titleOf, type PropertyEntry, type PropertyValue } from "../site-format.ts";
import { readNote } from "../lines.ts";
import { el, iconNodes, onPress } from "./dom.ts";

/**
 * A heading as it is compared when a link names it in other letters than it
 * is written in: Obsidian finds "Step 1: Install" for a link to "step 1
 * install". Letters and digits in lower case, with one space where anything
 * else stands.
 */
export function headingKey(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const HEADINGS = "h1, h2, h3, h4, h5, h6";

/** The headings of the note itself, not those of notes embedded in it */
export const ownHeadings = (root: ParentNode): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(HEADINGS)).filter((heading) => heading.closest(".markdown-embed") === null);

/** The text of a heading, as the outline and an address have it */
export const headingText = (heading: Element): string => heading.getAttribute("data-heading") ?? (heading.textContent ?? "").trim();

/**
 * The heading among these that a link names: the one written the same, and
 * without one, the first that is the same when compared loosely.
 */
export function findHeading<T>(headings: readonly T[], textOf: (heading: T) => string, wanted: string): T | null {
  const key = headingKey(wanted);
  return headings.find((h) => textOf(h) === wanted) ?? (key === "" ? null : (headings.find((h) => headingKey(textOf(h)) === key) ?? null));
}

/**
 * The note an address names: the one whose id it holds, and for an address
 * without one, the note the site opens with.
 */
export function noteOfAddress(address: string, first: string): string {
  const { id } = readNoteAddress(address);
  return id !== "" ? id : first;
}

/**
 * The address of the note that `#/<id>:pdf` asks to save as a PDF, or null
 * for an address that asks for none. The id of a note has no colon.
 */
export function savedAddress(address: string): string | null {
  return /^(#\/[^/:]+):pdf$/.exec(address)?.[1] ?? null;
}

/**
 * True when two addresses name the same note and the same place in it,
 * however each of them is written. A browser tells nothing of a link to the
 * address it has already.
 */
export function sameAddress(one: string, other: string): boolean {
  const a = readNoteAddress(one);
  const b = readNoteAddress(other);
  return a.id === b.id && a.heading === b.heading && a.lines?.join() === b.lines?.join();
}

/**
 * The blocks of a note as the reading view of Obsidian has them: each in a
 * `div` that is named after what it holds, as `el-h2`, `el-p` or `el-ul`.
 * Obsidian draws a note for the build without these, and its own style
 * sheets, themes and snippets are written for a view that has them: the
 * first block of a note has no space above it, and a rule can be given for
 * `.el-h2 + .el-p`.
 */
export function noteBlocks(nodes: readonly Node[]): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  for (const node of nodes) {
    if (node instanceof Element) {
      const name = node.localName.toLowerCase();
      // What Obsidian draws from a block of code, as a diagram, keeps the name of the block it was written as
      const isDrawnCode = name === "div" && /(^|\s)(mermaid|block-language-\S+)(\s|$)/.test(node.getAttribute("class") ?? "");
      blocks.push(el("div", { cls: isDrawnCode ? "el-pre" : `el-${name}` }, [node]));
    } else if ((node.textContent ?? "").trim() !== "") {
      blocks.push(el("div", {}, [node]));
    }
  }
  return blocks;
}

/**
 * The classes a note asks for with the property `cssclasses` (`NotePage.c`),
 * as names a list of classes takes: a snippet of the site can be written for
 * them, as in Obsidian.
 */
export function classesOf(page: { c?: unknown }): string[] {
  return Array.isArray(page.c) ? page.c.filter((name): name is string => typeof name === "string" && /^\S+$/.test(name)) : [];
}

/**
 * Gives a view the classes of the note it shows, in place of those of the
 * note before. A class the view has of its own is neither added nor taken away.
 */
export function noteClassSetter(view: Element): (classes: readonly string[]) => void {
  let added: string[] = [];
  return (classes) => {
    view.classList.remove(...added);
    added = classes.filter((name) => !view.classList.contains(name));
    view.classList.add(...added);
  };
}

/**
 * The nodes of a note, read back as it was written (`readNote`), for this page.
 *
 * @param isLazy pictures and frames are fetched when they come into sight, not at once: for a small window on a note, which shows a part of it
 * @param prepare given the note while it is still in the document it was read into, where nothing is fetched yet: a locked site takes the addresses of its files out there
 */
export function noteNodes(xml: string, isLazy: boolean, prepare?: (root: ParentNode) => void): Node[] {
  const root = readNote(xml);
  prepare?.(root);
  if (isLazy) {
    // Said while the note is still in the document it was read into, where nothing is fetched yet
    for (const media of Array.from(root.querySelectorAll("img, iframe"))) {
      media.setAttribute("loading", "lazy");
    }
  }
  // Moved, not copied: the document they were read into is not used again
  return Array.from(document.adoptNode(root).childNodes);
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The browser does not let this page use the clipboard. The text can still be selected by hand.
  }
}

/** A file that is not a note: a picture, a sound, a film, a PDF, or a link to it */
export function fileView(asset: string, path: string): HTMLElement {
  const kind = mediaKind(path);
  if (kind === "image") {
    return el("div", { cls: "image-container" }, [el("img", { attr: { src: asset, alt: titleOf(path) } })]);
  }
  if (kind === "audio") {
    return el("audio", { attr: { src: asset, controls: "" } });
  }
  if (kind === "video") {
    return el("video", { attr: { src: asset, controls: "" } });
  }
  if (kind === "pdf") {
    // As a PDF embedded in a note: the page puts the link that opens it above the frame (dressPdfs)
    return el("div", { cls: "pdf-embed" }, [el("iframe", { cls: "v2s-pdf", attr: { src: asset, title: titleOf(path) } })]);
  }
  return el("p", {}, [el("a", { cls: "external-link", text: "Open " + titleOf(path), attr: { href: asset, target: "_blank", rel: "noopener" } })]);
}

/** The properties of a note, with the classes Obsidian gives them */
export function propertiesView(props: PropertyEntry[], icons: Record<string, string>): HTMLElement {
  /** One item of a value: a link when it leads to a note of the site, else its words */
  const linkOr = (cls: string, words: string, to: string | null | undefined): HTMLElement => {
    if (to === null || to === undefined) {
      return el("div", { cls, text: words });
    }
    const link = el("div", { cls: `${cls} internal-link`, text: words, attr: { role: "link", tabindex: "0" } });
    const go = (): void => {
      window.location.hash = to;
    };
    link.addEventListener("click", go);
    link.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        go();
      }
    });
    return link;
  };
  const field = (cls: string, type: string, value: string): HTMLElement => el("input", { cls, attr: { type, value, readonly: "", tabindex: "-1", placeholder: "Empty" } });

  const valueEl = (value: PropertyValue, kind: string, to: (string | null)[] | undefined): HTMLElement => {
    if (Array.isArray(value)) {
      return el(
        "div",
        { cls: "multi-select-container", attr: { tabindex: "-1" } },
        value.map((item, at) =>
          el("div", { cls: "multi-select-pill" }, [
            kind === "tags"
              ? el("div", { cls: "multi-select-pill-content" }, [el("span", { text: plain(item) })])
              : linkOr("multi-select-pill-content", plain(item), to?.[at]),
          ]),
        ),
      );
    }
    if (typeof value === "boolean") {
      const box = el("input", { cls: "metadata-input-checkbox", attr: { type: "checkbox", "data-indeterminate": "false" } });
      box.checked = value;
      return box;
    }
    // A kind that the value does not fit is shown as text, as the words of the note are
    if (kind === "number" && typeof value === "number") {
      return field("metadata-input metadata-input-number", "number", String(value));
    }
    if (kind === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return field("metadata-input metadata-input-text mod-date", "date", value);
    }
    if (kind === "datetime" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      return field("metadata-input metadata-input-text mod-datetime", "datetime-local", value.slice(0, 19));
    }
    if (to?.[0] !== null && to?.[0] !== undefined) {
      return el("div", { cls: "metadata-link" }, [linkOr("metadata-link-inner", plain(value), to[0])]);
    }
    return el("div", { cls: "metadata-input-longtext", text: plain(value), attr: { placeholder: "Empty" } });
  };

  const container = el("div", { cls: "metadata-container", attr: { tabindex: "-1", "data-property-count": String(props.length) } });
  const indicator = el("div", { cls: "collapse-indicator collapse-icon" }, iconNodes(icons["chevron-down"] ?? ""));
  const heading = el("div", { cls: "metadata-properties-heading", attr: { tabindex: "0", role: "button" } }, [indicator, el("div", { cls: "metadata-properties-title", text: "Properties" })]);
  const fold = (): void => {
    indicator.classList.toggle("is-collapsed", container.classList.toggle("is-collapsed"));
  };
  onPress(heading, fold);
  container.append(
    heading,
    el("div", { cls: "metadata-content" }, [
      el(
        "div",
        { cls: "metadata-properties" },
        props.map(([key, value, kind = "text", to]) => {
          const icon = el("span", { cls: "metadata-property-icon" }, iconNodes(icons[`property-${kind}`] ?? ""));
          return el("div", { cls: "metadata-property", attr: { "data-property-key": key } }, [
            el("div", { cls: "metadata-property-key" }, [icon, field("metadata-property-key-input", "text", key)]),
            el("div", { cls: "metadata-property-value", attr: { "data-property-type": kind } }, [valueEl(value, kind, to)]),
          ]);
        }),
      ),
    ]),
  );
  return container;
}

function plain(value: PropertyValue): string {
  if (value === null) {
    return "";
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
