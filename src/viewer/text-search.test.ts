import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Haystack } from "./find.ts";
import { Matcher, type TextQuery } from "./matcher.ts";
import { excerpt, isNarrower, SearchRunner, TextSearch, toSnippet, type Part, type Results } from "./text-search.ts";

const hay = (id: string, text: string, lines = Infinity): Haystack => ({ id, text, lines });
const plain = (text: string, matchCase = false): Matcher => new Matcher({ text, regex: false, matchCase });
const regex = (text: string): Matcher => new Matcher({ text, regex: true, matchCase: false });

/** A search of all of these parts, with nothing left out */
function searchOf(matcher: Matcher, parts: Part[], limit = 100, isLeftOut = (_hay: Haystack): boolean => false): TextSearch {
  return new TextSearch(matcher, (part) => parts[part], parts.length, isLeftOut, limit);
}

/** The lines a search found, as `<note>:<line>` */
const places = (search: TextSearch): string[] => search.matches.map((match) => `${match.hay.id}:${String(match.line)}`);

describe("TextSearch", () => {
  const parts: Part[] = [
    [hay("a", "Kafka streams\nnothing\nKAFKA and kafka"), hay("b", "no match here")],
    [hay("c", "first\nkafka at the end")],
  ];

  it("lists each matching line once, in the order of the parts, the notes and the lines", () => {
    const search = searchOf(plain("kafka"), parts);
    search.run();
    assert.equal(search.done, true);
    assert.deepEqual(places(search), ["a:0", "a:2", "c:1"]);
    assert.equal(search.total, 3);
    assert.deepEqual(
      search.found.map((found) => found.id),
      ["a", "c"],
    );
  });

  it("lists no more lines than the limit, and counts them all", () => {
    const search = searchOf(plain("kafka"), parts, 2);
    search.run();
    assert.deepEqual(places(search), ["a:0", "a:2"]);
    assert.equal(search.total, 3);
    assert.deepEqual(
      search.found.map((found) => found.id),
      ["a", "c"],
    );
  });

  it("finds the same in parts as in one go", () => {
    for (const matcher of [plain("kafka"), regex("k\\w+a")]) {
      const whole = searchOf(matcher, parts);
      whole.run();
      const inParts = searchOf(matcher, parts);
      let runs = 0;
      while (!inParts.done) {
        inParts.run(() => true);
        runs++;
      }
      assert.ok(runs >= 3);
      assert.deepEqual(places(inParts), places(whole));
      assert.equal(inParts.total, whole.total);
    }
  });

  it("finds nothing for a query without a character, and is done at once", () => {
    const search = searchOf(plain("  "), parts);
    assert.equal(search.done, true);
    search.run();
    assert.deepEqual(search.matches, []);
  });

  it("waits for a part that is on its way, and goes on with it once it is there", () => {
    const waiting: Part[] = [parts[0], undefined];
    const search = searchOf(plain("kafka"), waiting);
    search.run();
    assert.equal(search.isWaiting, true);
    assert.equal(search.done, false);
    assert.deepEqual(places(search), ["a:0", "a:2"]);
    waiting[1] = parts[1];
    search.run();
    assert.equal(search.isWaiting, false);
    assert.equal(search.done, true);
    assert.deepEqual(places(search), ["a:0", "a:2", "c:1"]);
  });

  it("goes on without a part that could not be loaded, and says that it did", () => {
    const search = searchOf(plain("kafka"), [null, parts[1]]);
    search.run();
    assert.equal(search.done, true);
    assert.equal(search.isPartial, true);
    assert.deepEqual(places(search), ["c:1"]);
  });

  it("does not look at the notes that are left out", () => {
    const search = searchOf(plain("kafka"), parts, 100, (note) => note.id === "a");
    search.run();
    assert.deepEqual(places(search), ["c:1"]);
  });

  it("finds no line without words: a picture, a formula or a diagram", () => {
    const search = searchOf(regex("^"), [[hay("p", "text\n\nmore\n")]]);
    search.run();
    assert.deepEqual(places(search), ["p:0", "p:2"]);
    const counted = searchOf(regex("^$|x"), [[hay("p", "x\n\nx\n\nx")]], 1);
    counted.run();
    assert.equal(counted.total, 3);
  });

  it("tries a regular expression on each line by itself", () => {
    const search = searchOf(regex("^b.*c$"), [[hay("r", "a\nb\nc\nbxc")]]);
    search.run();
    assert.deepEqual(places(search), ["r:3"]);
  });

  it("finds Korean text, whatever the case of the letters around it", () => {
    const search = searchOf(plain("데이터"), [[hay("k", "Data는 데이터\n없음\nDATA 데이터베이스")]]);
    search.run();
    assert.deepEqual(places(search), ["k:0", "k:2"]);
  });
});

