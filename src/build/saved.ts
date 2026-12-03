import { type App, normalizePath, Notice } from "obsidian";
import { newSalt } from "../lock.ts";
import { signatureOf } from "../select/choose.ts";
import { givenProblems, givenTicks, readSettings, type Settings } from "../settings.ts";
import { planSite } from "./plan.ts";
import { buildSite } from "./site.ts";

/**
 * How wide a note is taken to be in a build with no dialog. It may run in a
 * window of whatever size, at times with no screen at all, and what is drawn
 * to fit the width of a note, as a diagram is, must not come out by that
 * chance: the width of a window on a computer.
 */
const WIDTH_UNATTENDED = 1100;

/**
 * Builds the site with the settings saved in the vault, with no dialog: for
 * a build that nobody looks over, as one on a server after every push. What
 * goes in, how far the build is and what came of it are said in a notice.
 * What is wrong is said there too, and thrown: whatever started the command
 * sees it fail.
 *
 * The dialog is where a person looks over the list of what goes in. Here
 * the settings say it, and should say it by a mark on each note (`only`, as
 * `publish: true`), so that a note does not go in by being new. Told nothing,
 * the whole vault goes in.
 *
 * @param saved what `data.json` holds, as it was read: a setting with a mistake in it makes the build fail, and is not passed over
 * @param keepSalt saves a salt this build made for the lock, as the dialog does
 * @param stop held by the plugin, which sets it when it is turned off: there is no dialog to stop the build from
 */
export async function buildSaved(app: App, saved: unknown, version: string, keepSalt: (salt: string) => Promise<void>, stop: { now: boolean }): Promise<void> {
  const notice = new Notice("Building the site", 0);
  try {
    const said = await build(app, saved, version, keepSalt, stop, (message) => notice.setMessage(message));
    notice.setMessage(said.join("\n"));
    window.setTimeout(() => notice.hide(), 10_000);
  } catch (error) {
    notice.setMessage(`The site was not built.\n${error instanceof Error ? error.message : String(error)}`);
    window.setTimeout(() => notice.hide(), 20_000);
    throw error;
  }
}

/** @returns the lines that say what came of the build */
async function build(app: App, saved: unknown, version: string, keepSalt: (salt: string) => Promise<void>, stop: { now: boolean }, say: (message: string) => void): Promise<string[]> {
  const data = typeof saved === "object" && saved !== null && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  // A setting that cannot be read is not passed over: the site would be built without the rule it was written for
  const problems = givenProblems(data);
  if (problems.length > 0) {
    throw new Error(`${problems.join(" ")} A site is not built with settings that cannot be read.`);
  }
  let told = readSettings(data);
  // The ticks as the vault has its paths, and each of them a folder or file that is there
  const ticks = givenTicks(told.ticks, normalizePath, (path) => app.vault.getAbstractFileByPath(path) !== null);
  if (ticks.problems.length > 0) {
    throw new Error(`${ticks.problems.join(" ")} A site is not built with a tick that is meant for nothing.`);
  }
  told = { ...told, ticks: ticks.ticks };
  const lines: string[] = [];
  // Told nothing on what goes in, the whole vault does: settings that say nothing build a site, as the settings are to begin with
  const settings: Settings = told.ticks.on.length === 0 ? { ...told, ticks: { on: [""], off: told.ticks.off } } : told;
  if (settings !== told) {
    lines.push("Nothing is ticked: the whole vault went in.");
  }
  if (settings.password !== "" && settings.salt === "") {
    // Made once and kept, as the dialog does: with it, a file that has not changed is the same locked file in the next build
    settings.salt = newSalt();
    await keepSalt(settings.salt);
    lines.push("The site is locked with a new salt, which is saved in the settings.");
  }
  const { choice, invalid } = planSite(app, settings);
  if (invalid.length > 0) {
    throw new Error(`${invalid.join(" ")} A site is not built with a rule that does not work.`);
  }
  if (choice.notes.length === 0) {
    throw new Error("No note would go into the site: none that is ticked passes the rules.");
  }
  const going = `${String(choice.notes.length)} notes and ${String(choice.files.length)} other files`;
  say(`Building the site: ${going}`);
  let tenths = 0;
  const result = await buildSite(
    app,
    settings,
    version,
    signatureOf(choice),
    (finished, total) => {
      const tenth = Math.floor((finished * 10) / total);
      if (tenth > tenths && tenth < 10) {
        tenths = tenth;
        say(`Building the site: ${going}, ${String(tenth * 10)}%`);
      }
    },
    stop,
    WIDTH_UNATTENDED,
    // Nobody looks at the pages: a note that could not be drawn makes the build fail, before the site takes its place
    true,
  );
  return [
    `Built the site in ${result.place}: ${going}${result.salt === null ? "" : ", locked"}, ${String(Math.round(result.bytes / 1024))} KB, in ${(result.millis / 1000).toFixed(1)} s.`,
    ...choice.extra.map((file) => `"${file.from}" went in as "${file.to}".`),
    ...lines,
  ];
}
