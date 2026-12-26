/**
 * Where the files of a site go, and how the list on the left of the site
 * shows them. Nothing here touches the vault, so it is tested with plain
 * Node.js.
 */
import type { ExtraFile } from "../select/extra.ts";
import { fileAddress, type FileEntry, LOCKED_FILES } from "../site-format.ts";
import { assignIds, extensionOf } from "./ids.ts";

/**
 * What a file at a path of its own is named by, for its id: no path of the
 * vault starts with a slash, so this is never the name of a note or of a
 * file that a note uses, also when the path in the site is the same.
 */
export const OWN_PATH = "/";

interface SiteFiles {
  /** The id of each note and of each file the notes use, by its path in the vault */
  ids: Map<string, string>;
  /** The address of each file the notes use, by its path in the vault: where a link or an embed of a note leads */
  addresses: Map<string, string>;
  /** The files the notes use that are copied into `assets`: the path in the vault and the path in the site */
  copies: [from: string, to: string][];
  /** The files of the list on the left of the site, by id */
  entries: Record<string, FileEntry>;
}

/**
 * Lays out the files of a site.
 *
 * A file the notes use goes into `assets`, under its id, and the list shows
 * it at its path in the vault. A file at a path of its own lies at that path,
 * and the list shows it there. When the notes use such a file as well, it is
 * in the site once, at its own path: the notes lead there, and it is not
 * copied a second time. Named at two paths of its own, it is at both, and
 * the notes lead to the first.
 *
 * In a locked site no file lies at a path of its own, where everyone could
 * read it: each is a document of the data, locked, under a name made with a
 * key. The list still shows it at its path.
 *
 * @param notes the paths of the notes of the site
 * @param files the paths of the files the notes use
 * @param extra the files at a path of their own, in the order of their paths in the site
 * @param hash for a locked site: what makes the name of a file from its path, or from `OWN_PATH` and its path in the site
 */
export function layOutFiles(notes: readonly string[], files: readonly string[], extra: readonly ExtraFile[], hash?: (path: string) => string): SiteFiles {
  const isLocked = hash !== undefined;
  const used = new Set(files);
  /** The first path of its own of each file that the notes use as well */
  const ownPath = new Map<string, string>();
  for (const file of extra) {
    if (used.has(file.from) && !ownPath.has(file.from)) {
      ownPath.set(file.from, file.to);
    }
  }
  const alone = extra.filter((file) => ownPath.get(file.from) !== file.to);
  const ids = assignIds([...notes, ...files, ...alone.map((file) => OWN_PATH + file.to)], hash);
  const idOf = (key: string): string => ids.get(key) ?? "";
  /** Where a file is copied to under its id */
  const placeOf = (id: string, path: string): string => {
    const extension = extensionOf(path);
    return isLocked ? `${LOCKED_FILES}${id}.html` : `assets/${id}${extension === "" ? "" : `.${extension}`}`;
  };

  const addresses = new Map<string, string>();
  const copies: [string, string][] = [];
  const entries: Record<string, FileEntry> = {};
  for (const path of files) {
    const id = idOf(path);
    const own = ownPath.get(path);
    if (own !== undefined && !isLocked) {
      addresses.set(path, fileAddress(own));
      entries[id] = { p: own, a: own };
      continue;
    }
    const place = placeOf(id, path);
    addresses.set(path, place);
    copies.push([path, place]);
    entries[id] = { p: own ?? path, a: place };
  }
  for (const file of alone) {
    const id = idOf(OWN_PATH + file.to);
    const place = isLocked ? placeOf(id, file.to) : file.to;
    if (isLocked) {
      copies.push([file.from, place]);
    }
    entries[id] = { p: file.to, a: place };
    ids.delete(OWN_PATH + file.to);
  }
  return { ids, addresses, copies, entries };
}
