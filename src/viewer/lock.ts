import { canLock, fromBase64, lockKeys, type LockKeys, masterKey, toBase64, unlock, unlockText } from "../lock.ts";
import { LOCKED_FILES, LOCKED_INDEX, LOCKED_SNIPPETS, LOCKED_STYLES, type LockedSite, type SiteIndex } from "../site-format.ts";
import { chosenTheme, el, loadData } from "./dom.ts";

/**
 * The page of a locked site: it asks for the password, opens the list of
 * what there is with it, and from then on opens each note, picture and file
 * as it is asked for. Nothing of the site is shown before, and nothing can
 * be: every file is locked (lock.ts).
 */

/** What the browser keeps of a site that the reader had it remember: the key the password gives, which opens this site and nothing else */
const keyName = (site: LockedSite): string => "v2s:key:" + site.salt;

function storedKey(site: LockedSite): string | null {
  try {
    return window.sessionStorage.getItem(keyName(site)) ?? window.localStorage.getItem(keyName(site));
  } catch {
    return null;
  }
}

/** @param forLong on this device until the reader locks the site again; else until the tab is closed */
function storeKey(site: LockedSite, key: string, forLong: boolean): void {
  try {
    (forLong ? window.localStorage : window.sessionStorage).setItem(keyName(site), key);
  } catch {
    // Not kept: the password is asked for the next time
  }
}

/** Forgets every key this browser keeps for sites at this address, and asks for the password again */
export function lockAgain(): void {
  for (const store of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      const mine = store();
      for (const name of Object.keys(mine)) {
        if (name.startsWith("v2s:key:")) {
          mine.removeItem(name);
        }
      }
    } catch {
      // Nothing was kept there
    }
  }
  window.location.reload();
}

/** What a document of the data of a locked site holds, opened */
export async function lockedData(keys: LockKeys, path: string): Promise<string> {
  const held = await loadData(path);
  if (typeof held !== "string") {
    throw new Error("Could not read " + path);
  }
  return unlockText(keys, path, held);
}

async function opened(site: LockedSite, master: Uint8Array<ArrayBuffer>): Promise<{ keys: LockKeys; index: SiteIndex }> {
  const keys = await lockKeys(master);
  return { keys, index: JSON.parse(await unlockText(keys, LOCKED_INDEX, site.index)) as SiteIndex };
}

/**
 * Opens a locked site: with the key the browser kept, or with the password
 * the reader gives. Then the style sheets of the formulas and of the CSS
 * snippets are taken in, which are locked as well, and the site starts.
 */
export function openLocked(site: LockedSite, start: (index: SiteIndex, keys: LockKeys) => void): void {
  const body = document.body;
  body.classList.add("v2s-lock-page", chosenTheme() === "dark" ? "theme-dark" : "theme-light");

  const go = async (found: { keys: LockKeys; index: SiteIndex }): Promise<void> => {
    try {
      const sheet = el("style", { attr: { "data-v2s": "" }, text: await lockedData(found.keys, LOCKED_STYLES) });
      // Before the sheet of the site, as the page of a site that is not locked has it
      const own = document.querySelector('link[href="app/viewer.css"]');
      (own?.parentNode ?? document.head).insertBefore(sheet, own);
    } catch {
      // Without it a formula is drawn with other fonts, and can still be read
    }
    if (found.index.snippets) {
      try {
        // After the sheet of the site, as the page of a site that is not locked has them
        document.head.appendChild(el("style", { attr: { "data-v2s": "" }, text: await lockedData(found.keys, LOCKED_SNIPPETS) }));
      } catch {
        // Without them the notes have the look of the site
      }
    }
    body.classList.remove("v2s-lock-page", "theme-dark", "theme-light");
    body.querySelector(".v2s-lock")?.remove();
    start(found.index, found.keys);
  };

  const ask = (): void => {
    const input = el("input", { cls: "v2s-lock-input", attr: { type: "password", autocomplete: "current-password", placeholder: "Password", "aria-label": "Password" } });
    const remember = el("input", { attr: { type: "checkbox", id: "v2s-lock-remember" } });
    remember.checked = true;
    const button = el("button", { cls: "v2s-lock-button", text: "Unlock", attr: { type: "submit" } });
    const said = el("div", { cls: "v2s-lock-said", attr: { role: "alert" } });
    const form = el("form", { cls: "v2s-lock-form" }, [
      el("div", { cls: "v2s-lock-mark", attr: { "aria-hidden": "true" } }, [lockMark()]),
      el("div", { cls: "v2s-lock-title", text: "This site is locked" }),
      el("div", { cls: "v2s-lock-text", text: "Give the password to read it." }),
      input,
      el("label", { cls: "v2s-lock-remember", attr: { for: "v2s-lock-remember" } }, [remember, document.createTextNode(" Remember on this device")]),
      button,
      said,
    ]);
    if (!canLock()) {
      input.disabled = true;
      button.disabled = true;
      said.textContent = "This browser gives the page nothing to open the lock with: a site from a web server needs an address with https.";
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (input.value === "" || button.disabled) {
        return;
      }
      button.disabled = true;
      said.textContent = "Unlocking...";
      void (async () => {
        let found: { keys: LockKeys; index: SiteIndex };
        try {
          const master = await masterKey(input.value, site.salt, site.rounds);
          found = await opened(site, master);
          storeKey(site, toBase64(master), remember.checked);
        } catch {
          button.disabled = false;
          said.textContent = "That is not the password.";
          input.select();
          return;
        }
        await go(found);
      })();
    });
    body.appendChild(el("div", { cls: "v2s-lock" }, [form]));
    input.focus();
  };

  const key = storedKey(site);
  if (key === null || !canLock()) {
    ask();
    return;
  }
  void (async () => {
    let found: { keys: LockKeys; index: SiteIndex };
    try {
      found = await opened(site, fromBase64(key));
    } catch {
      // The key of a site that was here before, built with another password
      ask();
      return;
    }
    await go(found);
  })();
}

