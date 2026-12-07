import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { iconOfKind, kindOfProperty } from "./kinds.ts";

describe("kindOfProperty", () => {
  it("knows a property by its name and its value, as Obsidian shows it", () => {
    assert.equal(kindOfProperty("Tags", ["a"]), "tags");
    assert.equal(kindOfProperty("aliases", ["b"]), "aliases");
    assert.equal(kindOfProperty("cssclasses", ["wide"]), "multitext");
    assert.equal(kindOfProperty("done", true), "checkbox");
    assert.equal(kindOfProperty("count", 3), "number");
    assert.equal(kindOfProperty("day", "2026-12-07"), "date");
    assert.equal(kindOfProperty("at", "2026-12-07T09:30"), "datetime");
    assert.equal(kindOfProperty("at", "2026-12-07T09:30:15"), "datetime");
    assert.equal(kindOfProperty("type", "knowledge"), "text");
    assert.equal(kindOfProperty("day", "2026-12-7"), "text");
    assert.equal(kindOfProperty("empty", null), "text");
  });

  it("gives each kind its sign, and that of text to one it does not know", () => {
    assert.equal(iconOfKind("date"), "lucide-calendar");
    assert.equal(iconOfKind("something"), "lucide-text");
  });
});
