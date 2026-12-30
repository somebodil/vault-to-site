import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readJpeg } from "./pictures.ts";

const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0];
/** A JPEG of 40 by 30 pixels in three colors, up to where its picture starts, with these notes of a camera */
const jpeg = (...notes: number[]): Uint8Array => {
  const exif = notes.length === 0 ? [] : [0xff, 0xe1, 0, EXIF.length + notes.length + 2, ...EXIF, ...notes];
  return Uint8Array.from([0xff, 0xd8, ...exif, 0xff, 0xc0, 0, 17, 8, 0, 30, 0, 40, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
};
/** The notes of a camera that say how the picture is turned, in the order of the bytes of a Mac */
const turned = (way: number): number[] => [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0, 0, 0, 0, 0];

describe("readJpeg", () => {
  it("reads the size, the colors, and whether the picture is to be turned", () => {
    const plain = { width: 40, height: 30, colors: 3, isTurned: false };
    assert.deepEqual(readJpeg(jpeg()), plain);
    assert.deepEqual(readJpeg(jpeg(...turned(1))), plain);
    assert.deepEqual(readJpeg(jpeg(...turned(6))), { ...plain, isTurned: true });
  });

  it("reads nothing of one whose notes name a place that is not in the file, or that ends too soon", () => {
    assert.equal(readJpeg(jpeg(0x4d, 0x4d, 0, 42, 0x7f, 0xff, 0xff, 0xf0)), null);
    assert.equal(readJpeg(jpeg().subarray(0, 8)), null);
    assert.equal(readJpeg(new Uint8Array()), null);
  });
});
