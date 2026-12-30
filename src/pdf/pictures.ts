import { deflate, type PdfFile } from "./file.ts";
import type { Picture } from "./sheet.ts";

/** How many points of a picture a pixel of the note gets at most: about 290 to an inch of the paper */
const FINE = 3;
/** The quality of a JPEG that is made here */
const QUALITY = 0.9;
/** From how many bytes on a picture that is written exactly is tried as a photo */
const LARGE = 300_000;

export type Drawable = HTMLImageElement | OffscreenCanvas;

interface Jpeg {
  width: number;
  height: number;
  /** How many colors it has: one for gray */
  colors: number;
  /** True when it is to be turned before it is shown, as a phone held upright writes it */
  isTurned: boolean;
}

/** What a JPEG says of itself, or null for one that cannot be read here. A browser may show it all the same, as one whose notes of the camera are broken. */
export function readJpeg(bytes: Uint8Array): Jpeg | null {
  try {
    return jpegOf(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  } catch {
    // It names a place that is not in the file
    return null;
  }
}

function jpegOf(view: DataView): Jpeg | null {
  let isTurned = false;
  for (let at = 2; at + 9 < view.byteLength && view.getUint8(at) === 0xff; ) {
    const kind = view.getUint8(at + 1);
    const size = view.getUint16(at + 2);
    if (kind === 0xe1 && view.getUint32(at + 4) === 0x45786966) {
      const start = at + 10;
      const isLittle = view.getUint16(start) === 0x4949;
      const list = start + view.getUint32(start + 4, isLittle);
      for (let left = view.getUint16(list, isLittle), entry = list + 2; left > 0 && entry + 12 <= at + 2 + size; left--, entry += 12) {
        isTurned ||= view.getUint16(entry, isLittle) === 0x0112 && view.getUint16(entry + 8, isLittle) !== 1;
      }
    }
    if (kind >= 0xc0 && kind <= 0xc3) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), colors: view.getUint8(at + 9), isTurned };
    }
    at += 2 + size;
  }
  return null;
}

/** The rows of a picture, each written as its difference to what is beside or above it, whichever is less: it packs far better so */
function filtered(rows: Uint8Array, width: number, height: number, colors: number): Uint8Array {
  const length = width * colors;
  const out = new Uint8Array((length + 1) * height);
  const tried = [new Uint8Array(length), new Uint8Array(length)];
  for (let y = 0; y < height; y++) {
    const start = y * length;
    let besides = 0;
    let aboves = 0;
    for (let x = 0; x < length; x++) {
      const value = rows[start + x];
      const beside = (value - (x >= colors ? rows[start + x - colors] : 0)) & 0xff;
      const above = (value - (y > 0 ? rows[start + x - length] : 0)) & 0xff;
      tried[0][x] = beside;
      tried[1][x] = above;
      besides += beside < 128 ? beside : 256 - beside;
      aboves += above < 128 ? above : 256 - above;
    }
    out[y * (length + 1)] = aboves < besides ? 2 : 1;
    out.set(tried[aboves < besides ? 1 : 0], y * (length + 1) + 1);
  }
  return out;
}

export class Pictures {
  private readonly file: PdfFile;
  private count = 0;
  /** The pictures of the note by their address and size: one that is shown twice is in the PDF once */
  private readonly shown = new Map<string, Promise<Picture>>();

  constructor(file: PdfFile) {
    this.file = file;
  }

  /** Puts a picture of the note into the PDF, once for all the places it is at in this size */
  show(image: HTMLImageElement, source: Blob | null, width: number, height: number): Promise<Picture> {
    const key = `${String(Math.round(width))} ${String(Math.round(height))} ${image.src}`;
    let made = this.shown.get(key);
    if (made === undefined) {
      made = this.add(image, source, width, height);
      this.shown.set(key, made);
    }
    return made;
  }

