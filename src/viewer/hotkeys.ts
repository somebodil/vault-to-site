/**
 * The keys that start what the site does, as the reader sets them in the
 * settings and the browser keeps them. Nothing here touches the page, so it
 * is tested with plain Node.js.
 */

/** As Obsidian writes a hotkey: `Mod` is Cmd on a Mac and Ctrl elsewhere */
export type Modifier = "Mod" | "Ctrl" | "Meta" | "Alt" | "Shift";

export interface Hotkey {
  modifiers: Modifier[];
  /** The key by where it is on the keyboard, named as a keyboard in English names it: `F`, `/`, `F5`, `ArrowUp` */
  key: string;
}

/**
 * What a key can start, with the keys it has to begin with, in the order of
 * the settings. The sides are Ctrl and not Cmd on a Mac too: with Cmd, Shift
 * and a bracket a browser goes to another tab.
 */
export const ACTIONS = {
  files: { name: "Go to file", defaults: [{ modifiers: ["Mod", "Shift"], key: "P" }] as Hotkey[] },
  find: { name: "Find in files", defaults: [{ modifiers: ["Mod", "Shift"], key: "F" }] as Hotkey[] },
  left: { name: "Toggle left sidebar", defaults: [{ modifiers: ["Ctrl", "Shift"], key: "[" }] as Hotkey[] },
  right: { name: "Toggle right sidebar", defaults: [{ modifiers: ["Ctrl", "Shift"], key: "]" }] as Hotkey[] },
};

export type Action = keyof typeof ACTIONS;

/** The keys of each action: those the reader set, and the defaults for an action the reader did not */
export type Hotkeys = Record<Action, Hotkey[]>;

const MODIFIERS: readonly Modifier[] = ["Mod", "Ctrl", "Meta", "Alt", "Shift"];

/** Keys that are named after the sign they type */
const SIGNS: Record<string, string> = {
  Backquote: "`",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Minus: "-",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
};

/** What is only ever held with another key */
const HELD = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "OS", "Fn", "FnLock", "Hyper", "Super", "CapsLock", "Process", "Dead", "Unidentified"]);

