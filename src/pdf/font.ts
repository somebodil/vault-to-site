import { type FontFile, type Outline, Reader } from "./woff2.ts";

/**
 * A font whose weight can be any between two, as the fonts of a site are. A
 * PDF knows no such font: each weight that a note uses is worked out here,
 * glyph by glyph, and goes into the PDF as a font of its own.
 */
export interface VariableFont {
  /** How many units an em has */
  unitsPerEm: number;
  ascent: number;
  descent: number;
  /** The glyph of a character, or 0 for one the font does not have */
  glyphOf(code: number): number;
  /** The outline of a glyph at a weight, made of points only, and its width */
  glyphAt(glyph: number, weight: number): Glyph;
  /** A weight as the font has it: the nearest one */
  weightWithin(weight: number): number;
}

export interface Glyph {
  xs: number[];
  ys: number[];
  on: boolean[];
  ends: number[];
  advance: number;
}

/** Which glyph each character has: the table `cmap`, of which a font for the web has the forms 4 and 12 */
function readCharacters(table: Uint8Array): (code: number) => number {
  const at = new Reader(table, 2);
  const count = at.u16();
  let best = -1;
  let bestForm = 0;
  for (let entry = 0; entry < count; entry++) {
    at.at += 4;
    const offset = at.u32();
    const form = new Reader(table, offset).u16();
    if ((form === 4 || form === 12) && form > bestForm) {
      best = offset;
      bestForm = form;
    }
  }
  const glyphs = new Map<number, number>();
  if (bestForm === 12) {
    const groups = new Reader(table, best + 12);
    for (let left = groups.u32(); left > 0; left--) {
      const from = groups.u32();
      const to = groups.u32();
      const first = groups.u32();
      for (let code = from; code <= to; code++) {
        glyphs.set(code, first + code - from);
      }
    }
  } else if (bestForm === 4) {
    const segments = new Reader(table, best + 6).u16() / 2;
    const ends = best + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const offsets = deltas + segments * 2;
    const word = (place: number): number => new Reader(table, place).u16();
    for (let segment = 0; segment < segments; segment++) {
      const from = word(starts + segment * 2);
      const to = word(ends + segment * 2);
      const delta = word(deltas + segment * 2);
      const offset = word(offsets + segment * 2);
      for (let code = from; code <= to && code !== 0xffff; code++) {
        const found = offset === 0 ? code : word(offsets + segment * 2 + offset + (code - from) * 2);
        if (found !== 0) {
          glyphs.set(code, (found + delta) & 0xffff);
        }
      }
    }
  }
  return (code) => glyphs.get(code) ?? 0;
}

/** The weights of a font: the least, the one it is drawn in, and the most, and how the font bends the way between them (`avar`) */
function readWeights(fvar: Uint8Array | undefined, avar: Uint8Array | undefined): { least: number; own: number; most: number; bend: (at: number) => number } {
  if (fvar === undefined) {
    return { least: 400, own: 400, most: 400, bend: (at) => at };
  }
  const at = new Reader(fvar, 4);
  const axis = at.u16();
  at.at = axis + 4;
  const fixed = (): number => (at.u32() | 0) / 65536;
  const least = fixed();
  const own = fixed();
  const most = fixed();
  const map: [number, number][] = [];
  if (avar !== undefined) {
    const pairs = new Reader(avar, 8);
    for (let left = pairs.u16(); left > 0; left--) {
      map.push([pairs.i16() / 16384, pairs.i16() / 16384]);
    }
  }
  const bend = (value: number): number => {
    const after = map.findIndex(([from]) => from >= value);
    const above = map[after];
    const below = map[after - 1];
    if (above === undefined || below === undefined) {
      return above?.[1] ?? value;
    }
    return below[1] + ((above[1] - below[1]) * (value - below[0])) / (above[0] - below[0]);
  };
  return { least, own, most, bend };
}

/** The numbers of the points a change is given for, or null for all of them */
function readPoints(at: Reader): number[] | null {
  const first = at.u8();
  const count = (first & 0x80) !== 0 ? ((first & 0x7f) << 8) | at.u8() : first;
  if (count === 0) {
    return null;
  }
  const points: number[] = [];
  let point = 0;
  while (points.length < count) {
    const run = at.u8();
    const isWords = (run & 0x80) !== 0;
    for (let left = (run & 0x7f) + 1; left > 0; left--) {
      point += isWords ? at.u16() : at.u8();
      points.push(point);
    }
  }
  return points;
}

