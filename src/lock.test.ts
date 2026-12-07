import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromBase64, isSalt, keyedName, lock, lockKeys, type LockKeys, lockText, masterKey, newSalt, passwordProblem, toBase64, unlock, unlockText } from "./lock.ts";

const SALT = toBase64(new Uint8Array(32).fill(7));
/** The fewest rounds that are taken: the tests need not wait for a million */
const ROUNDS = 100_000;
const keysOf = async (password: string, salt = SALT): Promise<LockKeys> => lockKeys(await masterKey(password, salt, ROUNDS));

describe("lock", () => {
  it("opens what it locked, text and bytes", async () => {
    const keys = await keysOf("correct horse battery");
    assert.equal(await unlockText(keys, "data/n/a.html", await lockText(keys, "data/n/a.html", "한글 note <b>")), "한글 note <b>");
    const bytes = new Uint8Array(100_000).map((_, at) => at % 251);
    assert.deepEqual(await unlock(keys, "data/a/x.html", await lock(keys, "data/a/x.html", bytes)), bytes);
    assert.deepEqual(await unlock(keys, "p", await lock(keys, "p", new Uint8Array(0))), new Uint8Array(0));
  });

  it("opens a locked file that lies in a part of larger bytes", async () => {
    const keys = await keysOf("correct horse battery");
    const bytes = new Uint8Array(1000).map((_, at) => at % 251);
    const locked = await lock(keys, "p", bytes);
    const around = new Uint8Array(locked.length + 10).fill(9);
    around.set(locked, 5);
    assert.deepEqual(await unlock(keys, "p", around.subarray(5, 5 + locked.length)), bytes);
  });

  it("writes bytes as base64 as btoa does, also more than are handed over at once", () => {
    const bytes = new Uint8Array(0x8000 * 2 + 7).map((_, at) => (at * 7) % 256);
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
    assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
    assert.equal(toBase64(new Uint8Array(0)), "");
  });

  it("gives the same locked file for the same content at the same path, and another for anything else", async () => {
    const keys = await keysOf("correct horse battery");
    const one = await lockText(keys, "data/n/a.html", "text");
    assert.equal(await lockText(keys, "data/n/a.html", "text"), one);
    assert.notEqual(await lockText(keys, "data/n/b.html", "text"), one);
    assert.notEqual(await lockText(keys, "data/n/a.html", "text."), one);
    // The number of the lock differs with the content: the same number is never used for two contents
    assert.notEqual((await lockText(keys, "data/n/a.html", "text.")).slice(0, 16), one.slice(0, 16));
    assert.notEqual(await lockText(await keysOf("correct horse battery", toBase64(new Uint8Array(32).fill(8))), "data/n/a.html", "text"), one);
  });

  it("does not open with another password, at another path, or changed", async () => {
    const keys = await keysOf("correct horse battery");
    const locked = await lock(keys, "data/n/a.html", new TextEncoder().encode("secret"));
    await assert.rejects(unlock(await keysOf("correct horse batterz"), "data/n/a.html", locked));
    await assert.rejects(unlock(keys, "data/n/b.html", locked));
    const changed = locked.slice();
    changed[20] = (changed[20] ?? 0) ^ 1;
    await assert.rejects(unlock(keys, "data/n/a.html", changed));
    await assert.rejects(unlock(keys, "data/n/a.html", locked.slice(0, 20)));
  });

  it("shows nothing of the text in what is locked", async () => {
    const keys = await keysOf("correct horse battery");
    const locked = fromBase64(await lockText(keys, "p", "a".repeat(1000)));
    assert.equal(locked.length, 12 + 1000 + 16);
    assert.ok(new Set(locked).size > 200);
  });

  it("takes a password in one form, however it is written", async () => {
    const composed = "비밀번호는 열두 글자 이상".normalize("NFC");
    const keys = await keysOf(composed);
    const other = await keysOf(composed.normalize("NFD"));
    assert.equal(await unlockText(other, "p", await lockText(keys, "p", "x")), "x");
  });

  it("names a file by its path with the key", async () => {
    const keys = await keysOf("correct horse battery");
    const name = await keyedName(keys, "Folder/Note.md");
    assert.match(name, /^[0-9a-f]{20}$/);
    assert.equal(await keyedName(keys, "Folder/Note.md"), name);
    assert.notEqual(await keyedName(keys, "Folder/Note2.md"), name);
    assert.notEqual(await keyedName(await keysOf("another password!"), "Folder/Note.md"), name);
  });

  it("refuses rounds that are too few or too many, and a short password", async () => {
    await assert.rejects(masterKey("correct horse battery", SALT, 1000));
    await assert.rejects(masterKey("correct horse battery", SALT, 1e9));
    assert.notEqual(passwordProblem("short"), null);
    assert.equal(passwordProblem("twelve chars"), null);
  });

  it("makes a salt that is one, and tells what is none", () => {
    assert.ok(isSalt(newSalt()));
    assert.notEqual(newSalt(), newSalt());
    assert.ok(!isSalt(""));
    assert.ok(!isSalt("abc"));
    assert.ok(!isSalt("not base64 !!!!!!!!!!!!!!!!!!!!!!!"));
  });
});
