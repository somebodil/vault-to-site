import { nameOf, parentOf, ticker, type Ticks } from "../select/ticks.ts";

interface Folder {
  path: string;
  name: string;
  folders: Folder[];
  files: string[];
  /** How many files are inside, however deep */
  total: number;
}

/** One collator for all names: `localeCompare` with options makes a new one for every pair it compares */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a: string, b: string): number => collator.compare(a, b);

/**
 * The tree of folders and notes in the dialog, each with a box to tick it.
 * Only the rows of the folders that are open are drawn.
 */
export class TickTree {
  private readonly el: HTMLElement;
  /** The name of the vault, on the row of the root folder */
  private readonly name: string;
  /** The folders that are open: kept by the dialog, so that they stay open when it comes back to the tree */
  private readonly openFolders: Set<string>;
  /** Called when a box is ticked or its tick is taken away */
  private readonly onTick: (path: string, value: boolean) => void;
  private notes: readonly string[] = [];
  private root: Folder = toTree([]);

  constructor(el: HTMLElement, name: string, openFolders: Set<string>, onTick: (path: string, value: boolean) => void) {
    this.el = el;
    this.name = name;
    this.openFolders = openFolders;
    this.onTick = onTick;
  }

  /** The paths of the notes of the vault: only notes are ticked, so only notes are in the tree */
  setNotes(paths: readonly string[]): void {
    this.notes = paths;
    this.root = toTree(paths);
  }

  /** Draws the tree with these ticks, and a ticked note that a rule keeps out crossed out, with the rule beside it */
  draw(ticks: Ticks, keptOut: ReadonlyMap<string, string>): void {
    const isTicked = ticker(ticks);
    // How many files are ticked inside each folder, in one pass over the files
    const ticked = new Map<string, number>();
    for (const path of this.notes) {
      if (!isTicked(path)) {
        continue;
      }
      for (let at = parentOf(path); at !== null; at = parentOf(at)) {
        ticked.set(at, (ticked.get(at) ?? 0) + 1);
      }
    }
    const stateOf = (folder: Folder): "on" | "off" | "some" => {
      const n = ticked.get(folder.path) ?? 0;
      if (folder.total === 0) {
        return isTicked(folder.path) ? "on" : "off";
      }
      return n === 0 ? "off" : n === folder.total ? "on" : "some";
    };

    const scroll = this.el.scrollTop;
    this.el.empty();
    const row = (parent: HTMLElement, path: string, name: string, state: "on" | "off" | "some", folder: Folder | null): void => {
      const line = parent.createDiv({ cls: "vault-to-site-row" });
      const arrow = line.createSpan({ cls: "vault-to-site-arrow" });
      const label = line.createEl("label", { cls: "vault-to-site-label" });
      const box = label.createEl("input", { type: "checkbox" });
      box.checked = state === "on";
      box.indeterminate = state === "some";
      box.toggleClass("is-some", state === "some");
      box.addEventListener("change", () => this.onTick(path, state !== "on"));
      label.createSpan({ cls: folder !== null ? "vault-to-site-folder-name" : "vault-to-site-file-name", text: name });
      if (folder === null) {
        const rule = state === "on" ? keptOut.get(path) : undefined;
        if (rule !== undefined) {
          line.addClass("is-kept-out");
          line.createSpan({ cls: "vault-to-site-count", text: rule });
        }
        return;
      }
      // Opening or closing a folder changes neither the ticks nor what a build would hold: only the rows of
      // this folder are made or taken away, with the counts this drawing of the tree has worked out
      const toggle = (): void => {
        const isOpen = !this.openFolders.has(path);
        if (isOpen) {
          this.openFolders.add(path);
          const children = createDiv({ cls: "vault-to-site-children" });
          line.after(children);
          draw(children, folder);
        } else {
          this.openFolders.delete(path);
          // The rows of an open folder are in the element right after its own row
          const children = line.nextElementSibling;
          if (children?.hasClass("vault-to-site-children") === true) {
            children.remove();
          }
        }
        arrow.setText(isOpen ? "▾" : "▸");
      };
      arrow.setText(this.openFolders.has(path) ? "▾" : "▸");
      arrow.addClass("is-folder");
      arrow.addEventListener("click", toggle);
      line
        .createSpan({ cls: "vault-to-site-count", text: `${String(ticked.get(path) ?? 0)} / ${String(folder.total)}` })
        .addEventListener("click", toggle);
    };
    const draw = (parent: HTMLElement, folder: Folder): void => {
      for (const inner of folder.folders) {
        row(parent, inner.path, inner.name, stateOf(inner), inner);
        if (this.openFolders.has(inner.path)) {
          draw(parent.createDiv({ cls: "vault-to-site-children" }), inner);
        }
      }
      for (const file of folder.files) {
        row(parent, file, nameOf(file), isTicked(file) ? "on" : "off", null);
      }
    };
    row(this.el, "", this.name, stateOf(this.root), this.root);
    if (this.openFolders.has("")) {
      draw(this.el.createDiv({ cls: "vault-to-site-children" }), this.root);
    }
    this.el.scrollTop = scroll;
  }
}

/** The folders of the vault, made from the paths of its files */
function toTree(paths: readonly string[]): Folder {
  const root: Folder = { path: "", name: "", folders: [], files: [], total: 0 };
  const folders = new Map<string, Folder>([["", root]]);
  const folderOf = (path: string): Folder => {
    const known = folders.get(path);
    if (known !== undefined) {
      return known;
    }
    const folder: Folder = { path, name: nameOf(path), folders: [], files: [], total: 0 };
    folders.set(path, folder);
    folderOf(parentOf(path) ?? "").folders.push(folder);
    return folder;
  };
  for (const path of paths) {
    folderOf(parentOf(path) ?? "").files.push(path);
    for (let at = parentOf(path); at !== null; at = parentOf(at)) {
      folderOf(at).total++;
    }
  }
  for (const folder of folders.values()) {
    folder.folders.sort((a, b) => byName(a.name, b.name));
    folder.files.sort((a, b) => byName(nameOf(a), nameOf(b)));
  }
  return root;
}
