import type { PdfJob, PdfNews } from "../pdf/job.ts";
import { type NotePage, PDF_FILE_PAGE, PDF_PAGE, type SiteIndex, titleOf } from "../site-format.ts";
import { el, iconButton, loadData } from "./dom.ts";
import { severalAtATime } from "../build/workers.ts";
import { fromBase64 } from "../lock.ts";
import { kindOf, type LockedFiles } from "./lock.ts";
import { noteNodes } from "./note.ts";

/**
 * The button that saves the note that is open as a PDF.
 *
 * The PDF is made here, in the browser of the reader, when the button is
 * pressed: nothing is made before, and nothing is sent anywhere. What makes
 * it (src/pdf) is a page of its own, loaded in a frame that is not seen, only
 * then: a reader who wants no PDF never loads it.
 */

/** How long a file for the PDF may take: large ones, on a device that is slow, and the reader sees that it is worked on */
const WAIT = 60_000;
/** So many pictures are read at the same time */
const AT_A_TIME = 4;

interface PdfHost {
  index: SiteIndex;
  /** The files of a locked site, or null for a site that everyone can read */
  locked: LockedFiles | null;
  note(id: string): Promise<NotePage | null>;
  /** True when the reader has folded the properties of the note that is shown: they are left out then */
  hidesProperties(): boolean;
}

export interface PdfButton {
  el: HTMLElement;
  /** Says which note is open: the button is there for one that may be saved. Empty for none. */
  show(id: string): void;
  /** Starts, as the button does */
  save(): void;
}

/** What went wrong, or is missing, in words for the reader: beside the note, for a while */
function tell(text: string): void {
  document.querySelector(".v2s-said")?.remove();
  const said = el("div", { cls: "v2s-said", text, attr: { role: "status" } });
  document.body.appendChild(said);
  window.setTimeout(() => said.remove(), 7000);
}

export function pdfButton(host: PdfHost): PdfButton {
  const { index } = host;
  const NAME = "Save as PDF";
  let current = "";
  let stop: (() => void) | null = null;
  let started = 0;
  const button = iconButton(index.icons, "file-down", NAME, () => {
    if (stop === null) {
      save();
    } else if (performance.now() - started > 600) {
      // Not the second press of a reader who presses twice
      stop();
    }
  });
  button.classList.add("v2s-pdf-button");
  const say = (part: number | null): void => {
    button.classList.toggle("is-working", part !== null);
    button.setAttribute("aria-label", part === null ? NAME : "Making the PDF. Press to stop.");
    button.style.setProperty("--v2s-part", String(part ?? 0));
  };

  const save = (): void => {
    const id = current;
    const path = index.notes[id]?.p;
    if (path === undefined || !hasPdf(index, id) || stop !== null) {
      return;
    }
    const title = titleOf(path);
    const ending = new AbortController();
    const { signal } = ending;
    stop = () => ending.abort();
    started = performance.now();
    say(0);
    void (async () => {
      try {
        const page = await host.note(id);
        if (page === null) {
          throw new Error("the note could not be loaded");
        }
        const { pictures, names, missing } = await filesOf(page, host);
        signal.throwIfAborted();
        const job: PdfJob = {
          id,
          title,
          note: host.hidesProperties() ? { ...page, props: [] } : page,
          icons: index.icons,
          viewClass: index.viewClass,
          sheets: sheetsOfPage(),
          pictures,
          names,
          site: openAddress(window.location),
          hasFiles: host.locked === null,
        };
        const made = await make(job, signal, say);
        download(made, `${title}.pdf`);
        if (missing > 0) {
          tell(`${missing === 1 ? "One picture" : `${String(missing)} pictures`} could not be read, and the PDF has the name in its place. A site that is opened from a file may not hold its pictures for this: on a web server they are there.`);
        }
      } catch (error) {
        if (!signal.aborted) {
          console.error(error);
          tell(`The PDF could not be made: ${error instanceof Error ? error.message : String(error)}.`);
        }
      } finally {
        stop = null;
        say(null);
      }
    })();
  };

  return {
    el: button,
    show(id) {
      current = id;
      button.classList.toggle("v2s-gone", !hasPdf(index, id));
    },
    save,
  };
}

/** True for a note that the site was built to give as a PDF */
export function hasPdf(index: SiteIndex, id: string): boolean {
  const note = index.notes[id];
  return index.pdf === true && note !== undefined && note.x !== true;
}

/** The style sheets the notes of this page have, in their order: those of the site, and nothing an extension of the browser has put here */
function sheetsOfPage(): PdfJob["sheets"] {
  return Array.from(document.querySelectorAll('link[rel="stylesheet"][href^="app/"], style[data-v2s]')).map((sheet) =>
    sheet.localName === "style" ? { text: sheet.textContent } : { address: sheet.getAttribute("href") ?? "" },
  );
}

