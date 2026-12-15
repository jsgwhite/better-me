/**
 * The database schema, as one idempotent migration string.
 *
 * Deliberately close to `docs/PLAN.md`'s Postgres sketch so that swapping the
 * SQLite adapter for Supabase later is a port, not a redesign: same tables,
 * same column names, same shape of key. What is NOT here yet is anything
 * multi-user — no `user_id`, no RLS — because there is no auth, and inventing
 * a column the app cannot enforce would be worse than leaving it out.
 *
 * Artefact and transcript bodies are stored as JSON rather than shredded into
 * columns. Their shapes are the typed `CbtArtefact` union, they are read whole,
 * and P2 in the plan is about validating them at the edge rather than in SQL.
 */
export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- User-facing settings: feature toggles and the model API key.
-- SERVER SIDE ONLY. A row with secret=1 must never be returned to a client
-- component or rendered; the page shows "set" or "not set" and nothing else.
-- Gate G-P1 walks the client bundle for exactly this.
CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL,
  secret INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS metrics (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  value_kind  TEXT NOT NULL,
  evaluation  TEXT NOT NULL,
  unit        TEXT,
  target      REAL,
  band_low    REAL,
  band_high   REAL,
  sort        INTEGER NOT NULL DEFAULT 0
);

-- One row per metric per day. The PK is the "one entry per day" rule, in the
-- schema rather than in application code.
CREATE TABLE IF NOT EXISTS entries (
  metric_id   TEXT NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('logged', 'skipped')),
  value       REAL,
  note        TEXT,
  PRIMARY KEY (metric_id, observed_on)
);
CREATE INDEX IF NOT EXISTS entries_by_day ON entries(observed_on);

-- Extra same-day logs for a metric, ADDITIVE to 'entries' above.
--
-- 'entries' stays "the day's one recorded value" — everything analysis.ts and
-- piem-summary.ts already compute (trend, coverage, verdicts) keeps reading
-- exactly one row per metric per day, unchanged. This table exists because
-- logging is not a quota: the more often someone notices and records
-- something, the better, and that should never be blocked by "today is
-- already logged". Each row is its own timestamped observation; nothing here
-- is averaged, summed, or fed into the trend maths — it is a visible count
-- ("3 logged today") and a list, on the Track screen only.
CREATE TABLE IF NOT EXISTS entry_logs (
  id          TEXT PRIMARY KEY,
  metric_id   TEXT NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  value       REAL,
  logged_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entry_logs_by_day ON entry_logs(metric_id, observed_on);

-- The four areas (PIEM by default). Stored rather than hard-coded because the
-- person may rename them, use their own, or have none.
CREATE TABLE IF NOT EXISTS areas (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  blurb  TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL,
  icon   TEXT NOT NULL,
  sort   INTEGER NOT NULL DEFAULT 0
);

-- Many-to-many on purpose. A goal often sits in two areas honestly -- reading
-- in the evening is both sharper thinking and a calmer wind-down -- and
-- forcing a single choice would record something untrue.
CREATE TABLE IF NOT EXISTS goal_areas (
  goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  area_id TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  PRIMARY KEY (goal_id, area_id)
);

CREATE TABLE IF NOT EXISTS metric_areas (
  metric_id TEXT NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  area_id   TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  PRIMARY KEY (metric_id, area_id)
);

-- A goal may be measured by more than one thing ("lose weight" → weight,
-- steps, …). goals.metric_id stays as the PRIMARY measure (the sparkline and
-- correlation still read it); this join carries the full set. migrate()
-- backfills it once from goals.metric_id so existing goals keep their measure.
CREATE TABLE IF NOT EXISTS goal_metrics (
  goal_id   TEXT NOT NULL REFERENCES goals(id)   ON DELETE CASCADE,
  metric_id TEXT NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  PRIMARY KEY (goal_id, metric_id)
);

-- todo <-> habits, many-to-many. Association and nothing more: logging a habit
-- does not complete a todo, completing a todo writes no entry, and linked
-- habits feed no goal progress. None of that was asked for, so none is built.
CREATE TABLE IF NOT EXISTS task_metrics (
  task_id   TEXT NOT NULL REFERENCES tasks(id)   ON DELETE CASCADE,
  metric_id TEXT NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, metric_id)
);

