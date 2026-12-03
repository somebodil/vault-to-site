import { el } from "./dom.ts";

/**
 * What the dialogs of the site share, Go to file and Find in files: a dialog
 * with the classes of the quick switcher of Obsidian, a list of results with
 * a selection that the arrow keys and the pointer move, the keys that open
 * the selected one, here or in a new tab, and the row of keys at the bottom.
 */

export interface PromptOptions {
  /** A class of the dialog, for what is its own */
  cls: string;
  placeholder: string;
  isMac: boolean;
  /** Opens a result: in this tab, or in a new one */
  choose(at: number, newTab: boolean): void;
  /** Told when another result is selected */
  onSelect?(at: number): void;
  /** Keys of the dialog of its own, before the arrow keys and Enter. True for a key that was taken: nothing else gets it. */
  onKey?(event: KeyboardEvent): boolean;
  /** Told when the dialog closes */
  onClose?(): void;
}

export interface Prompt {
  input: HTMLInputElement;
  results: HTMLElement;
  /** Takes away the results, and shows a text in their place when one is given */
  clear(empty: string | null): void;
  /** Adds a result at the end of the list */
  add(row: HTMLElement): void;
  /** How many results the list has */
  count(): number;
  /** The row of keys at the bottom */
  instructions(keys: [string, string][]): void;
  close(): void;
  isOpen(): boolean;
}

/** The dialog that is open: one at a time */
let opened: Prompt | null = null;

/** Closes the dialog that is open, as Escape does */
export function closePrompt(): void {
  opened?.close();
}

export function openPrompt(options: PromptOptions): Prompt {
  closePrompt();
  const { isMac } = options;
  const input = el("input", {
    cls: "prompt-input",
    attr: { type: "text", placeholder: options.placeholder, enterkeyhint: "go", spellcheck: "false", autocapitalize: "off", autocomplete: "off" },
  });
  const results = el("div", { cls: "prompt-results" });
  const footer = el("div", { cls: "prompt-instructions" });
  const prompt = el("div", { cls: `prompt ${options.cls}` }, [el("div", { cls: "prompt-input-container" }, [input]), results, footer]);
  const bg = el("div", { cls: "modal-bg" });
  const root = el("div", { cls: "modal-container mod-dim v2s-modal" }, [bg, prompt]);
  let rows: HTMLElement[] = [];
  let at = 0;
  let isOpen = true;

  const select = (next: number, scroll: boolean): void => {
    rows[at]?.classList.remove("is-selected");
    at = Math.max(0, Math.min(next, rows.length - 1));
    const row = rows[at];
    row?.classList.add("is-selected");
    if (scroll) {
      row?.scrollIntoView({ block: "nearest" });
    }
    options.onSelect?.(at);
  };
  const close = (): void => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    root.remove();
    if (opened === self) {
      opened = null;
    }
    options.onClose?.();
  };
  /** A key held that opens a link in a new tab: Cmd on a Mac, Ctrl elsewhere */
  const isNewTab = (event: KeyboardEvent | MouseEvent): boolean => (isMac ? event.metaKey : event.ctrlKey);
  const choose = (chosen: number, newTab: boolean): void => {
    if (chosen < 0 || chosen >= rows.length) {
      return;
    }
    // A note opened here closes the dialog; one opened in a new tab leaves it for the next
    if (!newTab) {
      close();
    }
    options.choose(chosen, newTab);
  };

  bg.addEventListener("click", close);
  prompt.addEventListener("keydown", (event) => {
    if (event.isComposing) {
      return;
    }
    if (options.onKey?.(event) === true) {
      // Not a hotkey of the site as well
      event.stopPropagation();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      select(at + (event.key === "ArrowDown" ? 1 : -1), true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(at, isNewTab(event));
    } else if (event.key === "Tab") {
      // The inputs of the dialog take turns: the keyboard does not go to the page behind it
      const inputs = Array.from(prompt.querySelectorAll("input"));
      const now = inputs.indexOf(document.activeElement as HTMLInputElement);
      event.preventDefault();
      inputs[(now + (event.shiftKey ? inputs.length - 1 : 1)) % inputs.length]?.focus();
    }
  });
  results.addEventListener("click", (event) => {
    const row = event.target instanceof Element ? event.target.closest(".suggestion-item") : null;
    const chosen = row === null ? -1 : rows.indexOf(row as HTMLElement);
    if (chosen !== -1) {
      choose(chosen, isNewTab(event));
    }
  });
  // The middle button opens a result in a new tab, as it opens a link
  results.addEventListener("auxclick", (event) => {
    const row = event.target instanceof Element ? event.target.closest(".suggestion-item") : null;
    const chosen = row === null ? -1 : rows.indexOf(row as HTMLElement);
    if (event.button === 1 && chosen !== -1) {
      event.preventDefault();
      choose(chosen, true);
    }
  });
  results.addEventListener("mousemove", (event) => {
    const row = event.target instanceof Element ? event.target.closest(".suggestion-item") : null;
    const over = row === null ? -1 : rows.indexOf(row as HTMLElement);
    if (over !== -1 && over !== at) {
      select(over, false);
    }
  });

  const self: Prompt = {
    input,
    results,
    clear(empty) {
      rows = [];
      at = 0;
      results.replaceChildren();
      if (empty !== null) {
        results.appendChild(el("div", { cls: "suggestion-empty", text: empty }));
      }
    },
    add(row) {
      if (rows.length === 0) {
        results.replaceChildren();
      }
      row.classList.add("suggestion-item");
      rows.push(row);
      results.appendChild(row);
      if (rows.length === 1) {
        select(0, false);
      }
    },
    count: () => rows.length,
    instructions(keys) {
      footer.replaceChildren(
        ...keys.map(([command, purpose]) => el("div", { cls: "prompt-instruction" }, [el("span", { cls: "prompt-instruction-command", text: command }), el("span", { text: purpose })])),
      );
    },
    close,
    isOpen: () => isOpen,
  };
  opened = self;
  document.body.appendChild(root);
  return self;
}

/** The keys of every dialog, as a Mac and other systems write them */
export function commonKeys(isMac: boolean): [string, string][] {
  return [
    ["↑↓", "to navigate"],
    ["↵", "to open"],
    [isMac ? "⌘ ↵" : "ctrl ↵", "to open in new tab"],
    ["esc", "to dismiss"],
  ];
}
