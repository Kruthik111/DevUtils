// One-off migration: encrypt existing plaintext notes + note environment
// variables, and remove the legacy plaintext password field from users.
// Idempotent — already-encrypted values are skipped.
//
//   node --experimental-strip-types --env-file=.env.local scripts/encrypt-notes.ts --dry-run
//   node --experimental-strip-types --env-file=.env.local scripts/encrypt-notes.ts
//
// Take a database backup first.
import mongoose from "mongoose";
import { encrypt, isEncrypted } from "../lib/crypto.ts";

const dryRun = process.argv.includes("--dry-run");
const enc = (v: unknown) => (isEncrypted(v) ? v : encrypt(v));
const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
encrypt("key check"); // throws early if NOTES_ENCRYPTION_KEY is missing/invalid

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection;
let notes = 0, envs = 0, skipped = 0;

for await (const note of db.collection("notes").find()) {
    const title = enc(note.title);
    const blocks = (note.blocks || []).map((b: any) => ({ ...b, content: enc(b.content) }));
    if (!changed([note.title, note.blocks || []], [title, blocks])) continue;
    notes++;
    if (dryRun) continue;
    // updatedAt guard: don't clobber a note edited while the migration runs.
    const res = await db.collection("notes").updateOne(
        { _id: note._id, updatedAt: note.updatedAt },
        { $set: { title, blocks } }
    );
    if (res.modifiedCount === 0) skipped++;
}

for await (const env of db.collection("noteenvironments").find()) {
    const variables = Object.fromEntries(
        Object.entries(env.variables || {}).map(([k, v]) => [k, enc(v)])
    );
    if (!changed(env.variables || {}, variables)) continue;
    envs++;
    if (!dryRun) await db.collection("noteenvironments").updateOne({ _id: env._id }, { $set: { variables } });
}

const plainFilter = { passwordPlain: { $exists: true } };
const users = dryRun
    ? await db.collection("users").countDocuments(plainFilter)
    : (await db.collection("users").updateMany(plainFilter, { $unset: { passwordPlain: "" } })).modifiedCount;

console.log(`${dryRun ? "[dry run] would update" : "updated"}: ${notes} notes, ${envs} note environments, ${users} users (passwordPlain removed)`);
if (skipped) console.log(`${skipped} notes changed mid-run and were skipped — run again.`);
await mongoose.disconnect();
