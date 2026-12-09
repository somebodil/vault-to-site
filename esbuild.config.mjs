import { readFileSync } from "node:fs";
import esbuild from "esbuild";

// `node esbuild.config.mjs production` builds once. Without the argument it rebuilds on every change.
const production = process.argv[2] === "production";

// The site that the plugin writes has a script of its own: what runs in the
// browser when index.html is opened. It is built first and goes into main.js
// as text, together with its style sheet, so that a release is still the
// three files Obsidian knows.
/** A script of the site, built for the browsers the site is made for (README, Browsers): what they all read is left as it is written */
const siteScript = async (entry) =>
  (
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      format: "iife",
      target: ["chrome123", "edge123", "safari18", "ios18"],
      minify: production,
      write: false,
      logLevel: "info",
    })
  ).outputFiles[0].text;

const viewer = await siteScript("src/viewer/main.ts");
// The script of the documents of the data, which hands their content to the page (src/viewer/frame.ts)
const frame = await siteScript("src/viewer/frame.ts");

// What main.js carries that is not of the plugin: MathJax, which draws the formulas, with mhchemparser for its
// chemistry (src/build/math.ts), and the font of the site. esbuild keeps the notice of mhchemparser, not those
// of MathJax, whose files do not mark them as such.
const banner = `/*! vault-to-site carries MathJax 3.2.2 (https://www.mathjax.org), Copyright (c) 2009-2022 The MathJax Consortium,
and mhchemparser 4.2.1 (https://github.com/mhchem/mhchemParser), Copyright (c) 2015-2023 Martin Hensel,
both licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0),
and the font Pretendard 1.3.9 (https://github.com/orioncactus/pretendard), Copyright (c) 2021 Kil Hyung-jin,
with Reserved Font Name Pretendard, licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org).
Their texts are also in the app/LICENSES.txt that it writes into a site. */`;

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  banner: { js: banner },
  outfile: "main.js",
  bundle: true,
  format: "cjs",
  target: "es2020",
  // Obsidian provides it at run time
  external: ["obsidian"],
  define: {
    VIEWER_JS: JSON.stringify(viewer),
    FRAME_JS: JSON.stringify(frame),
    VIEWER_CSS: JSON.stringify(readFileSync("src/viewer/viewer.css", "utf8")),
    // What the site is made of, with the licenses of the parts that are not the plugin's: app/LICENSES.txt
    LICENSES_TXT: JSON.stringify(readFileSync("src/viewer/LICENSES.txt", "utf8")),
    // The font of the site, as its author gives it: written into a site as a file of its own (SITE_FONT)
    SITE_FONT_WOFF2: JSON.stringify(readFileSync("src/viewer/fonts/PretendardVariable.woff2").toString("base64")),
  },
  minify: production,
  sourcemap: production ? false : "inline",
  logLevel: "info",
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  // The script of the site is not watched: start again after changing it
  await context.watch();
}
