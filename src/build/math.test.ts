import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MathNode } from "./math.ts";

// A MathJax of the page, as Obsidian has one: the plugin's MathJax is not to touch it
const told: unknown[] = [];
const page = globalThis as { MathJax?: unknown };
page.MathJax = { loader: { preLoad: (...names: unknown[]) => told.push(...names) } };
const { mathDrawer, mathStyles } = await import("./math.ts");

/** Every element of a drawn formula, the outermost first */
function elements(node: MathNode): Exclude<MathNode, string>[] {
  return typeof node === "string" ? [] : [node, ...node.children.flatMap(elements)];
}

const attribute = (node: MathNode, name: string): string | undefined => (typeof node === "string" ? undefined : node.attributes.find(([key]) => key === name)?.[1]);

describe("mathDrawer", () => {
  it("draws a formula as SVG in the box MathJax puts it in, in a line or on a line of its own", () => {
    const draw = mathDrawer();
    const inline = draw("x^2", false);
    const block = draw("E = mc^2", true);
    assert.equal(typeof inline === "string" ? "" : inline.name, "mjx-container");
    assert.equal(attribute(inline, "jax"), "SVG");
    assert.equal(attribute(inline, "display"), undefined);
    assert.equal(attribute(block, "display"), "true");
    assert.equal(elements(block)[1]?.name, "svg");
  });

  it("draws with paths only: nothing is shared with another formula by an id, and nothing is fetched", () => {
    const all = elements(mathDrawer()("\\int_0^1 \\frac{\\alpha}{\\beta}\\,dx \\ce{H2O}", true));
    assert.ok(all.some((element) => element.name === "path"));
    assert.ok(all.every((element) => attribute(element, "id") === undefined && element.name !== "use" && element.name !== "image"));
  });

  it("keeps a command a formula makes for the formulas after it, in the same note only", () => {
    const one = mathDrawer();
    one("\\newcommand{\\R}{\\mathbb{R}}", false);
    // MathJax names the sign each path draws: ℝ is U+211D
    const signs = (node: MathNode): string[] => elements(node).flatMap((element) => attribute(element, "data-c") ?? []);
    assert.deepEqual(signs(one("\\R", false)), ["211D"]);
    assert.notDeepEqual(signs(mathDrawer()("\\R", false)), ["211D"]);
  });

  it("draws a formula with a mistake, with the mistake marked", () => {
    const all = elements(mathDrawer()("\\frac{a}", false));
    assert.ok(all.some((element) => attribute(element, "data-mjx-error") !== undefined));
  });

  it("leaves the MathJax of the page alone", () => {
    mathDrawer()("x", false);
    assert.deepEqual(told, []);
  });
});

describe("mathStyles", () => {
  it("styles the box of a formula drawn as SVG", () => {
    const css = mathStyles();
    assert.match(css, /mjx-container\[jax="SVG"\]/);
    assert.doesNotMatch(css, /url\(/);
  });
});
