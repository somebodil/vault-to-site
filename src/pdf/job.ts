import type { NotePage } from "../site-format.ts";

/** What the page of the site asks the maker of the PDF for (`app/pdf.html`): everything of the note, as that may read no file by itself */
export interface PdfJob {
  /** The id of the note, and its name, which stands above it and is the title of the PDF */
  id: string;
  title: string;
  note: NotePage;
  icons: Record<string, string>;
  viewClass: string;
  /** The style sheets of the page, in their order: the address of each, or its text where it was locked */
  sheets: ({ address: string } | { text: string })[];
  /** The pictures of the note that could be read, by the address the note has them at */
  pictures: Map<string, Blob>;
  /** The names of the other files of the note, by the same addresses */
  names: Map<string, string>;
  /**
   * The address of the site, for the links to other notes. Null when nobody
   * else could open it, as that of a site that is opened from a file: that
   * address says where the file lies on this device.
   */
  site: string | null;
  /** True when a file of the site can be opened at its address: not in a locked site */
  hasFiles: boolean;
}

/** What the maker says: that it is there, how far it is (0 to 1), and the PDF, or why there is none */
export type PdfNews = { vaultToSitePdf: "ready" } | { vaultToSitePdf: "progress"; part: number } | { vaultToSitePdf: "done"; file: Blob } | { vaultToSitePdf: "failed"; why: string };