/** What a browser shows a file as, by the ending of its name. A page of HTML is given as text: opened as a page, it would run with the key of the site in its reach. */
const KINDS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  flac: "audio/flac",
  "3gp": "audio/3gpp",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  pdf: "application/pdf",
  txt: "text/plain;charset=utf-8",
  md: "text/plain;charset=utf-8",
  json: "text/plain;charset=utf-8",
  csv: "text/plain;charset=utf-8",
  html: "text/plain;charset=utf-8",
  htm: "text/plain;charset=utf-8",
};

/** How many files are opened at a time: each is a frame, a page of its own, while it loads */
const FILES_AT_A_TIME = 4;

/** The kind of a file, by the ending of its name */
export function kindOf(path: string): string {
  return KINDS[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
}

export interface LockedFiles {
  /** A file, opened */
  blob(place: string): Promise<Blob>;
  /** The address of a file, opened, for this page: one that the browser makes for what the page holds */
  url(place: string): Promise<string>;
  /**
   * Takes from the elements under `root` every address of a locked file,
   * before the browser asks for it, and gives each the address of the
   * opened file when it is there.
   *
   * @param filled told of an element that has its address now
   */
  take(root: ParentNode, filled?: (element: Element) => void): void;
}

/** The pictures and other files of a locked site: each is opened when it is asked for, once */
export function lockedFiles(keys: LockKeys, index: SiteIndex): LockedFiles {
  const paths = new Map(Object.values(index.files).map((file) => [file.a, file.p]));
  const files = new Map<string, Promise<{ blob: Blob; address: string }>>();
  const waiting: (() => void)[] = [];
  let running = 0;
  const turn = async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= FILES_AT_A_TIME) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    running++;
    try {
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
  const nameOf = (place: string): string => {
    const path = paths.get(place) ?? "";
    return path.slice(path.lastIndexOf("/") + 1);
  };
  const file = (place: string): Promise<{ blob: Blob; address: string }> => {
    let made = files.get(place);
    if (made === undefined) {
      made = turn(async () => {
        const held = await loadData(place);
        if (typeof held !== "string") {
          throw new Error("Could not read " + place);
        }
        const bytes = await unlock(keys, place, fromBase64(held));
        const blob = new Blob([bytes], { type: kindOf(nameOf(place)) });
        return { blob, address: URL.createObjectURL(blob) };
      });
      files.set(place, made);
      // Asked for again the next time, should it not have come
      made.catch(() => files.delete(place));
    }
    return made;
  };
  const url = async (place: string): Promise<string> => (await file(place)).address;
  const take = (root: ParentNode, filled?: (element: Element) => void): void => {
    for (const name of ["src", "href", "poster"]) {
      for (const element of Array.from(root.querySelectorAll(`[${name}^="${LOCKED_FILES}"]`))) {
        const place = (element.getAttribute(name) ?? "").split("#")[0] ?? "";
        element.removeAttribute(name);
        if (!paths.has(place)) {
          continue;
        }
        if (element.localName === "a" && kindOf(nameOf(place)) === "application/octet-stream") {
          // What the browser cannot show is saved under its name
          element.setAttribute("download", nameOf(place));
        }
        void url(place).then(
          (address) => {
            element.setAttribute(name, address);
            filled?.(element);
          },
          () => undefined,
        );
      }
    }
  };
  return { blob: async (place) => (await file(place)).blob, url, take };
}

/** A padlock, drawn here: the page that asks for the password has no icons, which are locked with the rest */
function lockMark(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("width", "32");
  svg.setAttribute("height", "32");
  const shackle = document.createElementNS(ns, "path");
  shackle.setAttribute("d", "M10 14v-3.5a6 6 0 0 1 12 0V14");
  shackle.setAttribute("fill", "none");
  shackle.setAttribute("stroke", "currentColor");
  shackle.setAttribute("stroke-width", "2.6");
  shackle.setAttribute("stroke-linecap", "round");
  const body = document.createElementNS(ns, "rect");
  for (const [name, value] of [["x", "6"], ["y", "13.5"], ["width", "20"], ["height", "15"], ["rx", "4"], ["fill", "currentColor"]]) {
    body.setAttribute(name, value);
  }
  svg.append(shackle, body);
  return svg;
}
