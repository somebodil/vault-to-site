import { type Color, readColor } from "./color.ts";
import { num } from "./file.ts";
import { boxPath, readPath, type Step } from "./path.ts";
import type { Pictures } from "./pictures.ts";
import type { Mark, Picture, Sheet, Target } from "./sheet.ts";
import { type Letters, lineMark, lookOf, type Run, signsOf, textMarks } from "./text.ts";

/** What the painting of a note needs */
export interface Paint {
  letters: Letters;
  pictures: Pictures;
  /** What is to be done before the pages are painted: the pictures are put into the PDF */
  jobs: (() => Promise<void>)[];
  /** The file a picture of the note came from */
  sourceOf(image: HTMLImageElement): Blob | null;
  /** Where a link leads, or null for one that leads nowhere in a PDF */
  targetOf(link: Element): Target | null;
}

/** How the elements around an element have it seen */
interface Around {
  /** How much larger than it says what is in it is shown, as in a drawing that is shown smaller */
  scale: number;
  alpha: number;
  lines: ReadonlySet<string>;
  target: Target | null;
}

const NONE = "rgba(0, 0, 0, 0)";
/** How far a box that goes on after a page reaches into the edge of the page, so that its words do not touch its end */
const OVER = 8;

const baselines = new Map<string, number>();

/** How far below the top of a line of text its letters stand, in this font and size. The browser says it of a line that is made for it. */
function baselineOf(style: CSSStyleDeclaration, doc: Document): number {
  const key = `${style.fontFamily} ${style.fontSize} ${style.fontWeight} ${style.fontStyle}`;
  let found = baselines.get(key);
  if (found === undefined) {
    const line = doc.createElement("div");
    line.className = "v2s-paper-line";
    for (const name of ["font-family", "font-size", "font-weight", "font-style"]) {
      line.style.setProperty(name, style.getPropertyValue(name), "important");
    }
    const foot = doc.createElement("span");
    line.append("x", foot);
    doc.body.append(line);
    const range = doc.createRange();
    range.selectNode(line.childNodes[0]);
    found = foot.getBoundingClientRect().bottom - range.getBoundingClientRect().top;
    line.remove();
    baselines.set(key, found);
  }
  return found;
}

const isSeen = ([, , , alpha]: Color): boolean => alpha > 0;
const withAlpha = ([red, green, blue, own]: Color, alpha: number): Color => [red, green, blue, own * alpha];

interface Edge {
  width: number;
  color: Color;
  style: string;
}

/** How round the corners of a box are */
function roundOf(rect: DOMRect, style: CSSStyleDeclaration, scale: number): number {
  const said = style.borderTopLeftRadius;
  return said.endsWith("%") ? (parseFloat(said) / 100) * Math.min(rect.width, rect.height) : parseFloat(said) * scale;
}

