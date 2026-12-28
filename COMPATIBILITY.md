# Which versions of Obsidian it works with, and how that is kept

vault-to-site builds a site with what Obsidian promises to plugins: its API, as `obsidian.d.ts` has it. Around that, it uses a few things Obsidian does not promise to keep: how it reads Markdown where it tells a plugin nothing, what what it draws looks like, and what it lends. So the promise is made here, and kept by tests:

**A version of vault-to-site works with every Obsidian from the oldest one below to the newest one there is. What a newer Obsidian changes in what it does not promise does not make a build fail, nor leave a part of a note empty: at worst, a part looks as it did in an older Obsidian, or shows the text it was written with.**

## The versions

| | Oldest that is promised | Tried by the tests | Tried by hand |
| --- | --- | --- | --- |
| A computer | 1.12.3 | 1.12.7 and the latest, on Linux x64 for every push and every week, and on a Mac before a release | 1.15.1 on a Mac, 1.16.2 on a Mac and on Linux |
| A phone or a tablet | 1.12.3 | | 1.15.1 on an emulated Android phone |

- **1.12.3 to 1.12.6** are promised by `manifest.json`, but not tried by the tests: owpr, which runs them, needs Obsidian 1.12.7, whose installer is the first to bring its command line.
- **A phone** draws a note with the same Obsidian as a computer, but no test runs on one. What was tried there is in the README, under "What was tried, and what was not".
- **Above the newest.** A new Obsidian is tried by the tests every week, before anybody finds out that a site of it is not right.

## How it is kept

1. **The tests run in a real Obsidian** (`npm run e2e`: `test/e2e.ts`), through [owpr](https://github.com/somebodil/ow-plugin-runner), on GitHub for every push and once a week, with 1.12.7 and the latest. One run of Obsidian does three things:
   - Obsidian draws about 80 texts that are hard to read (`test/cases.json`), and the site built of the same texts must have the same blocks of code, with the same code, and as many formulas on lines of their own. That is where the build reads Markdown as Obsidian does without being told how.
   - A vault with every part the build draws itself, and two blocks of a plugin made for the tests (`test/probe.ts`), one on a canvas and one that draws nothing, is built into a site, and each part must be in it as the build draws it.
   - One note of that vault is built into a locked site, right after the settings were written, and the settings must be saved with the salt the build made, and with nothing else changed.
2. **A week in which the latest Obsidian fails is a week in which the plugin is repaired,** so that the oldest and the latest both pass. A case is not taken out of the tests to make them pass. A difference that is kept on purpose is written into `differs` in `test/cases.json`, with why.
3. **The oldest version is raised only on purpose:** in `manifest.json`, with a line in this file that says which versions went and why.

## Rules for the code

- **Use what `obsidian.d.ts` has,** and no object of Obsidian that it does not have, but for the private API in the table below. One is taken in only on purpose, with a test of it and an answer for when it is gone, and stays in that table and in the README's.
- **Everything else has an answer for when it is missing, or not as it was:** never a build that fails for it, and never a part of a note left empty for it.
- **Ask whether a thing is there, or which way it is, and never the version number,** as the build takes a footnote in a line in both of the ways Obsidian has given it (`source.ts`).
- **A new use of something Obsidian does not promise is written into the table below,** with what happens without it, and into the table of the README ([What it rests on](README.md#what-it-rests-on-and-what-a-new-version-can-break)), with the versions and how likely a new Obsidian is to change it. A test of it goes into `test/e2e.ts`.

## What is used that Obsidian does not promise

| What | Where | Without it |
| --- | --- | --- |
| How Obsidian reads Markdown where it tells a plugin nothing: where a block of code or a formula on lines of its own starts and ends, also in lists and quotes, and what ends one | `source.ts` (`findBlocks`) | The note is laid out otherwise around the block, as a block that is a line longer, or a text drawn as code. The tests compare it with Obsidian. |
| The same for a formula in a line, and for a callout at the start of a quote | `source.ts` (`findMath`, `findCallouts`) | A formula, or a callout, is drawn where Obsidian draws none, or is its text. The tests try plain ones; harder ones were compared by hand (README). |
| That a block of code that no plugin draws is drawn as one `<pre>` | `render.ts` (`drawCode`) | The block is kept as Obsidian drew it, with the colors Obsidian gave it. |
| That a diagram of `mermaid` is drawn as an `<svg>` | `render.ts` (`drawCode`) | The build waits for it, up to 30 seconds, then keeps what Obsidian drew by then, or the code of the block where nothing came, and says which note it was |
| The Prism Obsidian lends with `loadPrism`, with its `languages` and `tokenize` | `prism.ts`, `site.ts` | Code without colors |
| The names of the icons that Obsidian has, which are those of Lucide (`getIcon`) | `site-format.ts` (`ICON_NAMES`), `render.ts`, `kinds.ts` | A button of the site shows the first letter of its name, the button that copies code says "Copy", and a callout, a property or a triangle that folds has no icon |
| What a task, a heading, and a link that a plugin draws look like: an `<input type="checkbox">` first in its item, a heading right inside the note, and `a.internal-link`, `data-href` and `a.tag` | `render.ts` (`markTasks`, `nameHeadings`, `tidyOthers`) | An item is as Obsidian drew it, without the classes of a task; a link to a heading finds it by its words as they are shown; such a link shows its words and leads nowhere |
| That a picture Obsidian draws of a file of the vault has the address `getResourcePath` gives the file, up to its `?` | `render.ts` (`resourceMap`) | A picture that a plugin, or HTML in a note, shows from the vault is left out. An embed, as `![[picture.png]]`, is drawn by the build, and keeps its picture. |
| What the build has of Obsidian as lists: the icons of the kinds of callouts, the kinds of properties, which endings of files are pictures, sounds, videos and PDFs, the blocks `query` and `base` that it empties, and the class names that themes and snippets look for | `render.ts`, `kinds.ts`, `site-format.ts`, `site.ts` | What Obsidian adds after them looks in the site as it did before: a new kind of callout has the icon of a note, a file of a new ending is a link, a new block of Obsidian's own is kept as it drew it, and a snippet that looks for a new class name does not find it |
| A private API: where Obsidian keeps CSS snippets, as `app.customCss.getSnippetsFolder()` says, which is not in `obsidian.d.ts` | `snippets.ts` (`snippetFolderOf`, `chooseSnippets`), `site.ts`, `build-modal.ts` | The site goes without the snippets it names, or `*`, and the build says which. A build that names none is not touched. The tests take the snippets of that folder with `*`. |
| Which files of that folder Appearance lists as snippets, which `*` takes: those right in it that end with `.css` and whose names do not start with `.` | `snippets.ts` (`chooseSnippets`) | The site takes other files of the folder than Appearance lists, or fewer. The tests leave out a hidden file, a file of another kind and one in a folder. |
