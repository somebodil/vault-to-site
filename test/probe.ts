/**
 * A plugin for the tests in a real Obsidian (e2e.ts), put into the vault of
 * a run next to vault-to-site. It is not part of a release.
 *
 * It has Obsidian draw texts as it draws a note in reading view, to set
 * against what the site has of the same texts, and it draws two blocks of
 * code as plugins of others may: one on a canvas, and one that draws nothing.
 * And it asks for a site as a program does that writes the settings right
 * before.
 */
import { Component, MarkdownRenderer, Plugin } from "obsidian";
import type {} from "../src/main.ts";

/** The size of the canvas the block `v2s-probe-canvas` draws on, and how many steps it takes to fill it */
const WIDTH = 40;
const HEIGHT = 20;
const STEPS = 20;

export interface Probe {
  /** What Obsidian draws for each text, as HTML */
  draw(args: { cases?: unknown }): Promise<string[]>;
  /** The picture the block `v2s-probe-canvas` ends with, as an address of data */
  canvasPicture(): string;
  /** Writes settings for vault-to-site and has it build at once, before Obsidian can tell it of them. Gives back what the file of the settings holds after the build. */
  buildRightAfterWriting(args: { locked?: unknown }): Promise<unknown>;
}

declare global {
  interface Window {
    v2sProbe?: Probe;
  }
}

/** Draws the canvas of the block, `filled` steps of `STEPS` from the left */
function paint(canvas: HTMLCanvasElement, filled: number): void {
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = "#c03030";
    context.fillRect(0, 0, (WIDTH * filled) / STEPS, HEIGHT);
  }
}

export default class ProbePlugin extends Plugin {
  override onload(): void {
    // A chart, as it were: it moves into place, a step every 30 ms, after its block is drawn
    this.registerMarkdownCodeBlockProcessor("v2s-probe-canvas", (_source, el) => {
      const canvas = el.createEl("canvas", { attr: { width: WIDTH, height: HEIGHT } });
      let filled = 0;
      const timer = window.setInterval(() => {
        paint(canvas, ++filled);
        if (filled === STEPS) {
          window.clearInterval(timer);
        }
      }, 30);
    });
    // A block whose plugin draws nothing at all
    this.registerMarkdownCodeBlockProcessor("v2s-probe-nothing", () => undefined);
    window.v2sProbe = {
      draw: (args) => this.draw(args),
      canvasPicture: () => {
        const canvas = activeDocument.createElement("canvas");
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        paint(canvas, STEPS);
        return canvas.toDataURL("image/png");
      },
      buildRightAfterWriting: async (args) => {
        const { adapter, configDir } = this.app.vault;
        const file = `${configDir}/plugins/vault-to-site/data.json`;
        await adapter.write(file, JSON.stringify(args.locked));
        await window.vaultToSite?.buildSaved();
        return JSON.parse(await adapter.read(file)) as unknown;
      },
    };
  }

  override onunload(): void {
    delete window.v2sProbe;
  }

  private async draw(args: { cases?: unknown }): Promise<string[]> {
    const cases = Array.isArray(args.cases) ? args.cases.map(String) : [];
    const component = new Component();
    component.load();
    try {
      const drawn: string[] = [];
      for (const text of cases) {
        const box = activeDocument.body.createDiv();
        try {
          await MarkdownRenderer.render(this.app, text, box, "", component);
          // What Obsidian draws after the promise, as a formula
          await new Promise((resolve) => window.setTimeout(resolve, 50));
          drawn.push(box.innerHTML);
        } finally {
          box.remove();
        }
      }
      return drawn;
    } finally {
      component.unload();
    }
  }
}
