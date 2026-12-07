import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { siteReadme } from "./readme.ts";

describe("siteReadme", () => {
  it("starts with the name of the vault and says how to open the site and how to put it on the web", () => {
    const text = siteReadme("My notes");
    assert.equal(text.split("\n")[0], "My notes");
    assert.match(text, /unpack all of it first/);
    assert.match(text, /Open index\.html with a web browser/);
    assert.match(text, /GitHub Pages, an S3 bucket/);
  });

  it("says of a locked site that it is locked, and not the name of the vault", () => {
    const text = siteReadme("", true);
    assert.match(text, /locked with a password/);
    assert.match(text, /give the password/);
    assert.doesNotMatch(text, /everyone who has the address can read/);
  });
});
