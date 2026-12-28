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

  it("names what makes a PDF only where the site has it, and says of a locked site that the PDF is not locked", () => {
    assert.doesNotMatch(siteReadme("My notes"), /pdf/i);
    assert.match(siteReadme("My notes", false, true), /\napp\/ .*\napp\/pdf\* .*\ndata\/ /);
    assert.doesNotMatch(siteReadme("My notes", false, true), /PDF is not locked/);
    assert.match(siteReadme("", true, true), /The PDF is not locked\./);
  });
});