/** The box of an element: its ground and its edges */
function boxMark(rect: DOMRect, style: CSSStyleDeclaration, { scale, alpha }: Around): Mark | null {
  const ground = withAlpha(readColor(style.backgroundColor), alpha);
  const edge = (side: string): Edge => ({
    width: style.getPropertyValue(`border-${side}-style`) === "none" ? 0 : parseFloat(style.getPropertyValue(`border-${side}-width`)) * scale,
    color: withAlpha(readColor(style.getPropertyValue(`border-${side}-color`)), alpha),
    style: style.getPropertyValue(`border-${side}-style`),
  });
  const edges = [edge("top"), edge("right"), edge("bottom"), edge("left")].map((one) => (isSeen(one.color) ? one : { ...one, width: 0 }));
  if ((!isSeen(ground) && edges.every((one) => one.width === 0)) || rect.width === 0 || (rect.height === 0 && edges.every((one) => one.width === 0))) {
    return null;
  }
  const round = roundOf(rect, style, scale);
  const [first] = edges;
  const isEven = first.width > 0 && edges.every((one) => one.width === first.width && one.style === first.style && one.color.join() === first.color.join());
  return {
    top: rect.top,
    bottom: rect.bottom,
    paint(sheet) {
      // The part of the box that is on this page. One with a ground or with edges all around goes on a little past its words.
      const isBox = isSeen(ground) || isEven;
      const over = isBox ? OVER : 0;
      const top = Math.max(rect.top, sheet.top - over);
      const bottom = Math.min(rect.bottom, sheet.bottom + over);
      const height = bottom - top;
      if (height < 0) {
        return;
      }
      sheet.apart(() => {
        if (isSeen(ground)) {
          sheet.fillWith(ground);
          sheet.path(boxPath(rect.left, top, rect.width, height, round));
          sheet.say("f");
        }
        if (isEven) {
          const { width } = first;
          sheet.strokeWith(first.color, width);
          sheet.say(dashes(first.style, width));
          sheet.path(boxPath(rect.left + width / 2, top + width / 2, rect.width - width, height - width, Math.max(0, round - width / 2)));
          sheet.say("S");
          return;
        }
        const line = (one: Edge, x1: number, y1: number, x2: number, y2: number): void => {
          if (one.width > 0) {
            sheet.strokeWith(one.color, one.width);
            sheet.say(dashes(one.style, one.width));
            sheet.path([["M", x1, y1], ["L", x2, y2]]);
            sheet.say("S");
          }
        };
        const [above, right, below, left] = edges;
        if (top === rect.top) {
          line(above, rect.left, top + above.width / 2, rect.right, top + above.width / 2);
        }
        if (bottom === rect.bottom) {
          line(below, rect.left, bottom - below.width / 2, rect.right, bottom - below.width / 2);
        }
        line(left, rect.left + left.width / 2, top, rect.left + left.width / 2, bottom);
        line(right, rect.right - right.width / 2, top, rect.right - right.width / 2, bottom);
      });
    },
  };
}

function dashes(style: string, width: number): string {
  return style === "dashed" ? `[${num(width * 3)} ${num(width * 2)}] 0 d` : style === "dotted" ? `[0 ${num(width * 2)}] 0 d 1 J` : "[] 0 d";
}

/** The marks of an element of a note and of all in it, in the order they are painted */
export function paintElement(element: Element, paint: Paint, marks: Mark[], around: Around = { scale: 1, alpha: 1, lines: new Set(), target: null }): void {
  const style = getComputedStyle(element);
  if (style.display === "none" || style.opacity === "0") {
    return;
  }
  const alpha = around.alpha * (Number(style.opacity) || 1);
  const isHidden = style.visibility !== "visible";
  if (element instanceof SVGSVGElement) {
    if (!isHidden) {
      paintDrawing(element, paint, marks, around.alpha);
    }
    return;
  }
  const target = element.localName === "a" ? paint.targetOf(element) : around.target;
  const inner: Around = { ...around, alpha, target };
  const said = style.textDecorationLine;
  if (said !== "none" && said !== "") {
    inner.lines = new Set([...around.lines, ...said.split(" ")]);
  } else if (style.display === "inline-block" || style.position === "absolute") {
    // A line through or under a text does not go through a box in it
    inner.lines = new Set();
  }
  const isInline = style.display === "inline";
  if (!isHidden) {
    const rects = isInline ? Array.from(element.getClientRects()) : [element.getBoundingClientRect()];
    for (const rect of rects) {
      const box = boxMark(rect, style, inner);
      if (box !== null) {
        marks.push(box);
      }
      if (target !== null && element.localName === "a" && rect.width > 0) {
        marks.push(linkMark(rect, target));
      }
    }
    if (element instanceof HTMLImageElement) {
      pictureMark(element, paint, marks, style, inner);
      return;
    }
  }
  const look = lookOf(style, inner.scale, alpha, inner.lines);
  let baseline = -1;
  element.childNodes.forEach((node) => {
    if (node instanceof Element) {
      paintElement(node, paint, marks, inner);
    } else if (node.nodeType === Node.TEXT_NODE && !isHidden && (node as Text).data !== "") {
      if (baseline === -1) {
        baseline = baselineOf(style, element.ownerDocument) * inner.scale;
      }
      marks.push(...textMarks(node as Text, look, paint.letters, baseline));
    }
  });
}

