import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cutPages, NEVER, type Piece } from "./pages.ts";

/** Pieces that follow each other, each as `[height, cost]` */
function pieces(...sizes: [number, number?][]): Piece[] {
  let top = 0;
  return sizes.map(([height, cost = 0]) => {
    const piece = { top, bottom: top + height, cost };
    top += height;
    return piece;
  });
}

const cuts = (pages: { top: number; bottom: number }[]): [number, number][] => pages.map(({ top, bottom }) => [top, bottom]);

describe("cutPages", () => {
  it("gives a page for nothing, and one for what has room on one", () => {
    assert.deepEqual(cuts(cutPages([], [], [], 100)), [[0, 0]]);
    assert.deepEqual(cuts(cutPages(pieces([40], [60]), [], [], 100)), [[0, 100]]);
  });

  it("fills the pages, and cuts between pieces only", () => {
    assert.deepEqual(cuts(cutPages(pieces([40], [40], [40], [40], [40]), [], [], 100)), [[0, 80], [80, 160], [160, 200]]);
  });

  it("keeps a heading with what follows it", () => {
    assert.deepEqual(cuts(cutPages(pieces([70], [20], [40, NEVER], [40]), [], [], 100)), [[0, 70], [70, 170]]);
  });

  it("moves a section that has room on one page to the next page as a whole", () => {
    const some = pieces([60], [10], [20, NEVER], [20], [20]);
    assert.deepEqual(cuts(cutPages(some, [], [], 100)), [[0, 90], [90, 130]], "without the section");
    assert.deepEqual(cuts(cutPages(some, [{ from: 1, to: 5 }], [], 100)), [[0, 60], [60, 130]]);
  });

  it("cuts a section rather than leave most of a page empty", () => {
    const some = pieces([15], [10], [20, NEVER], [20], [20], [20]);
    assert.deepEqual(cuts(cutPages(some, [{ from: 1, to: 6 }], [], 100))[0], [0, 85]);
  });

  it("cuts a section that is longer than a page where a page is full", () => {
    const some = pieces([10], [30, NEVER], [30], [30], [30], [30]);
    assert.deepEqual(cuts(cutPages(some, [{ from: 0, to: 6 }], [], 100)), [[0, 100], [100, 160]]);
  });

  it("says the head of a table again on the pages it goes on, and keeps room for it", () => {
    const rows = pieces([10], [30, NEVER], [30], [30], [30], [30]);
    const head = { from: 1, to: 6, top: 0, bottom: 10 };
    const pages = cutPages(rows, [], [head], 100);
    assert.deepEqual(cuts(pages), [[0, 100], [100, 160]]);
    assert.equal(pages[0]?.repeat, null);
    assert.equal(pages[1]?.repeat, head);
  });

  it("cuts what is taller than a page where the page ends, and nothing else with it", () => {
    assert.deepEqual(cuts(cutPages(pieces([20], [250], [20]), [], [], 100)), [[0, 20], [20, 120], [120, 220], [220, 270], [270, 290]]);
  });

  it("leaves out nothing and shows nothing twice, whatever the pieces are", () => {
    let seed = 7;
    const next = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let round = 0; round < 200; round++) {
      const some = pieces(...Array.from({ length: 1 + Math.floor(next() * 40) }, (): [number, number] => [1 + next() * 60, next() < 0.2 ? NEVER : next() * 100]));
      const from = Math.floor(next() * some.length);
      const pages = cutPages(some, [{ from, to: from + 1 + Math.floor(next() * (some.length - from)) }], [], 100);
      assert.equal(pages[0]?.top, 0);
      assert.equal(pages.at(-1)?.bottom, some.at(-1)?.bottom);
      pages.forEach((page, at) => {
        assert.ok(page.bottom - page.top <= 100.001, "a page holds no more than it has room for");
        if (at > 0) {
          assert.equal(page.top, pages[at - 1]?.bottom);
        }
      });
    }
  });
});
