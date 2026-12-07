import type { NotePage, SearchPart } from "../site-format.ts";
import { missingParts, type Haystack } from "./find.ts";
import type { Part } from "./text-search.ts";

/**
 * The notes and the texts to search in, as the site loads them: each when it
 * is asked for, once while it is on its way, and kept. Nothing here touches
 * the page, so it is tested with plain Node.js.
 */

/**
 * How many notes are kept. Not all that were ever asked for: a note is asked
 * for when the pointer only rests on a link to it, and a long visit to a
 * large site would hold hundreds that were never read.
 */
const MOST_PAGES = 60;
/** How many parts of the text to search in are loaded at a time: each is a frame, a page of its own, while it loads */
const PARTS_AT_A_TIME = 6;

/** What the store does, each a function of its own that can be handed on */
export interface Store {
  /** A note, loaded the first time it is asked for. Null when it could not be loaded: it is asked for again the next time. */
  note: (id: string) => Promise<NotePage | null>;
  /** The notes of a part of the text to search in, as they are now */
  part: (part: number) => Part;
  /** Asks for the parts of the text that are not there. Calls `arrived` as each one arrives, or could not be loaded. */
  loadParts: (arrived: () => void) => void;
}

function isPage(data: unknown): data is NotePage {
  const page = data as Partial<NotePage> | null;
  return typeof page === "object" && page !== null && typeof page.html === "string" && Array.isArray(page.props) && Array.isArray(page.h);
}

/** A part of the text to search in, as its document of the data holds it. Null for what is not one. */
function readPart(data: unknown): Haystack[] | null {
  if (!Array.isArray(data)) {
    return null;
  }
  const entries = (data as unknown[]).filter(
    (entry): entry is SearchPart[number] => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string" && typeof entry[2] === "number",
  );
  return entries.map(([id, text, lines]) => ({ id, text, lines }));
}

/**
 * @param read what a document of the data holds, by its path (`loadData` in dom.ts): it fails for one that cannot be loaded
 * @param partCount how many parts the text to search in has
 */
export function createStore(read: (path: string) => Promise<unknown>, partCount: number): Store {
  /** The notes that are loaded, the one used last at the end */
  const pages = new Map<string, NotePage>();
  /** The notes that are being loaded, so that one note is asked for once */
  const loading = new Map<string, Promise<void>>();
  /** The texts to search in, as they arrive: each part at its number, in whatever order they come */
  const textParts: Haystack[][] = [];
  /** The parts that could not be loaded the last time they were asked for: a search goes on without them */
  const failedParts = new Set<number>();
  /** What is told when a part of the text arrives, or could not be loaded, while the parts are being asked for */
  let onPart: (() => void)[] | null = null;

  const keepPage = (id: string, page: NotePage): void => {
    pages.delete(id);
    pages.set(id, page);
    for (const oldest of pages.keys()) {
      if (pages.size <= MOST_PAGES) {
        break;
      }
      pages.delete(oldest);
    }
  };

  const note = async (id: string): Promise<NotePage | null> => {
    if (!pages.has(id)) {
      let request = loading.get(id);
      if (request === undefined) {
        request = read(`data/n/${id}.html`).then(
          (data) => {
            if (isPage(data)) {
              keepPage(id, data);
            }
          },
          () => undefined,
        );
        loading.set(id, request);
      }
      await request;
      loading.delete(id);
    }
    const page = pages.get(id);
    if (page !== undefined) {
      // Used now: it is the last to give way
      keepPage(id, page);
    }
    return page ?? null;
  };

  const loadParts = (arrived: () => void): void => {
    if (onPart !== null) {
      onPart.push(arrived);
      return;
    }
    // A part that could not be loaded before is asked for again
    failedParts.clear();
    const missing = missingParts(textParts, partCount);
    if (missing.length === 0) {
      return;
    }
    const told = [arrived];
    onPart = told;
    // A few at a time, in the order of their numbers: a search goes through them in that order. Each part
    // is waited for by itself: one that cannot be loaded does not end the wait for the others.
    const next = (): Promise<void> => {
      const part = missing.shift();
      if (part === undefined) {
        return Promise.resolve();
      }
      return read(`data/s/${String(part)}.html`)
        .then(
          (data) => {
            const notes = readPart(data);
            if (notes !== null) {
              textParts[part] = notes;
            }
          },
          () => undefined,
        )
        .then(() => {
          if (textParts[part] === undefined) {
            failedParts.add(part);
          }
          told.forEach((tell) => tell());
        })
        .then(next);
    };
    void Promise.all(Array.from({ length: Math.min(PARTS_AT_A_TIME, missing.length) }, next)).then(() => {
      onPart = null;
    });
  };

  return {
    note,
    part: (part) => textParts[part] ?? (failedParts.has(part) ? null : undefined),
    loadParts,
  };
}
