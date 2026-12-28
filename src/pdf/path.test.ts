import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boxPath, readPath } from "./path.ts";

describe("readPath", () => {
  it("reads lines, from the start of the drawing and from where the pen is", () => {
    assert.deepEqual(readPath("M1 2L3,4l1 1H9v-2Z"), [["M", 1, 2], ["L", 3, 4], ["L", 4, 5], ["L", 9, 5], ["L", 9, 3], ["Z"]]);
  });

  it("takes more places after a move for lines, and numbers written without a space", () => {
    assert.deepEqual(readPath("m1 1 2 2.5.5-1"), [["M", 1, 1], ["L", 3, 3.5], ["L", 3.5, 2.5]]);
    assert.deepEqual(readPath("M1e1-2"), [["M", 10, -2]]);
  });

  it("goes on from the start of the shape after it is closed", () => {
    assert.deepEqual(readPath("M5 5h2z l1 0"), [["M", 5, 5], ["L", 7, 5], ["Z"], ["L", 6, 5]]);
  });

  it("goes on with the bend of the curve before in a curve written short", () => {
    assert.deepEqual(readPath("M0 0C0 1 1 2 2 2S4 3 4 4").at(-1), ["C", 3, 2, 4, 3, 4, 4]);
    assert.deepEqual(readPath("M0 0S4 3 4 4").at(-1), ["C", 0, 0, 4, 3, 4, 4]);
  });

  it("makes an arc of curves that end where the arc ends", () => {
    const steps = readPath("M0 0a5 5 0 0110 0");
    const last = steps.at(-1) as number[];
    assert.ok(steps.length === 3 && Math.abs((last[5] ?? 0) - 10) < 1e-9 && Math.abs(last[6] ?? 1) < 1e-9, JSON.stringify(steps));
    assert.ok(Math.abs(((steps[1] as number[])[6] ?? 0) + 5) < 1e-9, "the half of it is at the top of the circle");
  });

  it("ends at what cannot be read, and keeps what came before", () => {
    assert.deepEqual(readPath("M1 1L2 2L3 x"), [["M", 1, 1], ["L", 2, 2]]);
    assert.deepEqual(readPath("none"), []);
  });
});

describe("boxPath", () => {
  it("draws a box, and one with round corners that are never rounder than the box", () => {
    assert.deepEqual(boxPath(0, 0, 2, 1), [["M", 0, 0], ["L", 2, 0], ["L", 2, 1], ["L", 0, 1], ["Z"]]);
    assert.deepEqual(boxPath(0, 0, 10, 10, 50)[0], ["M", 5, 0]);
    assert.equal(boxPath(0, 0, 10, 10, 2).filter(([letter]) => letter === "C").length, 4);
  });
});
