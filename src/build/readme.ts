/**
 * The few lines that go into every site as `README.txt`, for the one who
 * gets the archive without having built it: how to open it, and how to put it
 * on the web. Always in English, as the site itself is, whatever language
 * Obsidian is set to: a site does not depend on the Obsidian it was built
 * in. Nothing in it changes from build to build of the same vault.
 */
export function siteReadme(name: string, isLocked = false, hasPdfs = false): string {
  const lines = isLocked ? [...TEXT.locked] : [name, "", ...TEXT.open];
  if (hasPdfs) {
    lines.splice(lines.findIndex((line) => line.startsWith("data/")), 0, LINES.pdf + (isLocked ? " The PDF is not locked." : ""));
  }
  return lines.join("\n") + "\n";
}

/** What both kinds of site say alike */
const LINES = {
  unpack: "1. If it came as a zip archive, unpack all of it first. index.html opened from inside the archive shows an empty page.",
  upload: "Upload everything in this folder, as it is, to a place that serves plain files: GitHub Pages, an S3 bucket with static website hosting, Netlify, or any web server.",
  frames:
    "The site reads its notes through frames that are not seen. A server that sends X-Frame-Options: DENY or frame-ancestors 'none' with every page keeps the notes from opening: allow frames from the same origin (SAMEORIGIN, 'self').",
  index: "index.html   the page to open",
  pdf: "app/pdf*     what makes a PDF of a note, in the browser, when the reader presses the button for it.",
  made: "Built from an Obsidian vault with the plugin vault-to-site. It shows the notes as they were when it was built.",
};

/** The lines of a site that is not locked, after its name, and of a locked one, which does not say the name of the vault */
const TEXT = {
  open: [
    "This folder is a website of notes, made to be read. Reading it changes nothing in it.",
    "",
    "TO READ IT",
    LINES.unpack,
    "2. Open index.html with a web browser. It needs no server and no network.",
    "",
    "TO PUT IT ON THE WEB",
    LINES.upload,
    "It also works in a folder below the top of a site.",
    LINES.frames,
    "Then everyone who has the address can read every note in it.",
    "",
    "WHAT IS IN IT",
    LINES.index,
    "app/         the script, the style sheets and the font of the site, the style sheets of the formulas and of the CSS snippets too, and their licenses (LICENSES.txt)",
    "data/        the notes, and what the search looks through",
    "assets/      the pictures and other files that the notes use",
    "",
    LINES.made,
  ],
  locked: [
    "This folder is a website of notes, made to be read, and locked with a password. Reading it changes nothing in it.",
    "",
    "TO READ IT",
    LINES.unpack,
    "2. Open index.html with a web browser and give the password. It needs no server and no network.",
    "",
    "TO PUT IT ON THE WEB",
    LINES.upload,
    "It also works in a folder below the top of a site. The address has to be one with https: a browser gives a page opened with http nothing to open the lock with.",
    LINES.frames,
    "On the web too, only those who have the password can read the notes. Everyone can get the files, so a short password is found by trying.",
    "",
    "WHAT IS IN IT",
    LINES.index,
    "app/         the script, the style sheet and the font of the site, and their licenses (LICENSES.txt; not locked: nothing of the notes is in them)",
    "data/        the notes, the pictures and other files, and what the search looks through, all locked",
    "",
    "Not locked: how many files there are, how large they are, and the version of the plugin. The names and the text of the notes, the folders and the files are locked.",
    "",
    LINES.made,
  ],
};
