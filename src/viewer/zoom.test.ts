import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scaleWithin, seenAt } from "./zoom.ts";

describe("seenAt", () => {
  const whole = { width: 1000, height: 400 };
  const place = { width: 500, height: 200 };

  it("sees as much of the diagram as its place holds at the scale", () => {
    assert.deepEqual(seenAt(whole, place, 1, 100, 50), { x: 100, y: 50, width: 500, height: 200 });
    assert.deepEqual(seenAt(whole, place, 2, 100, 50), { x: 100, y: 50, width: 250, height: 100 });
  });

  it("keeps what is seen inside the diagram", () => {
    assert.deepEqual(seenAt(whole, place, 1, -30, -10), { x: 0, y: 0, width: 500, height: 200 });
    assert.deepEqual(seenAt(whole, place, 1, 800, 300), { x: 500, y: 200, width: 500, height: 200 });
  });

  it("keeps a diagram smaller than its place inside the place", () => {
    // Twice as wide as the diagram is seen at the scale of 0.25: the diagram can lie anywhere inside it
    const seen = seenAt(whole, place, 0.25, -600, 50);
    assert.deepEqual(seen, { x: -600, y: 0, width: 2000, height: 800 });
    assert.equal(seenAt(whole, place, 0.25, -2000, 0).x, -1000);
    assert.equal(seenAt(whole, place, 0.25, 300, 0).x, 0);
  });
});

describe("scaleWithin", () => {
  it("keeps a scale between the one the diagram fits at and three times its size", () => {
    assert.equal(scaleWithin(0.2, 0.5), 0.5);
    assert.equal(scaleWithin(1.5, 0.5), 1.5);
    assert.equal(scaleWithin(10, 0.5), 3);
  });

  it("lets a diagram drawn larger than three times its size stay as large", () => {
    assert.equal(scaleWithin(5, 4), 4);
    assert.equal(scaleWithin(2, 4), 4);
  });
});