-- The self-recorded daily reading: one 1-10 value per area per day. This is a
-- first-class metric of its own, kept deliberately apart from metrics/entries
-- so the four values are never blended into one number and an ordinary habit
-- never masquerades as the reading (and vice versa). A day with no row is
-- UNRECORDED -- absent, not zero -- which is the whole point downstream: the
-- correlation math must not read a missing day as a low reading.
CREATE TABLE IF NOT EXISTS piem_ratings (
  observed_on TEXT NOT NULL,
  area_id     TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  value       INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
  PRIMARY KEY (observed_on, area_id)
);
CREATE INDEX IF NOT EXISTS piem_by_day ON piem_ratings(observed_on);

-- Every PIEM save, kept. piem_ratings above is the single-value-per-day view
-- the correlation/summary maths read (latest wins); this is the append-only
-- history — a person may read the areas more than once a day, and each read is
-- a real timestamped observation, never averaged. A saved round can be
-- corrected in place (docs/decisions/0003-piem-edit-round-in-place.md): the
-- round keeps its logged_at and only the fixed values change. Mirrors
-- entry_logs. Absent is still absent: no log, no rating, the day drops out.
CREATE TABLE IF NOT EXISTS piem_logs (
  id          TEXT PRIMARY KEY,
  area_id     TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  value       INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
  logged_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS piem_logs_by_day ON piem_logs(observed_on);

CREATE TABLE IF NOT EXISTS goals (
  id          TEXT PRIMARY KEY,
  statement   TEXT NOT NULL,
  metric_id   TEXT REFERENCES metrics(id) ON DELETE SET NULL,
  target_date TEXT,
  note        TEXT,
  sort        INTEGER NOT NULL DEFAULT 0,
  -- v14 (#74): ISO timestamps, set by the store on create and on every edit
  -- (statement, date, note, habit or area links). NULL on a goal from before
  -- v14: its real dates are not known, so none is invented. The goals list
  -- says "added before dates were kept" instead.
  created_at  TEXT,
  updated_at  TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
  id               TEXT PRIMARY KEY,
  goal_id          TEXT REFERENCES goals(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  estimate_minutes INTEGER,
  actual_minutes   INTEGER,
  due_on           TEXT,
  done_on          TEXT,
  sort             INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id                TEXT PRIMARY KEY,
  intervention_id   TEXT NOT NULL,
  ordinal           INTEGER NOT NULL,
  date              TEXT NOT NULL,
  phase             TEXT NOT NULL,
  status            TEXT NOT NULL,
  mood_before       INTEGER,
  mood_after        INTEGER,
  summary           TEXT NOT NULL DEFAULT '',
  transcript_status TEXT NOT NULL DEFAULT 'none',
  agenda_json       TEXT NOT NULL DEFAULT '[]',
  -- Real timestamps, and only ever real ones. Nullable because the seeded
  -- sessions genuinely have no time of day, and a backfill would be a
  -- fabrication. A live session sets started_at when it opens and ended_at
  -- when it is wrapped up; anything else leaves them NULL and the UI omits
  -- the line rather than printing a dash.
  started_at        TEXT,
  ended_at          TEXT
);
CREATE INDEX IF NOT EXISTS sessions_by_date ON sessions(date);

CREATE TABLE IF NOT EXISTS artefacts (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  body_json  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS artefacts_by_created ON artefacts(created_at);

-- A model's reading of one session through one therapeutic approach.
--
-- One row per modality per run, so adding a second approach is an INSERT and
-- never a migration. Nothing writes this yet: the analysis screen reads it and
-- says plainly that no analysis has been run, which is the truth. The model
-- column is NOT NULL by design -- an analysis with no named model would be
-- anonymous, and the app does not show findings it cannot attribute.
CREATE TABLE IF NOT EXISTS session_analyses (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  modality_id TEXT NOT NULL,
  model       TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  body_json   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS session_analyses_by_session
  ON session_analyses(session_id);

-- An UNFINISHED session's conversation, kept while it is still going.
--
-- Until this table existed, a live session's turns lived only in the browser
-- tab's React state. A reload, a crash, or simply closing the tab lost
-- everything that had been said, leaving an "in progress" row with nothing
-- behind it -- and the detail page had to admit the session "cannot be picked
-- up where it left off".
--
-- Deliberately a SEPARATE table rather than a column on sessions, so the two
-- outcomes are cleanly different operations:
--   * throw the unfinished session away -> DELETE the draft row only; the
--     session and anything already linked to it (captures, artefacts) survive
--     or are removed on their own terms.
-- The CASCADE below is real, not decoration: node:sqlite enables
-- PRAGMA foreign_keys by default (verified against a live file), so deleting
-- a session does take its draft. deleteSession() also removes it explicitly,
-- which costs one statement and survives a change of driver.
--   * resume, then wrap up -> the summary is written to sessions as usual
--     and the draft is dropped, because it is no longer unfinished.
--
-- state_json holds the WHOLE LiveSession, not just the turns: the lens, the
-- setup, the wrap-offer flags and the closing note all have to come back or
-- the resumed session would quietly differ from the one that was left.
CREATE TABLE IF NOT EXISTS session_drafts (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL,
  state_json TEXT NOT NULL
);

-- The summary a MODEL wrote when a live session wrapped up (#65, decision
-- record 0005). One row per session; wrapping up again replaces it.
--
-- A separate table, not a column on sessions, for the same reasons as
-- session_drafts: sessions.summary holds the person's OWN words and must
-- never be confused with a model's reading of them, and a session that never
-- had a model summary simply has no row here (no NULL column to misread).
--
-- Only a model's reading is kept. The deterministic stub (no key, a dropped
-- call, or CI) is never written here: stored, it would later be shown as if a
-- model had read the session. That gate is in code (lib/session-summary-keep.ts)
-- and again in the store's saveSessionSummary.
CREATE TABLE IF NOT EXISTS session_summaries (
  session_id   TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  model        TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  summary_json TEXT NOT NULL
);

-- Every model call this app has made, with what it cost.
--
-- PLAN.md P1 is done when "you can predict a call's cost before making it";
-- that is only checkable against a record of what calls actually cost. Tokens
-- and dollars are stored as the API reported them, never recomputed from a
-- rate that may have changed since.
--
-- ok = 0 with a reason is a real, kept row: a refusal or a timeout is a call
-- that was made and billed-or-not, and dropping it would make the spend
-- history quietly optimistic.
CREATE TABLE IF NOT EXISTS model_calls (
  id TEXT PRIMARY KEY,
  called_at TEXT NOT NULL,
  model TEXT NOT NULL,
  purpose TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  reason TEXT
);

CREATE INDEX IF NOT EXISTS model_calls_by_time ON model_calls(called_at);

CREATE TABLE IF NOT EXISTS transcripts (
  id            TEXT PRIMARY KEY,
  session_id    TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  origin        TEXT NOT NULL,
  engine_id     TEXT NOT NULL,
  captured_at   TEXT NOT NULL,
  segments_json TEXT NOT NULL
);

-- A configurable check-in: an ordered set of steps the person works through.
-- A routine is an ASPIRATION for the day, not a rule — deliberately NO
-- completed_on / adherence / cadence-count column. That absence is the
-- honesty guarantee: with nothing to complete, there is no streak to keep or
-- break. Coverage on /do is DERIVED from the day's real rows instead.
CREATE TABLE IF NOT EXISTS routines (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  part         TEXT NOT NULL DEFAULT 'other'
                 CHECK (part IN ('morning','evening','other')),
  time_of_day  TEXT,                        -- 'HH:MM', nullable; a plan, never an alarm
  anchor       TEXT,                        -- habit-stacking cue ("after I…"), nullable; never a trigger
  remind       INTEGER NOT NULL DEFAULT 0,  -- ships OFF; no scheduler/notification this phase
  sort         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS routine_steps (
  id          TEXT PRIMARY KEY,
  routine_id  TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN
                ('intention','question','lookback','measure','piem','sit','talk')),
  metric_id   TEXT REFERENCES metrics(id) ON DELETE CASCADE, -- 'measure' only; NULL = log the rest
  prompt      TEXT,
  sort        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_steps_by_routine ON routine_steps(routine_id, sort);

-- Free-text answers only (intention / question / lookback). Measure and PIEM
-- steps write to entries / piem_ratings; sit and talk write nothing.
CREATE TABLE IF NOT EXISTS step_responses (
  step_id     TEXT NOT NULL REFERENCES routine_steps(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  text        TEXT NOT NULL,
  PRIMARY KEY (step_id, observed_on)
);
CREATE INDEX IF NOT EXISTS step_responses_by_day ON step_responses(observed_on);

-- "Anything worth keeping an eye on" — a short note captured at the end of a
-- practice, during a session, or on the person's own volition. Plain kept
-- text, never scored or counted; source records where it came from so the
-- record can show it honestly. session_id is set only for a session note.
CREATE TABLE IF NOT EXISTS insights (
  id          TEXT PRIMARY KEY,
  text        TEXT NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('meditation','session','routine','self')),
  session_id  TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  goal_id     TEXT REFERENCES goals(id)   ON DELETE SET NULL,
  metric_id   TEXT REFERENCES metrics(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL,
  observed_on TEXT NOT NULL,
  raise_next_session INTEGER,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS insights_by_day ON insights(observed_on);

-- The reading library. origin records where the content actually came
-- from — never blended, so the reader always knows what they're looking at.
-- body is the full text when this app actually holds it; excerpt is a
-- partial paste when it doesn't. source_ref is a research/ file path, a
-- URL, or a session id, depending on origin — never all three.
CREATE TABLE IF NOT EXISTS readings (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  origin       TEXT NOT NULL CHECK (origin IN ('research','pasted','url','session')),
  source_ref   TEXT,
  body         TEXT,
  body_origin  TEXT CHECK (body_origin IN ('file','pasted','fetched','session-summary')),
  excerpt      TEXT,
  note         TEXT,
  thread_insight_id TEXT REFERENCES insights(id) ON DELETE SET NULL,
  added_at     TEXT NOT NULL
);

-- A model's summary of one reading. Separate table, 0-or-1 per reading, never
-- inlined onto the reading itself — a reading with no summary has no row
-- here, never an empty string standing in for "not summarised yet".
CREATE TABLE IF NOT EXISTS reading_summaries (
  id          TEXT PRIMARY KEY,
  reading_id  TEXT NOT NULL REFERENCES readings(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  model       TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reading_summaries_by_reading ON reading_summaries(reading_id);

-- A completed sit, recorded ONLY when the person gives a usefulness read at the
-- end. A skipped read writes no row — unrecorded is absence, never 0/10. Many
-- rows per day are fine (you can sit twice); never averaged into a day score.
CREATE TABLE IF NOT EXISTS sits (
  id          TEXT PRIMARY KEY,
  observed_on TEXT NOT NULL,
  useful      INTEGER NOT NULL CHECK (useful BETWEEN 1 AND 10),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sits_by_day ON sits(observed_on);
`;

/** Bumped when SCHEMA_SQL changes in a way that needs a reseed in dev. */
export const SCHEMA_VERSION = "15";
