import { pageOrigin } from "./origin.ts";

/**
 * The script of a document of the data (`dataDocument`): it hands what the
 * document holds to the page that shows the site, which loaded the document
 * in a frame (`loadData` in dom.ts says why). It runs in that frame, before
 * the frame is done loading, and does nothing else.
 */

const data = document.querySelector('script[type="application/json"]')?.textContent ?? null;
window.parent.postMessage({ vaultToSite: data }, pageOrigin());
