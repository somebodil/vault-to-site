import { normalizePath, Plugin, TFolder } from "obsidian";
import { isAtOrUnder } from "./select/ticks.ts";
import { followRename, readSettings, type Settings, DEFAULT_SETTINGS } from "./settings.ts";
import { buildSaved } from "./build/saved.ts";
import { BuildModal } from "./ui/build-modal.ts";

const ICON = "book-open-check";

/**
 * What a program that runs Obsidian, as owpr, calls to build a site: one
 * function, which is there while the plugin is on. A person uses the
 * commands, which do the same.
 */
export interface Runner {
  /** Builds the site with the saved settings, as the command does. Resolves with what came of it, and rejects with why it failed. */
  buildSaved: () => Promise<string>;
}

declare global {
  interface Window {
    vaultToSite?: Runner;
  }
}

export default class VaultToSitePlugin extends Plugin {
  private readonly config: Settings = { ...DEFAULT_SETTINGS };
  /** The dialog that is open, or was open last */
  private dialog: BuildModal | null = null;
  /** The paths that something was deleted from since the plugin was turned on, and that are still empty */
  private readonly gone = new Set<string>();
  /** Stops a build with the saved settings, which has no dialog to stop it from. Set when the plugin is turned off. */
  private readonly stop = { now: false };

  override async onload(): Promise<void> {
    await this.readData();

    const open = (): void => {
      this.dialog?.close();
      this.dialog = new BuildModal(this.app, {
        settings: this.config,
        version: this.manifest.version,
        save: () => this.saveData(this.config),
      });
      this.dialog.open();
    };
    this.addCommand({ id: "build", name: "Build a site", icon: ICON, callback: open });
    // With nobody to look at a dialog, as on a server after every push: the site is built at once, with the saved settings
    this.addCommand({ id: "build-saved", name: "Build a site with the saved settings", icon: ICON, callback: () => void this.buildSaved() });
    this.addRibbonIcon(ICON, "Build a site", open);
    // For a program that runs Obsidian: it calls this and waits for what it gives back
    window.vaultToSite = { buildSaved: () => this.buildSaved() };

    // What is ticked is kept by path. A folder or file that gets another name is followed.
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        const next = followRename(this.config, oldPath, file.path, this.gone.has(file.path), normalizePath);
        // What has come to a path makes it one that is not empty any more. Only a folder covers other paths.
        this.gone.delete(file.path);
        if (file instanceof TFolder) {
          for (const path of [...this.gone]) {
            if (isAtOrUnder(path, file.path)) {
              this.gone.delete(path);
            }
          }
        }
        // The same object when nothing has changed: Obsidian tells of every file in a folder that is moved
        if (next !== this.config) {
          Object.assign(this.config, next);
          void this.saveData(this.config);
        }
      }),
    );
    // A path that something was deleted from, until something is made there again: a sync deletes a
    // note and makes it again, and its tick is still meant for it. What is renamed onto such a path is another thing.
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        this.gone.add(file.path);
      }),
    );
    this.registerEvent(this.app.vault.on("create", (file) => this.gone.delete(file.path)));
  }

  /**
   * Closing the dialog stops a build that runs, and so does the flag of a
   * build without the dialog: nothing of the plugin goes on working after
   * it is turned off. A build that was stopped still ends what it has begun:
   * until then, a plugin that is turned on again is refused a second build
   * (the mark of a build is kept on the window, see `buildSite`).
   */
  override onunload(): void {
    delete window.vaultToSite;
    this.dialog?.close();
    this.dialog = null;
    this.stop.now = true;
  }

  /** Called by Obsidian when data.json is changed by something else: a sync, a version control tool, an editor */
  override async onExternalSettingsChange(): Promise<void> {
    await this.readData();
  }

  /** Reads the settings as they are saved when the build starts, so that what was written there for this build is what it goes by */
  private async buildSaved(): Promise<string> {
    return buildSaved(this.app, async () => ((await this.loadData()) as unknown) ?? {}, this.manifest.version, async (salt) => {
      // With the settings as the file has them now: what a program wrote there right before this build may not
      // have reached the plugin yet, and would be written over with what was there before it
      await this.readData();
      this.config.salt = salt;
      await this.saveData(this.config);
    }, this.stop);
  }

  private async readData(): Promise<void> {
    const saved: unknown = await this.loadData();
    if (saved === undefined) {
      // The file is there but cannot be read, as when it is caught half written
      return;
    }
    // The same object stays in use, so that an open dialog sees the new values
    Object.assign(this.config, readSettings(saved));
  }
}
