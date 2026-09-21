#!/usr/bin/env node
/**
 * Delete every talk session except the earliest (by ordinal), for a clean
 * slate before simulating fresh test dialogues.
 *
 * Matches SqliteStore.deleteSession's exact behaviour, row by row — never a
 * bulk `DELETE FROM sessions WHERE id != ?`, so each deletion goes through
 * the same path the app itself uses and nothing here can drift from it:
 *   - transcripts, session_analyses  → ON DELETE CASCADE (removed with the row)
 *   - artefacts.session_id           → ON DELETE SET NULL (survive, unattached)
 *   - insights.session_id            → ON DELETE SET NULL (survive, unattached)
 *
 * Usage:  node scripts/clear-junk-sessions.mjs
 */
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const DB_PATH =
  process.env.BETTER_ME_DB_PATH || path.join(process.cwd(), ".data", "better-me.db");

const db = new DatabaseSync(DB_PATH);

const sessions = db
  .prepare("SELECT id, ordinal, date, status FROM sessions ORDER BY ordinal")
  .all();

if (sessions.length === 0) {
  console.log("No sessions found.");
  process.exit(0);
}

const keep = sessions.reduce((a, b) => (a.ordinal <= b.ordinal ? a : b));
const toDelete = sessions.filter((s) => s.id !== keep.id);

console.log(`Keeping session ${keep.ordinal} (${keep.id}, ${keep.date}, ${keep.status}).`);
console.log(`Deleting ${toDelete.length} session(s): ${toDelete.map((s) => s.ordinal).join(", ")}`);

const del = db.prepare("DELETE FROM sessions WHERE id = ?");
for (const s of toDelete) del.run(s.id);

db.close();
console.log("Done.");
