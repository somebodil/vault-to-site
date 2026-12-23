import { el } from "./dom.ts";

/**
 * True on a Mac, an iPhone and an iPad, whose keyboards have Cmd. Only they
 * have the font of their system under a name that CSS gives it: Safari as
 * `-apple-system`, and Chromium on a Mac as `BlinkMacSystemFont`. Elsewhere
 * the names are nothing, and the text is as wide as in the font after them,
 * in which all letters are equally wide.
 */
export function isAppleDevice(): boolean {
  const pen = el("canvas").getContext("2d");
  if (pen === null) {
    return false;
  }
  const widthIn = (fonts: string): number => {
    pen.font = `20px ${fonts}`;
    return pen.measureText("Wide, narrow: iiii").width;
  };
  return widthIn("-apple-system, BlinkMacSystemFont, monospace") !== widthIn("monospace");
}
