/**
 * The SQLite adapter, on Node's built-in `node:sqlite`.
 *
 * SERVER ONLY. Never import this from a client component — the `node:sqlite`
 * import alone would break the browser bundle. Pages reach it through
 * `getStore()` in `./index.ts`, which is itself only called from server
 * components and route handlers.
 *
 * Why `node:sqlite` and not better-sqlite3: it ships with Node (unflagged from
 * 22.13, and CI is on 22), so there is no native module to build, nothing to
 * install, and no Docker. One file on disk, real SQL, real migrations — the
 * same mental model as the Postgres this becomes later, without any of the
 * hosting.
 *
 * First run seeds from the fixtures so the app looks exactly as it did before
 * the store existed. After that the file is the truth and the fixtures are
 * only a seed.
 */

import { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";
import { newId } from "../ids";
import { SummaryRefused } from "../session-summary-keep";
import { now as clockNow } from "../today";
import type { PiemRating, PiemLog, SettingSummary, Snapshot, Store, EntryLog, Insight, Sit, ModelCall, SessionDraft, StoredSessionSummary, Reading, ReadingSummary } from "./types";
import type { Entry, Goal, Metric, Task } from "../measurements";
import type { CbtArtefact } from "../cbt";
import type { SessionLike, TranscriptLike } from "../timeline";
import type { Area, AreaId } from "../piem";
import type { Routine, RoutineStep, StepResponse, StepKind, RoutinePart } from "../routines";
import type { ModalityAnalysis, ModalityObservation, SessionAnalysis } from "../session-analysis";

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

type Row = Record<string, unknown>;
const str = (v: unknown): string => (v == null ? "" : String(v));
const numOrUndef = (v: unknown): number | undefined =>
  v == null ? undefined : Number(v);
const numOrNull = (v: unknown): number | null =>
  v == null ? null : Number(v);

export class SqliteStore implements Store {
  readonly kind = "sqlite" as const;
  readonly writable = true;
  private db: DatabaseSync;

  constructor(readonly location: string) {
    this.db = new DatabaseSync(location);
    this.db.exec(SCHEMA_SQL);
    this.migrate();
  }

  /**
   * Additive migrations for an EXISTING database. `CREATE TABLE IF NOT EXISTS`
   * (above) makes new tables but never alters a table that already exists — so
   * a column added to an existing table in a later version has to be added
   * here, or an old dev DB keeps the old shape and a write to the new column
   * fails ("table insights has no column named goal_id"). Each step is
   * idempotent: it runs only when the column is missing, and preserves data.
   */
  private migrate(): void {
    const hasColumn = (table: string, column: string): boolean =>
      (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some(
        (c) => String(c.name) === column,
      );
    const addColumn = (table: string, column: string, decl: string): void => {
      // SQLite ADD COLUMN cannot carry a REFERENCES clause, so the migrated
      // column is a plain nullable TEXT; a fresh DB still gets the FK from
      // SCHEMA_SQL. The column's existence is what the app needs.
      if (!hasColumn(table, column)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
      }
    };

    // v7: provenance links on insights (goal/metric a capture raised).
    addColumn("insights", "goal_id", "TEXT");
    addColumn("insights", "metric_id", "TEXT");

    // v10: a note can be flagged to raise at the start of the next session,
    // independent of where it was written down.
    addColumn("insights", "raise_next_session", "INTEGER");
    addColumn("insights", "consumed_at", "TEXT");

    // v9: real start/end times on a session. Deliberately NOT backfilled —
    // existing sessions have no true time of day and inventing one would be a
    // fabrication. They stay NULL and the UI omits the line.
    addColumn("sessions", "started_at", "TEXT");
    addColumn("sessions", "ended_at", "TEXT");

    // v13: the habit-stacking cue a routine follows ("after I…").
    addColumn("routines", "anchor", "TEXT");

    // v14: when a goal was added and last changed. Deliberately NOT
    // backfilled, like sessions.started_at: an existing goal's real dates are
    // unknown, and the migration date would read as one. NULL stays NULL.
    addColumn("goals", "created_at", "TEXT");
    addColumn("goals", "updated_at", "TEXT");

    // v8: goal ↔ metrics is now many-to-many. Backfill the join from the old
    // single goals.metric_id ONCE, gated by a meta flag — running it every open
    // would resurrect a link the person later removed via setGoalMetrics.
    const flag = this.db
      .prepare("SELECT value FROM meta WHERE key = ?")
      .get("goal_metrics_backfilled") as Row | undefined;
    if (!flag) {
      this.db.exec(
        `INSERT OR IGNORE INTO goal_metrics (goal_id, metric_id)
         SELECT id, metric_id FROM goals WHERE metric_id IS NOT NULL`,
      );
      this.db
        .prepare("INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)")
        .run("goal_metrics_backfilled", "1");
    }
  }

  /** Has this database ever been seeded? */
  isEmpty(): boolean {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM metrics").get() as Row;
    return Number(row.n) === 0;
  }

  seed(data: Snapshot): void {
    const put = <T,>(sql: string, rows: T[], bind: (r: T) => unknown[]) => {
      const stmt = this.db.prepare(sql);
      for (const r of rows) stmt.run(...(bind(r) as never[]));
    };

    this.db.exec("BEGIN");
    try {
      put(
        `INSERT OR REPLACE INTO metrics
         (id,name,value_kind,evaluation,unit,target,band_low,band_high,sort)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        data.metrics,
        (m) => [
          m.id, m.name, m.valueKind, m.evaluation,
          m.unit ?? null, m.target ?? null, m.bandLow ?? null, m.bandHigh ?? null,
          data.metrics.indexOf(m),
        ],
      );
      put(
        `INSERT OR REPLACE INTO entries
         (metric_id,observed_on,state,value,note) VALUES (?,?,?,?,?)`,
        data.entries,
        (e) => [e.metricId, e.observedOn, e.state, e.value ?? null, e.note ?? null],
      );
      put(
        `INSERT OR REPLACE INTO goals
         (id,statement,metric_id,target_date,note,sort,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        data.goals,
        (g) => [
          g.id, g.statement, g.metricId ?? null, g.targetDate ?? null,
          g.note ?? null, data.goals.indexOf(g),
          g.createdAt ?? null, g.updatedAt ?? null,
        ],
      );
      put(
        `INSERT OR REPLACE INTO tasks
         (id,goal_id,title,estimate_minutes,actual_minutes,due_on,done_on,sort)
         VALUES (?,?,?,?,?,?,?,?)`,
        data.tasks,
        (t) => [
          t.id, t.goalId ?? null, t.title, t.estimateMinutes ?? null,
          t.actualMinutes ?? null, t.dueOn ?? null, t.doneOn ?? null,
          data.tasks.indexOf(t),
        ],
      );
      put(
        `INSERT OR REPLACE INTO sessions
         (id,intervention_id,ordinal,date,phase,status,mood_before,mood_after,
          summary,transcript_status,agenda_json,started_at,ended_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        data.sessions as (SessionLike & {
          interventionId?: string; phase?: string; agenda?: string[];
        })[],
        (s) => [
          s.id, s.interventionId ?? "", s.ordinal, s.date, s.phase ?? "",
          s.status, s.moodBefore, s.moodAfter, s.summary,
          s.transcriptStatus, JSON.stringify(s.agenda ?? []),
          // Seeded sessions have no real clock time. NULL, never invented.
          s.startedAt ?? null, s.endedAt ?? null,
        ],
      );

      // artefact -> session is derived from the session's artefactIds
      const owner = new Map<string, string>();
      for (const s of data.sessions) {
        for (const id of s.artefactIds) owner.set(id, s.id);
      }
      put(
        `INSERT OR REPLACE INTO artefacts
         (id,kind,session_id,created_at,body_json) VALUES (?,?,?,?,?)`,
        data.artefacts,
        (a) => [a.id, a.kind, owner.get(a.id) ?? null, a.createdAt, JSON.stringify(a)],
      );
      put(
        `INSERT OR REPLACE INTO transcripts
         (id,session_id,origin,engine_id,captured_at,segments_json)
         VALUES (?,?,?,?,?,?)`,
        data.transcripts as (TranscriptLike & { origin?: string })[],
        (t) => [
          t.id, t.sessionId, t.origin ?? "sample", t.engineId, t.capturedAt,
          JSON.stringify(t.segments),
        ],
      );
      put(
        `INSERT OR REPLACE INTO areas (id,name,blurb,colour,icon,sort)
         VALUES (?,?,?,?,?,?)`,
        data.areas,
        (a) => [a.id, a.name, a.blurb, a.colour, a.icon, a.sort],
      );
      put(
        `INSERT OR REPLACE INTO goal_areas (goal_id,area_id) VALUES (?,?)`,
        data.goalAreas,
        (x) => [x.goalId, x.areaId],
      );
      put(
        `INSERT OR REPLACE INTO metric_areas (metric_id,area_id) VALUES (?,?)`,
        data.metricAreas,
        (x) => [x.metricId, x.areaId],
      );
      put(
        `INSERT OR REPLACE INTO goal_metrics (goal_id,metric_id) VALUES (?,?)`,
        data.goalMetrics ?? [],
        (x) => [x.goalId, x.metricId],
      );
      put(
        `INSERT OR REPLACE INTO piem_ratings (observed_on,area_id,value) VALUES (?,?,?)`,
        data.piemRatings ?? [],
        (r) => [r.observedOn, r.areaId, r.value],
      );
      put(
        `INSERT OR REPLACE INTO piem_logs (id,area_id,observed_on,value,logged_at)
         VALUES (?,?,?,?,?)`,
        data.piemLogs ?? [],
        (l) => [l.id, l.areaId, l.observedOn, l.value, l.loggedAt],
      );
      put(
        `INSERT OR REPLACE INTO routines
         (id,name,part,time_of_day,anchor,remind,sort) VALUES (?,?,?,?,?,?,?)`,
        data.routines ?? [],
        (r) => [
          r.id, r.name, r.part, r.timeOfDay ?? null, r.anchor ?? null,
          r.remind ? 1 : 0,
          (data.routines ?? []).indexOf(r),
        ],
      );
      put(
        `INSERT OR REPLACE INTO routine_steps
         (id,routine_id,kind,metric_id,prompt,sort) VALUES (?,?,?,?,?,?)`,
        data.routineSteps ?? [],
        (s) => [
          s.id, s.routineId, s.kind, s.metricId ?? null, s.prompt ?? null,
          (data.routineSteps ?? [])
            .filter((x) => x.routineId === s.routineId)
            .indexOf(s),
        ],
      );
      put(
        `INSERT OR REPLACE INTO step_responses
         (step_id,observed_on,text) VALUES (?,?,?)`,
        data.stepResponses ?? [],
        (r) => [r.stepId, r.observedOn, r.text],
      );
      this.db
        .prepare("INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)")
        .run("schema_version", SCHEMA_VERSION);
      this.db
        .prepare("INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)")
        .run("seeded_at", new Date().toISOString());
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async read(): Promise<Snapshot> {
    const q = (sql: string) => this.db.prepare(sql).all() as Row[];

    const metrics: Metric[] = q("SELECT * FROM metrics ORDER BY sort").map((r) => ({
      id: str(r.id),
      name: str(r.name),
      valueKind: str(r.value_kind) as Metric["valueKind"],
      evaluation: str(r.evaluation) as Metric["evaluation"],
      unit: r.unit == null ? undefined : str(r.unit),
      target: numOrUndef(r.target),
      bandLow: numOrUndef(r.band_low),
      bandHigh: numOrUndef(r.band_high),
    }));

    const entries: Entry[] = q(
      "SELECT * FROM entries ORDER BY observed_on, metric_id",
    ).map((r) => ({
      metricId: str(r.metric_id),
      observedOn: str(r.observed_on),
      state: str(r.state) as Entry["state"],
      value: numOrUndef(r.value),
      note: r.note == null ? undefined : str(r.note),
    }));

    const goals: Goal[] = q("SELECT * FROM goals ORDER BY sort").map((r) => ({
      id: str(r.id),
      statement: str(r.statement),
      metricId: r.metric_id == null ? null : str(r.metric_id),
      targetDate: r.target_date == null ? undefined : str(r.target_date),
      note: r.note == null ? undefined : str(r.note),
      createdAt: r.created_at == null ? undefined : str(r.created_at),
      updatedAt: r.updated_at == null ? undefined : str(r.updated_at),
    }));

    const tasks: Task[] = q("SELECT * FROM tasks ORDER BY sort").map((r) => ({
      id: str(r.id),
      goalId: r.goal_id == null ? null : str(r.goal_id),
      title: str(r.title),
      estimateMinutes: numOrUndef(r.estimate_minutes),
      actualMinutes: numOrUndef(r.actual_minutes),
      dueOn: r.due_on == null ? undefined : str(r.due_on),
      doneOn: r.done_on == null ? undefined : str(r.done_on),
    })) as Task[];

    const artefactRows = q("SELECT * FROM artefacts ORDER BY created_at");
    const bySession = new Map<string, string[]>();
    for (const r of artefactRows) {
      if (r.session_id == null) continue;
      const k = str(r.session_id);
      bySession.set(k, [...(bySession.get(k) ?? []), str(r.id)]);
    }

    const sessions: SessionLike[] = q(
      "SELECT * FROM sessions ORDER BY ordinal",
    ).map((r) => ({
      id: str(r.id),
      ordinal: Number(r.ordinal),
      date: str(r.date),
      status: str(r.status) as SessionLike["status"],
      moodBefore: numOrNull(r.mood_before),
      moodAfter: numOrNull(r.mood_after),
      summary: str(r.summary),
      artefactIds: bySession.get(str(r.id)) ?? [],
      transcriptStatus: str(r.transcript_status) as SessionLike["transcriptStatus"],
      // null stays null — a session with no recorded time shows no time
      startedAt: r.started_at == null ? null : str(r.started_at),
      endedAt: r.ended_at == null ? null : str(r.ended_at),
      phase: r.phase == null ? null : str(r.phase),
      agenda: ((): string[] => {
        try {
          const a = JSON.parse(str(r.agenda_json || "[]"));
          return Array.isArray(a) ? (a as string[]) : [];
        } catch {
          return [];
        }
      })(),
    }));

    const artefacts = artefactRows.map(
      (r) => JSON.parse(str(r.body_json)) as CbtArtefact,
    );

    const transcripts: TranscriptLike[] = q(
      "SELECT * FROM transcripts ORDER BY captured_at",
    ).map((r) => ({
      id: str(r.id),
      sessionId: str(r.session_id),
      engineId: str(r.engine_id),
      capturedAt: str(r.captured_at),
      segments: JSON.parse(str(r.segments_json)),
    }));

    const areas: Area[] = q("SELECT * FROM areas ORDER BY sort").map((r) => ({
      id: str(r.id),
      name: str(r.name),
      blurb: str(r.blurb),
      colour: str(r.colour),
      icon: str(r.icon),
      sort: Number(r.sort),
    }));
    const goalAreas = q("SELECT * FROM goal_areas").map((r) => ({
      goalId: str(r.goal_id),
      areaId: str(r.area_id),
    }));
    const metricAreas = q("SELECT * FROM metric_areas").map((r) => ({
      metricId: str(r.metric_id),
      areaId: str(r.area_id),
    }));
    const goalMetrics = q("SELECT * FROM goal_metrics").map((r) => ({
      goalId: str(r.goal_id),
      metricId: str(r.metric_id),
    }));
    const taskMetrics = q("SELECT * FROM task_metrics").map((r) => ({
      taskId: str(r.task_id),
      metricId: str(r.metric_id),
    }));
    const piemRatings = q(
      "SELECT * FROM piem_ratings ORDER BY observed_on",
    ).map((r) => ({
      observedOn: str(r.observed_on),
      areaId: str(r.area_id),
      value: Number(r.value),
    }));
    const piemLogs: PiemLog[] = q(
      "SELECT * FROM piem_logs ORDER BY logged_at",
    ).map((r) => ({
      id: str(r.id),
      areaId: str(r.area_id),
      observedOn: str(r.observed_on),
      value: Number(r.value),
      loggedAt: str(r.logged_at),
    }));
    const entryLogs = q(
      "SELECT * FROM entry_logs ORDER BY logged_at",
    ).map((r) => ({
      id: str(r.id),
      metricId: str(r.metric_id),
      observedOn: str(r.observed_on),
      value: numOrUndef(r.value),
      loggedAt: str(r.logged_at),
    }));
    const insights = q(
      "SELECT * FROM insights ORDER BY created_at",
    ).map((r) => ({
      id: str(r.id),
      text: str(r.text),
      source: str(r.source) as Insight["source"],
      sessionId: r.session_id === null ? null : str(r.session_id),
      goalId: r.goal_id === null ? null : str(r.goal_id),
      metricId: r.metric_id === null ? null : str(r.metric_id),
      createdAt: str(r.created_at),
      observedOn: str(r.observed_on),
      raiseNextSession: !!r.raise_next_session,
      consumedAt: r.consumed_at === null ? null : str(r.consumed_at),
    }));

    const sits = q("SELECT * FROM sits ORDER BY created_at").map((r) => ({
      id: str(r.id),
      observedOn: str(r.observed_on),
      useful: Number(r.useful),
      createdAt: str(r.created_at),
    }));

    const routines: Routine[] = q("SELECT * FROM routines ORDER BY sort").map(
      (r) => ({
        id: str(r.id),
        name: str(r.name),
        part: str(r.part) as RoutinePart,
        timeOfDay: r.time_of_day == null ? undefined : str(r.time_of_day),
        anchor: r.anchor == null ? undefined : str(r.anchor),
        remind: Number(r.remind) === 1,
      }),
    );
    const routineSteps: RoutineStep[] = q(
      "SELECT * FROM routine_steps ORDER BY routine_id, sort",
    ).map((r) => ({
      id: str(r.id),
      routineId: str(r.routine_id),
      kind: str(r.kind) as StepKind,
      metricId: r.metric_id == null ? null : str(r.metric_id),
      prompt: r.prompt == null ? undefined : str(r.prompt),
    }));
    const stepResponses: StepResponse[] = q(
      "SELECT * FROM step_responses ORDER BY observed_on",
    ).map((r) => ({
      stepId: str(r.step_id),
      observedOn: str(r.observed_on),
      text: str(r.text),
    }));

    // One row per modality per run, folded into one record per session.
    const analysisRows = q(
      "SELECT * FROM session_analyses ORDER BY created_at",
    );
    const bySessionAnalysis = new Map<string, SessionAnalysis>();
    for (const r of analysisRows) {
      const sid = str(r.session_id);
      const existing = bySessionAnalysis.get(sid);
      const modality = {
        ...(JSON.parse(str(r.body_json)) as Record<string, unknown>),
        modalityId: str(r.modality_id),
        model: str(r.model),
        version: Number(r.version),
        createdAt: str(r.created_at),
      } as SessionAnalysis["modalities"][number];
      if (existing) existing.modalities.push(modality);
      else
        bySessionAnalysis.set(sid, {
          id: str(r.id),
          sessionId: sid,
          createdAt: str(r.created_at),
          modalities: [modality],
        });
    }
    const sessionAnalyses = [...bySessionAnalysis.values()];

    const readings: Reading[] = q("SELECT * FROM readings ORDER BY added_at DESC").map((r) => ({
      id: str(r.id),
      title: str(r.title),
      origin: str(r.origin) as Reading["origin"],
      sourceRef: r.source_ref == null ? null : str(r.source_ref),
      body: r.body == null ? null : str(r.body),
      bodyOrigin: r.body_origin == null ? null : (str(r.body_origin) as Reading["bodyOrigin"]),
      excerpt: r.excerpt == null ? null : str(r.excerpt),
      note: r.note == null ? null : str(r.note),
      threadInsightId: r.thread_insight_id == null ? null : str(r.thread_insight_id),
      addedAt: str(r.added_at),
    }));
    const readingSummaries: ReadingSummary[] = q(
      "SELECT * FROM reading_summaries ORDER BY created_at",
    ).map((r) => ({
      id: str(r.id),
      readingId: str(r.reading_id),
      text: str(r.text),
      model: str(r.model),
      createdAt: str(r.created_at),
    }));

    return {
      metrics, entries, goals, tasks, sessions, artefacts, transcripts,
      areas, goalAreas, metricAreas, goalMetrics, taskMetrics, piemRatings, piemLogs, entryLogs, insights, sits,
      routines, routineSteps, stepResponses, sessionAnalyses, readings, readingSummaries,
    };
  }

  async putEntry(
    e: Entry | { metricId: string; observedOn: string; clear: true },
  ): Promise<void> {
    if ("clear" in e) {
      this.db
        .prepare("DELETE FROM entries WHERE metric_id = ? AND observed_on = ?")
        .run(e.metricId, e.observedOn);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO entries (metric_id,observed_on,state,value,note)
         VALUES (?,?,?,?,?)
         ON CONFLICT(metric_id, observed_on) DO UPDATE SET
           state = excluded.state, value = excluded.value, note = excluded.note`,
      )
      .run(e.metricId, e.observedOn, e.state, e.value ?? null, e.note ?? null);
  }

  async addPiemLog(e: Omit<PiemLog, "id">): Promise<PiemLog> {
    const id = newId("pl");
    this.db
      .prepare(
        `INSERT INTO piem_logs (id,area_id,observed_on,value,logged_at)
         VALUES (?,?,?,?,?)`,
      )
      .run(id, e.areaId, e.observedOn, e.value, e.loggedAt);
    return { id, ...e };
  }

  async addEntryLog(e: Omit<EntryLog, "id">): Promise<EntryLog> {
    const id = newId("el");
    this.db
      .prepare(
        `INSERT INTO entry_logs (id,metric_id,observed_on,value,logged_at)
         VALUES (?,?,?,?,?)`,
      )
      .run(id, e.metricId, e.observedOn, e.value ?? null, e.loggedAt);
    return { id, ...e };
  }

  /** Delete every entry_logs row from one round — every metric shares the
   *  same loggedAt, which is exactly how a round is identified elsewhere. */
  async deleteEntryLogRound(observedOn: string, loggedAt: string): Promise<void> {
    this.db
      .prepare(`DELETE FROM entry_logs WHERE observed_on = ? AND logged_at = ?`)
      .run(observedOn, loggedAt);
  }

  /**
   * The latest-per-day view for one area, rebuilt from the `piem_logs` rows
   * that are left: the newest by logged_at, or no row at all when the area has
   * no reading that day. Absent stays absent — never a zero, because the
   * correlation maths reads that gap as "not recorded".
   *
   * Deliberately not its own transaction: it is the step both
   * `deletePiemLogRound` and `updatePiemLogRound` finish with, so they open the
   * transaction and pass the writes through here.
   */
  private recomputePiemRating(observedOn: string, areaId: string): void {
    const latest = this.db
      .prepare(
        `SELECT value FROM piem_logs WHERE observed_on = ? AND area_id = ? ORDER BY logged_at DESC LIMIT 1`,
      )
      .get(observedOn, areaId) as { value: number } | undefined;
    if (latest) {
      this.db
        .prepare(`INSERT OR REPLACE INTO piem_ratings (observed_on,area_id,value) VALUES (?,?,?)`)
        .run(observedOn, areaId, latest.value);
    } else {
      this.db
        .prepare(`DELETE FROM piem_ratings WHERE observed_on = ? AND area_id = ?`)
        .run(observedOn, areaId);
    }
  }

  /**
   * One Save, one transaction: every area appended to the timestamped history
   * under the shared `loggedAt`, and piem_ratings (the latest-per-day view)
   * upserted to it. Looping these two writes from the action left a half-saved
   * round on disk when a write in the middle went wrong — a round with three of
   * its four areas is a reading nobody gave.
   */
  async savePiemRound(
    observedOn: string,
    loggedAt: string,
    readings: { areaId: string; value: number }[],
  ): Promise<void> {
    // No `await` between BEGIN and COMMIT: the connection is shared, so a yield
    // here would let another server action's statements join (or roll back)
    // this transaction. Prepare first, then run every row synchronously.
    const insertLog = this.db.prepare(
      `INSERT INTO piem_logs (id,area_id,observed_on,value,logged_at)
       VALUES (?,?,?,?,?)`,
    );
    const upsertRating = this.db.prepare(
      `INSERT INTO piem_ratings (observed_on,area_id,value)
       VALUES (?,?,?)
       ON CONFLICT(observed_on, area_id) DO UPDATE SET value = excluded.value`,
    );
    this.db.exec("BEGIN");
    try {
      for (const r of readings) {
        insertLog.run(newId("pl"), r.areaId, observedOn, r.value, loggedAt);
        upsertRating.run(observedOn, r.areaId, r.value);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  /**
   * Delete every piem_logs row from one round, by the same shared-timestamp
   * key savePiemRound already stamps them with — then, for each area that
   * round touched, recompute piem_ratings (the latest-per-day view) from
   * whatever's left. Skipping this step would leave piem_ratings quietly
   * pointing at a reading that no longer exists in the history it's
   * supposed to summarize.
   */
  async deletePiemLogRound(observedOn: string, loggedAt: string): Promise<void> {
    this.db.exec("BEGIN");
    try {
      const areas = this.db
        .prepare(`SELECT DISTINCT area_id FROM piem_logs WHERE observed_on = ? AND logged_at = ?`)
        .all(observedOn, loggedAt) as { area_id: string }[];
      this.db
        .prepare(`DELETE FROM piem_logs WHERE observed_on = ? AND logged_at = ?`)
        .run(observedOn, loggedAt);
      for (const { area_id } of areas) this.recomputePiemRating(observedOn, area_id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  /**
   * Correct a saved round in place (docs/decisions/0003-piem-edit-round-in-place.md):
   * same timestamp, same rows, only the values the person fixed. An area the
   * round already had is updated, one newly filled is inserted under that
   * round's own `logged_at`, one emptied is deleted — so a round with nothing
   * left is deleted, as `deletePiemLogRound` does. Every area the edit touched
   * then has piem_ratings rebuilt from the logs left, which is why editing an
   * earlier round of a day cannot overwrite a later round in the day-view.
   *
   * A (observed_on, logged_at) pair with no rows is not a round the person
   * gave, so nothing is written and false comes back; the action says so rather
   * than claiming a save.
   */
  async updatePiemLogRound(
    observedOn: string,
    loggedAt: string,
    readings: { areaId: string; value: number }[],
  ): Promise<boolean> {
    this.db.exec("BEGIN");
    try {
      const round = this.db
        .prepare(`SELECT area_id FROM piem_logs WHERE observed_on = ? AND logged_at = ?`)
        .all(observedOn, loggedAt) as { area_id: string }[];
      if (round.length === 0) {
        this.db.exec("ROLLBACK");
        return false;
      }
      const had = new Set(round.map((r) => r.area_id));
      const wanted = new Map(readings.map((r) => [r.areaId, r.value]));

      const keep = this.db.prepare(
        `UPDATE piem_logs SET value = ? WHERE observed_on = ? AND logged_at = ? AND area_id = ?`,
      );
      const insert = this.db.prepare(
        `INSERT INTO piem_logs (id,area_id,observed_on,value,logged_at) VALUES (?,?,?,?,?)`,
      );
      const drop = this.db.prepare(
        `DELETE FROM piem_logs WHERE observed_on = ? AND logged_at = ? AND area_id = ?`,
      );
      for (const areaId of had) {
        const value = wanted.get(areaId);
        if (value === undefined) drop.run(observedOn, loggedAt, areaId);
        else keep.run(value, observedOn, loggedAt, areaId);
      }
      for (const [areaId, value] of wanted) {
        if (had.has(areaId)) continue;
        insert.run(newId("pl"), areaId, observedOn, value, loggedAt);
      }
      for (const areaId of new Set([...had, ...wanted.keys()])) {
        this.recomputePiemRating(observedOn, areaId);
      }
      this.db.exec("COMMIT");
      return true;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async createInsight(e: Omit<Insight, "id">): Promise<Insight> {
    const id = newId("in");
    this.db
      .prepare(
        `INSERT INTO insights (id,text,source,session_id,goal_id,metric_id,created_at,observed_on,raise_next_session,consumed_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id, e.text, e.source, e.sessionId ?? null, e.goalId ?? null, e.metricId ?? null, e.createdAt, e.observedOn,
        e.raiseNextSession ? 1 : 0, e.consumedAt ?? null,
      );
    return { id, ...e };
  }

  async consumeInsight(id: string, consumedAt: string): Promise<void> {
    this.db.prepare(`UPDATE insights SET consumed_at = ? WHERE id = ?`).run(consumedAt, id);
  }

  async createSit(e: Omit<Sit, "id">): Promise<Sit> {
    const id = newId("sit");
    this.db
      .prepare(
        `INSERT INTO sits (id,observed_on,useful,created_at) VALUES (?,?,?,?)`,
      )
      .run(id, e.observedOn, e.useful, e.createdAt);
    return { id, ...e };
  }

  async createSession(input: {
    date: string;
    summary: string;
    status?: SessionLike["status"];
    transcriptStatus?: SessionLike["transcriptStatus"];
    moodBefore?: number | null;
    moodAfter?: number | null;
    startedAt?: string | null;
    endedAt?: string | null;
  }): Promise<SessionLike> {
    const id = newId("sess");
    const row = this.db
      .prepare("SELECT COALESCE(MAX(ordinal), 0) + 1 AS n FROM sessions")
      .get() as Row;
    const ordinal = Number(row.n);
    const status = input.status ?? "complete";
    const transcriptStatus = input.transcriptStatus ?? "none";
    const moodBefore = input.moodBefore ?? null;
    const moodAfter = input.moodAfter ?? null;
    const startedAt = input.startedAt ?? null;
    const endedAt = input.endedAt ?? null;
    // phase: a live session is "open" until it is wrapped up. It is not
    // "closed" the moment it is created any more — the row now exists from the
    // moment the session opens, so things captured during it can link to it.
    const phase = status === "in_progress" ? "open" : "closed";
    this.db
      .prepare(
        `INSERT INTO sessions
         (id,intervention_id,ordinal,date,phase,status,mood_before,mood_after,
          summary,transcript_status,agenda_json,started_at,ended_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id, "live", ordinal, input.date, phase, status, moodBefore, moodAfter,
        input.summary, transcriptStatus, "[]", startedAt, endedAt,
      );
    return {
      id, ordinal, date: input.date, status, moodBefore, moodAfter,
      summary: input.summary, artefactIds: [], transcriptStatus,
      startedAt, endedAt,
    };
  }

  async updateSession(
    id: string,
    patch: Partial<
      Pick<
        SessionLike,
        "summary" | "status" | "transcriptStatus" | "moodBefore" | "moodAfter" | "endedAt"
      >
    >,
  ): Promise<void> {
    const col: Record<string, string> = {
      summary: "summary", status: "status",
      transcriptStatus: "transcript_status",
      moodBefore: "mood_before", moodAfter: "mood_after",
      endedAt: "ended_at",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    // Wrapping a session up also closes its phase.
    if (patch.status && patch.status !== "in_progress") {
      sets.push("phase = ?");
      vals.push("closed");
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db
      .prepare(`UPDATE sessions SET ${sets.join(", ")} WHERE id = ?`)
      .run(...(vals as never[]));
  }

  async deleteSession(id: string): Promise<void> {
    // artefacts.session_id is ON DELETE SET NULL, so anything made in it
    // survives unattached rather than being destroyed with the row.
    //
    // The draft goes too. session_drafts declares ON DELETE CASCADE and that
    // DOES fire — node:sqlite turns PRAGMA foreign_keys on by default, unlike
    // the sqlite3 CLI, which is easy to assume the other way round (I did, and
    // a round-trip test against a real file said otherwise: foreign_keys = 1,
    // and deleting a goal left zero orphaned goal_areas rows).
    //
    // The explicit delete stays anyway: it is one statement, it makes the
    // intent legible at the call site, and it keeps working if this ever moves
    // to an adapter whose driver does not enable foreign keys.
    this.db.prepare("DELETE FROM session_drafts WHERE session_id = ?").run(id);
    this.db.prepare("DELETE FROM session_summaries WHERE session_id = ?").run(id);
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  }

  async createSessionAnalysis(input: {
    sessionId: string;
    modalityId: string;
    model: string;
    observations: ModalityObservation[];
    questions: string[];
    limits: string;
  }): Promise<ModalityAnalysis> {
    // Versioned per (session, modality): re-running a lens adds a row rather
    // than overwriting the last one, so an earlier reading stays available.
    const prior = this.db
      .prepare(
        "SELECT MAX(version) as v FROM session_analyses WHERE session_id = ? AND modality_id = ?",
      )
      .get(input.sessionId, input.modalityId) as { v: number | null };
    const version = (prior.v ?? 0) + 1;
    const id = newId("sa");
    const createdAt = new Date().toISOString();
    const body = {
      observations: input.observations,
      questions: input.questions,
      limits: input.limits,
    };
    this.db
      .prepare(
        `INSERT INTO session_analyses (id, session_id, modality_id, model, version, created_at, body_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.sessionId, input.modalityId, input.model, version, createdAt, JSON.stringify(body));
    return {
      modalityId: input.modalityId,
      model: input.model,
      version,
      createdAt,
      observations: input.observations,
      questions: input.questions,
      limits: input.limits,
    };
  }

  async createReading(input: Omit<Reading, "id" | "addedAt">): Promise<Reading> {
    const id = newId("rd");
    const addedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO readings
         (id, title, origin, source_ref, body, body_origin, excerpt, note, thread_insight_id, added_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id, input.title, input.origin, input.sourceRef ?? null, input.body ?? null,
        input.bodyOrigin ?? null, input.excerpt ?? null, input.note ?? null,
        input.threadInsightId ?? null, addedAt,
      );
    return { id, addedAt, ...input };
  }

  async updateReading(id: string, patch: Partial<Omit<Reading, "id">>): Promise<void> {
    const col: Record<string, string> = {
      title: "title", origin: "origin", sourceRef: "source_ref", body: "body",
      bodyOrigin: "body_origin", excerpt: "excerpt", note: "note",
      threadInsightId: "thread_insight_id", addedAt: "added_at",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db.prepare(`UPDATE readings SET ${sets.join(", ")} WHERE id = ?`).run(...(vals as never[]));
  }

  async deleteReading(id: string): Promise<void> {
    // reading_summaries cascades via the schema's foreign key.
    this.db.prepare("DELETE FROM readings WHERE id = ?").run(id);
  }

  async setReadingSummary(input: Omit<ReadingSummary, "id">): Promise<ReadingSummary> {
    // Only the latest summary of a reading is worth keeping — replace, don't
    // version, unlike session_analyses (which deliberately keeps every run).
    this.db.prepare("DELETE FROM reading_summaries WHERE reading_id = ?").run(input.readingId);
    const id = newId("rs");
    this.db
      .prepare(
        `INSERT INTO reading_summaries (id, reading_id, text, model, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, input.readingId, input.text, input.model, input.createdAt);
    return { id, ...input };
  }

  async createArtefact(input: {
    kind: string;
    sessionId?: string | null;
    createdAt: string;
    body: unknown;
  }): Promise<{ id: string }> {
    const id = newId("art");
    // The body is stored whole and read back as a CbtArtefact, so the id it
    // carries must match the row's id or the two disagree on reload.
    const body =
      input.body && typeof input.body === "object"
        ? { ...(input.body as Record<string, unknown>), id }
        : input.body;
    this.db
      .prepare(
        `INSERT INTO artefacts (id,kind,session_id,created_at,body_json)
         VALUES (?,?,?,?,?)`,
      )
      .run(id, input.kind, input.sessionId ?? null, input.createdAt, JSON.stringify(body));
    return { id };
  }

  async putPiem(
    r: PiemRating | { observedOn: string; areaId: string; clear: true },
  ): Promise<void> {
    if ("clear" in r) {
      this.db
        .prepare("DELETE FROM piem_ratings WHERE observed_on = ? AND area_id = ?")
        .run(r.observedOn, r.areaId);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO piem_ratings (observed_on,area_id,value)
         VALUES (?,?,?)
         ON CONFLICT(observed_on, area_id) DO UPDATE SET value = excluded.value`,
      )
      .run(r.observedOn, r.areaId, r.value);
  }

  async listSettings(): Promise<SettingSummary[]> {
    return (this.db.prepare("SELECT * FROM settings ORDER BY key").all() as Row[]).map(
      (r) => {
        const secret = Number(r.secret) === 1;
        return {
          key: str(r.key),
          // A secret's value never leaves this method.
          value: secret ? null : str(r.value),
          secret,
          isSet: str(r.value).length > 0,
        };
      },
    );
  }

  async putSetting(
    key: string,
    value: string,
    opts?: { secret?: boolean },
  ): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO settings (key,value,secret) VALUES (?,?,?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, secret = excluded.secret`,
      )
      .run(key, value, opts?.secret ? 1 : 0);
  }

  async clearSetting(key: string): Promise<void> {
    this.db.prepare("DELETE FROM settings WHERE key = ?").run(key);
  }

  async readSecret(key: string): Promise<string | null> {
    const r = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as Row | undefined;
    return r ? str(r.value) : null;
  }

  async saveSessionDraft(sessionId: string, state: unknown): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO session_drafts (session_id, updated_at, state_json)
         VALUES (?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           updated_at = excluded.updated_at,
           state_json = excluded.state_json`,
      )
      .run(sessionId, new Date().toISOString(), JSON.stringify(state));
  }

  async readSessionDraft(sessionId: string): Promise<SessionDraft | null> {
    const r = this.db
      .prepare("SELECT * FROM session_drafts WHERE session_id = ?")
      .get(sessionId) as Row | undefined;
    if (!r) return null;
    try {
      return {
        sessionId: str(r.session_id),
        updatedAt: str(r.updated_at),
        state: JSON.parse(str(r.state_json)),
      };
    } catch {
      // A draft we cannot parse is not a draft. Returning null makes the UI
      // say there is nothing to resume, which is true, rather than throwing
      // on a page load.
      return null;
    }
  }

  async discardSessionDraft(sessionId: string): Promise<void> {
    this.db
      .prepare("DELETE FROM session_drafts WHERE session_id = ?")
      .run(sessionId);
  }

  async listSessionDraftIds(): Promise<string[]> {
    const rows = this.db
      .prepare("SELECT session_id FROM session_drafts")
      .all() as Row[];
    return rows.map((r) => str(r.session_id));
  }

  async saveSessionSummary(
    sessionId: string,
    summary: { model: string; createdAt: string },
  ): Promise<void> {
    // The same gate as lib/session-summary-keep.ts, kept here too so no other
    // caller can store the stub as though a model had written it.
    if (!summary.model || summary.model === "stub") {
      throw new Error("only a model-written summary is kept");
    }
    // Only against a session that exists and was not abandoned. The id comes
    // from the client. A closed ("complete") row is allowed: the wrap-up
    // screen offers End session at once ("you don't have to wait"), so the
    // session is often closed before a live model call returns, and the
    // summary still belongs to it. An unknown or abandoned row is refused.
    const row = this.db
      .prepare("SELECT status FROM sessions WHERE id = ?")
      .get(sessionId) as Row | undefined;
    if (!row) {
      throw new SummaryRefused("there is no saved session with that id");
    }
    if (str(row.status) === "abandoned") {
      throw new SummaryRefused("that session was abandoned");
    }
    this.db
      .prepare(
        `INSERT INTO session_summaries (session_id, model, created_at, summary_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           model = excluded.model,
           created_at = excluded.created_at,
           summary_json = excluded.summary_json`,
      )
      .run(sessionId, summary.model, summary.createdAt, JSON.stringify(summary));
  }

  async readSessionSummary(sessionId: string): Promise<StoredSessionSummary | null> {
    const r = this.db
      .prepare("SELECT * FROM session_summaries WHERE session_id = ?")
      .get(sessionId) as Row | undefined;
    if (!r) return null;
    try {
      return {
        sessionId: str(r.session_id),
        model: str(r.model),
        createdAt: str(r.created_at),
        summary: JSON.parse(str(r.summary_json)),
      };
    } catch {
      // Unparseable is the same as absent: the page shows no model reading
      // rather than throwing on load.
      return null;
    }
  }

  async logModelCall(call: Omit<ModelCall, "id">): Promise<ModelCall> {
    const row: ModelCall = { ...call, id: newId("mc") };
    this.db
      .prepare(
        `INSERT INTO model_calls
           (id, called_at, model, purpose, input_tokens, output_tokens,
            cache_read_tokens, cache_creation_tokens, cost_usd, ms, ok, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.calledAt,
        row.model,
        row.purpose,
        row.inputTokens,
        row.outputTokens,
        row.cacheReadTokens,
        row.cacheCreationTokens,
        row.costUsd,
        row.ms,
        row.ok ? 1 : 0,
        row.reason ?? null,
      );
    return row;
  }

  async listModelCalls(limit = 100): Promise<ModelCall[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM model_calls ORDER BY called_at DESC, rowid DESC LIMIT ?",
      )
      .all(limit) as Row[];
    return rows.map((r) => ({
      id: str(r.id),
      calledAt: str(r.called_at),
      model: str(r.model),
      purpose: str(r.purpose),
      inputTokens: Number(r.input_tokens ?? 0),
      outputTokens: Number(r.output_tokens ?? 0),
      cacheReadTokens: Number(r.cache_read_tokens ?? 0),
      cacheCreationTokens: Number(r.cache_creation_tokens ?? 0),
      costUsd: Number(r.cost_usd ?? 0),
      ms: Number(r.ms ?? 0),
      ok: Number(r.ok ?? 1) === 1,
      reason: r.reason == null ? null : str(r.reason),
    }));
  }

  // ---- writes -------------------------------------------------------------

  /** Next sort value for a table, so a new row lands at the end. */
  private nextSort(table: string): number {
    const r = this.db
      .prepare(`SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM ${table}`)
      .get() as Row;
    return Number(r.n);
  }

  async createMetric(input: Omit<Metric, "id">): Promise<Metric> {
    const metric: Metric = { ...input, id: newId("m") };
    this.db
      .prepare(
        `INSERT INTO metrics (id,name,value_kind,evaluation,unit,target,band_low,band_high,sort)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        metric.id, metric.name, metric.valueKind, metric.evaluation,
        metric.unit ?? null, metric.target ?? null,
        metric.bandLow ?? null, metric.bandHigh ?? null,
        this.nextSort("metrics"),
      );
    return metric;
  }

  async updateMetric(id: string, patch: Partial<Omit<Metric, "id">>): Promise<void> {
    const col: Record<string, string> = {
      name: "name", valueKind: "value_kind", evaluation: "evaluation",
      unit: "unit", target: "target", bandLow: "band_low", bandHigh: "band_high",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db.prepare(`UPDATE metrics SET ${sets.join(", ")} WHERE id = ?`).run(...(vals as never[]));
  }

  async deleteMetric(id: string): Promise<void> {
    // entries and *_areas cascade via the schema's foreign keys.
    this.db.prepare("DELETE FROM metrics WHERE id = ?").run(id);
  }

  async setMetricAreas(metricId: string, areaIds: AreaId[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM metric_areas WHERE metric_id = ?").run(metricId);
      const stmt = this.db.prepare(
        "INSERT OR IGNORE INTO metric_areas (metric_id,area_id) VALUES (?,?)",
      );
      for (const a of areaIds) stmt.run(metricId, a);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async createGoal(input: Omit<Goal, "id">): Promise<Goal> {
    // The store owns the timestamps: a caller cannot backdate a goal.
    const now = clockNow().toISOString();
    const goal: Goal = { ...input, id: newId("g"), createdAt: now, updatedAt: now };
    this.db
      .prepare(
        `INSERT INTO goals (id,statement,metric_id,target_date,note,sort,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run(
        goal.id, goal.statement, goal.metricId ?? null,
        goal.targetDate ?? null, goal.note ?? null, this.nextSort("goals"),
        now, now,
      );
    return goal;
  }

  async updateGoal(id: string, patch: Partial<Omit<Goal, "id">>): Promise<void> {
    const col: Record<string, string> = {
      statement: "statement", metricId: "metric_id",
      targetDate: "target_date", note: "note",
    };
    const current = this.db
      .prepare("SELECT statement, metric_id, target_date, note FROM goals WHERE id = ?")
      .get(id) as Row | undefined;
    if (!current) return;
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      // A save that changes nothing is not a change to the goal (#74).
      if ((current[col[k]] ?? null) === (v ?? null)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    if (sets.length === 0) return;
    sets.push("updated_at = ?");
    vals.push(clockNow().toISOString());
    vals.push(id);
    this.db.prepare(`UPDATE goals SET ${sets.join(", ")} WHERE id = ?`).run(...(vals as never[]));
  }

  /** The ids linked to a goal in a link table, as a set. */
  private linkSet(table: "goal_areas" | "goal_metrics", column: "area_id" | "metric_id", goalId: string): Set<string> {
    const rows = this.db
      .prepare(`SELECT ${column} AS v FROM ${table} WHERE goal_id = ?`)
      .all(goalId) as Row[];
    return new Set(rows.map((r) => str(r.v)));
  }

  /** A change to a goal's links is a change to the goal (#74). */
  private touchGoal(goalId: string): void {
    this.db
      .prepare("UPDATE goals SET updated_at = ? WHERE id = ?")
      .run(clockNow().toISOString(), goalId);
  }

  async deleteGoal(id: string): Promise<void> {
    this.db.prepare("DELETE FROM goals WHERE id = ?").run(id);
  }

  async setGoalAreas(goalId: string, areaIds: AreaId[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      const before = this.linkSet("goal_areas", "area_id", goalId);
      this.db.prepare("DELETE FROM goal_areas WHERE goal_id = ?").run(goalId);
      const stmt = this.db.prepare(
        "INSERT OR IGNORE INTO goal_areas (goal_id,area_id) VALUES (?,?)",
      );
      for (const a of areaIds) stmt.run(goalId, a);
      if (!sameSet(before, this.linkSet("goal_areas", "area_id", goalId))) this.touchGoal(goalId);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async setTaskMetrics(taskId: string, metricIds: string[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM task_metrics WHERE task_id = ?").run(taskId);
      const stmt = this.db.prepare(
        "INSERT OR IGNORE INTO task_metrics (task_id,metric_id) VALUES (?,?)",
      );
      for (const m of metricIds) stmt.run(taskId, m);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async setGoalMetrics(goalId: string, metricIds: string[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      const before = this.linkSet("goal_metrics", "metric_id", goalId);
      this.db.prepare("DELETE FROM goal_metrics WHERE goal_id = ?").run(goalId);
      const stmt = this.db.prepare(
        "INSERT OR IGNORE INTO goal_metrics (goal_id,metric_id) VALUES (?,?)",
      );
      for (const m of metricIds) stmt.run(goalId, m);
      // Keep goals.metric_id meaningful as the PRIMARY measure: if the goal had
      // none and now has associations, adopt the first as primary (never clear
      // an existing primary).
      const row = this.db
        .prepare("SELECT metric_id FROM goals WHERE id = ?")
        .get(goalId) as Row | undefined;
      if (row && row.metric_id == null && metricIds.length > 0) {
        this.db
          .prepare("UPDATE goals SET metric_id = ? WHERE id = ?")
          .run(metricIds[0], goalId);
      }
      if (!sameSet(before, this.linkSet("goal_metrics", "metric_id", goalId))) this.touchGoal(goalId);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async setAreas(areas: Area[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      // Replace the whole set. Links to a removed area go with it (cascade),
      // which is the honest outcome of "I don't use that category any more".
      this.db.prepare("DELETE FROM areas").run();
      const stmt = this.db.prepare(
        `INSERT INTO areas (id,name,blurb,colour,icon,sort) VALUES (?,?,?,?,?,?)`,
      );
      areas.forEach((a, i) =>
        stmt.run(a.id, a.name, a.blurb, a.colour, a.icon, a.sort ?? i),
      );
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async renameArea(id: string, name: string, blurb?: string): Promise<void> {
    if (blurb === undefined) {
      this.db.prepare("UPDATE areas SET name = ? WHERE id = ?").run(name, id);
    } else {
      this.db
        .prepare("UPDATE areas SET name = ?, blurb = ? WHERE id = ?")
        .run(name, blurb, id);
    }
  }

  async createTask(input: Omit<Task, "id">): Promise<Task> {
    const task: Task = { ...input, id: newId("t") };
    this.db
      .prepare(
        `INSERT INTO tasks (id,goal_id,title,estimate_minutes,actual_minutes,due_on,done_on,sort)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run(
        task.id, task.goalId ?? null, task.title,
        task.estimateMinutes ?? null, task.actualMinutes ?? null,
        task.dueOn ?? null, task.doneOn ?? null, this.nextSort("tasks"),
      );
    return task;
  }

  async updateTask(id: string, patch: Partial<Omit<Task, "id">>): Promise<void> {
    const col: Record<string, string> = {
      goalId: "goal_id", title: "title", estimateMinutes: "estimate_minutes",
      actualMinutes: "actual_minutes", dueOn: "due_on", doneOn: "done_on",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...(vals as never[]));
  }

  async deleteTask(id: string): Promise<void> {
    this.db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
  }

  // ---- routines / check-ins ----------------------------------------------

  async createRoutine(input: Omit<Routine, "id">): Promise<Routine> {
    const routine: Routine = { ...input, id: newId("r") };
    this.db
      .prepare(
        `INSERT INTO routines (id,name,part,time_of_day,anchor,remind,sort)
         VALUES (?,?,?,?,?,?,?)`,
      )
      .run(
        routine.id, routine.name, routine.part, routine.timeOfDay ?? null,
        routine.anchor?.trim() || null,
        routine.remind ? 1 : 0, this.nextSort("routines"),
      );
    return routine;
  }

  async updateRoutine(
    id: string,
    patch: Partial<Omit<Routine, "id">>,
  ): Promise<void> {
    const col: Record<string, string> = {
      name: "name", part: "part", timeOfDay: "time_of_day", anchor: "anchor",
      remind: "remind",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(
        k === "remind"
          ? (v ? 1 : 0)
          : k === "anchor"
            ? (typeof v === "string" ? v.trim() : "") || null // blank clears it
            : (v ?? null),
      );
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db
      .prepare(`UPDATE routines SET ${sets.join(", ")} WHERE id = ?`)
      .run(...(vals as never[]));
  }

  async deleteRoutine(id: string): Promise<void> {
    // routine_steps and their step_responses cascade via the schema's FKs.
    this.db.prepare("DELETE FROM routines WHERE id = ?").run(id);
  }

  async reorderRoutines(orderedIds: string[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      const stmt = this.db.prepare("UPDATE routines SET sort = ? WHERE id = ?");
      orderedIds.forEach((id, i) => stmt.run(i, id));
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async addStep(
    routineId: string,
    input: Omit<RoutineStep, "id" | "routineId">,
  ): Promise<RoutineStep> {
    const step: RoutineStep = { ...input, id: newId("rs"), routineId };
    const next = this.db
      .prepare(
        "SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM routine_steps WHERE routine_id = ?",
      )
      .get(routineId) as Row;
    this.db
      .prepare(
        `INSERT INTO routine_steps (id,routine_id,kind,metric_id,prompt,sort)
         VALUES (?,?,?,?,?,?)`,
      )
      .run(
        step.id, routineId, step.kind, step.metricId ?? null,
        step.prompt ?? null, Number(next.n),
      );
    return step;
  }

  async updateStep(
    id: string,
    patch: Partial<Omit<RoutineStep, "id" | "routineId">>,
  ): Promise<void> {
    const col: Record<string, string> = {
      kind: "kind", metricId: "metric_id", prompt: "prompt",
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in col)) continue;
      sets.push(`${col[k]} = ?`);
      vals.push(v ?? null);
    }
    if (sets.length === 0) return;
    vals.push(id);
    this.db
      .prepare(`UPDATE routine_steps SET ${sets.join(", ")} WHERE id = ?`)
      .run(...(vals as never[]));
  }

  async deleteStep(id: string): Promise<void> {
    // step_responses cascade via the schema's FK.
    this.db.prepare("DELETE FROM routine_steps WHERE id = ?").run(id);
  }

  async reorderSteps(routineId: string, orderedIds: string[]): Promise<void> {
    this.db.exec("BEGIN");
    try {
      const stmt = this.db.prepare(
        "UPDATE routine_steps SET sort = ? WHERE id = ? AND routine_id = ?",
      );
      orderedIds.forEach((id, i) => stmt.run(i, id, routineId));
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async putStepResponse(
    r: StepResponse | { stepId: string; observedOn: string; clear: true },
  ): Promise<void> {
    if ("clear" in r) {
      this.db
        .prepare("DELETE FROM step_responses WHERE step_id = ? AND observed_on = ?")
        .run(r.stepId, r.observedOn);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO step_responses (step_id,observed_on,text)
         VALUES (?,?,?)
         ON CONFLICT(step_id, observed_on) DO UPDATE SET text = excluded.text`,
      )
      .run(r.stepId, r.observedOn, r.text);
  }

  close(): void {
    this.db.close();
  }
}
