/** What a build says, in the dialog and in the notice of a build with the saved settings alike */

/** A number with its noun, as `1 note` and `2 notes` */
export function count(n: number, noun: string): string {
  return `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
}

/** Of notes with a diagram or a block of a plugin that is not in the site as Obsidian would show it */
export function unfinishedNotes(paths: readonly string[]): string {
  return `${count(paths.length, "note")} had a part that did not arrive in time, and went in as far as it had come, or as its code where nothing had: ${paths.join(", ")}`;
}
