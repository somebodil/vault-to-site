import type { Color } from "./color.ts";
import { type Face, num } from "./file.ts";
import type { Step } from "./path.ts";

/** A picture as the PDF has it: the number of the thing it is, and its name on a page */
export interface Picture {
  name: string;
  number: number;
}

/** Where a link of a page leads: out of the PDF, or to a place of the note, by how far down it is */
export type Target = { address: string } | { y: number };

/**
 * What is painted on one page. The places are those of the note, in the
 * pixels of the browser, from its top left corner down; `shift` is how far
 * the note is moved up for this page.
 */
export class Sheet {
  readonly faces = new Set<Face>();
  readonly pictures = new Set<Picture>();
  readonly alphas = new Set<number>();
  readonly links: { x: number; y: number; width: number; height: number; target: Target }[] = [];
  /** The part of the note that is painted now: a box that goes on after it is cut there */
  top = 0;
  bottom = 0;
  shift = 0;
  private readonly out: string[] = [];

  get content(): string {
    return this.out.join("\n");
  }

  /** Paints with what is said of the pen put back afterwards */
  apart(paint: () => void): void {
    this.out.push("q");
    paint();
    this.out.push("Q");
  }

  /** Moves, turns or sizes what is painted next: a b c d e f, as in a drawing. `e` and `f` are places of the note. */
  move(a: number, b: number, c: number, d: number, e: number, f: number): void {
    // Six places: a drawing may be sized down a thousand times
    const fine = [a, b, c, d].map((value) => value.toFixed(6).replace(/\.?0+$/, "")).join(" ");
    this.out.push(`${fine} ${num(e)} ${num(f - this.shift)} cm`);
  }

  /** Paints in the places of a drawing, which `matrix` takes to those of the note */
  within(matrix: readonly [a: number, b: number, c: number, d: number, e: number, f: number], paint: () => void): void {
    this.apart(() => {
      this.move(...matrix);
      const { shift } = this;
      this.shift = 0;
      paint();
      this.shift = shift;
    });
  }

  fillWith([red, green, blue, alpha]: Color): void {
    this.out.push(`${num(red)} ${num(green)} ${num(blue)} rg`);
    this.cover(alpha);
  }

  strokeWith([red, green, blue, alpha]: Color, width: number): void {
    this.out.push(`${num(red)} ${num(green)} ${num(blue)} RG ${num(width)} w`);
    this.cover(alpha);
  }

  say(operators: string): void {
    this.out.push(operators);
  }

  /** @param isOwn true for steps in the places of a drawing that was moved (`move`), which are not places of the note */
  path(steps: readonly Step[], isOwn = false): void {
    const down = isOwn ? 0 : this.shift;
    const row: string[] = [];
    for (const step of steps) {
      if (step[0] === "Z") {
        row.push("h");
        continue;
      }
      const [kind, ...places] = step;
      row.push(...places.map((value, at) => num(at % 2 === 0 ? value : value - down)), kind === "M" ? "m" : kind === "L" ? "l" : "c");
    }
    this.out.push(row.join(" "));
  }

  picture(picture: Picture, x: number, y: number, width: number, height: number): void {
    this.pictures.add(picture);
    this.apart(() => {
      this.move(width, 0, 0, -height, x, y + height);
      this.out.push(`/${picture.name} Do`);
    });
  }

  private cover(alpha: number): void {
    const part = Math.round(alpha * 1000);
    this.alphas.add(part);
    this.out.push(`/A${String(part)} gs`);
  }
}

/** A thing that is painted: a line of words, a box, a picture, a drawing. The place it takes says on which pages it is. */
export interface Mark {
  top: number;
  bottom: number;
  paint(sheet: Sheet): void;
}
