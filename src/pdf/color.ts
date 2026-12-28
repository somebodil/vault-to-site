/** A color: red, green and blue from 0 to 1, and how much it covers what is under it */
export type Color = [red: number, green: number, blue: number, alpha: number];

const known = new Map<string, Color>();
let pen: CanvasRenderingContext2D | null = null;

/** A color as the browser says it of an element (`rgb(29, 29, 31)`, `color(srgb 0.1 0.2 0.3 / 0.5)`), as numbers */
export function readColor(said: string): Color {
  let color = known.get(said);
  if (color === undefined) {
    color = read(said);
    known.set(said, color);
  }
  return color;
}

function read(said: string): Color {
  const parts = /^(rgba?|color)\((?:srgb )?([^)]*)\)$/.exec(said);
  const numbers = (parts?.[2] ?? "").split(/[\s,/]+/).map((part) => (part.endsWith("%") ? Number(part.slice(0, -1)) / 100 : Number(part)));
  if (parts !== null && numbers.length >= 3 && numbers.every((value) => !Number.isNaN(value))) {
    const most = parts[1] === "color" ? 1 : 255;
    const [red, green, blue] = numbers.map((value) => Math.min(Math.max(value / most, 0), 1));
    return [red, green, blue, numbers[3] ?? 1];
  }
  // Said in another way, as `oklch(...)`: the browser paints a point with it, and the point says what it is
  pen ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }) as unknown as CanvasRenderingContext2D;
  pen.clearRect(0, 0, 1, 1);
  pen.fillStyle = "rgba(0, 0, 0, 0)";
  pen.fillStyle = said;
  pen.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = pen.getImageData(0, 0, 1, 1).data;
  return [red / 255, green / 255, blue / 255, alpha / 255];
}
