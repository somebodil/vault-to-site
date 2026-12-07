/**
 * Formulas, drawn by MathJax 3 (https://www.mathjax.org, Apache License 2.0),
 * which the plugin carries: TeX in, SVG out. Obsidian draws formulas with a
 * MathJax of its own, but does not promise how; this one is the plugin's, and
 * draws them the same way in every Obsidian.
 *
 * It runs without a page (the lite adaptor of MathJax) and touches nothing
 * outside itself: not the MathJax of Obsidian, which is `window.MathJax`.
 * That is why the packages of TeX are named here one by one: the list that
 * MathJax has of them (`AllPackages`) tells a global MathJax, when there is
 * one, that they are loaded.
 *
 * A formula is drawn as SVG with its paths in it (`fontCache: "none"`): it
 * needs no fonts, and no part of it is shared with another formula by an id,
 * so that formulas of several notes can stand on one page.
 */
import type { LiteElement, LiteNode } from "mathjax-full/js/adaptors/lite/Element.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import "mathjax-full/js/input/tex/base/BaseConfiguration.js";
import "mathjax-full/js/input/tex/action/ActionConfiguration.js";
import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
import "mathjax-full/js/input/tex/amscd/AmsCdConfiguration.js";
import "mathjax-full/js/input/tex/bbox/BboxConfiguration.js";
import "mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js";
import "mathjax-full/js/input/tex/braket/BraketConfiguration.js";
import "mathjax-full/js/input/tex/bussproofs/BussproofsConfiguration.js";
import "mathjax-full/js/input/tex/cancel/CancelConfiguration.js";
import "mathjax-full/js/input/tex/cases/CasesConfiguration.js";
import "mathjax-full/js/input/tex/centernot/CenternotConfiguration.js";
import "mathjax-full/js/input/tex/color/ColorConfiguration.js";
import "mathjax-full/js/input/tex/colortbl/ColortblConfiguration.js";
import "mathjax-full/js/input/tex/configmacros/ConfigMacrosConfiguration.js";
import "mathjax-full/js/input/tex/empheq/EmpheqConfiguration.js";
import "mathjax-full/js/input/tex/enclose/EncloseConfiguration.js";
import "mathjax-full/js/input/tex/extpfeil/ExtpfeilConfiguration.js";
import "mathjax-full/js/input/tex/gensymb/GensymbConfiguration.js";
import "mathjax-full/js/input/tex/html/HtmlConfiguration.js";
import "mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js";
import "mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js";
import "mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js";
import "mathjax-full/js/input/tex/noerrors/NoErrorsConfiguration.js";
import "mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js";
import "mathjax-full/js/input/tex/tagformat/TagFormatConfiguration.js";
import "mathjax-full/js/input/tex/textcomp/TextcompConfiguration.js";
import "mathjax-full/js/input/tex/textmacros/TextMacrosConfiguration.js";
import "mathjax-full/js/input/tex/upgreek/UpgreekConfiguration.js";
import "mathjax-full/js/input/tex/unicode/UnicodeConfiguration.js";
import "mathjax-full/js/input/tex/verb/VerbConfiguration.js";

/** The packages of TeX a formula can use: those of `AllPackages` of MathJax 3.2.2, in its order */
const PACKAGES = [
  "base",
  "action",
  "ams",
  "amscd",
  "bbox",
  "boldsymbol",
  "braket",
  "bussproofs",
  "cancel",
  "cases",
  "centernot",
  "color",
  "colortbl",
  "empheq",
  "enclose",
  "extpfeil",
  "gensymb",
  "html",
  "mathtools",
  "mhchem",
  "newcommand",
  "noerrors",
  "noundefined",
  "upgreek",
  "unicode",
  "verb",
  "configmacros",
  "tagformat",
  "textcomp",
  "textmacros",
];

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

/** A part of a drawn formula: an element, with its attributes and what is in it, or a text */
export type MathNode = string | { name: string; attributes: [string, string][]; children: MathNode[] };

const newDocument = () => mathjax.document("", { InputJax: new TeX({ packages: PACKAGES }), OutputJax: new SVG({ fontCache: "none" }) });

/**
 * What draws the formulas of one note, in their order. A command that one of
 * them makes (`\newcommand`) holds for those after it, in this note: as
 * notes are drawn several at a time, a command of one note would otherwise
 * reach into whichever note is drawn after it.
 *
 * A formula with a mistake in it is drawn all the same, with the mistake
 * marked, as MathJax does.
 *
 * MathJax is made ready for the note at its first formula: that takes about a
 * millisecond, and many notes have none.
 */
export function mathDrawer(): (tex: string, display: boolean) => MathNode {
  let doc: ReturnType<typeof newDocument> | null = null;
  return (tex, display) => {
    doc ??= newDocument();
    return treeOf(doc.convert(tex, { display }) as LiteElement);
  };
}

/** The style sheet the formulas need, the same for every one of them: how the box of a formula stands in a line */
export function mathStyles(): string {
  const doc = newDocument();
  return adaptor.textContent(doc.outputJax.styleSheet(doc) as LiteElement);
}

function treeOf(node: LiteNode): MathNode {
  const kind = adaptor.kind(node);
  if (kind === "#text") {
    return adaptor.value(node);
  }
  if (kind === "#comment") {
    return "";
  }
  const element = node as LiteElement;
  return {
    name: kind,
    attributes: adaptor.allAttributes(element).map(({ name, value }) => [name, value]),
    children: adaptor.childNodes(element).map(treeOf),
  };
}