function linkMark(rect: DOMRect, target: Target): Mark {
  return {
    top: rect.top,
    bottom: rect.bottom,
    paint(sheet) {
      sheet.links.push({ x: rect.left, y: rect.top - sheet.shift, width: rect.width, height: rect.height, target });
    },
  };
}

function pictureMark(image: HTMLImageElement, paint: Paint, marks: Mark[], style: CSSStyleDeclaration, { scale, alpha }: Around): void {
  const rect = image.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0 || image.naturalWidth === 0) {
    return;
  }
  let picture: Picture | null = null;
  paint.jobs.push(async () => {
    picture = await paint.pictures.show(image, paint.sourceOf(image), rect.width, rect.height);
  });
  // A picture in a box of other proportions keeps its own when it is asked to
  const own = image.naturalWidth / image.naturalHeight;
  const isKept = style.objectFit === "contain" || style.objectFit === "scale-down";
  const width = isKept ? Math.min(rect.width, rect.height * own) : rect.width;
  const height = isKept ? Math.min(rect.height, rect.width / own) : rect.height;
  const [across = 0.5, down = 0.5] = style.objectPosition.split(" ").map((part) => (part.endsWith("%") ? parseFloat(part) / 100 : 0));
  const x = rect.left + (rect.width - width) * across;
  const y = rect.top + (rect.height - height) * down;
  const round = roundOf(rect, style, scale);
  marks.push({
    top: rect.top,
    bottom: rect.bottom,
    paint(sheet) {
      if (picture === null) {
        return;
      }
      const shown = picture;
      sheet.apart(() => {
        if (round > 0) {
          sheet.path(boxPath(x, y, width, height, round));
          sheet.say("W n");
        }
        sheet.fillWith([0, 0, 0, alpha]);
        sheet.picture(shown, x, y, width, height);
      });
    },
  });
}

// ---- Drawings: diagrams, formulas and icons, as the shapes they are ----

/** What of a drawing is not seen where it stands */
const UNSEEN = new Set(["defs", "marker", "symbol", "style", "title", "desc", "metadata", "clipPath", "mask", "pattern", "linearGradient", "radialGradient", "filter", "script"]);

type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

const matrixOf = (said: DOMMatrixReadOnly): Matrix => [said.a, said.b, said.c, said.d, said.e, said.f];

/** The numbers of a list, as the points of a polygon are written */
const numbersOf = (written: string | null): number[] => (written ?? "").match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)?.map(Number) ?? [];

/** The shape of an element of a drawing, in its own places, or null for one that is no shape */
function shapeOf(element: SVGGraphicsElement, style: CSSStyleDeclaration): Step[] | null {
  switch (element.localName) {
    case "path":
      return readPath(element.getAttribute("d") ?? "");
    case "rect": {
      const { x, y, width, height } = element.getBBox();
      const round = (name: string): number => parseFloat(style.getPropertyValue(name)) || parseFloat(element.getAttribute(name) ?? "") || 0;
      const [rx, ry] = [round("rx"), round("ry")];
      return width > 0 && height > 0 ? boxPath(x, y, width, height, rx || ry, ry || rx) : [];
    }
    case "circle":
    case "ellipse": {
      const { x, y, width, height } = element.getBBox();
      return width > 0 && height > 0 ? boxPath(x, y, width, height, width / 2, height / 2) : [];
    }
    case "line": {
      const { x1, y1, x2, y2 } = element as SVGLineElement;
      return [["M", x1.baseVal.value, y1.baseVal.value], ["L", x2.baseVal.value, y2.baseVal.value]];
    }
    case "polyline":
    case "polygon": {
      const places = numbersOf(element.getAttribute("points"));
      const steps: Step[] = [];
      for (let at = 0; at + 1 < places.length; at += 2) {
        steps.push([at === 0 ? "M" : "L", places[at], places[at + 1]]);
      }
      return element.localName === "polygon" && steps.length > 0 ? [...steps, ["Z"]] : steps;
    }
    default:
      return null;
  }
}

