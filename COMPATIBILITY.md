# Which versions of Obsidian it works with, and how that is kept

vault-to-site builds a site with what Obsidian promises to plugins: its API, as `obsidian.d.ts` has it. Around that, it uses a few things Obsidian does not promise to keep: how it reads Markdown where it tells a plugin nothing, how what it draws looks, and what it lends. So the promise is made here, and kept by tests:

**A version of vault-to-site works with every Obsidian from the oldest one below to the newest one there is. What a newer Obsidian changes in what it does not promise does not make a build fail, nor leave a part of a note empty: at worst, a part looks as it did in an older Obsidian, or shows the text it was written with.**

## The versions

| | Oldest that is promised | Tried by the tests | Tried by hand |
| --- | --- | --- | --- |
| A computer | 1.12.3 | 1.12.7 and the latest, on Linux x64 for every push and every week, and on a Mac before a release | 1.15.1 on a Mac, 1.16.2 on a Mac, on Linux and on Windows 11 |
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

- **Use what `obsidian.d.ts` has,** and no object of Obsidian that it does not have, but for the private API in the table of the README ([What it rests on](README.md#what-it-rests-on-and-what-a-new-version-can-break)). One is taken in only on purpose, with a test of it and an answer for when it is gone, and stays in that table.
- **Everything else has an answer for when it is missing, or not as it was:** never a build that fails for it, and never a part of a note left empty for it.
- **Ask whether a thing is there, or which way it is, and never the version number,** as the build takes a footnote in a line in both of the ways Obsidian has given it (`source.ts`).
- **A new use of something Obsidian does not promise is written into that table,** with what happens without it, the versions, and how likely a new Obsidian is to change it. A test of it goes into `test/e2e.ts`.
