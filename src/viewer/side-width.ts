/**
 * How wide the two sides are on a wide window, in pixels, as the reader sets
 * them by moving their edge. Nothing here touches the page, so it is tested
 * with plain Node.js.
 */
export const SIDE_WIDTH = { least: 200, normal: 272, most: 600 } as const;
/** The part of the window a side may take at most, so that the note keeps room between them: as in viewer.css */
export const SIDE_SHARE = 0.4;

/** A width the reader may give a side in a window of this width: a whole number of pixels, from the least to the most */
export function sideWidthOf(width: number, windowWidth: number): number {
  const most = Math.max(SIDE_WIDTH.least, Math.min(SIDE_WIDTH.most, Math.floor(windowWidth * SIDE_SHARE)));
  if (!Number.isFinite(width)) {
    return SIDE_WIDTH.normal;
  }
  return Math.min(most, Math.max(SIDE_WIDTH.least, Math.round(width)));
}

/** The width the browser kept for a side, or null when it kept none, or what is not a width: then the side has its default */
export function readSideWidth(kept: string | null): number | null {
  if (kept === null || !/^\d{1,4}$/.test(kept)) {
    return null;
  }
  return Math.min(SIDE_WIDTH.most, Math.max(SIDE_WIDTH.least, Number(kept)));
}
