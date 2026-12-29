import { noteLines } from "../lines.ts";
import type { LockKeys } from "../lock.ts";
import { fileAddress, lineAddress, noteAddress, type NotePlace, readNoteAddress, type SiteGlobal, type SiteIndex, titleOf } from "../site-format.ts";
import { isAppleDevice } from "./apple.ts";
import { chosenTheme, el, iconButton, kept, loadData, openModal, setIcon } from "./dom.ts";
import { createFind } from "./find-in-files.ts";
import { addFolding, foldCallout, openCallouts, unfoldFor } from "./fold.ts";
import { createGoToFile } from "./go-to-file.ts";
import { graphView } from "./graph.ts";
import { dressEmbeds, dressLists, dressPdfs } from "./dress.ts";
import { ACTIONS, defaultsOf, hotkeyOf, isTyped, readHotkeys, sameHotkey, writeHotkeys, type Action, type Hotkey } from "./hotkeys.ts";
import { lineView } from "./line-view.ts";
import { lockAgain, lockedData, lockedFiles, openLocked } from "./lock.ts";
import { outlineView } from "./outline.ts";
import { classesOf, copyText, fileView, findHeading, headingText, noteBlocks, noteClassSetter, noteNodes, noteOfAddress, ownHeadings, propertiesView, sameAddress, savedAddress } from "./note.ts";
import { type Pressed, watchPreviews } from "./preview.ts";
import { closePrompt } from "./prompt.ts";
import { openSettings } from "./settings.ts";
import { pdfButton } from "./pdf.ts";
import { createStore } from "./store.ts";
import { readSideWidth, sideWidthOf } from "./side-width.ts";
import { readTextSize, TEXT_SIZE, textSizeOf } from "./text-size.ts";
import { watchSwipe, type Side } from "./swipe.ts";
import { buildTree, homeNote, treeView } from "./tree.ts";
import { zoomDiagrams } from "./zoom.ts";

/**
 * The script of the site. It draws a frame like that of Obsidian, with the
 * classes Obsidian uses, which the style sheet of the site and the CSS
 * snippets of a vault are written for: the tree of files on the left, the
 * note in the middle, the outline and the backlinks on the right.
 *
 * The address after index.html says which note is open: `#/<id>`,
 * `#/<id>/<heading>`, or `#/<id>:L12-L20` for lines of it. So the buttons of
 * the browser go back and forth between notes, and an address can be kept or
 * passed on.
 */

// The list of what there is comes with the page itself (index.html loads it as a script): the site starts with it
(window as unknown as { __site: SiteGlobal }).__site = {
  index: (index) => start(index, null),
  // A locked site: its list is opened with the password first (lock.ts)
  locked: (site) => openLocked(site, start),
};

