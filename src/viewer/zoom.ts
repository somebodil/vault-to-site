/*! The zoom controls of a diagram follow Pele (github.com/obsidianmd/pele), under the MIT License:
 * Copyright (c) 2026 kepano. Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished
 * to do so, subject to the following conditions: The above copyright notice and this permission notice
 * shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS
 * IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
 * TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE. */

/**
 * The zoom of a diagram, as Obsidian has it.
 *
 * Obsidian draws a Mermaid diagram with Pele, a renderer of its own. A
 * diagram that is drawn smaller than its size, to fit its place, gets
 * buttons to zoom in, to zoom out and to go back, and can be zoomed with
 * the keys, with Ctrl and the wheel, with two fingers, and moved by
 * dragging it while it is zoomed. All that is done by the script of Pele,
 * which the site does not have: the buttons came with the drawing, and did
 * nothing. This does what Pele does (MIT, github.com/obsidianmd/pele), for
 * the width the diagram has on the site.
 */

export interface Size {
  width: number;
  height: number;
}

/** The part of a diagram that is seen: x, y, width and height, as a `viewBox` has them */
export interface Seen {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a step of a key multiplies the scale with. A button makes two steps. */
const STEP = 1.25;
/** How far an arrow key moves a zoomed diagram, in pixels on the screen */
const ARROW = 48;
/** The room the buttons keep from the diagram when it gives way to them, in pixels */
const GAP = 4;
/** A diagram is zoomed to at most three times its own size, or to the scale it is drawn at when that is more */
const MOST = 3;

/**
 * The part of a diagram that is seen at a scale, from a corner that is
 * asked for: as much as the place holds, kept inside the diagram. Where the
 * place is larger than the diagram, the diagram stays inside the place.
 *
 * @param whole the size of the diagram itself
 * @param place the size of what it is seen in, on the screen
 */
export function seenAt(whole: Size, place: Size, scale: number, x: number, y: number): Seen {
  const width = place.width / scale;
  const height = place.height / scale;
  const keep = (at: number, seen: number, all: number): number => (seen >= all ? Math.min(Math.max(at, all - seen), 0) : Math.min(Math.max(at, 0), all - seen));
  return { x: keep(x, width, whole.width), y: keep(y, height, whole.height), width, height };
}

/** A scale that is asked for, kept between the one the diagram fits at and the largest */
export function scaleWithin(wanted: number, fit: number): number {
  return Math.min(Math.max(wanted, fit), Math.max(fit, MOST));
}

const CONTROLS_STYLE =
  "--_bg:var(--pele-bg,#fff);--_fg:var(--pele-fg,#1f1f1f);--_b:var(--pele-border,#8a8a8a);position:absolute;top:var(--pele-zoom-top,8px);right:var(--pele-zoom-right,8px);bottom:var(--pele-zoom-bottom,auto);left:var(--pele-zoom-left,auto);display:flex;flex-direction:column;gap:2px;padding:2px;width:auto;max-width:none;border:1px solid var(--_b);border-radius:var(--pele-radius,4px);background:var(--_bg);color:var(--_fg);line-height:0";
const BUTTON_STYLE =
  "appearance:none;display:grid;place-items:center;width:24px;height:24px;margin:0;padding:0;border:0;border-radius:calc(var(--pele-radius,4px) - 1px);background:transparent;color:inherit;font:inherit;cursor:var(--pele-zoom-cursor,pointer)";
const SVG = "http://www.w3.org/2000/svg";

type Button = "in" | "out" | "reset";
const BUTTONS: Record<Button, { label: string; path: string }> = {
  in: { label: "Zoom in", path: "M5 12h14M12 5v14" },
  out: { label: "Zoom out", path: "M5 12h14" },
  reset: { label: "Reset zoom", path: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" },
};

/** Sets a property of the inline style of what Pele drew, as Pele does: an empty value takes it away */
function put(target: HTMLElement | SVGElement, name: string, value: string): void {
  target.style.setProperty(name, value);
}

/** A pinch of two fingers on a trackpad in Safari, which it tells of as gestures of its own */
interface Gesture extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

interface Zoom {
  /** Says that the place of the diagram changed its size */
  resized(): void;
}

/**
 * Makes a diagram that Obsidian drew zoom as it does there: the diagram is
 * the first child of `place`, an element with the class `mermaid`. Null for
 * a place without a diagram.
 */
function zoomDiagram(place: HTMLElement): Zoom | null {
  const first = place.firstElementChild;
  if (!(first instanceof SVGSVGElement)) {
    return null;
  }
  const svg = first;
  const whole: Size = { width: Number(svg.getAttribute("width")) || 0, height: Number(svg.getAttribute("height")) || 0 };

  // What the script of Pele had done to the drawing for the width of the build is undone: the buttons it put on,
  // and the width it took from the diagram so that the buttons would not cover its words. Pele draws a diagram
  // at the whole width of its place.
  for (const old of Array.from(place.querySelectorAll(":scope > .pele-zoom"))) {
    old.remove();
  }
  if (svg.style.marginRight !== "") {
    put(svg, "max-width", "100%");
    put(svg, "margin-right", "");
  }
  put(svg, "touch-action", "");
  svg.removeAttribute("tabindex");

  const own = { width: svg.style.width, height: svg.style.height, maxWidth: svg.style.maxWidth, margin: svg.style.margin, display: svg.style.display };
  /** The size the diagram is drawn at when it is not zoomed */
  let shown: Size = { width: 0, height: 0 };
  /** Where a zoomed diagram is seen: its place, when that is larger than the diagram */
  let area: Size = { width: 0, height: 0 };
  let grows = false;
  /** The margin that takes a diagram that grows over the padding of its place */
  let margin = "";
  /** The width the diagram gave the buttons, and what it had before */
  let gaveWay: { before: [string, string]; after: [string, string] } | null = null;
  /** The scale, or 0 while the diagram is not zoomed */
  let scale = 0;
  let x = 0;
  let y = 0;
  let size = 0;
  let controls: HTMLElement | null = null;
  const buttons = new Map<Button, HTMLButtonElement>();

  const fit = (): number => (whole.width > 0 && shown.width > 0 ? shown.width / whole.width : 1);
  const canZoom = (): boolean => whole.width > 0 && fit() < 0.999;
  const now = (): number => (scale === 0 ? fit() : scale);

  /** Asks the page for the sizes, unless the diagram is zoomed: then they are those of before */
  const measure = (): void => {
    if (scale !== 0) {
      return;
    }
    const box = svg.getBoundingClientRect();
    shown = { width: box.width, height: box.height };
    area = { width: Math.max(shown.width, place.clientWidth), height: Math.max(shown.height, place.clientHeight) };
    grows = area.width > shown.width + 1 || area.height > shown.height + 1;
    if (!grows) {
      area = shown;
    }
    const style = getComputedStyle(place);
    margin = ["top", "right", "bottom", "left"].map((side) => `${String(-(parseFloat(style.getPropertyValue(`padding-${side}`)) || 0))}px`).join(" ");
  };

  const drawControls = (): void => {
    const can = canZoom();
    if (controls === null) {
      if (!can) {
        return;
      }
      controls = document.createElement("div");
      controls.className = "pele pele-zoom";
      controls.setAttribute("style", CONTROLS_STYLE);
      for (const which of ["in", "out", "reset"] as const) {
        const { label, path } = BUTTONS[which];
        const button = document.createElement("button");
        button.type = "button";
        button.className = `pele-zoom-${which}`;
        button.setAttribute("style", BUTTON_STYLE);
        button.setAttribute("aria-label", label);
        button.title = label;
        const icon = document.createElementNS(SVG, "svg");
        for (const [name, value] of Object.entries({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) {
          icon.setAttribute(name, value);
        }
        const line = document.createElementNS(SVG, "path");
        line.setAttribute("d", path);
        icon.appendChild(line);
        button.appendChild(icon);
        button.addEventListener("click", () => {
          if (which === "reset") {
            reset();
          } else {
            zoomTo(which === "in" ? now() * STEP * STEP : now() / (STEP * STEP));
          }
        });
        buttons.set(which, button);
        controls.appendChild(button);
      }
    }
    if (can && getComputedStyle(place).position === "static") {
      put(place, "position", "relative");
    }
    if (can && controls.parentNode !== place) {
      place.appendChild(controls);
    }
    controls.hidden = !can;
    put(controls, "display", can ? "flex" : "none");
    const able = (button: HTMLButtonElement | undefined, isOff: boolean): void => {
      if (button !== undefined) {
        button.disabled = isOff;
        put(button, "opacity", isOff ? "0.35" : "");
        put(button, "cursor", isOff ? "default" : "var(--pele-zoom-cursor,pointer)");
      }
    };
    able(buttons.get("in"), now() >= Math.max(fit(), MOST) * 0.999);
    able(buttons.get("out"), scale === 0);
    const back = buttons.get("reset");
    if (back !== undefined) {
      put(back, "display", scale === 0 ? "none" : "grid");
    }
  };

  const isOnControls = (event: Event): boolean => controls !== null && event.target instanceof Node && controls.contains(event.target);

  const takeBack = (): void => {
    if (gaveWay === null) {
      return;
    }
    if (svg.style.maxWidth === gaveWay.after[0]) {
      put(svg, "max-width", gaveWay.before[0]);
    }
    if (svg.style.marginRight === gaveWay.after[1]) {
      put(svg, "margin-right", gaveWay.before[1]);
    }
    gaveWay = null;
  };

  const putBack = (): void => {
    takeBack();
    put(svg, "width", own.width);
    put(svg, "height", own.height);
    put(svg, "max-width", own.maxWidth);
    put(svg, "margin", own.margin);
    put(svg, "display", own.display);
  };

  /** Where the buttons cover words of the diagram, it is made narrower, unless it would lose half its width */
  const giveWay = (): void => {
    if (controls === null || controls.hidden) {
      return;
    }
    const buttonsBox = controls.getBoundingClientRect();
    const covers = Array.from(svg.querySelectorAll("text")).some((text) => {
      const box = text.getBoundingClientRect();
      return box.right > buttonsBox.left && box.left < buttonsBox.right && box.bottom > buttonsBox.top && box.top < buttonsBox.bottom;
    });
    const box = svg.getBoundingClientRect();
    const edge = buttonsBox.left - GAP;
    if (!covers || box.right - edge >= box.width / 2) {
      return;
    }
    const placeBox = place.getBoundingClientRect();
    const ratio = place.offsetWidth > 0 ? placeBox.width / place.offsetWidth : 1;
    const right = placeBox.left + (place.clientLeft + place.clientWidth - (parseFloat(getComputedStyle(place).paddingRight) || 0)) * ratio;
    const before: [string, string] = [svg.style.maxWidth, svg.style.marginRight];
    put(svg, "max-width", `${String((edge - box.left) / ratio)}px`);
    put(svg, "margin-right", `${String(Math.max(right - edge, 0) / ratio)}px`);
    gaveWay = { before, after: [svg.style.maxWidth, svg.style.marginRight] };
    if (svg.getBoundingClientRect().right > edge + 1) {
      takeBack();
    }
    measure();
  };

  const reset = (): void => {
    putBack();
    scale = 0;
    svg.setAttribute("viewBox", `0 0 ${String(whole.width)} ${String(whole.height)}`);
    put(svg, "cursor", "");
    put(svg, "user-select", "");
    place.classList.remove("v2s-zoomed");
    measure();
    const can = canZoom();
    put(svg, "touch-action", can ? "pan-y" : "");
    if (can) {
      svg.setAttribute("tabindex", "0");
    } else {
      svg.removeAttribute("tabindex");
    }
    listen(can);
    drawControls();
    giveWay();
  };

  const moveTo = (toX: number, toY: number): void => {
    const seen = seenAt(whole, area, scale, toX, toY);
    x = seen.x;
    y = seen.y;
    svg.setAttribute("viewBox", `${String(seen.x)} ${String(seen.y)} ${String(seen.width)} ${String(seen.height)}`);
  };

  const moveBy = (dx: number, dy: number): void => {
    if (scale !== 0) {
      moveTo(x - dx / scale, y - dy / scale);
    }
  };

  /** Zooms to a scale, keeping the point of the diagram under a point of the screen where it is: the middle, to begin with */
  const zoomTo = (wanted: number, atX?: number, atY?: number): void => {
    measure();
    if (!canZoom()) {
      return;
    }
    const before = now();
    const next = scaleWithin(wanted, fit());
    if (next <= fit() * 1.001) {
      reset();
      return;
    }
    const box = svg.getBoundingClientRect();
    const pointX = atX ?? box.left + box.width / 2;
    const pointY = atY ?? box.top + box.height / 2;
    const wholeX = (scale === 0 ? 0 : x) + (pointX - box.left) / before;
    const wholeY = (scale === 0 ? 0 : y) + (pointY - box.top) / before;
    scale = next;
    let after = box;
    if (grows) {
      put(svg, "max-width", "none");
      put(svg, "margin", margin);
      put(svg, "display", "block");
      put(svg, "width", `${String(area.width)}px`);
      put(svg, "height", `${String(area.height)}px`);
      after = svg.getBoundingClientRect();
    }
    moveTo(wholeX - (pointX - after.left) / scale, wholeY - (pointY - after.top) / scale);
    put(svg, "cursor", "grab");
    put(svg, "user-select", "none");
    put(svg, "touch-action", "none");
    // A finger that moves on it moves the diagram, not the note aside (swipe.ts)
    place.classList.add("v2s-zoomed");
    drawControls();
  };

  // ---- A mouse or fingers: drag to move, two fingers to zoom ----
  const pointers = new Map<number, { x: number; y: number }>();
  let dragged = false;
  let travel = 0;
  let pinchFrom = 0;
  const pinch = (): { distance: number; x: number; y: number } => {
    const [one, other] = [...pointers.values()];
    if (one === undefined || other === undefined) {
      return { distance: 0, x: 0, y: 0 };
    }
    return { distance: Math.hypot(one.x - other.x, one.y - other.y), x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 };
  };
  place.addEventListener("pointerdown", () => (dragged = false), { capture: true });
  place.addEventListener("pointerdown", (event) => {
    if (!canZoom() || isOnControls(event) || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    travel = 0;
    if (pointers.size === 2) {
      pinchFrom = pinch().distance;
    }
    if (pointers.size === 2 || scale !== 0) {
      place.setPointerCapture(event.pointerId);
      put(svg, "cursor", "grabbing");
    }
  });
  place.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (last === undefined) {
      return;
    }
    if (event.pointerType === "mouse" && event.buttons === 0) {
      // Let go outside the diagram, where nothing here heard it
      lift(event);
      return;
    }
    if (pointers.size === 2) {
      const before = pinch();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = pinch();
      if (pinchFrom > 0 && after.distance > 0 && before.distance > 0) {
        zoomTo(now() * (after.distance / before.distance), after.x, after.y);
      }
      moveBy(after.x - before.x, after.y - before.y);
      dragged = true;
      return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (scale !== 0) {
      travel += Math.abs(event.clientX - last.x) + Math.abs(event.clientY - last.y);
      if (travel > 4) {
        dragged = true;
      }
      moveBy(event.clientX - last.x, event.clientY - last.y);
    }
  });
  const lift = (event: PointerEvent): void => {
    if (pointers.delete(event.pointerId)) {
      pinchFrom = 0;
      if (pointers.size === 0 && scale !== 0) {
        put(svg, "cursor", "grab");
      }
    }
  };
  place.addEventListener("pointerup", lift);
  place.addEventListener("pointercancel", lift);
  // A drag that ends over a link of the diagram does not follow it
  place.addEventListener(
    "click",
    (event) => {
      if (dragged && event.detail !== 0) {
        dragged = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { capture: true },
  );
  place.addEventListener("dblclick", (event) => {
    if (!canZoom() || isOnControls(event)) {
      return;
    }
    event.preventDefault();
    if (scale !== 0) {
      reset();
    } else {
      zoomTo(Math.max(1, fit() * 2), event.clientX, event.clientY);
    }
  });
  place.addEventListener("keydown", (event) => {
    if (!canZoom() || isOnControls(event) || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const key = event.key;
    if (key === "+" || key === "=") {
      zoomTo(now() * STEP);
    } else if (key === "-") {
      zoomTo(now() / STEP);
    } else if (scale === 0) {
      return;
    } else if (key === "0" || key === "Escape") {
      reset();
    } else if (key === "ArrowLeft") {
      moveBy(ARROW, 0);
    } else if (key === "ArrowRight") {
      moveBy(-ARROW, 0);
    } else if (key === "ArrowUp") {
      moveBy(0, ARROW);
    } else if (key === "ArrowDown") {
      moveBy(0, -ARROW);
    } else {
      return;
    }
    event.preventDefault();
  });
  // The ring of the focus shows only when the keys brought it there
  place.addEventListener("focusin", (event) => {
    if (event.target !== svg) {
      return;
    }
    put(svg, "outline", svg.matches(":focus-visible") ? "" : "none");
  });

  // ---- The wheel with Ctrl or Cmd, and a pinch on a trackpad: heard only while the diagram can zoom ----
  const onWheel = (event: WheelEvent): void => {
    if (!(event.ctrlKey || event.metaKey) || !canZoom()) {
      return;
    }
    event.preventDefault();
    measure();
    const step = Math.min(Math.max(-event.deltaY, -24), 24);
    zoomTo(now() * 2 ** (step * 0.02), event.clientX, event.clientY);
  };
  let gestureFrom = 0;
  const onGestureStart = (event: Event): void => {
    if (canZoom()) {
      event.preventDefault();
      measure();
      gestureFrom = now();
    }
  };
  const onGestureChange = (event: Event): void => {
    if (gestureFrom === 0) {
      return;
    }
    event.preventDefault();
    const gesture = event as Gesture;
    zoomTo(gestureFrom * gesture.scale, gesture.clientX, gesture.clientY);
  };
  const onGestureEnd = (): void => {
    gestureFrom = 0;
  };
  const heard: [string, EventListener][] = [
    ["wheel", onWheel as EventListener],
    ["gesturestart", onGestureStart],
    ["gesturechange", onGestureChange],
    ["gestureend", onGestureEnd],
  ];
  let isListening = false;
  const listen = (on: boolean): void => {
    if (on === isListening) {
      return;
    }
    isListening = on;
    for (const [type, listener] of heard) {
      if (on) {
        // Not passive: the page is not to scroll or zoom while the diagram does
        place.addEventListener(type, listener, { passive: false });
      } else {
        place.removeEventListener(type, listener);
      }
    }
    if (!on) {
      gestureFrom = 0;
    }
  };

  reset();
  size = place.clientWidth + place.clientHeight;
  return {
    resized() {
      if (place.clientWidth + place.clientHeight !== size) {
        reset();
        // What the diagram changed itself, giving way to its buttons, is no change of its place
        size = place.clientWidth + place.clientHeight;
      }
    },
  };
}

/** The diagrams that zoom, by their place: what is no longer on the page is let go of */
const zooms = new Map<Element, Zoom>();
/** The places that changed their size, drawn again at the next frame: drawn at once, they would change the sizes the observer is still telling of */
const changed = new Set<Element>();
/** Made when a diagram is first found, not when the script is read: the tests read it where there is no page */
let watching: ResizeObserver | null = null;
const watcher = (): ResizeObserver =>
  (watching ??= new ResizeObserver((entries) => {
    if (changed.size === 0) {
      window.requestAnimationFrame(() => {
        const places = [...changed];
        changed.clear();
        places.forEach((place) => zooms.get(place)?.resized());
      });
    }
    entries.forEach((entry) => changed.add(entry.target));
  }));

/**
 * Makes the diagrams in `root` zoom as in Obsidian: a note that is shown, or
 * the note of a link in its small window. A diagram is drawn anew, and its
 * buttons shown or hidden, when the width of its place changes.
 */
export function zoomDiagrams(root: ParentNode): void {
  for (const place of Array.from(zooms.keys())) {
    if (!place.isConnected) {
      watcher().unobserve(place);
      zooms.delete(place);
    }
  }
  for (const place of Array.from(root.querySelectorAll<HTMLElement>(".mermaid"))) {
    if (zooms.has(place)) {
      continue;
    }
    const zoom = zoomDiagram(place);
    if (zoom !== null) {
      zooms.set(place, zoom);
      watcher().observe(place);
    }
  }
}
