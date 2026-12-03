import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACTIONS, defaultsOf, forSystem, hotkeyOf, hotkeyText, isDefault, isInUse, isTyped, keyOf, readHotkeys, sameHotkey, writeHotkeys, type Hotkey, type Hotkeys } from "./hotkeys.ts";

const press = (code: string, key: string, held: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
  code,
  key,
  ctrlKey: held.ctrl === true,
  metaKey: held.meta === true,
  altKey: held.alt === true,
  shiftKey: held.shift === true,
});

const search: Hotkey = { modifiers: ["Mod", "Shift"], key: "F" };

describe("keyOf", () => {
  it("names a key by where it is, whatever it types", () => {
    assert.equal(keyOf("KeyF", "f"), "F");
    // Korean typed: the key F types ㄹ
    assert.equal(keyOf("KeyF", "ㄹ"), "F");
    assert.equal(keyOf("KeyF", "Process"), null);
    assert.equal(keyOf("Digit1", "!"), "1");
    assert.equal(keyOf("Slash", "/"), "/");
    // With Shift held, the key [ types {
    assert.equal(keyOf("BracketLeft", "{"), "[");
    assert.equal(keyOf("BracketRight", "}"), "]");
    assert.equal(keyOf("F5", "F5"), "F5");
    assert.equal(keyOf("ArrowUp", "ArrowUp"), "ArrowUp");
  });

  it("is null for a key that is only held with another", () => {
    for (const key of ["Shift", "Control", "Alt", "Meta"]) {
      assert.equal(keyOf(key + "Left", key), null);
    }
  });

  it("takes what is typed when the keyboard says no place, as one on a screen", () => {
    assert.equal(keyOf("", "k"), "K");
    assert.equal(keyOf("", ""), null);
  });
});

describe("hotkeyOf", () => {
  it("takes Cmd on a Mac and Ctrl elsewhere for Mod", () => {
    assert.deepEqual(hotkeyOf(press("KeyF", "f", { meta: true, shift: true }), true), search);
    assert.deepEqual(hotkeyOf(press("KeyF", "F", { ctrl: true, shift: true }), false), search);
    assert.deepEqual(hotkeyOf(press("KeyF", "f", { ctrl: true, shift: true }), true), { modifiers: ["Ctrl", "Shift"], key: "F" });
    assert.deepEqual(hotkeyOf(press("KeyF", "f", { meta: true }), false), { modifiers: ["Meta"], key: "F" });
  });

  it("is null while only a modifier is down", () => {
    assert.equal(hotkeyOf(press("ShiftLeft", "Shift", { shift: true }), true), null);
  });
});

describe("hotkeys", () => {
  it("are the same for the same keys, in any order", () => {
    assert.equal(sameHotkey(search, { modifiers: ["Shift", "Mod"], key: "F" }), true);
    assert.equal(sameHotkey(search, { modifiers: ["Mod"], key: "F" }), false);
    assert.equal(sameHotkey(search, { modifiers: ["Mod", "Shift"], key: "G" }), false);
  });

  it("are written as a Mac writes them, and as other systems do", () => {
    assert.equal(hotkeyText(search, true), "⇧⌘F");
    assert.equal(hotkeyText(search, false), "Ctrl + Shift + F");
    assert.equal(hotkeyText({ modifiers: ["Ctrl", "Alt"], key: "ArrowUp" }, true), "⌃⌥↑");
    assert.equal(hotkeyText({ modifiers: [], key: "/" }, false), "/");
  });

  it("say which keys the reader types, and which ones a page uses already", () => {
    assert.equal(isTyped({ modifiers: [], key: "/" }), true);
    assert.equal(isTyped({ modifiers: ["Shift"], key: "/" }), true);
    assert.equal(isTyped(search), false);
    assert.equal(isInUse({ modifiers: [], key: "Enter" }), true);
    assert.equal(isInUse({ modifiers: ["Shift"], key: "Tab" }), true);
    assert.equal(isInUse({ modifiers: ["Mod"], key: "Enter" }), false);
    assert.equal(isInUse({ modifiers: [], key: "/" }), false);
  });
});

