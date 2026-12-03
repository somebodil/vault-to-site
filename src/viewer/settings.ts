import { el, iconButton, setIcon } from "./dom.ts";
import { ACTIONS, hotkeyOf, hotkeyText, isDefault, isInUse, sameHotkey, type Action, type Hotkey, type Hotkeys } from "./hotkeys.ts";

export interface SettingsHost {
  icons: Record<string, string>;
  isMac: boolean;
  hotkeys(): Hotkeys;
  /** Keeps the keys of an action, or its defaults again for null */
  setHotkeys(action: Action, hotkeys: Hotkey[] | null): void;
  /** True when a note is no wider than a line of readable length, as Obsidian has it */
  /** Forgets the password of a locked site and asks for it again: null for a site that is not locked */
  lock: (() => void) | null;
  readable(): boolean;
  setReadable(on: boolean): void;
}

/**
 * The settings of the reader, in a dialog with the classes of the settings
 * of Obsidian: how wide a note is, and the keys that start what the site
 * does. The browser keeps them, for this reader only.
 */
export function openSettings(host: SettingsHost): void {
  const { icons, isMac } = host;
  /** Ends what waits for a key to be pressed, when something does */
  let stopRecording: (() => void) | null = null;

  const hotkeyRow = (action: Action): HTMLElement => {
    const control = el("div", { cls: "setting-item-control" });
    const draw = (): void => {
      stopRecording?.();
      const keys = host.hotkeys()[action];
      const list = el("div", { cls: "setting-command-hotkeys" });
      for (const hotkey of keys) {
        const remove = el("span", { cls: "setting-hotkey-icon setting-delete-hotkey", attr: { "aria-label": "Delete hotkey", role: "button", tabindex: "0" } });
        setIcon(remove, icons, "x", "Delete hotkey");
        remove.addEventListener("click", () => {
          host.setHotkeys(
            action,
            keys.filter((other) => other !== hotkey),
          );
          draw();
        });
        list.appendChild(el("span", { cls: "setting-hotkey" }, [document.createTextNode(hotkeyText(hotkey, isMac)), remove]));
      }
      if (keys.length === 0) {
        list.appendChild(el("span", { cls: "setting-hotkey mod-empty", text: "Blank" }));
      }
      const buttons: HTMLElement[] = [];
      if (!isDefault(action, keys, isMac)) {
        const restore = iconButton(icons, "rotate-ccw", "Restore default", () => {
          host.setHotkeys(action, null);
          draw();
        });
        restore.classList.add("setting-restore-hotkey-button");
        buttons.push(restore);
      }
      const add = iconButton(icons, "circle-plus", "Customize this command", () => {
        record(list, (hotkey) => {
          if (!keys.some((other) => sameHotkey(other, hotkey))) {
            host.setHotkeys(action, [...keys, hotkey]);
          }
          draw();
        });
      });
      add.classList.add("setting-add-hotkey-button");
      buttons.push(add);
      control.replaceChildren(list, ...buttons);
    };
    draw();
    return el("div", { cls: "setting-item" }, [el("div", { cls: "setting-item-info" }, [el("div", { cls: "setting-item-name", text: ACTIONS[action].name })]), control]);
  };

  /** Waits for a key to be pressed, and gives it. Escape, or a click elsewhere, waits no more. */
  const record = (list: HTMLElement, done: (hotkey: Hotkey) => void): void => {
    stopRecording?.();
    const pill = el("span", { cls: "setting-hotkey mod-active", text: "Press hotkey..." });
    list.appendChild(pill);
    const onKey = (event: KeyboardEvent): void => {
      // Nothing else of the page hears the key: not the search, and not Escape that would close the dialog
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        stop();
        return;
      }
      const hotkey = hotkeyOf(event, isMac);
      if (hotkey !== null && !isInUse(hotkey)) {
        stop();
        done(hotkey);
      }
    };
    const onPointer = (event: PointerEvent): void => {
      if (event.target !== pill) {
        stop();
      }
    };
    const stop = (): void => {
      stopRecording = null;
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
      pill.remove();
    };
    stopRecording = stop;
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
  };

  /** A switch, as Obsidian draws one */
  const toggle = (name: string, description: string, isOn: () => boolean, set: (on: boolean) => void): HTMLElement => {
    const box = el("div", { cls: "checkbox-container", attr: { role: "switch", tabindex: "0", "aria-label": name } });
    const show = (): void => {
      box.classList.toggle("is-enabled", isOn());
      box.setAttribute("aria-checked", String(isOn()));
    };
    const flip = (): void => {
      set(!isOn());
      show();
    };
    box.addEventListener("click", flip);
    box.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        flip();
      }
    });
    show();
    return el("div", { cls: "setting-item mod-toggle" }, [
      el("div", { cls: "setting-item-info" }, [el("div", { cls: "setting-item-name", text: name }), el("div", { cls: "setting-item-description", text: description })]),
      el("div", { cls: "setting-item-control" }, [box]),
    ]);
  };

  const lockRow = (lock: () => void): HTMLElement => {
    const button = el("button", { text: "Lock" });
    button.addEventListener("click", lock);
    return el("div", { cls: "setting-item" }, [
      el("div", { cls: "setting-item-info" }, [
        el("div", { cls: "setting-item-name", text: "Lock this site" }),
        el("div", { cls: "setting-item-description", text: "Forget the password on this device. The site asks for it again." }),
      ]),
      el("div", { cls: "setting-item-control" }, [button]),
    ]);
  };

  const heading = (name: string): HTMLElement => el("div", { cls: "setting-item setting-item-heading" }, [el("div", { cls: "setting-item-info" }, [el("div", { cls: "setting-item-name", text: name })])]);

  const close = (): void => {
    stopRecording?.();
    window.removeEventListener("keydown", onKey);
    modal.remove();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      close();
    }
  };
  const bg = el("div", { cls: "modal-bg" });
  const closeButton = iconButton(icons, "x", "Close", close);
  closeButton.classList.add("v2s-modal-close");
  const modal = el("div", { cls: "modal-container mod-dim v2s-modal" }, [
    bg,
    el("div", { cls: "modal v2s-settings" }, [
      closeButton,
      el("div", { cls: "modal-title", text: "Settings" }),
      el("div", { cls: "modal-content vertical-tab-content" }, [
        heading("Display"),
        toggle(
          "Readable line length",
          "Limit the width of a note, as the setting of Obsidian does. Off, a note is as wide as the window lets it be.",
          () => host.readable(),
          (on) => host.setReadable(on),
        ),
        ...(host.lock === null ? [] : [heading("Lock"), lockRow(host.lock)]),
        heading("Hotkeys"),
        ...(Object.keys(ACTIONS) as Action[]).map(hotkeyRow),
      ]),
    ]),
  ]);
  bg.addEventListener("click", close);
  window.addEventListener("keydown", onKey);
  document.body.appendChild(modal);
}
