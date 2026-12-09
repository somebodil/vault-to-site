import assert from "node:assert/strict";
import { test } from "node:test";
import { readTextSize, TEXT_SIZE, textSizeOf } from "./text-size.ts";

test("a size the reader chooses is a whole number of pixels from 10 to 30", () => {
  assert.equal(textSizeOf(16), 16);
  assert.equal(textSizeOf(17.4), 17);
  assert.equal(textSizeOf(4), TEXT_SIZE.least);
  assert.equal(textSizeOf(48), TEXT_SIZE.most);
  assert.equal(textSizeOf(Number.NaN), TEXT_SIZE.normal);
});

test("a size the browser kept is read back, and anything else is the default", () => {
  assert.equal(readTextSize(null), 16);
  assert.equal(readTextSize("20"), 20);
  assert.equal(readTextSize("31"), 30);
  assert.equal(readTextSize("9"), 10);
  assert.equal(readTextSize(""), 16);
  assert.equal(readTextSize("large"), 16);
  assert.equal(readTextSize("18px"), 16);
});
