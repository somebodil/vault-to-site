import type { SiteIndex } from "../site-format.ts";
import { el } from "./dom.ts";
import { foldedNameScore, foldName } from "./find.ts";
import { titleOf } from "./note.ts";
import { commonKeys, openPrompt } from "./prompt.ts";

export interface GoToFileHost {
  index: SiteIndex;
  isMac: boolean;
  /** Opens a note or a file: in this tab, or in a new one */
  go(id: string, newTab: boolean): void;
}

/** How many names a query lists */
const MOST_NAMES = 50;

/**
 * Go to file: the notes and files of the site by their names, as the files
 * on the left have them. Nothing is loaded for it: the names come with the
 * page.
 */
export function createGoToFile(host: GoToFileHost): { open: () => void } {
  const { index, isMac } = host;
  const names = [...Object.entries(index.notes), ...Object.entries(index.files)].map(([id, entry]) => ({
    id,
    path: entry.p,
    title: titleOf(entry.p),
    // In lower case once, not for every name at every key
    folded: foldName(titleOf(entry.p)),
    foldedPath: foldName(entry.p),
    isNote: index.notes[id] !== undefined,
  }));
  // In the order of their paths once: a search then sorts only by how well a name fits, and names that fit as well stay in this order
  names.sort((a, b) => a.path.localeCompare(b.path));
  const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

  const open = (): void => {
    let shown: typeof names = [];
    const prompt = openPrompt({
      cls: "v2s-go-to-file",
      placeholder: "Find a file by name",
      isMac,
      choose: (at, newTab) => {
        const chosen = shown[at];
        if (chosen !== undefined) {
          host.go(chosen.id, newTab);
        }
      },
    });
    prompt.instructions(commonKeys(isMac));
    const draw = (): void => {
      const typed = foldName(prompt.input.value.trim());
      // A query with a slash is a path: the folders count as well as the name
      const of = (entry: (typeof names)[number]): string => (typed.includes("/") ? entry.foldedPath : entry.folded);
      shown =
        typed === ""
          ? names.filter((entry) => entry.isNote).slice(0, MOST_NAMES)
          : names
              .map((entry) => ({ entry, score: foldedNameScore(typed, of(entry)) }))
              .filter((x) => x.score > 0)
              .sort((a, b) => b.score - a.score)
              .slice(0, MOST_NAMES)
              .map((x) => x.entry);
      prompt.clear(shown.length === 0 ? "No matches found." : null);
      for (const entry of shown) {
        prompt.add(
          el("div", { cls: "mod-complex" }, [
            el("div", { cls: "suggestion-content" }, [el("div", { cls: "suggestion-title", text: entry.title }), el("div", { cls: "suggestion-note", text: folderOf(entry.path) })]),
          ]),
        );
      }
    };
    prompt.input.addEventListener("input", draw);
    draw();
    prompt.input.focus();
  };

  return { open };
}
