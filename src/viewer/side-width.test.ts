import assert from "node:assert/strict";
import { test } from "node:test";
import { readSideWidth, SIDE_WIDTH, sideWidthOf } from "./side-width.ts";

test("a side is as wide as the reader drags it, within what the window leaves the note", () => {
  assert.equal(sideWidthOf(320.4, 1440), 320);
  assert.equal(sideWidthOf(120, 1440), SIDE_WIDTH.least);
  assert.equal(sideWidthOf(900, 2000), SIDE_WIDTH.most);
  // 40 percent of a window of 1440 pixels
  assert.equal(sideWidthOf(900, 1440), 576);
  // 40 percent of a window of 1000 pixels
  assert.equal(sideWidthOf(500, 1000), 400);
  // A window so narrow that 40 percent is less than the least: the least
  assert.equal(sideWidthOf(300, 400), SIDE_WIDTH.least);
  assert.equal(sideWidthOf(Number.NaN, 1440), SIDE_WIDTH.normal);
});

test("a width the browser kept is read back, and anything else gives the default", () => {
  assert.equal(readSideWidth(null), null);
  assert.equal(readSideWidth("330"), 330);
  assert.equal(readSideWidth("90"), SIDE_WIDTH.least);
  assert.equal(readSideWidth("9000"), SIDE_WIDTH.most);
  assert.equal(readSideWidth(""), null);
  assert.equal(readSideWidth("wide"), null);
  assert.equal(readSideWidth("300px"), null);
});
