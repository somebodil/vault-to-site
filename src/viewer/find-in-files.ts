import { parseExcludeRules, pathMatcher } from "../select/exclude.ts";
import type { SiteIndex } from "../site-format.ts";
import { el, iconButton, kept, setIcon } from "./dom.ts";
import type { Range } from "./matcher.ts";
import { titleOf } from "../site-format.ts";
import { commonKeys, openPrompt } from "./prompt.ts";
import { excerpt, SearchRunner, toSnippet, type LineMatch, type Part, type Problem, type TextSearch } from "./text-search.ts";

export interface FindHost {
  index: SiteIndex;
  icons: Record<string, string>;
  isMac: boolean;
  /** The notes of each part of the text, as they are now */
  partOf(part: number): Part;
  /** Asks for the parts of the text that are not there. Calls `arrived` as each one arrives, or could not be loaded. */
  load(arrived: () => void): void;
  /** Opens a note, at a line of it, or at its top for null: in this tab, or in a new one */
  go(id: string, line: number | null, newTab: boolean): void;
}

/** How many matching lines a search lists. It counts the others. */
const MOST_LINES = 100;
/** How many characters of a line a result shows */
const SNIPPET_LENGTH = 160;
/** How many lines the preview shows before and after the line of a result */
const PREVIEW_RADIUS = 60;
/** How many characters of a line the preview shows. A longer line is cut around its first match. */
const PREVIEW_LINE_LENGTH = 1000;

/**
 * Find in files: the lines of all the notes that have a text, with a preview
 * of the note around the selected one. Only words are looked through, as the
 * note shows them: a picture, a formula or a diagram has none, and nothing of
 * it is loaded. The search is done a part at a time (text-search.ts).
 */
