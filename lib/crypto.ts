import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

// Field-level encryption for notes data at rest (AES-256-GCM).
// Stored format: enc:v1:<base64(iv[12] | authTag[16] | ciphertext)>
// Values without the prefix are legacy plaintext and are returned unchanged
// on read, so existing rows keep working until scripts/encrypt-notes.ts runs.
const PREFIX = "enc:v1:";

function getKey(): Buffer {
    const key = Buffer.from(process.env.NOTES_ENCRYPTION_KEY || "", "base64");
    if (key.length !== 32) {
        // Fail closed: never silently store plaintext.
        throw new Error("NOTES_ENCRYPTION_KEY must be a base64-encoded 32-byte key");
    }
    return key;
}

export const isEncrypted = (value: unknown): boolean =>
    typeof value === "string" && value.startsWith(PREFIX);

export function encrypt<T>(value: T): T | string {
    if (typeof value !== "string" || value === "") return value;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
    const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt<T>(value: T): T | string {
    if (typeof value !== "string" || !value.startsWith(PREFIX)) return value;
    const raw = Buffer.from(value.slice(PREFIX.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", getKey(), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    // Throws on a wrong key or tampered data — callers surface that as a 500.
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

type Fn = (value: unknown) => unknown;

// Notes: title and each block's content are encrypted; ids, links, pin and
// timestamps stay plaintext so queries and sorting keep working.
const mapNote = (fn: Fn) => (note: any) => ({
    ...note,
    title: fn(note.title),
    blocks: Array.isArray(note.blocks)
        ? note.blocks.map((block: any) => ({ ...block, content: fn(block.content) }))
        : note.blocks,
});

// Note environments: values are encrypted, variable names are not.
const mapVars = (fn: Fn) => (variables: any) =>
    Object.fromEntries(Object.entries(variables || {}).map(([k, v]) => [k, fn(v)]));

export const encryptNote = mapNote(encrypt);
export const decryptNote = mapNote(decrypt);
export const encryptVars = mapVars(encrypt);
export const decryptVars = mapVars(decrypt);