describe("isNarrower", () => {
  const query = (text: string, regex = false, matchCase = false): TextQuery => ({ text, regex, matchCase });

  it("narrows a plain query typed on, with the same switch for the case", () => {
    assert.equal(isNarrower(query("kafka"), query("kaf")), true);
    assert.equal(isNarrower(query("kafka", false, true), query("kaf")), false);
    assert.equal(isNarrower(query("kaf"), query("kafka")), false);
    assert.equal(isNarrower(query("kafka"), query(" ")), false);
  });

  it("never narrows a regular expression", () => {
    assert.equal(isNarrower(query("ka.kas", true), query("ka.ka", true)), false);
  });
});

describe("SearchRunner", () => {
  /** Runs a search to its end: the runner goes on by itself, between other tasks */
  async function settle(runner: SearchRunner, query: TextQuery): Promise<Results> {
    for (let turn = 0; turn < 1000; turn++) {
      const results = runner.resultsFor(query);
      if ("problem" in results || results.search.done) {
        return results;
      }
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    throw new Error("The search did not end.");
  }

  const notes: Part[] = [[hay("a", "kafka one\nkafka two"), hay("b", "nothing")], [hay("c", "kafka three")]];

  it("searches to the end by itself, a part at a time, and lists again when it is over", async () => {
    // Many notes, so that the search takes more than one part of its time
    const many: Part[] = Array.from({ length: 40 }, (_, part) => Array.from({ length: 100 }, (_, at) => hay(`${String(part)}-${String(at)}`, "word ".repeat(2000) + "\nkafka")));
    let listed = 0;
    const runner = new SearchRunner({ partOf: (part) => many[part], partCount: many.length, isLeftOut: () => false, listAgain: () => listed++ }, 100);
    try {
      const first = runner.resultsFor({ text: "kafka", regex: false, matchCase: false });
      assert.ok("search" in first);
      assert.equal(first.search.done, false);
      const results = await settle(runner, { text: "kafka", regex: false, matchCase: false });
      assert.ok("search" in results);
      assert.equal(results.search, first.search);
      assert.equal(results.search.total, 4000);
      assert.equal(results.search.matches.length, 100);
      assert.ok(listed > 0);
    } finally {
      runner.stop();
    }
  });

  it("looks only at the notes found before for a query typed on, and at all after the notes to look at change", async () => {
    let seen: string[] = [];
    const runner = new SearchRunner(
      {
        partOf: (part) => notes[part],
        partCount: notes.length,
        isLeftOut: (note) => {
          seen.push(note.id);
          return false;
        },
        listAgain: () => undefined,
      },
      100,
    );
    try {
      await settle(runner, { text: "kafka", regex: false, matchCase: false });
      assert.deepEqual(seen, ["a", "b", "c"]);
      seen = [];
      const narrower = await settle(runner, { text: "kafka t", regex: false, matchCase: false });
      assert.ok("search" in narrower);
      assert.deepEqual(places(narrower.search), ["a:1", "c:0"]);
      // Only the notes found before were looked at, and none of them was asked about again
      assert.deepEqual(seen, []);
      runner.lookAgain();
      await settle(runner, { text: "kafka th", regex: false, matchCase: false });
      assert.deepEqual(seen, ["a", "b", "c"]);
    } finally {
      runner.stop();
    }
  });

  it("goes on when a part it waits for arrives", async () => {
    const waiting: Part[] = [notes[0], undefined, undefined];
    let listed = 0;
    const runner = new SearchRunner({ partOf: (part) => waiting[part], partCount: waiting.length, isLeftOut: () => false, listAgain: () => listed++ }, 100);
    try {
      const query = { text: "kafka", regex: false, matchCase: false };
      const first = runner.resultsFor(query);
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.ok("search" in first);
      assert.equal(first.search.isWaiting, true);
      assert.equal(first.search.matches.length, 2);
      waiting[1] = notes[1];
      waiting[2] = undefined;
      runner.arrived();
      // Listed at once, however short ago the last list was: the next part may be long in coming
      assert.equal(first.search.isWaiting, true);
      assert.equal(first.search.matches.length, 3);
      assert.equal(listed, 1);
      waiting[2] = [];
      runner.arrived();
      assert.equal(first.search.done, true);
      assert.equal(first.search.total, 3);
      assert.ok(listed > 0);
    } finally {
      runner.stop();
    }
  });

  it("says why a regular expression that is not valid has no results", () => {
    const runner = new SearchRunner({ partOf: (part) => notes[part], partCount: notes.length, isLeftOut: () => false, listAgain: () => undefined }, 100);
    try {
      const results = runner.resultsFor({ text: "(", regex: true, matchCase: false });
      assert.ok("problem" in results);
      assert.deepEqual(results.problem, { kind: "invalid", reason: "Unterminated group" });
    } finally {
      runner.stop();
    }
  });
});

describe("excerpt", () => {
  const note = hay("e", "one\ntwo\nthree\nfour\nfive\ntags: x\ntype: y", 5);

  it("gives the lines of the note around a line of it, and none of the properties", () => {
    assert.deepEqual(excerpt(note, 1, 1), { first: 0, lines: ["one", "two", "three"] });
    assert.deepEqual(excerpt(note, 4, 2), { first: 2, lines: ["three", "four", "five"] });
  });

  it("gives the properties around a property", () => {
    assert.deepEqual(excerpt(note, 6, 3), { first: 5, lines: ["tags: x", "type: y"] });
  });
});

describe("toSnippet", () => {
  it("drops the indentation and moves the ranges with the text", () => {
    assert.deepEqual(toSnippet("    fox", [{ start: 4, end: 7 }], 100), { text: "fox", ranges: [{ start: 0, end: 3 }] });
  });

  it("keeps the indentation when told to", () => {
    assert.deepEqual(toSnippet("  fox", [{ start: 2, end: 5 }], 100, true), { text: "  fox", ranges: [{ start: 2, end: 5 }] });
  });

  it("starts shortly before a match that is far into a long line, with an ellipsis at both ends", () => {
    const line = `${"x".repeat(300)}needle${"y".repeat(300)}`;
    const snippet = toSnippet(line, [{ start: 300, end: 306 }], 100);
    assert.equal(snippet.text.startsWith("…"), true);
    assert.equal(snippet.text.endsWith("…"), true);
    const [range] = snippet.ranges;
    assert.ok(range);
    assert.equal(snippet.text.slice(range.start, range.end), "needle");
  });

  it("does not cut a character outside the basic plane in half", () => {
    const line = `${"x".repeat(59)}📝${"y".repeat(100)}needle`;
    const at = line.indexOf("needle");
    const snippet = toSnippet(line, [{ start: at, end: at + 6 }], 120);
    assert.equal(/[\uD800-\uDFFF]/.test(snippet.text.replace(/📝/g, "")), false);
  });
});
