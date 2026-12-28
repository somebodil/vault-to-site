import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SiteIndex } from "../site-format.ts";
import { savedAddress } from "./note.ts";
import { hasPdf, openAddress } from "./pdf.ts";

describe("openAddress", () => {
  const of = (address: string): string | null => openAddress(new URL(address));

  it("gives the address of a site on the web, without the place in it", () => {
    assert.equal(of("https://example.org/notes/index.html?x=1#/abc"), "https://example.org/notes/index.html");
    assert.equal(of("https://example.github.io/"), "https://example.github.io/");
  });

  it("gives none for a file, which would say where it lies, nor for a place in a network of the reader", () => {
    for (const address of [
      "file:///Users/someone/site/index.html",
      "http://localhost:8080/",
      "http://127.0.0.1/",
      "http://10.0.0.4/",
      "http://192.168.0.7:3000/a/",
      "http://172.20.1.1/",
      "http://100.100.1.1/",
      "http://[::1]/",
      "http://nas/",
      "http://mac.local/",
      "https://box.tail.internal/",
    ]) {
      assert.equal(of(address), null, address);
    }
  });
});

describe("hasPdf", () => {
  const index = { notes: { a: { p: "A.md", l: [] }, b: { p: "B.md", l: [], x: true } }, files: {} } as unknown as SiteIndex;

  it("is true for a note that is not kept from it, in a site that has what makes one", () => {
    assert.equal(hasPdf({ ...index, pdf: true }, "a"), true);
    assert.equal(hasPdf({ ...index, pdf: true }, "b"), false);
    assert.equal(hasPdf({ ...index, pdf: true }, "c"), false);
    assert.equal(hasPdf(index, "a"), false);
  });
});

describe("savedAddress", () => {
  it("reads the note that is asked for as a PDF, and nothing else", () => {
    assert.equal(savedAddress("#/abc:pdf"), "#/abc");
    for (const address of ["", "#/abc", "#/abc:L3", "#/abc/a:pdf", "#/:pdf", "#abc:pdf"]) {
      assert.equal(savedAddress(address), null, address);
    }
  });
});