function readDeltas(at: Reader, count: number): number[] {
  const deltas: number[] = [];
  while (deltas.length < count) {
    const run = at.u8();
    const isZero = (run & 0x80) !== 0;
    const isWords = (run & 0x40) !== 0;
    for (let left = (run & 0x3f) + 1; left > 0; left--) {
      deltas.push(isZero ? 0 : isWords ? at.i16() : at.i8());
    }
  }
  return deltas;
}

/**
 * How far each point of an outline moves, when only some of them are given:
 * a point between two that are given on its contour moves as they do, in
 * proportion to where it lies between them.
 */
function spread(given: (number | null)[], own: readonly number[], ends: readonly number[]): number[] {
  const moved = given.map((delta) => delta ?? 0);
  let start = 0;
  for (const end of ends) {
    const known: number[] = [];
    for (let point = start; point <= end; point++) {
      if (given[point] !== null) {
        known.push(point);
      }
    }
    if (known.length > 0) {
      known.forEach((from, index) => {
        const to = known[(index + 1) % known.length] ?? from;
        const [a, b] = [own[from] ?? 0, own[to] ?? 0];
        const [da, db] = [moved[from] ?? 0, moved[to] ?? 0];
        const [low, high, dLow, dHigh] = a <= b ? [a, b, da, db] : [b, a, db, da];
        for (let point = from === end ? start : from + 1; point !== to; point = point === end ? start : point + 1) {
          const at = own[point] ?? 0;
          if (low === high) {
            moved[point] = da === db ? da : 0;
          } else {
            moved[point] = at <= low ? dLow : at >= high ? dHigh : dLow + ((dHigh - dLow) * (at - low)) / (high - low);
          }
          if (from === to && point === from) {
            break;
          }
        }
      });
    }
    start = end + 1;
  }
  return moved;
}

/** How the outlines change with the weight: the table `gvar`, for a font with that one axis */
function readChanges(table: Uint8Array | undefined): (glyph: number, at: number, outline: { xs: readonly number[]; ys: readonly number[]; ends: readonly number[] }) => { dx: number[]; dy: number[] } {
  const none = (count: number): { dx: number[]; dy: number[] } => ({ dx: new Array<number>(count).fill(0), dy: new Array<number>(count).fill(0) });
  if (table === undefined) {
    return (_glyph, _at, outline) => none(outline.xs.length);
  }
  const head = new Reader(table, 4);
  const axes = head.u16();
  const sharedCount = head.u16();
  const sharedAt = head.u32();
  const glyphCount = head.u16();
  const isLong = (head.u16() & 1) !== 0;
  const dataAt = head.u32();
  if (axes !== 1) {
    throw new Error("The font has another axis than its weight.");
  }
  const shared = Array.from({ length: sharedCount }, (_, tuple) => new Reader(table, sharedAt + tuple * 2).i16() / 16384);
  const placeOf = (glyph: number): number => (isLong ? new Reader(table, 20 + glyph * 4).u32() : new Reader(table, 20 + glyph * 2).u16() * 2);
  return (glyph, where, outline) => {
    const count = outline.xs.length;
    const sum = none(count);
    if (where === 0 || glyph >= glyphCount || placeOf(glyph) === placeOf(glyph + 1)) {
      return sum;
    }
    const start = dataAt + placeOf(glyph);
    const headers = new Reader(table, start);
    const tuples = headers.u16();
    const data = new Reader(table, start + headers.u16());
    const sharedPoints = (tuples & 0x8000) !== 0 ? readPoints(data) : null;
    let from = data.at;
    for (let left = tuples & 0x0fff; left > 0; left--) {
      const size = headers.u16();
      const index = headers.u16();
      const peak = (index & 0x8000) !== 0 ? headers.i16() / 16384 : (shared[index & 0x0fff] ?? 0);
      let [low, high] = [Math.min(0, peak), Math.max(0, peak)];
      if ((index & 0x4000) !== 0) {
        low = headers.i16() / 16384;
        high = headers.i16() / 16384;
      }
      const own = new Reader(table, from);
      from += size;
      const part = where === peak || peak === 0 ? 1 : where <= low || where >= high ? 0 : where < peak ? (where - low) / (peak - low) : (high - where) / (high - peak);
      if (part === 0) {
        continue;
      }
      const points = (index & 0x2000) !== 0 ? readPoints(own) : sharedPoints;
      const given = points?.length ?? count;
      const all = [readDeltas(own, given), readDeltas(own, given)] as const;
      const full = all.map((deltas, axis) => {
        if (points === null) {
          return deltas;
        }
        const placed = new Array<number | null>(count).fill(null);
        points.forEach((point, at) => {
          placed[point] = deltas[at] ?? 0;
        });
        return spread(placed, axis === 0 ? outline.xs : outline.ys, outline.ends);
      });
      for (let point = 0; point < count; point++) {
        sum.dx[point] = (sum.dx[point] ?? 0) + part * (full[0]?.[point] ?? 0);
        sum.dy[point] = (sum.dy[point] ?? 0) + part * (full[1]?.[point] ?? 0);
      }
    }
    return sum;
  };
}

