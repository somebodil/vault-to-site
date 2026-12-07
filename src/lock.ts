/**
 * The lock of a site: what the plugin locks with a password, and what the
 * script of the site opens with it. Both use what a browser has for it (Web
 * Crypto), and nothing of their own making.
 *
 * - The password becomes a key by PBKDF2 with HMAC-SHA-512, a salt of the
 *   site and many rounds: each guess at the password costs that work.
 * - Of that key three are made (HKDF with SHA-512): one that locks
 *   (AES-256-GCM), one that the number of each lock is made with, and one
 *   that the names of the files are made with.
 * - Every file is locked by itself with AES-256-GCM, which also tells when
 *   a file was changed or put in the place of another: the path of the file
 *   is locked in with it.
 *
 * AES-GCM must never lock two things with the same key and the same number
 * (nonce). The number here is made from the path and the content (HMAC-SHA-256
 * with a key of its own): other content has another number, and the same
 * content at the same path is the same locked file. So a site that is built
 * again changes only where the notes have changed.
 *
 * A key of 256 bits and these hashes are held to stand against a quantum
 * computer as well. What is left to guess is the password: a short one can
 * be tried out, however the rest is made.
 */

/** Rounds of PBKDF2 for a site that is built now. A site says its own, so that this can go up. */
export const LOCK_ROUNDS = 1_000_000;
/** The fewest letters a password may have */
const SHORTEST_PASSWORD = 12;
/** The fewest rounds the script of the site takes from a site, and the most: a site cannot ask for no work, nor for work without end */
const FEWEST_ROUNDS = 100_000;
const MOST_ROUNDS = 20_000_000;

type Bytes = Uint8Array<ArrayBuffer>;

export interface LockKeys {
  seal: CryptoKey;
  nonce: CryptoKey;
  name: CryptoKey;
}

const encoder = new TextEncoder();

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    // Handed over as they are, not spread: a spread takes the bytes one by one, six times slower for a large file
    text += String.fromCharCode.apply(null, bytes.subarray(at, at + 0x8000) as unknown as number[]);
  }
  return btoa(text);
}

export function fromBase64(text: string): Bytes {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) {
    bytes[at] = binary.charCodeAt(at);
  }
  return bytes;
}

/** True where the browser has what the lock needs: a page from a web server without HTTPS does not */
export function canLock(): boolean {
  return typeof crypto !== "undefined" && typeof crypto.subtle === "object";
}

/** A new salt for a site, as text */
export function newSalt(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(32)));
}

/** A salt as a site may have it: 16 bytes or more, as base64 */
export function isSalt(text: string): boolean {
  try {
    return /^[A-Za-z0-9+/]+=*$/.test(text) && fromBase64(text).length >= 16;
  } catch {
    return false;
  }
}

/**
 * The key a password gives for a site: the work that makes guessing slow.
 * It opens this site and nothing else, and is what a browser keeps when
 * the reader has it remember.
 *
 * A password is taken in one form (NFKC), so that the same letters open the
 * site however a device writes them, as Korean typed on a Mac.
 */
export async function masterKey(password: string, salt: string, rounds: number): Promise<Bytes> {
  if (!Number.isInteger(rounds) || rounds < FEWEST_ROUNDS || rounds > MOST_ROUNDS) {
    throw new Error("The site names a number of rounds that is not taken.");
  }
  const base = await crypto.subtle.importKey("raw", encoder.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt: fromBase64(salt), iterations: rounds }, base, 512);
  return new Uint8Array(bits);
}

/** The keys of a site, from the key its password gives */
export async function lockKeys(master: Bytes): Promise<LockKeys> {
  const base = await crypto.subtle.importKey("raw", master, "HKDF", false, ["deriveKey"]);
  const made = (what: string, kind: AesKeyGenParams | HmacKeyGenParams, uses: KeyUsage[]): Promise<CryptoKey> =>
    crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-512", salt: new Uint8Array(0), info: encoder.encode("vault-to-site 1 " + what) }, base, kind, false, uses);
  const hmac: HmacKeyGenParams = { name: "HMAC", hash: "SHA-256", length: 256 };
  const [seal, nonce, name] = await Promise.all([made("seal", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]), made("nonce", hmac, ["sign"]), made("name", hmac, ["sign"])]);
  return { seal, nonce, name };
}

/** The path and the content as one run of bytes, the path with its length before it: no two pairs give the same run */
function joined(path: Bytes, content: Uint8Array): Bytes {
  const all = new Uint8Array(4 + path.length + content.length);
  new DataView(all.buffer).setUint32(0, path.length);
  all.set(path, 4);
  all.set(content, 4 + path.length);
  return all;
}

/**
 * Locks the content of a file of the site.
 *
 * @param path where the file is in the site: locked in with it, so that it opens at that path only
 * @returns the number of the lock (12 bytes), and after it the locked content with its seal
 */
export async function lock(keys: LockKeys, path: string, content: Uint8Array): Promise<Bytes> {
  const at = encoder.encode(path);
  const iv = new Uint8Array(await crypto.subtle.sign("HMAC", keys.nonce, joined(at, content))).slice(0, 12);
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: at, tagLength: 128 }, keys.seal, content as Bytes));
  const all = new Uint8Array(12 + locked.length);
  all.set(iv);
  all.set(locked, 12);
  return all;
}

/** Opens what `lock` locked. Throws with another key, another path, or content that was changed. */
export async function unlock(keys: LockKeys, path: string, locked: Bytes): Promise<Bytes> {
  if (locked.length < 28) {
    throw new Error("Too short to be a locked file.");
  }
  // Read where they are: Web Crypto takes a copy of its own, and one made here too would hold a large file once more
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: locked.subarray(0, 12), additionalData: encoder.encode(path), tagLength: 128 }, keys.seal, locked.subarray(12)));
}

/** Text, locked and written as base64: what a document of the data of a locked site holds */
export async function lockText(keys: LockKeys, path: string, text: string): Promise<string> {
  return toBase64(await lock(keys, path, encoder.encode(text)));
}

export async function unlockText(keys: LockKeys, path: string, locked: string): Promise<string> {
  return new TextDecoder().decode(await unlock(keys, path, fromBase64(locked)));
}

/**
 * A name for a file of a locked site, made of its path with a key: 20
 * letters and digits. Without the key, nobody can tell which path has
 * which name, nor try whether a path they think of is in the site.
 */
export async function keyedName(keys: LockKeys, path: string): Promise<string> {
  const made = new Uint8Array(await crypto.subtle.sign("HMAC", keys.name, encoder.encode(path)));
  return Array.from(made.subarray(0, 10), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What is wrong with a password, said for the one who chose it, or null */
export function passwordProblem(password: string): string | null {
  return password.normalize("NFKC").length < SHORTEST_PASSWORD
    ? `The password has to have ${String(SHORTEST_PASSWORD)} letters or more: every file of the site can be had by everyone, and a short password is found by trying.`
    : null;
}