/** @param keys the keys of a locked site, once it is opened: null for a site that everyone can read */
function start(index: SiteIndex, keys: LockKeys | null): void {
  /** The notes and the texts to search in. A document of the data of a locked site is opened first. */
  const store = createStore(keys === null ? loadData : async (path) => JSON.parse(await lockedData(keys, path)) as unknown, index.searchParts);
  /** The files of a locked site, which are opened before they are shown, or null */
  const locked = keys === null ? null : lockedFiles(keys, index);
  /** Takes the addresses of locked files from a note that was read, before the browser asks for them */
  const takeLocked =
    locked === null
      ? undefined
      : (root: ParentNode): void => {
          locked.take(root, (element) => {
            // The link that opens a PDF is made of the address of its frame
            if (element.classList.contains("v2s-pdf") && element.parentNode !== null) {
              dressPdfs(element.parentNode);
            }
          });
        };
  const icons = index.icons;
  const body = document.body;
  body.classList.add("v2s");

  // ---- Look: dark or light, as the device is set, until the reader chooses ----
  let theme = chosenTheme();
  const themeButton = iconButton(icons, "sun", "Dark or light", () => {
    theme = theme === "dark" ? "light" : "dark";
    kept.set("theme", theme);
    applyTheme();
  });
  /** What is told when the look changes: the graphs paint with its colors */
  const onLook = new Set<() => void>();
  const applyTheme = (): void => {
    body.classList.toggle("theme-dark", theme === "dark");
    body.classList.toggle("theme-light", theme !== "dark");
    setIcon(themeButton, icons, theme === "dark" ? "sun" : "moon", "Dark or light");
    onLook.forEach((tell) => tell());
  };
  applyTheme();
  // The device changes its look, as at night: the site follows it, unless the reader chose one
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (kept.get("theme") === null) {
      theme = chosenTheme();
      applyTheme();
    }
  });

  /** The id of the note that is shown, or empty */
  let current = "";
  const isMac = isAppleDevice();

  // ---- What is worked out once for the whole site ----
  const root = buildTree(index);
  /** The note the site opens with when the address names none */
  const firstId = homeNote(root, index) ?? "";
  // The note of the address is asked for now, before the frame and the rows of the files are made: it is on
  // its way while they are. It is shown at the end, when everything it is shown with is there.
  const opening = noteOfAddress(savedAddress(window.location.hash) ?? window.location.hash, firstId);
  if (index.notes[opening] !== undefined) {
    void store.note(opening);
  }
  /** For every note, the notes that link to it */
  const linkedFrom = new Map<string, string[]>();
  for (const [id, note] of Object.entries(index.notes)) {
    for (const to of note.l) {
      const from = linkedFrom.get(to);
      if (from === undefined) {
        linkedFrom.set(to, [id]);
      } else {
        from.push(id);
      }
    }
  }
  /** Opens a note, at a line of it or at its top: in this tab, or in a new one */
  const goToNote = (id: string, line: number | null, newTab: boolean): void => {
    const address = line === null ? noteAddress(id) : lineAddress(id, [line, line]);
    if (newTab) {
      window.open(new URL(address, window.location.href).href, "_blank", "noopener");
      return;
    }
    // The browser tells nothing of the address it has already
    if (sameAddress(address, window.location.hash)) {
      void show(readNoteAddress(address));
      return;
    }
    window.location.hash = address;
  };
  const goToFile = createGoToFile({ index, isMac, go: (id, newTab) => goToNote(id, null, newTab) });
  const find = createFind({ index, icons, isMac, partOf: store.part, load: store.loadParts, go: goToNote });

  // ---- Frame ----
  const triangle = icons["chevron-down"] ?? "";
  const openFolders = new Set<string>(readList(kept.get("folders")));
  const tree = treeView(root, index, triangle, openFolders, () => {
    kept.set("folders", JSON.stringify([...openFolders]));
  });
  const sizer = el("div", { cls: "markdown-preview-sizer markdown-preview-section" });
  const viewClass = index.viewClass;
  // A box of a task or of a property shows what the note says. It is not for ticking: nothing would keep the tick.
  document.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof HTMLInputElement && event.target.type === "checkbox" && event.target.closest(".markdown-rendered, .metadata-container") !== null) {
        event.preventDefault();
      }
    },
    true,
  );
  const scroller = el(
    "div",
    { cls: `markdown-preview-view markdown-rendered node-insert-event ${viewClass}` },
    [sizer],
  );
  /** The classes of the note that is shown (`cssclasses`) go on its view, as in Obsidian */
  const setNoteClasses = noteClassSetter(scroller);
  /** Where a note that was come back to is to be scrolled to, until the reader moves it or it has stood long enough */
  let putBack: number | null = null;
  new ResizeObserver(() => {
    // A note that is wider than the window, as with a wide diagram, is moved sideways by a finger as a whole.
    // The style sheet leaves that to the browser only where there is something to move: see the narrow window there.
    scroller.classList.toggle("v2s-wide", scroller.scrollWidth > scroller.clientWidth + 1);
    // A picture that arrives makes the note taller: the place is counted from its top, so it is set again
    if (putBack !== null) {
      scroller.scrollTop = putBack;
    }
  }).observe(sizer);
  for (const type of ["wheel", "touchstart", "keydown", "mousedown"]) {
    scroller.addEventListener(type, () => (putBack = null), { passive: true });
  }
  /** What the site adds to a note that Obsidian adds with script: to the note that is shown, and to the note of a link */
  const dress = (view: HTMLElement, canFoldLists: boolean): void => {
    dressLists(view, triangle, canFoldLists);
    dressEmbeds(view, icons["maximize-2"] ?? "");
    dressPdfs(view);
    zoomDiagrams(view);
  };
  const lines = lineView({
    scroller,
    sizer,
    address: (span) => lineAddress(current, span),
    pick(span) {
      const address = lineAddress(current, span);
      void copyText(new URL(address, window.location.href).href);
      if (!sameAddress(address, window.location.hash)) {
        picked = true;
        // In place of the address there is: choosing lines is not a step to go back by
        window.location.replace(address);
      }
    },
    reveal(target) {
      unfoldFor(sizer, target);
      openCallouts(sizer, target);
    },
  });
  /** True while the address is changing to lines the reader chose by their numbers */
  let picked = false;

  // ---- What the reader sets, kept by the browser: how large the text is, how wide a note is, and the keys ----
  // The text is as large as in an Obsidian that is set as it comes, until the reader sets another size
  let textSize = readTextSize(kept.get("text-size"));
  const applyTextSize = (): void => {
    if (textSize === TEXT_SIZE.normal) {
      body.style.removeProperty("--v2s-text-size");
    } else {
      body.style.setProperty("--v2s-text-size", `${String(textSize)}px`);
    }
  };
  applyTextSize();
  // A note is as wide as the window lets it be until the reader limits it, whatever Obsidian had
  let isReadable = kept.get("readable") === "1";
  scroller.classList.toggle("is-readable-line-width", isReadable);
  let hotkeys = readHotkeys(kept.get("hotkeys"), isMac);
  const settingsHost = {
    icons,
    isMac,
    hotkeys: () => hotkeys,
    setHotkeys(action: Action, keys: Hotkey[] | null) {
      hotkeys = { ...hotkeys, [action]: keys ?? defaultsOf(action, isMac) };
      kept.set("hotkeys", writeHotkeys(hotkeys, isMac));
    },
    lock: locked === null ? null : lockAgain,
    textSize: () => textSize,
    setTextSize(size: number | null) {
      textSize = size === null ? TEXT_SIZE.normal : textSizeOf(size);
      kept.set("text-size", String(textSize));
      // The numbers of the lines follow the note: they are put again when it changes its height (line-view.ts)
      applyTextSize();
    },
    readable: () => isReadable,
    setReadable(on: boolean) {
      isReadable = on;
      kept.set("readable", on ? "1" : "0");
      // The numbers of the lines follow the note, which changes its width
      scroller.classList.toggle("is-readable-line-width", on);
    },
  };
  const titleParent = el("div", { cls: "view-header-title-parent" });
  const title = el("div", { cls: "view-header-title" });
  /** The headings of the note that is shown, as the outline has them */
  let outlineHeadings: [number, string][] = [];
  const outline = outlineView({
    icons,
    isAllFolded: kept.get("outline") === "folded",
    keepAllFolded: (on) => kept.set("outline", on ? "folded" : "open"),
    go(at) {
      // The heading with this text, and of several with the same text the one that has as many of them before it.
      // A heading on the page that the list does not know, as one inside a callout, does not shift the others.
      const text = outlineHeadings[at]?.[1] ?? "";
      const before = outlineHeadings.slice(0, at).filter(([, other]) => other === text).length;
      const own = ownHeadings(sizer);
      const same = own.filter((h) => headingText(h) === text);
      const target = same[before] ?? same[0] ?? own[at];
      if (target !== undefined) {
        bring(target, "start");
      }
      closeOnNarrow();
    },
  });
  const backlinks = el("div");

  // ---- Graphs: the one of the note that is open, at the side, and the one of the whole site ----
  // A color is a variable of the style sheet of the site. An element is given it, and the browser says what it paints.
  const probe = el("span", { attr: { style: "display: none" } });
  body.appendChild(probe);
  const graphHost = {
    linksOf: (id: string): readonly string[] => index.notes[id]?.l ?? [],
    titleOf: (id: string): string => titleOf(index.notes[id]?.p ?? ""),
    color(variable: string, fallback: string): string {
      probe.style.color = `var(${variable}, ${fallback})`;
      return getComputedStyle(probe).color;
    },
  };
  const localGraph = graphView({
    ...graphHost,
    go(id) {
      window.location.hash = noteAddress(id);
    },
  });
  onLook.add(localGraph.repaint);
  const openGraph = (): void => {
    const whole = graphView({
      ...graphHost,
      go(id) {
        closeGraph();
        window.location.hash = noteAddress(id);
      },
    });
    const closeGraph = openModal(icons, "v2s-graph-modal", [whole.el], () => {
      onLook.delete(whole.repaint);
      whole.stop();
    });
    onLook.add(whole.repaint);
    whole.show(Object.keys(index.notes), current === "" ? null : current);
  };

  const pdf = pdfButton({
    index,
    locked,
    note: store.note,
    hidesProperties: () => sizer.querySelector(".mod-header > .metadata-container")?.classList.contains("is-collapsed") === true,
  });
  const left = el("div", { cls: "v2s-left" }, [
    el("div", { cls: "v2s-left-top" }, [el("div", { cls: "v2s-vault-name", text: index.name }), iconButton(icons, "file-search", "Go to file", goToFile.open), themeButton]),
    tree.el,
    el("div", { cls: "v2s-left-bottom" }, [iconButton(icons, "settings", "Settings", () => openSettings(settingsHost))]),
  ]);
  const right = el("div", { cls: "v2s-right" }, [
    el("div", { cls: "v2s-pane-title" }, [el("span", { text: "Outline" }), outline.button]),
    outline.el,
    el("div", { cls: "v2s-pane-title", text: "Backlinks" }),
    backlinks,
    el("div", { cls: "v2s-pane-title", text: "Graph" }),
    el("div", { cls: "v2s-local-graph" }, [localGraph.el]),
  ]);
  const main = el("div", { cls: "v2s-main" }, [
    el("div", { cls: "view-header" }, [
      iconButton(icons, "sidebar-left", "Files", () => toggle("left")),
      el("div", { cls: "view-header-title-container mod-at-start" }, [titleParent, title]),
      el("div", { cls: "view-actions" }, [
        pdf.el,
        iconButton(icons, "search", "Find in files", () => find.open()),
        iconButton(icons, "git-fork", "Graph of the site", openGraph),
        iconButton(icons, "sidebar-right", "Outline and backlinks", () => toggle("right")),
      ]),
    ]),
    el("div", { cls: "view-content" }, [el("div", { cls: "markdown-reading-view" }, [scroller])]),
  ]);
  // What darkens the note while it is moved aside, and takes the touch that moves it back
  const scrim = el("div", { cls: "v2s-scrim" });
  main.appendChild(scrim);
  /** The edge of a side on a wide window, which the reader moves to make the side wider or narrower */
  const sideHandle = (side: Side): HTMLElement =>
    el("div", {
      cls: `v2s-side-handle mod-${side}`,
      attr: { role: "separator", "aria-orientation": "vertical", "aria-label": side === "left" ? "Resize the files" : "Resize the outline and backlinks", tabindex: "0" },
    });
  const leftHandle = sideHandle("left");
  const rightHandle = sideHandle("right");
  const app = el("div", { cls: "v2s-app" }, [left, leftHandle, main, rightHandle, right]);
  body.appendChild(app);

  // ---- How wide the sides are on a wide window: as the reader moved their edges, kept by the browser ----
  // The width is set on the side itself: a variable of the whole page would have the browser work out the
  // styles of the note at every move. A window too narrow for it narrows the side (viewer.css), and a narrow
  // window, where a side lies under the note, gives it a width of its own.
  const paneOf = (side: Side): HTMLElement => (side === "left" ? left : right);
  /** Gives a side a width, or its default for null */
  const applyWidth = (side: Side, width: number | null): void => {
    if (width === null) {
      paneOf(side).style.removeProperty("--v2s-width");
    } else {
      paneOf(side).style.setProperty("--v2s-width", `${String(width)}px`);
    }
  };
  const keepWidth = (side: Side, width: number | null): void => {
    applyWidth(side, width);
    kept.set(`${side}-width`, width === null ? "" : String(width));
  };
  const watchHandle = (handle: HTMLElement, side: Side): void => {
    const widthNow = (): number => paneOf(side).getBoundingClientRect().width;
    /** How far a move to the right widens the side: the right side grows to the left */
    const sign = side === "left" ? 1 : -1;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }
      // No words are chosen while the edge moves
      event.preventDefault();
      const from = event.clientX;
      const start = widthNow();
      let width = sideWidthOf(start, window.innerWidth);
      let frame = 0;
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("is-moving");
      body.classList.add("v2s-resizing");
      const move = (moved: PointerEvent): void => {
        width = sideWidthOf(start + sign * (moved.clientX - from), window.innerWidth);
        // Once a frame: the note is laid out again at each width
        if (frame === 0) {
          frame = window.requestAnimationFrame(() => {
            frame = 0;
            applyWidth(side, width);
          });
        }
      };
      const end = (): void => {
        window.cancelAnimationFrame(frame);
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        handle.classList.remove("is-moving");
        body.classList.remove("v2s-resizing");
        if (width !== Math.round(start)) {
          keepWidth(side, width);
        }
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
    // A double click gives the side its width as it comes
    handle.addEventListener("dblclick", () => keepWidth(side, null));
    handle.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowLeft" ? -16 : event.key === "ArrowRight" ? 16 : 0;
      if (step !== 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        keepWidth(side, sideWidthOf(widthNow() + sign * step, window.innerWidth));
      }
    });
  };
  for (const [handle, side] of [
    [leftHandle, "left"],
    [rightHandle, "right"],
  ] as const) {
    applyWidth(side, readSideWidth(kept.get(`${side}-width`)));
    watchHandle(handle, side);
  }

  // ---- The two sides: next to the note on a wide window, under it on a narrow one, where the note moves aside for them ----
  const narrow = window.matchMedia("(max-width: 750px)");
  const shown = { left: false, right: false };
  /** The side a finger is uncovering or covering on a narrow window: it is seen, though it is not open yet or any more */
  let moving: Side | null = null;
  /**
   * The note that is open with the notes it links to and the notes that link
   * to it. Placed only while the side is seen: on a phone it mostly is not.
   */
  let graphOf: string | null = null;
  const drawLocalGraph = (): void => {
    if ((!shown.right && moving !== "right") || graphOf === current) {
      return;
    }
    graphOf = current;
    const around = index.notes[current] === undefined ? [] : [...new Set([current, ...(index.notes[current]?.l ?? []), ...(linkedFrom.get(current) ?? [])])];
    localGraph.show(around, current === "" ? null : current);
  };

  const applySides = (): void => {
    app.classList.toggle("v2s-show-left", shown.left);
    app.classList.toggle("v2s-show-right", shown.right);
    drawLocalGraph();
    body.classList.toggle("is-mobile", narrow.matches);
    body.classList.toggle("is-phone", narrow.matches);
  };
  const sidesForWidth = (): void => {
    shown.left = !narrow.matches && kept.get("left") !== "0";
    shown.right = !narrow.matches && kept.get("right") === "1";
    applySides();
  };
  const toggle = (side: "left" | "right"): void => {
    shown[side] = !shown[side];
    if (narrow.matches && shown[side]) {
      shown[side === "left" ? "right" : "left"] = false;
    }
    if (!narrow.matches) {
      kept.set(side, shown[side] ? "1" : "0");
    }
    applySides();
  };
  const closeOnNarrow = (): void => {
    if (narrow.matches && (shown.left || shown.right)) {
      shown.left = false;
      shown.right = false;
      applySides();
    }
  };
  scrim.addEventListener("click", closeOnNarrow);
  // Also for the note that is open already, whose address the browser tells nothing of
  tree.el.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a") !== null) {
      closeOnNarrow();
    }
  });

  // A finger moves the note aside. While it does, the place of the note is set on the note itself: a class
  // or a variable would have the browser work out the styles of the whole note at every move.
  const letGo = (): void => {
    moving = null;
    main.style.removeProperty("transform");
    scrim.style.removeProperty("opacity");
    app.classList.remove("v2s-moving", "v2s-moving-left", "v2s-moving-right");
  };
  const swipe = (): (() => void) =>
    watchSwipe(app, {
      open: () => (shown.left ? "left" : shown.right ? "right" : null),
      // As the style sheet has it, to the part of a pixel: the note ends where a button would put it
      width: (side) => (side === "left" ? left : right).getBoundingClientRect().width,
      begin(side) {
        moving = side;
        app.classList.add("v2s-moving", `v2s-moving-${side}`);
        drawLocalGraph();
      },
      move(shift, part) {
        main.style.transform = `translate3d(${String(shift)}px, 0, 0)`;
        scrim.style.opacity = String(part);
      },
      end(side, open) {
        letGo();
        shown.left = open && side === "left";
        shown.right = open && side === "right";
        applySides();
      },
    });
  // Fingers are watched only while the window is narrow: on a wide one nothing is asked of the browser
  let stopSwipe = narrow.matches ? swipe() : null;
  narrow.addEventListener("change", () => {
    stopSwipe?.();
    stopSwipe = narrow.matches ? swipe() : null;
    letGo();
    sidesForWidth();
  });
  sidesForWidth();

  // ---- Showing a note ----
  let drawing = 0;

  /** Scrolls to something in the note, after opening the folded headings and the closed callouts that hide it */
  const bring = (target: Element, block: ScrollLogicalPosition): void => {
    putBack = null;
    unfoldFor(sizer, target);
    openCallouts(sizer, target);
    target.scrollIntoView({ block });
  };

  /**
   * Shows a place in a note: a heading, or lines that are marked.
   *
   * @param isPicked true for lines the reader chose by their numbers: they are in sight already
   */
  const show = async (place: NotePlace, isPicked = false): Promise<void> => {
    const { id } = place;
    const turn = ++drawing;
    putBack = null;
    const note = index.notes[id];
    const file = index.files[id];
    const path = note?.p ?? file?.p;
    if (path === undefined) {
      // No name is left of the note that was shown: above the note, in the title of the page and in the list of files
      title.textContent = "";
      titleParent.textContent = "";
      document.title = index.name;
      tree.show(id);
      showNone([document.createTextNode("This note is not part of the site.")]);
      return;
    }
    // A note that is shown already is not drawn again for another place in it: what the reader folded stays folded
    if (id !== current && !(await draw(place, path, turn))) {
      return;
    }

    const state: unknown = window.history.state;
    if (isPlace(state) && state.id === id) {
      lines.mark(place.lines, false);
      // A note that is come back to with the buttons of the browser is where it was left, also when its address names a heading
      putBack = state.scroll;
      scroller.scrollTop = state.scroll;
      window.setTimeout(() => {
        if (turn === drawing) {
          putBack = null;
        }
      }, 4000);
    } else {
      goTo(place, isPicked);
    }
  };

  /**
   * Goes to lines of the note that is shown and marks them, or to a heading of it. Without either, and for
   * lines or a heading the note does not have, to its top.
   */
  const goTo = ({ heading, lines: span }: NotePlace, isPicked = false): void => {
    lines.mark(span, !isPicked);
    if (span !== null) {
      return;
    }
    const named = heading !== "" ? headingEl(heading) : null;
    if (named !== null) {
      bring(named, "start");
      flash(named);
    } else {
      scroller.scrollTop = 0;
    }
  };

  const flash = (target: Element): void => {
    target.classList.add("v2s-flash");
    window.setTimeout(() => target.classList.remove("v2s-flash"), 1600);
  };

  /** Draws a note into the page. False when it could not be, or another note was asked for meanwhile. */
  const draw = async (place: NotePlace, path: string, turn: number): Promise<boolean> => {
    const { id } = place;
    const note = index.notes[id];
    const file = index.files[id];
    /**
     * Says which note is shown: above the note, in the title of the page, and in the list of files. Only once
     * this turn is sure to be the one that is shown: a note that is still on its way when another one is asked
     * for leaves the name of the note that stays.
     */
    const putName = (): void => {
      const slash = path.lastIndexOf("/");
      titleParent.textContent = slash === -1 ? "" : path.slice(0, slash + 1);
      title.textContent = titleOf(path);
      document.title = `${titleOf(path)} - ${index.name}`;
      tree.show(id);
    };
    closeOnNarrow();

    // What stands above the note, its title and its properties, is one block; the blocks of the note follow it
    const header = el("div", { cls: "mod-header mod-ui" });
    const parts: Node[] = [header];
    let headings: [number, string][] = [];
    let noteLinesOf: ReturnType<typeof noteLines> = [];
    header.appendChild(el("div", { cls: "inline-title", text: titleOf(path) }));
    let classes: string[] = [];
    if (note === undefined && file !== undefined) {
      putName();
      // A locked file is opened first: what shows it gets an address of this page
      const address = locked === null ? fileAddress(file.a) : await locked.url(file.a).catch(() => "");
      if (turn !== drawing) {
        return false;
      }
      parts.push(fileView(address, path));
    } else {
      const page = await store.note(id);
      if (turn !== drawing) {
        return false;
      }
      putName();
      if (page === null) {
        // The note can be asked for again
        const again = el("a", { text: "Try again", attr: { href: "#", role: "button" } });
        again.addEventListener("click", () => void show(place));
        showNone([document.createTextNode("This note could not be loaded. "), again]);
        return false;
      }
      if (page.props.length > 0) {
        header.appendChild(propertiesView(page.props, icons));
      }
      const nodes = noteNodes(page.html, false, takeLocked);
      // Counted before the site adds what is not of the note, as the button that opens a PDF
      noteLinesOf = noteLines(nodes);
      parts.push(...noteBlocks(nodes));
      headings = page.h;
      classes = classesOf(page);
    }
    // The room of the numbers first: set after the note is in place, it would lay the new note out twice
    lines.set(noteLinesOf);
    sizer.replaceChildren(...parts);
    setNoteClasses(classes);
    current = id;
    pdf.show(id);
    dress(sizer, true);
    addFolding(sizer, triangle);
    drawOutline(headings);
    drawBacklinks(id);
    drawLocalGraph();
    return true;
  };

  /** Shows what is said in place of a note: nothing of the note before is left standing, as if it were this one */
  const showNone = (said: Node[]): void => {
    current = "";
    pdf.show("");
    sizer.replaceChildren(el("div", { cls: "v2s-empty" }, said));
    setNoteClasses([]);
    lines.set([]);
    drawOutline([]);
    backlinks.replaceChildren();
    drawLocalGraph();
  };

  /** The heading an address names: as it is written, or else as Obsidian would still find it */
  const headingEl = (heading: string): HTMLElement | null => findHeading(ownHeadings(sizer), headingText, heading);

  const drawOutline = (headings: [number, string][]): void => {
    outlineHeadings = headings;
    outline.draw(headings);
  };

  const drawBacklinks = (id: string): void => {
    const from = (linkedFrom.get(id) ?? [])
      .map((other) => ({ id: other, path: index.notes[other]?.p ?? "" }))
      .sort((a, b) => a.path.localeCompare(b.path));
    if (from.length === 0) {
      backlinks.replaceChildren(el("div", { cls: "pane-empty", text: "No backlinks found." }));
      return;
    }
    backlinks.replaceChildren(
      ...from.map((other) =>
        el("div", { cls: "tree-item" }, [
          el("a", { cls: "tree-item-self is-clickable", attr: { href: noteAddress(other.id) } }, [el("div", { cls: "tree-item-inner", text: titleOf(other.path) })]),
        ]),
      ),
    );
  };

  // ---- What can be done inside a note ----
  /** Does what a press on something in a note does, in the note that is shown and in that of a link */
  const pressed = (target: Element): Pressed => {
    const tag = target.closest("[data-v2s-tag]");
    if (tag !== null) {
      find.open(tag.getAttribute("data-v2s-tag") ?? "");
      return "leaves";
    }
    const copy = target.closest(".copy-code-button");
    if (copy !== null) {
      void copyText(copy.closest("pre")?.querySelector("code")?.textContent ?? "");
      return "stays";
    }
    const fold = target.closest(".callout.is-collapsible > .callout-title");
    if (fold !== null) {
      const callout = fold.parentElement;
      if (callout !== null) {
        foldCallout(callout, !callout.classList.contains("is-collapsed"));
      }
      return "stays";
    }
    const opener = target.closest(".markdown-embed-link");
    const embedded = opener?.closest("[data-v2s-open]")?.getAttribute("data-v2s-open");
    if (embedded !== null && embedded !== undefined) {
      window.location.hash = noteAddress(embedded);
      return "leaves";
    }
    return null;
  };
  sizer.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element) || pressed(target) !== null) {
      return;
    }
    // A link to the place the address names already, as a second press on a link to a heading of this note:
    // the browser tells nothing of it, so the place is gone to here. Not with a key held that opens a link elsewhere.
    const here = target.closest("a[href^='#/']")?.getAttribute("href") ?? "";
    if (here !== "" && current !== "" && readNoteAddress(here).id === current && sameAddress(here, window.location.hash) && !(event.ctrlKey || event.metaKey || event.shiftKey)) {
      event.preventDefault();
      putBack = null;
      goTo(readNoteAddress(here));
      return;
    }
    // A link inside the page that is not a note, as the one from a footnote: the address is left alone
    const anchor = target.closest("a[href^='#']");
    const href = anchor?.getAttribute("href") ?? "";
    if (anchor !== null && !href.startsWith("#/")) {
      event.preventDefault();
      const target = href.length > 1 ? sizer.querySelector(`[id="${CSS.escape(href.slice(1))}"]`) : null;
      if (target !== null) {
        bring(target, "center");
      }
    }
  });

  // A note is asked for when the pointer rests on a link to it, so that it is there at the click. Not for a
  // pointer that only passes: moving down the list of files would ask for every note in it.
  let resting = 0;
  const linked = (event: Event): string | undefined => {
    const href = event.target instanceof Element ? event.target.closest("a[href^='#/']")?.getAttribute("href") : null;
    const id = href === null || href === undefined ? undefined : readNoteAddress(href).id;
    return id !== undefined && index.notes[id] !== undefined ? id : undefined;
  };
  app.addEventListener(
    "mouseover",
    (event) => {
      window.clearTimeout(resting);
      const id = linked(event);
      if (id !== undefined) {
        resting = window.setTimeout(() => void store.note(id), 80);
      }
    },
    { passive: true },
  );
  // A finger that comes down on a link is about to open it
  app.addEventListener(
    "touchstart",
    (event) => {
      const id = linked(event);
      if (id !== undefined) {
        void store.note(id);
      }
    },
    { passive: true },
  );

  watchPreviews(app, {
    isNote: (id) => index.notes[id] !== undefined,
    load: store.note,
    dress: (view) => dress(view, false),
    press: pressed,
    prepare: takeLocked,
  });

  /** Changes what the history of the browser has for this place, which some browsers do not let a page opened from a file */
  const replaceState = (state: unknown, address?: string): void => {
    try {
      window.history.replaceState(state, "", address);
    } catch {
      // It stays as it was
    }
  };
  // Where a note is scrolled to is kept with its place in the history of the browser
  let noting = 0;
  scroller.addEventListener(
    "scroll",
    () => {
      window.clearTimeout(noting);
      noting = window.setTimeout(() => {
        // Not while the note is still being put back where it was: its place then is not the reader's.
        // Nor while another note is on its way: the address is that note's by then, and so is its place in the
        // history of the browser, which this place of the note that is still shown would be written into.
        if (current !== "" && putBack === null && noteOfAddress(window.location.hash, firstId) === current) {
          replaceState({ id: current, scroll: scroller.scrollTop });
        }
      }, 150);
    },
    { passive: true },
  );

  /** What the keys of each action start (hotkeys.ts): the same as its button */
  const run: Record<Action, () => void> = {
    files: goToFile.open,
    find: () => find.open(),
    left: () => toggle("left"),
    right: () => toggle("right"),
  };
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      // Only the dialog on top closes: one under it, as the settings, stays open. What it listens with is heard
      // after this, which the page listens with from its start.
      if (closePrompt()) {
        event.stopImmediatePropagation();
      }
      return;
    }
    const pressed = hotkeyOf(event, isMac);
    if (pressed === null || event.repeat) {
      return;
    }
    // A key that types is the reader's while they type
    const isTyping = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLElement && event.target.isContentEditable);
    if (isTyping && isTyped(pressed)) {
      return;
    }
    const action = (Object.keys(ACTIONS) as Action[]).find((each) => hotkeys[each].some((hotkey) => sameHotkey(hotkey, pressed)));
    if (action !== undefined) {
      event.preventDefault();
      run[action]();
    }
  });

  // ---- The address ----
  const route = (): void => {
    // What was not noted of the note before is not noted for this one
    window.clearTimeout(noting);
    // An address of another kind, as that of a footnote, is not a note: what is shown stays
    if (window.location.hash.length > 1 && !window.location.hash.startsWith("#/") && current !== "") {
      return;
    }
    const saved = savedAddress(window.location.hash);
    if (saved !== null) {
      // Asked for once: the page that is loaded again, or come back to, shows the note and saves nothing
      replaceState(window.history.state, saved);
    }
    const place = readNoteAddress(window.location.hash);
    const isPicked = picked;
    picked = false;
    const shown = show({ ...place, id: place.id !== "" ? place.id : firstId }, isPicked);
    if (saved !== null) {
      void shown.then(() => {
        if (current === place.id) {
          pdf.save();
        }
      });
    }
  };
  window.addEventListener("hashchange", route);
  route();
}

function isPlace(state: unknown): state is { id: string; scroll: number } {
  const place = state as { id?: unknown; scroll?: unknown } | null;
  return typeof place === "object" && place !== null && typeof place.id === "string" && typeof place.scroll === "number";
}

function readList(saved: string | null): string[] {
  try {
    const list: unknown = JSON.parse(saved ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