/**
 * The address others can open the site at, for the links to other notes, or
 * null when it is only of this device or of its network: a file, a server on
 * this device, a name or a number of a network at home.
 */
export function openAddress({ protocol, hostname, origin, pathname }: Pick<Location, "protocol" | "hostname" | "origin" | "pathname">): string | null {
  const isOfNetwork = /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^\[|\.(local|localhost|internal|lan|home|arpa)$/.test(hostname);
  return (protocol === "https:" || protocol === "http:") && hostname.includes(".") && !isOfNetwork ? origin + pathname : null;
}

/** The pictures of a note as the files they are, and the names of its other files, by the address the note has them at */
async function filesOf(page: NotePage, { index, locked }: PdfHost): Promise<{ pictures: Map<string, Blob>; names: Map<string, string>; missing: number }> {
  const files = new Map(Object.values(index.files).map((file) => [file.a, file]));
  const addresses = new Set<string>();
  const names = new Map<string, string>();
  noteNodes(page.html, false, (root) => {
    for (const element of Array.from(root.querySelectorAll("[src]"))) {
      const address = element.getAttribute("src") ?? "";
      const file = files.get(address) ?? files.get(decoded(address.split("#")[0] ?? ""));
      if (file !== undefined) {
        names.set(address, titleOf(file.p));
      }
      if (element.localName === "img" && !address.startsWith("data:")) {
        addresses.add(address);
      }
    }
    // Only asked what it uses: nothing of it is fetched
    root.replaceChildren();
  });
  const pictures = new Map<string, Blob>();
  let missing = 0;
  const wanted = [...addresses];
  await severalAtATime(wanted.length, AT_A_TIME, async (at) => {
    const address = wanted[at];
    const file = files.get(address) ?? files.get(decoded(address));
    try {
      if (locked !== null && file !== undefined) {
        pictures.set(address, await locked.blob(file.a));
      } else if (window.location.protocol === "file:" && file?.d !== undefined) {
        pictures.set(address, await copyOf(file.d, file.p));
      } else {
        const answer = await fetch(address);
        if (!answer.ok) {
          throw new Error(String(answer.status));
        }
        pictures.set(address, await answer.blob());
      }
    } catch {
      missing++;
    }
  });
  return { pictures, names, missing };
}

const decoded = (address: string): string => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};

/** A picture from its copy among the documents of the data: a page opened from a file may show a picture, and may not read it */
async function copyOf(place: string, path: string): Promise<Blob> {
  const held = await loadData(place, WAIT);
  if (typeof held !== "string") {
    throw new Error("Could not read " + place);
  }
  return new Blob([fromBase64(held)], { type: kindOf(path) });
}

/** Has the PDF made in a frame of its own, which is taken away with all it holds when it is done or the reader stops it */
function make(job: PdfJob, signal: AbortSignal, onPart: (part: number) => void): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const frame = el("iframe", { cls: "v2s-pdf-frame", attr: { src: window.location.protocol === "file:" ? PDF_FILE_PAGE : PDF_PAGE, "aria-hidden": "true", tabindex: "-1" } });
    let late = 0;
    const end = (): void => {
      window.removeEventListener("message", onMessage);
      signal.removeEventListener("abort", onStop);
      window.clearTimeout(late);
      frame.remove();
    };
    const onStop = (): void => {
      end();
      reject(new Error("stopped"));
    };
    const fail = (): void => {
      end();
      reject(new Error("what makes it could not be loaded"));
    };
    late = window.setTimeout(fail, WAIT);
    const onMessage = (event: MessageEvent): void => {
      if (event.source === null || event.source !== frame.contentWindow) {
        return;
      }
      const news = event.data as PdfNews;
      if (news.vaultToSitePdf === "ready") {
        window.clearTimeout(late);
        // To the page that is in the frame now, which is that of the site: a page from a file has no origin to name
        frame.contentWindow?.postMessage({ vaultToSitePdfJob: job }, window.location.protocol === "file:" ? "*" : window.location.origin);
      } else if (news.vaultToSitePdf === "progress") {
        onPart(news.part);
      } else if (news.vaultToSitePdf === "done") {
        end();
        resolve(news.file);
      } else {
        end();
        reject(new Error(news.why));
      }
    };
    window.addEventListener("message", onMessage);
    signal.addEventListener("abort", onStop);
    document.body.appendChild(frame);
  });
}

function download(file: Blob, name: string): void {
  const address = URL.createObjectURL(file);
  const link = el("a", { attr: { href: address, download: name } });
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari on a phone asks the reader first, and reads the file after that
  window.setTimeout(() => URL.revokeObjectURL(address), 120_000);
}