/** The color something of a drawing is painted with, or null for none. Of one that runs from color to color, the first. */
function paintOf(said: string, part: string, element: Element, alpha: number): Color | null {
  if (said === "none" || said === "") {
    return null;
  }
  const named = /^url\(["']?#([^"')]+)["']?\)/.exec(said)?.[1];
  let plain = said;
  if (named !== undefined) {
    const stop = element.ownerDocument.getElementById(named)?.querySelector("stop") ?? null;
    plain = stop === null ? NONE : getComputedStyle(stop).stopColor;
  }
  const color = withAlpha(readColor(plain), alpha * (part === "" ? 1 : Number(part)));
  return isSeen(color) ? color : null;
}

function paintShape(sheet: Sheet, steps: readonly Step[], element: Element, style: CSSStyleDeclaration, alpha: number): void {
  const fill = paintOf(style.fill, style.fillOpacity, element, alpha);
  const width = parseFloat(style.strokeWidth);
  // A PDF draws a line without a width as thin as it can; a browser draws none
  const stroke = width > 0 ? paintOf(style.stroke, style.strokeOpacity, element, alpha) : null;
  if (fill !== null) {
    sheet.fillWith(fill);
    sheet.path(steps, true);
    sheet.say(style.fillRule === "evenodd" ? "f*" : "f");
  }
  if (stroke !== null) {
    sheet.strokeWith(stroke, width);
    const caps = ["butt", "round", "square"].indexOf(style.strokeLinecap);
    const joins = ["miter", "round", "bevel"].indexOf(style.strokeLinejoin);
    const lengths = style.strokeDasharray === "none" ? [] : numbersOf(style.strokeDasharray);
    const some = lengths.some((length) => length > 0) ? lengths : [];
    sheet.say(`${String(Math.max(0, caps))} J ${String(Math.max(0, joins))} j [${some.map(num).join(" ")}] ${num(parseFloat(style.strokeDashoffset) || 0)} d`);
    sheet.path(steps, true);
    sheet.say("S");
  }
}

/** The ends and the bends of a line, each with the way it goes there: where the signs at the ends of an arrow stand */
function placesOf(steps: readonly Step[]): { x: number; y: number; turned: number }[] {
  const ends: { x: number; y: number; into: number | null; out: number | null }[] = [];
  for (const step of steps) {
    if (step[0] === "Z") {
      continue;
    }
    const [x, y] = step.slice(-2) as [number, number];
    const before = ends[ends.length - 1] as (typeof ends)[number] | undefined;
    if (before === undefined || step[0] === "M") {
      ends.push({ x, y, into: null, out: null });
      continue;
    }
    // The way at an end of a curve is the one to the point that bends it, if that lies elsewhere
    const [ax, ay, bx, by] = step[0] === "C" ? [step[1], step[2], step[3], step[4]] : [x, y, before.x, before.y];
    const way = (fromX: number, fromY: number, toX: number, toY: number): number | null => (Math.hypot(toX - fromX, toY - fromY) < 1e-6 ? null : Math.atan2(toY - fromY, toX - fromX));
    before.out = way(before.x, before.y, ax, ay) ?? way(before.x, before.y, x, y);
    ends.push({ x, y, into: way(bx, by, x, y) ?? way(before.x, before.y, x, y), out: null });
  }
  return ends.map(({ x, y, into, out }) => ({ x, y, turned: into ?? out ?? 0 }));
}

