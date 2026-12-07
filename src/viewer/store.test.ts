import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NotePage } from "../site-format.ts";
import { createStore } from "./store.ts";

/** A document of the data that is on its way, until the test says what it holds */
interface Asked {
  path: string;
  give(data: unknown): void;
  fail(): void;
}

/** What the store reads with: each document is asked for here, and the test answers */
function reader(): { read: (path: string) => Promise<unknown>; asked: Asked[] } {
  const asked: Asked[] = [];
  const read = (path: string): Promise<unknown> =>
    new Promise((resolve, reject) => {
      asked.push({ path, give: resolve, fail: () => reject(new Error("Could not load " + path)) });
    });
  return { read, asked };
}

/** Lets everything that waits on what was answered go on */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const page = (html: string): NotePage => ({ html, props: [], h: [] });

describe("the notes", () => {
  it("asks for a note once while it is on its way", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 0);
    const one = store.note("a");
    const other = store.note("a");
    assert.deepEqual(
      asked.map((each) => each.path),
      ["data/n/a.html"],
    );
    asked[0]?.give(page("<p>a</p>"));
    assert.equal((await one)?.html, "<p>a</p>");
    assert.equal((await other)?.html, "<p>a</p>");
    assert.equal((await store.note("a"))?.html, "<p>a</p>");
    assert.equal(asked.length, 1);
  });

  it("keeps the notes used last, and asks again for one that gave way", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 0);
    const load = async (id: string): Promise<void> => {
      const loading = store.note(id);
      asked[asked.length - 1]?.give(page(id));
      await loading;
    };
    for (let at = 0; at < 60; at++) {
      await load(String(at));
    }
    // Used again: the last to give way
    await store.note("0");
    await load("60");
    assert.equal(asked.length, 61);
    await store.note("0");
    assert.equal(asked.length, 61);
    void store.note("1");
    assert.equal(asked.length, 62);
    assert.equal(asked[61]?.path, "data/n/1.html");
  });

  it("gives null for a note that could not be loaded or is not one, and asks for it again the next time", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 0);
    const failed = store.note("a");
    asked[0]?.fail();
    assert.equal(await failed, null);
    const wrong = store.note("a");
    asked[1]?.give({ html: 1 });
    assert.equal(await wrong, null);
    const right = store.note("a");
    asked[2]?.give(page("a"));
    assert.equal((await right)?.html, "a");
  });
});

describe("the parts of the text to search in", () => {
  it("are asked for a few at a time, in their order, and each is told of as it arrives", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 8);
    let told = 0;
    store.loadParts(() => told++);
    assert.deepEqual(
      asked.map((each) => each.path),
      ["data/s/0.html", "data/s/1.html", "data/s/2.html", "data/s/3.html", "data/s/4.html", "data/s/5.html"],
    );
    assert.equal(store.part(2), undefined);
    asked[2]?.give([
      ["a", "one\ntwo", 2],
      ["not", "a note"],
    ]);
    await settled();
    assert.deepEqual(store.part(2), [{ id: "a", text: "one\ntwo", lines: 2 }]);
    assert.equal(told, 1);
    assert.equal(asked[6]?.path, "data/s/6.html");
    assert.equal(asked.length, 7);
  });

  it("are asked for once while they are on their way, and tell every search that waits for them", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 2);
    const told: string[] = [];
    store.loadParts(() => told.push("first"));
    store.loadParts(() => told.push("second"));
    assert.equal(asked.length, 2);
    asked[0]?.give([]);
    await settled();
    assert.deepEqual(told, ["first", "second"]);
    assert.deepEqual(store.part(0), []);
  });

  it("go on without a part that could not be loaded, and ask for it again the next time", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 3);
    let told = 0;
    store.loadParts(() => told++);
    asked[0]?.give([]);
    asked[1]?.fail();
    asked[2]?.give("not a part");
    await settled();
    assert.equal(told, 3);
    assert.deepEqual(store.part(0), []);
    assert.equal(store.part(1), null);
    assert.equal(store.part(2), null);
    store.loadParts(() => told++);
    assert.deepEqual(
      asked.slice(3).map((each) => each.path),
      ["data/s/1.html", "data/s/2.html"],
    );
    // On its way again
    assert.equal(store.part(1), undefined);
  });

  it("ask for nothing, and tell nothing, when every part is there", async () => {
    const { read, asked } = reader();
    const store = createStore(read, 1);
    store.loadParts(() => undefined);
    asked[0]?.give([]);
    await settled();
    let told = 0;
    store.loadParts(() => told++);
    await settled();
    assert.equal(asked.length, 1);
    assert.equal(told, 0);
  });
});
