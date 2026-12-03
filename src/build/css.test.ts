import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rewriteCss, splitRules, topRuleCount, withoutComments } from "./css.ts";

describe("splitRules", () => {
  it("cuts a sheet into its rules and statements", () => {
    assert.deepEqual(splitRules('@import "a.css"; a { color: red } @media (min-width: 1px) { b { c: d } e { f: g } }'), [
      { prelude: '@import "a.css"', block: null },
      { prelude: "a", block: " color: red " },
      { prelude: "@media (min-width: 1px)", block: " b { c: d } e { f: g } " },
    ]);
  });

  it("does not take a brace or a semicolon in a string, a comment or an address for the end of a rule", () => {
    const rules = splitRules(`a::before { content: "}{;"; } /* } b { */ c { background: url(data:image/svg+xml;utf8,<svg style='x{y}'/>); } d[x="a;b{"] { e: f }`);
    assert.deepEqual(
      rules.map((rule) => rule.prelude),
      ["a::before", "c", 'd[x="a;b{"]'],
    );
    assert.equal(rules[1]?.block?.trim(), "background: url(data:image/svg+xml;utf8,<svg style='x{y}'/>);");
  });

  it("takes a sign after a backslash as itself: a quote in a selector starts no string, a brace no block", () => {
    // As a sheet made by Tailwind has it, for `after:content-['']`
    const sheet = ".a\\[\\'\\'\\]::after {\n  --tw-content: '';\n  content: var(--tw-content);\n}\n.next { a: b }\n.c\\{d { e: f }";
    assert.deepEqual(splitRules(sheet), [
      { prelude: ".a\\[\\'\\'\\]::after", block: "\n  --tw-content: '';\n  content: var(--tw-content);\n" },
      { prelude: ".next", block: " a: b " },
      { prelude: ".c\\{d", block: " e: f " },
    ]);
    // The rule is closed, so the sheet after it stays outside it
    assert.equal(rewriteCss(sheet), ".a\\[\\'\\'\\]::after{\n  --tw-content: '';\n  content: var(--tw-content);\n}\n.next{ a: b }\n.c\\{d{ e: f }\n");
    assert.equal(topRuleCount(sheet), 3);
  });

  it("reads a block that is not closed to the end, and passes over an end without a start", () => {
    assert.deepEqual(splitRules("} a { b: c } d { e: f"), [
      { prelude: "a", block: " b: c " },
      { prelude: "d", block: " e: f" },
    ]);
  });
});

describe("withoutComments", () => {
  it("takes comments out, and leaves what only looks like one in a string or an address", () => {
    assert.equal(withoutComments('a /* x */ b "/* kept */" url(/*kept*/)'), 'a   b "/* kept */" url(/*kept*/)');
  });
});

describe("rewriteCss", () => {
  it("writes every declaration as it was written, also one a browser does not give back", () => {
    const hr = "hr{border:none;border-top:var(--hr-thickness) solid;border-color:var(--hr-color);margin:2rem 0}";
    assert.equal(rewriteCss(hr), hr + "\n");
  });

  it("writes the rules inside a rule that holds rules, and leaves out such a rule that holds nothing", () => {
    assert.equal(rewriteCss("a{b:c} @media print{ h{i:j} } @supports (x:y){ }"), "a{b:c}\n@media print{\nh{i:j}\n}\n");
  });

  it("keeps the rules that hold no rules of the page as they are", () => {
    const css = "@keyframes spin{from{a:b}to{c:d}}\n@font-face{font-family:x;src:url(a.woff2)}\n@layer base, theme;\n@property --x{syntax:'*';inherits:false}\n";
    assert.equal(rewriteCss(css), css);
  });

  it("leaves out the sheets that are taken in and the line about how the file is stored", () => {
    assert.equal(rewriteCss(`@charset "utf-8"; @import url("https://fonts.example/a.css") screen; a{b:c} @import 'local.css'; @import url(bare.css) layer(x);`), "a{b:c}\n");
    // Also with no space before the address, as a sheet that was made small has it
    assert.equal(rewriteCss(`@import"https://fonts.example/a.css";@import'local.css'screen;a{b:c}`), "a{b:c}\n");
    // Not a rule that only starts with the same letters
    assert.equal(rewriteCss("@importurl(x.css);"), "@importurl(x.css);\n");
  });
});

describe("topRuleCount", () => {
  it("counts the rules at the top of a sheet", () => {
    assert.equal(topRuleCount('@charset "utf-8"; a{b:c} @media print{d{e:f} g{h:i}} @import "x";'), 3);
    assert.equal(topRuleCount(""), 0);
  });
});