  /**
   * Puts a picture into the PDF, no finer than paper shows it.
   *
   * @param source the file the picture came from, when there is one: a photo goes in as it is
   * @param width how wide it is shown, in pixels of the note
   */
  async add(drawn: Drawable, source: Blob | null, width: number, height: number): Promise<Picture> {
    const isDrawing = source?.type.startsWith("image/svg") === true;
    const own = "naturalWidth" in drawn ? { width: drawn.naturalWidth, height: drawn.naturalHeight } : drawn;
    const wanted = { width: Math.max(1, Math.round(width * FINE)), height: Math.max(1, Math.round(height * FINE)) };
    const isLarger = own.width > wanted.width * 1.25;
    if (source?.type === "image/jpeg" && !isLarger) {
      const bytes = new Uint8Array(await source.arrayBuffer());
      const said = readJpeg(bytes);
      if (said !== null && !said.isTurned && (said.colors === 1 || said.colors === 3)) {
        return this.write(`/Width ${String(said.width)}/Height ${String(said.height)}/ColorSpace/Device${said.colors === 1 ? "Gray" : "RGB"}/BitsPerComponent 8/Filter/DCTDecode`, bytes);
      }
    }
    const size = isLarger || isDrawing || own.width === 0 ? wanted : { width: own.width, height: own.height };
    const canvas = new OffscreenCanvas(size.width, size.height);
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (pen === null) {
      throw new Error("The browser has no room for a picture.");
    }
    pen.imageSmoothingQuality = "high";
    pen.drawImage(drawn, 0, 0, size.width, size.height);
    const { data } = pen.getImageData(0, 0, size.width, size.height);
    const count = size.width * size.height;
    const colors = new Uint8Array(count * 3);
    const cover = new Uint8Array(count);
    let isOpaque = true;
    for (let at = 0; at < count; at++) {
      colors[at * 3] = data[at * 4];
      colors[at * 3 + 1] = data[at * 4 + 1];
      colors[at * 3 + 2] = data[at * 4 + 2];
      cover[at] = data[at * 4 + 3];
      isOpaque &&= cover[at] === 255;
    }
    const base = `/Width ${String(size.width)}/Height ${String(size.height)}/BitsPerComponent 8`;
    const asPhoto = async (): Promise<Uint8Array> => new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY })).arrayBuffer());
    const isPhoto = isOpaque && (source?.type === "image/jpeg" || source?.type === "image/webp" || source?.type === "image/avif");
    let written: Picture;
    if (isPhoto) {
      written = await this.write(`${base}/ColorSpace/DeviceRGB/Filter/DCTDecode`, await asPhoto());
    } else {
      const params = (channels: number): string => `/DecodeParms<</Predictor 15/Colors ${String(channels)}/Columns ${String(size.width)}>>`;
      const mask = isOpaque ? "" : `/SMask ${String(await this.file.addStream(`/Type/XObject/Subtype/Image${base}/ColorSpace/DeviceGray${params(1)}`, filtered(cover, size.width, size.height, 1)))} 0 R`;
      const exact = await deflate(filtered(colors, size.width, size.height, 3));
      // A photo that came as a PNG is as good as a JPEG, and a fraction of the size
      const photo = isOpaque && exact.length > LARGE ? await asPhoto() : exact;
      written = photo.length * 4 < exact.length ? await this.write(`${base}/ColorSpace/DeviceRGB/Filter/DCTDecode`, photo) : await this.write(`${base}/ColorSpace/DeviceRGB${mask}${params(3)}/Filter/FlateDecode`, exact);
    }
    // The browser of a phone gives all canvases together only so much room
    canvas.width = canvas.height = 0;
    return written;
  }

  /** @param bytes packed already, as the entries say */
  private async write(entries: string, bytes: Uint8Array): Promise<Picture> {
    const number = await this.file.addStream(`/Type/XObject/Subtype/Image${entries}`, bytes, true);
    return { name: `P${String(++this.count)}`, number };
  }
}
