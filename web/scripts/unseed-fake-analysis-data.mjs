#!/usr/bin/env node
/**
 * Remove exactly the rows `seed-fake-analysis-data.mjs` inserted, by their
 * recorded primary keys — never by date range or any guess, so this is safe
 * to run even if real data has been logged since seeding.
 *
 * Usage:  node scripts/unseed-fake-analysis-data.mjs
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, unlinkSync, existsSync } from "node:fs";
import path from "node:path";

const DB_PATH =
  process.env.BETTER_ME_DB_PATH || path.join(process.cwd(), ".data", "better-me.db");
const MANIFEST_PATH = path.join(process.cwd(), "scripts", ".seed-manifest.json");

if (!existsSync(MANIFEST_PATH)) {
  console.log("No seed manifest found (scripts/.seed-manifest.json) — nothing to clean up.");
  process.exit(0);
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const db = new DatabaseSync(DB_PATH);

const delPiemRating = db.prepare(
  "DELETE FROM piem_ratings WHERE observed_on = ? AND area_id = ?",
);
const delPiemLog = db.prepare("DELETE FROM piem_logs WHERE id = ?");
const delEntry = db.prepare(
  "DELETE FROM entries WHERE metric_id = ? AND observed_on = ?",
);
const delEntryLog = db.prepare("DELETE FROM entry_logs WHERE id = ?");

for (const r of manifest.piemRatings ?? []) delPiemRating.run(r.observed_on, r.area_id);
for (const r of manifest.piemLogs ?? []) delPiemLog.run(r.id);
for (const r of manifest.entries ?? []) delEntry.run(r.metric_id, r.observed_on);
for (const r of manifest.entryLogs ?? []) delEntryLog.run(r.id);

db.close();
unlinkSync(MANIFEST_PATH);

console.log(
  `Removed ${manifest.piemRatings?.length ?? 0} PIEM readings and ${manifest.entries?.length ?? 0} ` +
    `habit entries seeded on ${manifest.createdAt}.`,
);