export function variableFont(file: FontFile): VariableFont {
  const table = (tag: string): Uint8Array => {
    const found = file.tables.get(tag);
    if (found === undefined) {
      throw new Error(`The font has no table ${tag}.`);
    }
    return found;
  };
  const glyphOf = readCharacters(table("cmap"));
  const weights = readWeights(file.tables.get("fvar"), file.tables.get("avar"));
  const change = readChanges(file.tables.get("gvar"));
  const weightWithin = (weight: number): number => Math.min(Math.max(weight, weights.least), weights.most);
  const hhea = new Reader(table("hhea"), 4);

  const glyphAt = (glyph: number, weight: number, deep = 0): Glyph => {
    const wanted = weightWithin(weight);
    const at = weights.bend(wanted === weights.own ? 0 : wanted > weights.own ? (wanted - weights.own) / (weights.most - weights.own) : (wanted - weights.own) / (weights.own - weights.least));
    const outline: Outline = file.outline(glyph);
    const width = file.advance(glyph);
    const { components } = outline;
    // After the points come four that stand for the room of the glyph: its left edge, its right edge, and two of a column
    const xs = [...(components === null ? outline.xs : components.map((part) => part.x)), 0, width, 0, 0];
    const ys = [...(components === null ? outline.ys : components.map((part) => part.y)), 0, 0, 0, 0];
    const last = xs.length - 4;
    // Each of the four moves by itself, and so does each part of a glyph that is made of others
    const ends = [...(components === null ? outline.ends : components.map((_, index) => index)), last, last + 1, last + 2, last + 3];
    const { dx, dy } = change(glyph, at, { xs, ys, ends });
    const x = (point: number): number => (xs[point] ?? 0) + (dx[point] ?? 0);
    const y = (point: number): number => (ys[point] ?? 0) + (dy[point] ?? 0);
    const left = x(last);
    const made: Glyph = { xs: [], ys: [], on: [], ends: [], advance: x(last + 1) - left };
    if (components === null) {
      for (let point = 0; point < last; point++) {
        made.xs.push(x(point) - left);
        made.ys.push(y(point));
      }
      made.on = outline.on;
      made.ends = outline.ends;
      return made;
    }
    // Made of points only: a font of a few glyphs need not carry the parts beside them. No font goes deeper than a few levels.
    components.forEach((part, index) => {
      if (deep > 5) {
        return;
      }
      const inner = glyphAt(part.glyph, weight, deep + 1);
      const [a, b, c, d] = part.scale;
      const before = made.xs.length;
      inner.xs.forEach((px, point) => {
        const py = inner.ys[point] ?? 0;
        made.xs.push(a * px + c * py + x(index) - left);
        made.ys.push(b * px + d * py + y(index));
      });
      made.on.push(...inner.on);
      made.ends.push(...inner.ends.map((end) => end + before));
    });
    return made;
  };

  return {
    unitsPerEm: new Reader(table("head"), 18).u16(),
    ascent: hhea.i16(),
    descent: hhea.i16(),
    glyphOf,
    glyphAt: (glyph, weight) => glyphAt(glyph, weight),
    weightWithin,
  };
}