export function createFind(host: FindHost): { open: (query?: string) => void } {
  const { index, icons, isMac } = host;
  const alt = isMac ? "⌥" : "alt";
  // What the reader left, for the next time the dialog opens in this page: the switches and the query.
  // The paths to leave out are kept by the browser.
  const switches = { regex: false, matchCase: false };
  let lastQuery = "";

  const open = (query?: string): void => {
    let isLeftOut: (path: string) => boolean = () => false;
    const runner = new SearchRunner(
      {
        partOf: (part) => host.partOf(part),
        partCount: index.searchParts,
        isLeftOut: (hay) => isLeftOut(index.notes[hay.id]?.p ?? ""),
        listAgain: () => draw(),
      },
      MOST_LINES,
    );
    /** The search whose results are listed */
    let listed: TextSearch | null = null;
    const prompt = openPrompt({
      cls: "v2s-find",
      placeholder: "Find text in notes",
      isMac,
      choose: (at, newTab) => {
        const match = listed?.matches[at];
        if (match !== undefined) {
          // A property is shown above the note: the note opens at its top
          host.go(match.hay.id, match.line < match.hay.lines ? match.line + 1 : null, newTab);
        }
      },
      onSelect: (at) => preview(listed?.matches[at] ?? null),
      onKey(event) {
        // The switches: by where the key is, as Option on a Mac types another letter
        if (event.altKey && !event.ctrlKey && !event.metaKey && (event.code === "KeyC" || event.code === "KeyR")) {
          event.preventDefault();
          flip(event.code === "KeyC" ? "matchCase" : "regex");
          return true;
        }
        return false;
      },
      onClose: () => runner.stop(),
    });
    prompt.instructions(commonKeys(isMac));
    const { input } = prompt;

    // The switches, in the input of the query
    const switchButton = (icon: string, label: string, key: keyof typeof switches): HTMLElement => {
      const button = iconButton(icons, icon, label, () => {
        flip(key);
        input.focus();
      });
      button.classList.add("v2s-switch");
      // The keys of the dialog take turns between its inputs only
      button.setAttribute("tabindex", "-1");
      return button;
    };
    const caseButton = switchButton("case-sensitive", `Match case (${alt} C)`, "matchCase");
    const regexButton = switchButton("regex", `Regular expression (${alt} R)`, "regex");
    input.after(el("div", { cls: "v2s-switches" }, [caseButton, regexButton]));
    const showSwitches = (): void => {
      caseButton.classList.toggle("is-active", switches.matchCase);
      regexButton.classList.toggle("is-active", switches.regex);
    };
    const flip = (key: keyof typeof switches): void => {
      switches[key] = !switches[key];
      showSwitches();
      draw();
    };
    showSwitches();

    // Under the query: the paths to leave out, and how many lines were found
    const exclude = el("input", {
      cls: "v2s-exclude",
      attr: { type: "text", placeholder: "Exclude paths by regex, separated by commas", spellcheck: "false", autocapitalize: "off", autocomplete: "off" },
    });
    const count = el("span", { cls: "v2s-count" });
    const readExclude = (): void => {
      const rules = parseExcludeRules(exclude.value);
      exclude.classList.toggle("is-invalid", rules.invalid.length > 0);
      const matches = pathMatcher(rules);
      isLeftOut = rules.patterns.length === 0 ? () => false : matches;
    };
    exclude.value = kept.get("exclude") ?? "";
    readExclude();
    exclude.addEventListener("input", () => {
      kept.set("exclude", exclude.value);
      readExclude();
      runner.lookAgain();
      draw();
    });
    const excludeIcon = el("span", { cls: "v2s-find-icon" });
    setIcon(excludeIcon, icons, "ban", "Exclude");
    const status = el("div", { cls: "v2s-find-status" }, [excludeIcon, exclude, count]);
    prompt.results.before(status);

    // The results, and under them the note around the selected one
    const previewPath = el("div", { cls: "v2s-preview-path" });
    const previewLines = el("div", { cls: "v2s-preview-lines" });
    const previewBox = el("div", { cls: "v2s-preview" }, [previewPath, previewLines]);
    const body = el("div", { cls: "v2s-find-body" });
    prompt.results.before(body);
    body.append(prompt.results, previewBox);

    const say = (problem: Problem): string => {
      switch (problem.kind) {
        case "invalid":
          return `Not a valid regular expression: ${problem.reason}`;
        case "slow":
          return `The regular expression takes too long in ${titleOf(index.notes[problem.id]?.p ?? "")}.`;
        case "failed":
          return `The regular expression failed: ${problem.reason}`;
      }
    };

    /** Lists the results of the query: anew for another search, and only what was added for the same one */
    const draw = (): void => {
      if (!prompt.isOpen()) {
        return;
      }
      lastQuery = input.value;
      const results = runner.resultsFor({ text: input.value, ...switches });
      input.classList.toggle("is-invalid", "problem" in results && results.problem.kind === "invalid");
      if ("problem" in results) {
        listed = null;
        count.textContent = "";
        prompt.clear(say(results.problem));
        preview(null);
        return;
      }
      const { search } = results;
      const { matches, done, total, matcher } = search;
      // The list of another search starts at its top. One that grows stays where the reader scrolled it.
      if (search !== listed) {
        listed = search;
        prompt.clear(null);
        prompt.results.scrollTop = 0;
      }
      const scroll = prompt.results.scrollTop;
      for (let at = prompt.count(); at < matches.length; at++) {
        const match = matches[at];
        if (match !== undefined) {
          prompt.add(row(match, matcher.findAll(match.text, SNIPPET_LENGTH * 2)));
        }
      }
      prompt.results.scrollTop = scroll;
      if (prompt.count() === 0) {
        prompt.clear(matcher.isEmpty ? "Type the text to find." : done ? "No results found." : "Searching...");
        preview(null);
      }
      count.textContent = matcher.isEmpty ? "" : `${String(matches.length)} / ${done ? String(total) : "..."}`;
      count.title = search.isPartial ? "Some notes could not be loaded, and were not searched." : "";
      count.classList.toggle("is-partial", search.isPartial);
    };

    const row = (match: LineMatch, ranges: Range[]): HTMLElement => {
      const snippet = toSnippet(match.text, ranges, SNIPPET_LENGTH);
      const isNote = match.line < match.hay.lines;
      return el("div", { cls: "mod-complex" }, [
        el("div", { cls: "suggestion-content" }, [el("div", { cls: "suggestion-title v2s-find-line" }, marked(snippet.text, snippet.ranges))]),
        el("div", { cls: "suggestion-aux" }, [
          el("span", { cls: "v2s-location" }, [
            el("span", { cls: "v2s-location-name", text: titleOf(index.notes[match.hay.id]?.p ?? "") }),
            el("span", { cls: "v2s-location-line", text: isNote ? `:${String(match.line + 1)}` : "\u00a0· property" }),
          ]),
        ]),
      ]);
    };

    /** The note around the selected line, as words: its lines with their numbers, and the matches marked */
    let previewed: LineMatch | null = null;
    const preview = (match: LineMatch | null): void => {
      if (match === previewed) {
        return;
      }
      previewed = match;
      if (match === null) {
        previewPath.textContent = "";
        previewLines.replaceChildren();
        return;
      }
      const { hay, line } = match;
      const isNote = line < hay.lines;
      const matcher = listed?.matcher;
      previewPath.textContent = (index.notes[hay.id]?.p ?? "") + (isNote ? "" : " · properties");
      const part = excerpt(hay, line, PREVIEW_RADIUS);
      let target: HTMLElement | null = null;
      previewLines.replaceChildren(
        ...part.lines.map((text, at) => {
          const place = part.first + at;
          const shown = toSnippet(text, matcher?.findAll(text) ?? [], PREVIEW_LINE_LENGTH, true);
          const lineEl = el("div", { cls: "v2s-preview-line" + (place === line ? " is-match" : "") }, [
            el("span", { cls: "v2s-preview-number", text: isNote ? String(place + 1) : "" }),
            el("span", { cls: "v2s-preview-text" }, marked(shown.text, shown.ranges)),
          ]);
          if (place === line) {
            target = lineEl;
          }
          return lineEl;
        }),
      );
      const found = target as HTMLElement | null;
      if (found !== null) {
        previewLines.scrollTop = found.offsetTop - (previewLines.clientHeight - found.offsetHeight) / 2;
      }
    };

    input.addEventListener("input", draw);
    input.value = query ?? lastQuery;
    // The texts are asked for once the dialog is open: a search goes on with each part as it arrives
    host.load(() => runner.arrived());
    draw();
    input.focus();
    input.select();
  };

  return { open };
}

/** A text with the parts of it that matched marked */
function marked(text: string, ranges: readonly Range[]): Node[] {
  const nodes: Node[] = [];
  let from = 0;
  for (const range of ranges) {
    if (range.start < from || range.end <= range.start) {
      continue;
    }
    if (range.start > from) {
      nodes.push(document.createTextNode(text.slice(from, range.start)));
    }
    nodes.push(el("span", { cls: "v2s-hit", text: text.slice(range.start, range.end) }));
    from = range.end;
  }
  if (from < text.length) {
    nodes.push(document.createTextNode(text.slice(from)));
  }
  return nodes;
}

