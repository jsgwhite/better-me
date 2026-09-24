#!/usr/bin/env node
/**
 * Import the repo's research/*.md files into the readings table, as real
 * `origin: "research"` rows the Readings screen can actually link to —
 * replacing the five hand-authored blurbs that used to describe this exact
 * material, uncredited and unlinked.
 *
 * Idempotent on `source_ref` (the file's path, relative to the repo root):
 * re-running this after a file's content changed UPDATES that row's body in
 * place rather than creating a duplicate; a file no longer present is left
 * alone (never silently deleted — a person may have added their own note to
 * that reading since).
 *
 * The title is the file's first `# ` heading; the whole file becomes body,
 * verbatim — no summarisation happens here, this is import, not editing.
 *
 * Usage: node scripts/import-research.mjs
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const DB_PATH =
  process.env.BETTER_ME_DB_PATH || path.join(process.cwd(), ".data", "better-me.db");
// research/ lives at the repo root, one level up from web/ (this script's cwd).
const RESEARCH_DIR = path.join(process.cwd(), "..", "research");

function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function titleFrom(body, fallback) {
  const m = body.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : fallback;
}

const db = new DatabaseSync(DB_PATH);

let files;
try {
  files = readdirSync(RESEARCH_DIR).filter((f) => f.endsWith(".md")).sort();
} catch (e) {
  console.error(`Could not read ${RESEARCH_DIR}: ${e.message}`);
  process.exit(1);
}

if (files.length === 0) {
  console.error(`No .md files found in ${RESEARCH_DIR} — nothing to import.`);
  process.exit(0);
}

const existing = new Map(
  db
    .prepare("SELECT id, source_ref FROM readings WHERE origin = 'research'")
    .all()
    .map((r) => [r.source_ref, r.id]),
);

let created = 0;
let updated = 0;
for (const file of files) {
  const sourceRef = `research/${file}`;
  const body = readFileSync(path.join(RESEARCH_DIR, file), "utf8");
  const title = titleFrom(body, file.replace(/\.md$/, ""));
  const priorId = existing.get(sourceRef);
  if (priorId) {
    db.prepare("UPDATE readings SET title = ?, body = ? WHERE id = ?").run(title, body, priorId);
    updated++;
  } else {
    const id = newId("rd");
    db.prepare(
      `INSERT INTO readings (id, title, origin, source_ref, body, body_origin, excerpt, note, thread_insight_id, added_at)
       VALUES (?, ?, 'research', ?, ?, 'file', NULL, NULL, NULL, ?)`,
    ).run(id, title, sourceRef, body, new Date().toISOString());
    created++;
  }
}

console.log(`Imported research/: ${created} new, ${updated} updated, ${files.length} total files.`);
