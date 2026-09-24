#!/usr/bin/env node
/**
 * Fill GAPS in the last N days with fake PIEM readings and habit entries, so
 * the analysis screen's sparklines and correlation section can be previewed
 * with more data than you've actually logged.
 *
 * Safety, by construction:
 *  - Never touches a day that already has a real piem_ratings/entries row.
 *    Only empty (metric_id|area_id, observed_on) slots inside the window
 *    are filled — nothing real is overwritten or upserted over.
 *  - Every row this script inserts is recorded, by its exact primary key, in
 *    a manifest file (scripts/.seed-manifest.json). `unseed-fake-analysis-
 *    data.mjs` deletes exactly those keys and nothing else — it does not
 *    guess by date range, so it is safe even if you've logged real data
 *    since seeding.
 *  - Writes to the same four tables the real app writes to (entries,
 *    entry_logs, piem_ratings, piem_logs), through plain INSERTs — so the
 *    analysis screen (which reads entries/piemRatings) and the "log again" /
 *    saved-round history (entry_logs/piem_logs) both show fake data
 *    identically to how they'd show real data.
 *
 * Usage:  node scripts/seed-fake-analysis-data.mjs [--days 45]
 */
import { DatabaseSync } from "node:sqlite";
import { writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const DB_PATH =
  process.env.BETTER_ME_DB_PATH || path.join(process.cwd(), ".data", "better-me.db");
const MANIFEST_PATH = path.join(process.cwd(), "scripts", ".seed-manifest.json");

const daysArg = process.argv.indexOf("--days");
const DAYS = daysArg !== -1 ? Number(process.argv[daysArg + 1]) : 45;

if (existsSync(MANIFEST_PATH)) {
  console.error(
    "A seed manifest already exists at scripts/.seed-manifest.json — run " +
      "unseed-fake-analysis-data.mjs first, so this run doesn't lose track " +
      "of the earlier one's rows.",
  );
  process.exit(1);
}

const db = new DatabaseSync(DB_PATH);

function pad(n) {
  return String(n).padStart(2, "0");
}
function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}
function randInt(lo, hi) {
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

const areas = db.prepare("SELECT id, name FROM areas").all();
const metrics = db.prepare("SELECT id, name, value_kind FROM metrics").all();

if (areas.length === 0 && metrics.length === 0) {
  console.error("No areas or metrics found — nothing to seed against.");
  process.exit(1);
}

const dates = Array.from({ length: DAYS }, (_, i) => daysAgo(DAYS - 1 - i));

const manifest = {
  createdAt: new Date().toISOString(),
  piemRatings: [],
  piemLogs: [],
  entries: [],
  entryLogs: [],
};

const hasPiem = db.prepare(
  "SELECT 1 FROM piem_ratings WHERE observed_on = ? AND area_id = ?",
);
const insPiemRating = db.prepare(
  "INSERT INTO piem_ratings (observed_on, area_id, value) VALUES (?, ?, ?)",
);
const insPiemLog = db.prepare(
  "INSERT INTO piem_logs (id, area_id, observed_on, value, logged_at) VALUES (?, ?, ?, ?, ?)",
);

const hasEntry = db.prepare(
  "SELECT 1 FROM entries WHERE metric_id = ? AND observed_on = ?",
);
const insEntry = db.prepare(
  "INSERT INTO entries (metric_id, observed_on, state, value) VALUES (?, ?, 'logged', ?)",
);
const insEntryLog = db.prepare(
  "INSERT INTO entry_logs (id, metric_id, observed_on, value, logged_at) VALUES (?, ?, ?, ?, ?)",
);

function fakeValueFor(valueKind) {
  switch (valueKind) {
    case "bool":
      return randInt(0, 1);
    case "count":
      return randInt(0, 4);
    case "rating":
      return randInt(0, 10);
    case "quantity":
      return randInt(1, 20);
    case "duration":
      return randInt(0, 90);
    default:
      return randInt(1, 10);
  }
}

let seq = 0;
const runId = Date.now().toString(36);
function fakeId(prefix) {
  seq += 1;
  return `fake_${prefix}_${runId}_${seq}`;
}

for (const day of dates) {
  for (const area of areas) {
    if (hasPiem.get(day, area.id)) continue; // never touch a real day
    const value = randInt(1, 10);
    insPiemRating.run(day, area.id, value);
    manifest.piemRatings.push({ observed_on: day, area_id: area.id });
    const logId = fakeId("pl");
    const loggedAt = `${day}T09:00:00.000Z`;
    insPiemLog.run(logId, area.id, day, value, loggedAt);
    manifest.piemLogs.push({ id: logId });
  }

  for (const metric of metrics) {
    if (hasEntry.get(metric.id, day)) continue; // never touch a real day
    const value = fakeValueFor(metric.value_kind);
    insEntry.run(metric.id, day, value);
    manifest.entries.push({ metric_id: metric.id, observed_on: day });
    const logId = fakeId("el");
    const loggedAt = `${day}T09:00:00.000Z`;
    insEntryLog.run(logId, metric.id, day, value, loggedAt);
    manifest.entryLogs.push({ id: logId });
  }
}

writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
db.close();

console.log(
  `Seeded ${manifest.piemRatings.length} PIEM readings and ${manifest.entries.length} ` +
    `habit entries across ${DAYS} days (gaps only — no real day was touched).`,
);
console.log(`Manifest: ${MANIFEST_PATH}`);
console.log("Run `node scripts/unseed-fake-analysis-data.mjs` to remove exactly these rows.");
