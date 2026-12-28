/**
 * The shape of a `path` of a drawing, in the four steps a PDF knows: go to a
 * place, a line, a curve with two points that bend it, and back to the start.
 * Nothing here touches the page, so it is tested with plain Node.js.
 */
export type Step = ["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];

/** A part of an ellipse as curves, as the notes on SVG work it out (SVG 2, B.2.4) */
function arc(x1: number, y1: number, rxGiven: number, ryGiven: number, turned: number, isLarge: boolean, isSweep: boolean, x2: number, y2: number): Step[] {
  let rx = Math.abs(rxGiven);
  let ry = Math.abs(ryGiven);
  if (rx === 0 || ry === 0) {
    return [["L", x2, y2]];
  }
  if (x1 === x2 && y1 === y2) {
    return [];
  }
  const cos = Math.cos((turned * Math.PI) / 180);
  const sin = Math.sin((turned * Math.PI) / 180);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const px = cos * dx + sin * dy;
  const py = cos * dy - sin * dx;
  const over = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (over > 1) {
    rx *= Math.sqrt(over);
    ry *= Math.sqrt(over);
  }
  const under = rx * rx * py * py + ry * ry * px * px;
  const root = (isLarge === isSweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - under) / under));
  const cxp = (root * rx * py) / ry;
  const cyp = (-root * ry * px) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const start = Math.atan2((py - cyp) / ry, (px - cxp) / rx);
  let sweep = Math.atan2((-py - cyp) / ry, (-px - cxp) / rx) - start;
  if (isSweep && sweep < 0) {
    sweep += 2 * Math.PI;
  } else if (!isSweep && sweep > 0) {
    sweep -= 2 * Math.PI;
  }
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const part = sweep / count;
  const reach = (4 / 3) * Math.tan(part / 4);
  const at = (x: number, y: number): [number, number] => [cx + cos * rx * x - sin * ry * y, cy + sin * rx * x + cos * ry * y];
  return Array.from({ length: count }, (_, index): Step => {
    const a = start + part * index;
    const b = a + part;
    return [
      "C",
      ...at(Math.cos(a) - reach * Math.sin(a), Math.sin(a) + reach * Math.cos(a)),
      ...at(Math.cos(b) + reach * Math.sin(b), Math.sin(b) - reach * Math.cos(b)),
      ...at(Math.cos(b), Math.sin(b)),
    ];
  });
}

/** Reads the `d` of a path. What cannot be read ends it, as in a browser. */
export function readPath(written: string): Step[] {
  const steps: Step[] = [];
  let at = 0;
  const skip = (): void => {
    while (/[\s,]/.test(written.charAt(at)) && at < written.length) {
      at++;
    }
  };
  const number = (): number => {
    skip();
    const found = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(written.slice(at, at + 40))?.[0];
    if (found === undefined) {
      return NaN;
    }
    at += found.length;
    return Number(found);
  };
  /** The two switches of an arc may be written with nothing between them */
  const flag = (): number => {
    skip();
    const sign = written.charAt(at);
    if (sign !== "0" && sign !== "1") {
      return NaN;
    }
    at++;
    return Number(sign);
  };
  const counts: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  /** The last point that bends a curve, which a curve written short goes on from */
  let bendX = 0;
  let bendY = 0;
  let before = "";
  let letter = "";
  for (;;) {
    skip();
    if (at >= written.length) {
      break;
    }
    const sign = written.charAt(at);
    if (counts[sign.toLowerCase()] !== undefined && /[a-z]/i.test(sign)) {
      letter = sign;
      at++;
    } else if (letter === "" || letter.toLowerCase() === "z") {
      break;
    }
    const kind = letter.toLowerCase();
    const values = Array.from({ length: counts[kind] }, (_, index) => (kind === "a" && (index === 3 || index === 4) ? flag() : number()));
    if (values.some(Number.isNaN)) {
      break;
    }
    const [dx, dy] = letter === kind ? [x, y] : [0, 0];
    const quadratic = (bx: number, by: number, toX: number, toY: number): void => {
      steps.push(["C", x + (2 / 3) * (bx - x), y + (2 / 3) * (by - y), toX + (2 / 3) * (bx - toX), toY + (2 / 3) * (by - toY), toX, toY]);
      [bendX, bendY, x, y] = [bx, by, toX, toY];
    };
    const mirrored = (kinds: string): [number, number] => (kinds.includes(before) && before !== "" ? [2 * x - bendX, 2 * y - bendY] : [x, y]);
    switch (kind) {
      case "m":
        x = values[0] + dx;
        y = values[1] + dy;
        [startX, startY] = [x, y];
        steps.push(["M", x, y]);
        // More places after the first are lines
        letter = letter === "m" ? "l" : "L";
        break;
      case "l":
      case "h":
      case "v":
        x = kind === "v" ? x : values[0] + dx;
        y = kind === "h" ? y : (kind === "v" ? values[0] : values[1]) + dy;
        steps.push(["L", x, y]);
        break;
      case "c":
      case "s": {
        const [ax, ay] = kind === "c" ? [values[0] + dx, values[1] + dy] : mirrored("cs");
        const rest = kind === "c" ? values.slice(2) : values;
        const [bx, by, toX, toY] = [rest[0] + dx, rest[1] + dy, rest[2] + dx, rest[3] + dy];
        steps.push(["C", ax, ay, bx, by, toX, toY]);
        [bendX, bendY, x, y] = [bx, by, toX, toY];
        break;
      }
      case "q":
        quadratic(values[0] + dx, values[1] + dy, values[2] + dx, values[3] + dy);
        break;
      case "t":
        quadratic(...mirrored("qt"), values[0] + dx, values[1] + dy);
        break;
      case "a":
        steps.push(...arc(x, y, values[0], values[1], values[2], values[3] === 1, values[4] === 1, values[5] + dx, values[6] + dy));
        x = values[5] + dx;
        y = values[6] + dy;
        break;
      default:
        steps.push(["Z"]);
        [x, y] = [startX, startY];
    }
    before = kind;
  }
  return steps;
}

/** How far the points of a quarter of a circle that bend it are from its ends */
const ROUND = 0.5523;

/** A box, with its corners as round as asked for */
export function boxPath(x: number, y: number, width: number, height: number, round = 0, roundY = round): Step[] {
  const rx = Math.min(round, width / 2);
  const ry = Math.min(roundY, height / 2);
  const [right, bottom] = [x + width, y + height];
  if (rx <= 0 || ry <= 0) {
    return [["M", x, y], ["L", right, y], ["L", right, bottom], ["L", x, bottom], ["Z"]];
  }
  const [bx, by] = [rx * (1 - ROUND), ry * (1 - ROUND)];
  return [
    ["M", x + rx, y],
    ["L", right - rx, y],
    ["C", right - bx, y, right, y + by, right, y + ry],
    ["L", right, bottom - ry],
    ["C", right, bottom - by, right - bx, bottom, right - rx, bottom],
    ["L", x + rx, bottom],
    ["C", x + bx, bottom, x, bottom - by, x, bottom - ry],
    ["L", x, y + ry],
    ["C", x, y + by, x + bx, y, x + rx, y],
    ["Z"],
  ];
}