/** The arrows and dots at the ends of a line, which a drawing keeps apart and names by an address */
function paintEnds(sheet: Sheet, steps: readonly Step[], element: Element, style: CSSStyleDeclaration, alpha: number): void {
  const places = placesOf(steps);
  const wanted: [string, typeof places][] = [
    ["marker-start", places.slice(0, 1)],
    ["marker-mid", places.slice(1, -1)],
    ["marker-end", places.length > 1 ? places.slice(-1) : []],
  ];
  for (const [name, at] of wanted) {
    const id = /#([^"')]+)/.exec(style.getPropertyValue(name))?.[1];
    const marker = id === undefined ? null : element.ownerDocument.getElementById(id);
    if (marker === null || marker.localName !== "marker") {
      continue;
    }
    const size = (of: string, otherwise: number): number => parseFloat(marker.getAttribute(of) ?? "") || otherwise;
    const [boxX, boxY, boxWidth, boxHeight] = [...numbersOf(marker.getAttribute("viewBox")), 0, 0, 0, 0];
    const [width, height] = [size("markerWidth", 3), size("markerHeight", 3)];
    const fit = boxWidth > 0 && boxHeight > 0 ? Math.min(width / boxWidth, height / boxHeight) : 1;
    const scale = fit * (marker.getAttribute("markerUnits") === "userSpaceOnUse" ? 1 : parseFloat(style.strokeWidth) || 1);
    for (const { x, y, turned } of at) {
      const way = marker.getAttribute("orient") ?? "0";
      const angle = way.startsWith("auto") ? turned + (way === "auto-start-reverse" && name === "marker-start" ? Math.PI : 0) : (parseFloat(way) * Math.PI) / 180;
      const [cos, sin] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
      const [refX, refY] = [size("refX", 0), size("refY", 0)];
      sheet.apart(() => {
        sheet.move(cos, sin, -sin, cos, x - cos * refX + sin * refY, y - sin * refX - cos * refY + sheet.shift);
        // Its own box is all of it that is seen
        sheet.path(boxPath(boxX, boxY, boxWidth || width, boxHeight || height), true);
        sheet.say("W n");
        for (const part of Array.from(marker.querySelectorAll<SVGGraphicsElement>("path, polygon, polyline, line, circle, ellipse, rect"))) {
          const own = getComputedStyle(part);
          const shape = markerShape(part) ?? shapeOf(part, own);
          if (shape !== null) {
            paintShape(sheet, shape, part, own, alpha);
          }
        }
      });
    }
  }
}

/** A circle of an arrow: a browser may say no box of what is not shown where it stands */
function markerShape(part: Element): Step[] | null {
  const value = (name: string): number => parseFloat(part.getAttribute(name) ?? "") || 0;
  if (part.localName === "circle" || part.localName === "ellipse") {
    const [rx, ry] = part.localName === "circle" ? [value("r"), value("r")] : [value("rx"), value("ry")];
    return boxPath(value("cx") - rx, value("cy") - ry, rx * 2, ry * 2, rx, ry);
  }
  return part.localName === "rect" ? boxPath(value("x"), value("y"), value("width"), value("height"), value("rx")) : null;
}

function paintDrawing(root: SVGSVGElement, paint: Paint, marks: Mark[], outer: number): void {
  const { top, bottom } = root.getBoundingClientRect();
  /** The shapes since the last text, which go into one mark */
  let steps: ((sheet: Sheet) => void)[] = [];
  const flush = (): void => {
    if (steps.length > 0) {
      const own = steps;
      marks.push({
        top,
        bottom,
        paint: (sheet) => {
          own.forEach((step) => step(sheet));
        },
      });
      steps = [];
    }
  };

  /** @param moved for what is shown at another place than its own, as by `use`: what takes it there */
  const walk = (element: Element, alphaAround: number, moved: DOMMatrix | null): void => {
    if (UNSEEN.has(element.localName)) {
      return;
    }
    const style = getComputedStyle(element);
    if (style.display === "none") {
      return;
    }
    const alpha = alphaAround * (style.opacity === "" ? 1 : Number(style.opacity));
    const isHidden = style.visibility !== "visible";
    if (element.localName === "foreignObject") {
      const matrix = (element as SVGForeignObjectElement).getScreenCTM();
      flush();
      const scale = matrix === null ? 1 : Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
      for (const child of Array.from(element.children)) {
        paintElement(child, paint, marks, { scale, alpha, lines: new Set(), target: null });
      }
      return;
    }
    if (element instanceof SVGTextElement) {
      if (!isHidden) {
        flush();
        paintDrawnText(element, paint, marks, alpha);
      }
      return;
    }
    const own = "getScreenCTM" in element ? (element as SVGGraphicsElement).getScreenCTM() : null;
    if (element.localName === "use") {
      const { x, y, href } = element as SVGUseElement;
      const shown = element.ownerDocument.getElementById(href.baseVal.slice(1));
      const place = (shown?.parentElement as SVGGraphicsElement | null | undefined)?.getScreenCTM?.();
      if (shown !== null && own !== null) {
        const here = new DOMMatrix(matrixOf(own)).translate(x.baseVal.value, y.baseVal.value);
        walk(shown, alpha, place === null || place === undefined ? here : here.multiply(new DOMMatrix(matrixOf(place)).inverse()));
      }
      return;
    }
    const shape = isHidden ? null : shapeOf(element as SVGGraphicsElement, style);
    if (shape !== null) {
      const matrix = moved === null ? own : own === null ? moved : moved.multiply(own);
      if (matrix !== null && shape.length > 0) {
        steps.push((sheet) => {
          sheet.apart(() => {
            sheet.move(...matrixOf(matrix));
            paintShape(sheet, shape, element, style, alpha);
            if (style.markerStart !== "none" || style.markerMid !== "none" || style.markerEnd !== "none") {
              paintEnds(sheet, shape, element, style, alpha);
            }
          });
        });
      }
      return;
    }
    const target = element.localName === "a" ? paint.targetOf(element) : null;
    if (target !== null) {
      marks.push(linkMark(element.getBoundingClientRect(), target));
    }
    for (const child of Array.from(element.children)) {
      walk(child, alpha, moved);
    }
  };
  walk(root, outer, null);
  flush();
}