describe("the sides", () => {
  const left = (isMac: boolean): Hotkey => defaultsOf("left", isMac)[0];
  const right = (isMac: boolean): Hotkey => defaultsOf("right", isMac)[0];

  it("open and close with Ctrl, Shift and a bracket, on a Mac too", () => {
    for (const isMac of [true, false]) {
      assert.equal(sameHotkey(left(isMac), hotkeyOf(press("BracketLeft", "{", { ctrl: true, shift: true }), isMac) as Hotkey), true, `Mac: ${String(isMac)}`);
      assert.equal(sameHotkey(right(isMac), hotkeyOf(press("BracketRight", "}", { ctrl: true, shift: true }), isMac) as Hotkey), true, `Mac: ${String(isMac)}`);
    }
    // Cmd on a Mac is not Ctrl: with Shift and a bracket it is the browser's, for its tabs
    assert.equal(sameHotkey(left(true), hotkeyOf(press("BracketLeft", "{", { meta: true, shift: true }), true) as Hotkey), false);
  });

  it("are written as each system writes Ctrl", () => {
    assert.equal(hotkeyText(left(true), true), "⌃⇧[");
    assert.equal(hotkeyText(right(false), false), "Ctrl + Shift + ]");
  });
});

describe("forSystem", () => {
  it("makes the key that is held in one way only Mod", () => {
    assert.deepEqual(forSystem({ modifiers: ["Ctrl", "Shift"], key: "[" }, false), { modifiers: ["Mod", "Shift"], key: "[" });
    assert.deepEqual(forSystem({ modifiers: ["Ctrl", "Shift"], key: "[" }, true), { modifiers: ["Ctrl", "Shift"], key: "[" });
    assert.deepEqual(forSystem({ modifiers: ["Meta"], key: "K" }, true), { modifiers: ["Mod"], key: "K" });
    assert.deepEqual(forSystem({ modifiers: ["Mod", "Ctrl"], key: "K" }, false), { modifiers: ["Mod"], key: "K" });
  });
});

describe("readHotkeys and writeHotkeys", () => {
  it("give the defaults when nothing is kept, or what is kept cannot be read", () => {
    for (const saved of [null, "", "not json", "[]", '{"search": "x"}', '{"search": [{"key": "F", "modifiers": ["Hyper"]}]}']) {
      const hotkeys = readHotkeys(saved, false);
      for (const action of Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]) {
        assert.deepEqual(hotkeys[action], defaultsOf(action, false), `${String(saved)}: ${action}`);
      }
    }
  });

  it("keep only what the reader changed, and read it back", () => {
    for (const isMac of [true, false]) {
      // No key at all is a choice too
      const changed: Hotkeys = { files: defaultsOf("files", isMac), find: [{ modifiers: ["Mod"], key: "K" }], left: defaultsOf("left", isMac), right: [] };
      assert.equal(writeHotkeys(changed, isMac), '{"find":[{"modifiers":["Mod"],"key":"K"}],"right":[]}');
      assert.deepEqual(readHotkeys(writeHotkeys(changed, isMac), isMac), changed);
      assert.equal(writeHotkeys(readHotkeys(null, isMac), isMac), "{}");
    }
  });

  it("give Find in files the keys that were kept for the search before 0.2.2, unless it has its own", () => {
    const own: Hotkey[] = [{ modifiers: ["Alt"], key: "S" }];
    const old = readHotkeys(JSON.stringify({ search: own }), true);
    assert.deepEqual(old.find, own);
    assert.deepEqual(old.files, defaultsOf("files", true));
    assert.equal(writeHotkeys(old, true), JSON.stringify({ find: own }));
    assert.deepEqual(readHotkeys(JSON.stringify({ search: own, find: [] }), true).find, []);
  });

  it("have Go to file on P and Find in files on F, with Cmd on a Mac and Ctrl elsewhere", () => {
    assert.equal(hotkeyText(defaultsOf("files", true)[0] ?? search, true), "⇧⌘P");
    assert.equal(hotkeyText(defaultsOf("find", true)[0] ?? search, true), "⇧⌘F");
    assert.equal(hotkeyText(defaultsOf("files", false)[0] ?? search, false), "Ctrl + Shift + P");
    assert.equal(hotkeyText(defaultsOf("find", false)[0] ?? search, false), "Ctrl + Shift + F");
  });

  it("take a default pressed again on the same system as the default", () => {
    // Ctrl pressed on Windows is Mod there
    assert.equal(isDefault("left", [{ modifiers: ["Mod", "Shift"], key: "[" }], false), true);
    assert.equal(isDefault("left", [{ modifiers: ["Mod", "Shift"], key: "[" }], true), false);
  });
});
