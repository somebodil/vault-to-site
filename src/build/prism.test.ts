import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { codeParts, type Prism, prismOf } from "./prism.ts";

/** A Prism that knows `js`, and splits `const` off as a keyword */
const prism: Prism = {
  languages: { js: {} },
  tokenize: (text: string) => text.split(/(const)/).filter((part) => part !== "").map((part) => (part === "const" ? { type: "keyword", content: part } : part)),
};

describe("prismOf", () => {
  it("takes what has the languages and the splitting of Prism", () => {
    assert.equal(prismOf(prism), prism);
  });

  it("takes nothing else", () => {
    assert.equal(prismOf(undefined), null);
    assert.equal(prismOf(null), null);
    assert.equal(prismOf("Prism"), null);
    assert.equal(prismOf({ languages: {} }), null);
    assert.equal(prismOf({ tokenize: () => [] }), null);
    assert.equal(prismOf({ languages: null, tokenize: () => [] }), null);
  });
});

describe("codeParts", () => {
  it("splits code as Prism does, with the kinds of each token", () => {
    assert.deepEqual(codeParts("const a", "JS", prism), [{ kinds: ["keyword"], content: ["const"] }, " a"]);
  });

  it("keeps the aliases of a token, and what is inside it", () => {
    const nested: Prism = { languages: { x: {} }, tokenize: () => [{ type: "tag", alias: ["a", "b"], content: [{ type: "name", alias: "c", content: "p" }, "q"] }] };
    assert.deepEqual(codeParts("pq", "x", nested), [{ kinds: ["tag", "a", "b"], content: [{ kinds: ["name", "c"], content: ["p"] }, "q"] }]);
  });

  it("gives the code as it is without Prism, without a language, and for a language Prism does not know", () => {
    assert.deepEqual(codeParts("const a", "js", null), ["const a"]);
    assert.deepEqual(codeParts("const a", "", prism), ["const a"]);
    assert.deepEqual(codeParts("const a", "rust", prism), ["const a"]);
  });

  it("gives the code as it is when Prism fails, or gives back what Prism does not give", () => {
    const failing: Prism = {
      languages: { js: {} },
      tokenize: () => {
        throw new Error("no");
      },
    };
    assert.deepEqual(codeParts("const a", "js", failing), ["const a"]);
    for (const tokens of [null, 3, [null], [{ content: "const a" }], [{ type: "keyword" }], [{ type: "k", alias: 3, content: "const a" }]]) {
      assert.deepEqual(codeParts("const a", "js", { languages: { js: {} }, tokenize: () => tokens }), ["const a"], JSON.stringify(tokens));
    }
  });

  it("gives the code as it is when the parts are not the code as it was written", () => {
    assert.deepEqual(codeParts("const a", "js", { languages: { js: {} }, tokenize: () => ["const b"] }), ["const a"]);
  });

  it("gives the code as it is when what Prism has for a language cannot be read", () => {
    const languages = new Proxy(
      {},
      {
        get() {
          throw new Error("no");
        },
      },
    );
    assert.deepEqual(codeParts("const a", "js", { languages, tokenize: () => [] }), ["const a"]);
  });
});