/**
 * The text of a drawing, in the places of the drawing, which may be turned or
 * sized: the drawing says where each sign starts. What says where the words
 * of a page are is not asked, as Safari has other places for those of a
 * drawing.
 */
function paintDrawnText(element: SVGTextElement, paint: Paint, marks: Mark[], alpha: number): void {
  const matrix = element.getScreenCTM();
  if (matrix === null) {
    return;
  }
  const { top, bottom } = element.getBoundingClientRect();
  const all = element.getNumberOfChars();
  // The drawing counts no space that is not seen, as the one before the first word
  const isCounted = element.textContent.length === all;
  let at = 0;
  const walk = (node: Element): void => {
    const style = getComputedStyle(node);
    if (style.display === "none") {
      return;
    }
    const fill = paintOf(style.fill, style.fillOpacity, node, alpha);
    const look = lookOf(style, 1, 1, new Set(), fill === null ? NONE : `color(srgb ${fill.slice(0, 3).join(" ")} / ${String(fill[3])})`);
    node.childNodes.forEach((child) => {
      if (child instanceof Element) {
        walk(child);
        return;
      }
      const said = child.nodeType === Node.TEXT_NODE ? (child.nodeValue ?? "") : "";
      const text = isCounted ? said : said.replace(/\s+/g, " ").replace(at === 0 ? /^ / : /^$/, "");
      const lines: { y: number; turned: number; run: Run }[] = [];
      for (const sign of signsOf(text)) {
        const first = at + sign.at;
        const last = first + sign.text.length - 1;
        if (last >= all) {
          break;
        }
        const start = element.getStartPositionOfChar(first);
        const end = element.getEndPositionOfChar(last);
        const turned = element.getRotationOfChar(first);
        let line = lines[lines.length - 1] as (typeof lines)[number] | undefined;
        if (line === undefined || line.y !== start.y || turned !== 0) {
          line = { y: start.y, turned, run: { top, bottom, signs: [] } };
          lines.push(line);
        }
        line.run.signs.push({ text: sign.text, x: turned === 0 ? Math.min(start.x, end.x) : start.x, width: Math.hypot(end.x - start.x, end.y - start.y) });
      }
      at += text.length;
      if (fill === null) {
        return;
      }
      for (const { y, turned, run } of lines) {
        const { x } = run.signs[0];
        const mark = lineMark(turned === 0 ? run : { ...run, signs: [{ ...run.signs[0], x: 0 }] }, turned === 0 ? y : 0, look, paint.letters);
        marks.push({
          top,
          bottom,
          paint(sheet) {
            sheet.within(matrixOf(matrix), () => {
              if (turned === 0) {
                mark.paint(sheet);
                return;
              }
              const [cos, sin] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)];
              sheet.within([cos, sin, -sin, cos, x, y], () => mark.paint(sheet));
            });
          },
        });
      }
    });
  };
  walk(element);
}
