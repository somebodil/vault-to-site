import { el, iconButton, iconNodes, setIcon } from "./dom.ts";

/** A heading in the outline, with the headings under it */
export interface OutlineItem {
  level: number;
  text: string;
  /** Where it is in the list of the headings of the note */
  at: number;
  children: OutlineItem[];
}

/**
 * The headings of a note as a tree, as the outline of Obsidian has them: a
 * heading holds the headings after it that are deeper, up to the next one
 * that is not. A heading deeper than the one before by more than a level is
 * still its child.
 */
export function outlineTree(headings: readonly (readonly [level: number, text: string])[]): OutlineItem[] {
  const top: OutlineItem[] = [];
  const open: OutlineItem[] = [];
  headings.forEach(([level, text], at) => {
    const item: OutlineItem = { level, text, at, children: [] };
    while (open.length > 0 && (open[open.length - 1]?.level ?? 0) >= level) {
      open.pop();
    }
    (open[open.length - 1]?.children ?? top).push(item);
    open.push(item);
  });
  return top;
}

export interface OutlineHost {
  icons: Record<string, string>;
  /** True when the reader folded every heading last, and has opened none since */
  isAllFolded: boolean;
  keepAllFolded(on: boolean): void;
  /** Brings the heading at a place in the list of the headings of the note */
  go(at: number): void;
}

/**
 * The outline of the note at the side: the headings as a tree that folds,
 * as in Obsidian. A triangle before a heading folds the headings under it,
 * and a button above folds or opens them all. Folding them all holds for
 * the notes that are opened after, until a heading is opened again.
 */
export function outlineView(host: OutlineHost): { el: HTMLElement; button: HTMLElement; draw(headings: readonly (readonly [number, string])[]): void } {
  const { icons } = host;
  const triangle = icons["right-triangle"] ?? "";
  const list = el("div", { cls: "v2s-outline" });
  let isAllFolded = host.isAllFolded;

  const fold = (item: HTMLElement, isFolded: boolean): void => {
    item.classList.toggle("is-collapsed", isFolded);
    item.querySelector(":scope > .tree-item-self > .collapse-icon")?.classList.toggle("is-collapsed", isFolded);
  };
  const showAll = (): void => {
    const label = isAllFolded ? "Expand all" : "Collapse all";
    setIcon(button, icons, isAllFolded ? "chevrons-up-down" : "chevrons-down-up", label);
    button.setAttribute("aria-label", label);
  };
  const setAll = (on: boolean): void => {
    if (on !== isAllFolded) {
      isAllFolded = on;
      host.keepAllFolded(on);
      showAll();
    }
  };

  const button = iconButton(icons, "chevrons-down-up", "Collapse all", () => {
    const folding = !isAllFolded;
    for (const item of Array.from(list.querySelectorAll<HTMLElement>(".tree-item"))) {
      if (item.querySelector(":scope > .tree-item-children") !== null) {
        fold(item, folding);
      }
    }
    setAll(folding);
  });
  button.classList.add("v2s-outline-all");
  showAll();

  const itemView = (heading: OutlineItem): HTMLElement => {
    const self = el("div", { cls: "tree-item-self is-clickable" }, [el("div", { cls: "tree-item-inner", text: heading.text })]);
    self.addEventListener("click", () => host.go(heading.at));
    const item = el("div", { cls: "tree-item" }, [self]);
    if (heading.children.length > 0) {
      self.classList.add("mod-collapsible");
      const icon = el("div", { cls: "tree-item-icon collapse-icon" }, iconNodes(triangle));
      icon.addEventListener("click", (event) => {
        // Folds without going to the heading
        event.stopPropagation();
        const isFolded = !item.classList.contains("is-collapsed");
        fold(item, isFolded);
        if (!isFolded) {
          setAll(false);
        }
      });
      self.prepend(icon);
      item.appendChild(el("div", { cls: "tree-item-children" }, heading.children.map(itemView)));
      fold(item, isAllFolded);
    }
    return item;
  };

  return {
    el: list,
    button,
    draw(headings) {
      if (headings.length === 0) {
        list.replaceChildren(el("div", { cls: "pane-empty", text: "No headings found." }));
        return;
      }
      list.replaceChildren(...outlineTree(headings).map(itemView));
    },
  };
}
