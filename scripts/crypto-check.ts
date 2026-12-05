// Self-check for lib/crypto.ts:  node --experimental-strip-types scripts/crypto-check.ts
import assert from "node:assert";
import { randomBytes } from "node:crypto";

process.env.NOTES_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const { encrypt, decrypt, encryptNote, decryptNote, encryptVars, decryptVars } = await import("../lib/crypto.ts");

const c = encrypt("héllo 🔐");
assert(c.startsWith("enc:v1:") && !c.includes("héllo"));
assert.equal(decrypt(c), "héllo 🔐");
assert.notEqual(encrypt("same"), encrypt("same")); // random IV
assert.equal(decrypt("legacy plaintext"), "legacy plaintext"); // passthrough
assert.equal(encrypt(""), "");
assert.equal(decrypt(encrypt("enc:v1:user typed this")), "enc:v1:user typed this");

const tampered = c.slice(0, -4) + (c.endsWith("AAAA") ? "BBBB" : "AAAA");
assert.throws(() => decrypt(tampered));

const note = { id: "n1", title: "T", pin: 2, blocks: [{ id: "b1", type: "snippet", content: "secret", completed: false }] };
const en = encryptNote(note);
assert(en.id === "n1" && en.pin === 2 && en.blocks[0].type === "snippet");
assert(!JSON.stringify(en).includes("secret"));
assert.deepEqual(decryptNote(en), note);

const vars = { TOKEN: "abc", N: 5 };
assert.equal(encryptVars(vars).N, 5);
assert.deepEqual(decryptVars(encryptVars(vars)), vars);
assert.deepEqual(encryptVars(undefined), {});

process.env.NOTES_ENCRYPTION_KEY = randomBytes(32).toString("base64");
assert.throws(() => decrypt(c)); // wrong key
delete process.env.NOTES_ENCRYPTION_KEY;
assert.throws(() => encrypt("x")); // fail closed without a key

console.log("crypto ok");
