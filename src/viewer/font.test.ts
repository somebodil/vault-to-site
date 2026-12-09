import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SITE_FONT } from "../site-format.ts";

const sheet = readFileSync(new URL("./viewer.css", import.meta.url), "utf8");

test("the style sheet of the site finds its font where the build writes it", () => {
  // The sheet is app/viewer.css: an address in it is read from app/
  const addresses = [...sheet.matchAll(/url\("([^"]+\.woff2)"\)/g)].map((match) => "app/" + (match[1] ?? ""));
  assert.ok(addresses.length > 0);
  for (const address of addresses) {
    assert.equal(address, SITE_FONT);
  }
});

test("the font the plugin carries is Pretendard as its author gives it, with its license in the site", () => {
  const font = readFileSync(new URL("./fonts/PretendardVariable.woff2", import.meta.url));
  assert.equal(font.subarray(0, 4).toString("latin1"), "wOF2");
  const licenses = readFileSync(new URL("./LICENSES.txt", import.meta.url), "utf8");
  assert.match(licenses, /with Reserved Font Name Pretendard/);
  assert.match(licenses, /SIL OPEN FONT LICENSE Version 1\.1/);
});
