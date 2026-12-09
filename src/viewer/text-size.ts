/**
 * The size of the text of the notes, in pixels, as the reader sets it in the
 * settings of the site: the slider of Obsidian's Font size, with its range
 * and its default. Nothing here touches the page, so it is tested with plain
 * Node.js.
 */
export const TEXT_SIZE = { least: 10, most: 30, normal: 16 } as const;

/** A size the reader may choose: a whole number of pixels in the range, or else the nearest one */
export function textSizeOf(size: number): number {
  if (!Number.isFinite(size)) {
    return TEXT_SIZE.normal;
  }
  return Math.min(TEXT_SIZE.most, Math.max(TEXT_SIZE.least, Math.round(size)));
}

/** The size the browser kept for the site: the default when it kept none, or what is not a number */
export function readTextSize(kept: string | null): number {
  if (kept === null || !/^\s*\d+(\.\d+)?\s*$/.test(kept)) {
    return TEXT_SIZE.normal;
  }
  return textSizeOf(Number(kept));
}
