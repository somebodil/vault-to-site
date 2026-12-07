import type { App } from "obsidian";

/** How long a build waits for Obsidian to read the notes of the vault: a large vault, opened for the first time, takes a while */
const LONGEST = 10 * 60_000;

/** How often it looks again, besides when Obsidian tells of a note it has read */
const EVERY = 250;

/**
 * Waits until Obsidian shows its workspace and has read every note of the
 * vault, with nothing but what Obsidian promises to plugins. Until it has read
 * a note, the properties of the note are not known, and the note stays out of
 * a site: a build that starts with Obsidian, as one that a program runs, would
 * leave out what was not read yet.
 *
 * Gives up after a while and lets the build go on: a note that is still not
 * read then stays out, as it does in the dialog.
 */
export async function whenReady(app: App, longest = LONGEST, every = EVERY): Promise<void> {
  await new Promise<void>((resolve) => {
    app.workspace.onLayoutReady(resolve);
  });
  const allRead = (): boolean => app.vault.getMarkdownFiles().every((file) => app.metadataCache.getFileCache(file) !== null);
  if (allRead()) {
    return;
  }
  await new Promise<void>((resolve) => {
    const check = (): void => {
      if (allRead()) {
        done();
      }
    };
    const refs = [app.metadataCache.on("changed", check), app.metadataCache.on("resolved", check)];
    const tick = window.setInterval(check, every);
    const end = window.setTimeout(() => done(), longest);
    function done(): void {
      window.clearInterval(tick);
      window.clearTimeout(end);
      refs.forEach((ref) => app.metadataCache.offref(ref));
      resolve();
    }
  });
}
