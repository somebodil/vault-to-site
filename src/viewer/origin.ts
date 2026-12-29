/**
 * Whom a message between the page of the site and a frame of it is for: a page
 * of the same origin, and no other. A page opened from a file has no origin
 * that a message could name, so there it goes to whatever page is there.
 */
export const pageOrigin = (): string => (window.location.protocol === "file:" ? "*" : window.location.origin);
