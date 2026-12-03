import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACTIONS, hotkeyOf, hotkeyText, isInUse, isTyped, keyOf, readHotkeys, sameHotkey, writeHotkeys, type Hotkey } from "./hotkeys.ts";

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

describe("readHotkeys and writeHotkeys", () => {
  it("give the defaults when nothing is kept, or what is kept cannot be read", () => {
    for (const saved of [null, "", "not json", "[]", '{"search": "x"}', '{"search": [{"key": "F", "modifiers": ["Hyper"]}]}']) {
      assert.deepEqual(readHotkeys(saved).search, ACTIONS.search.defaults, String(saved));
    }
  });

  it("keep only what the reader changed, and read it back", () => {
    const changed = { search: [{ modifiers: ["Mod"], key: "K" }] as Hotkey[] };
    assert.deepEqual(readHotkeys(writeHotkeys(changed)), changed);
    assert.equal(writeHotkeys({ search: ACTIONS.search.defaults }), "{}");
    // No key at all is a choice too
    assert.deepEqual(readHotkeys(writeHotkeys({ search: [] })).search, []);
  });
});
