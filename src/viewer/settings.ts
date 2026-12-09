import { el, iconButton, onPress, openModal, setIcon } from "./dom.ts";
import { ACTIONS, hotkeyOf, hotkeyText, isDefault, isInUse, sameHotkey, type Action, type Hotkey, type Hotkeys } from "./hotkeys.ts";
import { TEXT_SIZE } from "./text-size.ts";

export interface SettingsHost {
  icons: Record<string, string>;
  isMac: boolean;
  hotkeys(): Hotkeys;
  /** Keeps the keys of an action, or its defaults again for null */
  setHotkeys(action: Action, hotkeys: Hotkey[] | null): void;
  /** Forgets the password of a locked site and asks for it again: null for a site that is not locked */
  lock: (() => void) | null;
  /** True when a note is no wider than a line of readable length, as Obsidian has it */
  readable(): boolean;
  setReadable(on: boolean): void;
  /** The size of the text of the notes, in pixels */
  textSize(): number;
  /** Sets the size of the text, or its default again for null */
  setTextSize(size: number | null): void;
}

/**
 * The settings of the reader, in a dialog with the classes of the settings
 * of Obsidian: how large the text of a note is and how wide a note is, and
 * the keys that start what the site does. The browser keeps them, for this
 * reader only.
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
        onPress(remove, () => {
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
    onPress(box, flip);
    show();
    return el("div", { cls: "setting-item mod-toggle" }, [
      el("div", { cls: "setting-item-info" }, [el("div", { cls: "setting-item-name", text: name }), el("div", { cls: "setting-item-description", text: description })]),
      el("div", { cls: "setting-item-control" }, [box]),
    ]);
  };

  /** The size of the text, as the slider of Obsidian's Font size sets it, with the size it is at */
  const textSizeRow = (): HTMLElement => {
    const slider = el("input", {
      cls: "slider",
      attr: { type: "range", min: String(TEXT_SIZE.least), max: String(TEXT_SIZE.most), step: "1", "aria-label": "Font size" },
    });
    const value = el("span", { cls: "v2s-slider-value" });
    const restore = iconButton(icons, "rotate-ccw", "Restore default", () => {
      host.setTextSize(null);
      show();
    });
    const show = (): void => {
      const size = host.textSize();
      slider.value = String(size);
      // How far the slider is filled: the browsers the site is made for do not all draw that
      slider.style.setProperty("--v2s-slider-at", String((size - TEXT_SIZE.least) / (TEXT_SIZE.most - TEXT_SIZE.least)));
      value.textContent = `${String(size)}px`;
      restore.classList.toggle("v2s-hidden", size === TEXT_SIZE.normal);
    };
    slider.addEventListener("input", () => {
      host.setTextSize(Number(slider.value));
      show();
    });
    show();
    return el("div", { cls: "setting-item mod-slider" }, [
      el("div", { cls: "setting-item-info" }, [
        el("div", { cls: "setting-item-name", text: "Font size" }),
        el("div", { cls: "setting-item-description", text: "The size of the text of the notes, in pixels." }),
      ]),
      el("div", { cls: "setting-item-control" }, [restore, value, slider]),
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

  openModal(
    icons,
    "v2s-settings",
    [
      el("div", { cls: "modal-title", text: "Settings" }),
      el("div", { cls: "modal-content vertical-tab-content" }, [
        heading("Display"),
        textSizeRow(),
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
    ],
    () => stopRecording?.(),
  );
}
