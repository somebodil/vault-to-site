import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { App } from "obsidian";
import { whenReady } from "./ready.ts";

// The timers of a page, as in Obsidian
(globalThis as { window?: unknown }).window ??= globalThis;

/** A vault of the notes given, whose workspace is ready when `ready` is called, and that reads a note when `read` is called */
function fakeApp(paths: string[]): { app: App; ready: () => void; read: (path: string) => void; listening: () => number } {
  const read = new Set<string>();
  const waiting: (() => void)[] = [];
  let isReady = false;
  const listeners = new Map<object, () => void>();
  const app = {
    workspace: {
      onLayoutReady: (callback: () => void) => (isReady ? callback() : waiting.push(callback)),
    },
    vault: {
      getMarkdownFiles: () => paths.map((path) => ({ path })),
    },
    metadataCache: {
      getFileCache: (file: { path: string }) => (read.has(file.path) ? {} : null),
      on: (_name: string, callback: () => void) => {
        const ref = {};
        listeners.set(ref, callback);
        return ref;
      },
      offref: (ref: object) => listeners.delete(ref),
    },
  };
  return {
    app: app as unknown as App,
    ready: () => {
      isReady = true;
      waiting.splice(0).forEach((callback) => callback());
    },
    read: (path) => {
      read.add(path);
      [...listeners.values()].forEach((callback) => callback());
    },
    listening: () => listeners.size,
  };
}

const settled = async (promise: Promise<void>, ms: number): Promise<boolean> =>
  Promise.race([promise.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);

describe("whenReady", () => {
  it("waits for the workspace, then for every note to be read, and stops listening", async () => {
    const vault = fakeApp(["a.md", "b.md"]);
    const waiting = whenReady(vault.app, 60_000, 60_000);
    assert.equal(await settled(waiting, 20), false);
    vault.ready();
    vault.read("a.md");
    assert.equal(await settled(waiting, 20), false);
    vault.read("b.md");
    assert.equal(await settled(waiting, 20), true);
    assert.equal(vault.listening(), 0);
  });

  it("does not wait when every note is read already", async () => {
    const vault = fakeApp(["a.md"]);
    vault.ready();
    vault.read("a.md");
    assert.equal(await settled(whenReady(vault.app, 60_000, 60_000), 20), true);
  });

  it("looks again by itself, and gives up after the longest wait", async () => {
    const vault = fakeApp(["a.md"]);
    vault.ready();
    assert.equal(await settled(whenReady(vault.app, 50, 10), 200), true);
    assert.equal(vault.listening(), 0);
  });
});