/** What a key alone does in a page already: it is not taken for something else */
const ALONE_IN_USE = new Set(["Escape", "Enter", "Tab", "Space", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"]);

/**
 * The key of a press by where it is on the keyboard, not by the letter it
 * types: with Korean typed, the key F types ㄹ, and it is still F. Null for a
 * key that is only held with another.
 */
export function keyOf(code: string, key: string): string | null {
  if (HELD.has(key)) {
    return null;
  }
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit\d$/.test(code)) {
    return code.slice(5);
  }
  const sign = SIGNS[code];
  if (sign !== undefined) {
    return sign;
  }
  if (code !== "") {
    return code;
  }
  // A keyboard on a screen may say no place
  return key.length === 1 ? key.toUpperCase() : key === "" ? null : key;
}

/** The hotkey of a press. Null for a key that is only held with another. */
export function hotkeyOf(event: Pick<KeyboardEvent, "code" | "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">, isMac: boolean): Hotkey | null {
  const key = keyOf(event.code, event.key);
  if (key === null) {
    return null;
  }
  const held: [boolean, Modifier][] = [
    [isMac ? event.metaKey : event.ctrlKey, "Mod"],
    [isMac && event.ctrlKey, "Ctrl"],
    [!isMac && event.metaKey, "Meta"],
    [event.altKey, "Alt"],
    [event.shiftKey, "Shift"],
  ];
  return { modifiers: held.filter(([isHeld]) => isHeld).map(([, modifier]) => modifier), key };
}

/**
 * A hotkey as `hotkeyOf` gives it on this system, which names a key that is
 * held in one way only: Ctrl is Mod where Mod is Ctrl, and Meta is Mod where
 * Mod is Cmd. A hotkey written for every system, as a default with Ctrl, is
 * then the same as the one pressed.
 */
export function forSystem(hotkey: Hotkey, isMac: boolean): Hotkey {
  const same: Modifier = isMac ? "Meta" : "Ctrl";
  if (!hotkey.modifiers.includes(same)) {
    return hotkey;
  }
  return { ...hotkey, modifiers: [...new Set(hotkey.modifiers.map((modifier) => (modifier === same ? "Mod" : modifier)))] };
}

/** The defaults of an action, as this system presses them */
export const defaultsOf = (action: Action, isMac: boolean): Hotkey[] => ACTIONS[action].defaults.map((hotkey) => forSystem(hotkey, isMac));

export function sameHotkey(a: Hotkey, b: Hotkey): boolean {
  return a.key === b.key && a.modifiers.length === b.modifiers.length && a.modifiers.every((modifier) => b.modifiers.includes(modifier));
}

/** True for a hotkey with nothing held but Shift: it is not taken while the reader types */
export function isTyped(hotkey: Hotkey): boolean {
  return hotkey.modifiers.every((modifier) => modifier === "Shift");
}

/** True for a hotkey that would take a key from what it does in every page, as Enter or the arrows */
export function isInUse(hotkey: Hotkey): boolean {
  return isTyped(hotkey) && ALONE_IN_USE.has(hotkey.key);
}

/** A hotkey as a Mac writes it in its menus (⇧⌘F), and as other systems do (Ctrl + Shift + F) */
export function hotkeyText(hotkey: Hotkey, isMac: boolean): string {
  const arrows: Record<string, string> = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
  const key = arrows[hotkey.key] ?? hotkey.key;
  if (isMac) {
    const signs: [Modifier, string][] = [
      ["Ctrl", "⌃"],
      ["Alt", "⌥"],
      ["Shift", "⇧"],
      ["Mod", "⌘"],
    ];
    return signs.map(([modifier, sign]) => (hotkey.modifiers.includes(modifier) ? sign : "")).join("") + key;
  }
  const names: [Modifier, string][] = [
    ["Mod", "Ctrl"],
    ["Meta", "Win"],
    ["Alt", "Alt"],
    ["Shift", "Shift"],
  ];
  return [...names.filter(([modifier]) => hotkey.modifiers.includes(modifier)).map(([, name]) => name), key].join(" + ");
}

function isHotkey(value: unknown): value is Hotkey {
  const hotkey = value as Partial<Hotkey> | null;
  return (
    typeof hotkey === "object" &&
    hotkey !== null &&
    typeof hotkey.key === "string" &&
    hotkey.key !== "" &&
    Array.isArray(hotkey.modifiers) &&
    hotkey.modifiers.every((modifier) => MODIFIERS.includes(modifier))
  );
}

/** The name the keys of the search were kept under before it became Go to file and Find in files */
const OLD_SEARCH = "search";

/**
 * The keys of each action from what the browser kept (`writeHotkeys`), as
 * this system presses them: an action that is not there, or that is not
 * readable, has its defaults.
 */
export function readHotkeys(saved: string | null, isMac: boolean): Hotkeys {
  let kept: unknown = null;
  try {
    kept = JSON.parse(saved ?? "null");
  } catch {
    // Read as nothing kept
  }
  const byAction = typeof kept === "object" && kept !== null ? (kept as Record<string, unknown>) : {};
  const hotkeys = {} as Hotkeys;
  for (const action of Object.keys(ACTIONS) as Action[]) {
    // Before 0.2.2 one search found names and text, and its keys were kept as `search`: Find in files has them now
    const own: unknown = action === "find" && !(action in byAction) ? byAction[OLD_SEARCH] : byAction[action];
    hotkeys[action] = Array.isArray(own) && own.every(isHotkey) ? own.map((hotkey) => forSystem(hotkey, isMac)) : defaultsOf(action, isMac);
  }
  return hotkeys;
}

/** What the browser keeps of the keys: only the actions the reader changed, so that a new default reaches the others */
export function writeHotkeys(hotkeys: Hotkeys, isMac: boolean): string {
  const changed: Partial<Hotkeys> = {};
  for (const action of Object.keys(ACTIONS) as Action[]) {
    if (!isDefault(action, hotkeys[action], isMac)) {
      changed[action] = hotkeys[action];
    }
  }
  return JSON.stringify(changed);
}

export function isDefault(action: Action, hotkeys: readonly Hotkey[], isMac: boolean): boolean {
  const defaults = defaultsOf(action, isMac);
  return hotkeys.length === defaults.length && hotkeys.every((hotkey, at) => defaults[at] !== undefined && sameHotkey(hotkey, defaults[at]));
}
