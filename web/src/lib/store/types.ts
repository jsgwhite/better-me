/**
 * The repository interface — the actual point of this layer.
 *
 * Pages stop importing `fixtures.ts` and ask a `Store` instead. That is what
 * makes Supabase a second adapter later rather than a rewrite: the SQLite
 * implementation and a future Postgres one satisfy the same shape, and the
 * fixture fallback below satisfies it too.
 *
 * Reads return the same domain types the app already uses, so nothing
 * downstream has to change.
 */

import type { Entry, Goal, Metric, Task } from "../measurements";
import type { CbtArtefact } from "../cbt";
import type { SessionLike, TranscriptLike } from "../timeline";
import type { Area, AreaId } from "../piem";
import type { Routine, RoutineStep, StepResponse } from "../routines";
import type { ModalityAnalysis, ModalityObservation, SessionAnalysis } from "../session-analysis";

/** Everything a page needs in one round trip. */
export interface Snapshot {
  metrics: Metric[];
  entries: Entry[];
  goals: Goal[];
  tasks: Task[];
  sessions: SessionLike[];
  artefacts: CbtArtefact[];
  transcripts: TranscriptLike[];
  areas: Area[];
  /** plain pairs rather than a Map, so a Snapshot stays trivially serialisable */
  goalAreas: { goalId: string; areaId: string }[];
  metricAreas: { metricId: string; areaId: string }[];
  /** goal ↔ measures, many-to-many; goals.metricId stays the primary measure */
  goalMetrics: { goalId: string; metricId: string }[];
  /** todo <-> habits; association only, see schema.ts */
  taskMetrics: { taskId: string; metricId: string }[];
  /** the self-recorded daily reading — one 1-10 value per area per day (latest) */
  piemRatings: PiemRating[];
  /** every PIEM save kept with its timestamp — history, additive to piemRatings */
  piemLogs: PiemLog[];
  /** extra same-day logs, additive to `entries` — never fed into analysis */
  entryLogs: EntryLog[];
  /** kept notes — "anything worth keeping an eye on", never scored */
  insights: Insight[];
  sits: Sit[];
  /** configurable daily check-ins — an aspiration, never a schedule */
  routines: Routine[];
  routineSteps: RoutineStep[];
  /** free-text answers for intention/question/lookback steps, keyed by day */
  stepResponses: StepResponse[];
  /** per-session model readings; empty until something actually runs one */
  sessionAnalyses: SessionAnalysis[];
  /** the reading library */
  readings: Reading[];
  /** a model's summary of one reading — 0-or-1 per reading; a reading with
   *  none simply has no matching row here */
  readingSummaries: ReadingSummary[];
}

export type ReadingOrigin = "research" | "pasted" | "url" | "session";
export type ReadingBodyOrigin = "file" | "pasted" | "fetched" | "session-summary";

/** One entry in the reading library. Provenance is never optional: `origin`
 *  says where it actually came from, and `body`/`excerpt` are mutually
 *  exclusive — a reading either has the full text this app holds, or a
 *  partial paste, never both standing in for each other. */
export interface Reading {
  id: string;
  title: string;
  origin: ReadingOrigin;
  /** a research/ file path, a URL, or a session id, depending on `origin` */
  sourceRef: string | null;
  body: string | null;
  bodyOrigin: ReadingBodyOrigin | null;
  excerpt: string | null;
  note: string | null;
  /** set when this reading was suggested against a specific open issue */
  threadInsightId: string | null;
  addedAt: string;
}

export interface ReadingSummary {
  id: string;
  readingId: string;
  text: string;
  model: string;
  createdAt: string;
}

export type InsightSource = "meditation" | "session" | "routine" | "self";

/** A short kept note. session_id is set only for a note from a session. */
export interface Insight {
  id: string;
  text: string;
  source: InsightSource;
  sessionId?: string | null;
  goalId?: string | null;
  metricId?: string | null;
  createdAt: string;
  observedOn: string;
  /** flagged, outside any session, as something to bring up next time you
   *  talk — surfaced once on the live-session opening screen, then
   *  consumed. Independent of `source`/`sessionId`: this can be raised from
   *  anywhere, not only from within a session. */
  raiseNextSession?: boolean;
  /** set once this note has actually been shown at the start of a session
   *  it was raised for — null means still pending. */
  consumedAt?: string | null;
}

/** One extra log for a metric on a day, beyond the day's one `entries` row. */
export interface EntryLog {
  id: string;
  metricId: string;
  observedOn: string;
  value?: number;
  loggedAt: string;
}

/** A completed sit with a usefulness read (1-10). Recorded only when given. */
export interface Sit {
  id: string;
  observedOn: string;
  useful: number;
  createdAt: string;
}

/** One area's self-recorded reading on one day, 1-10. */
export interface PiemRating {
  observedOn: string;
  areaId: string;
  value: number;
}

/**
 * One PIEM save, kept with its real timestamp. Additive to `piemRatings`
 * (which holds the latest value per day per area for analysis) — this is the
 * history, never averaged, and saving is always a new round. A round already
 * saved can be corrected in place (`updatePiemLogRound`,
 * docs/decisions/0003-piem-edit-round-in-place.md): a mistyped value was never
 * an observation, so keeping it would be keeping an error.
 */
export interface PiemLog {
  id: string;
  areaId: string;
  observedOn: string;
  value: number;
  loggedAt: string;
}

/**
 * One model call, as the API reported it. `ok: false` rows are kept — a
 * refusal or a timeout is still a call that happened, and dropping it would
 * make the spend history quietly optimistic.
 */
export interface ModelCall {
  id: string;
  calledAt: string;
  model: string;
  /** what it was for ("session_summary"), so spend can be attributed */
  purpose: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  costUsd: number;
  ms: number;
  ok: boolean;
  reason?: string | null;
}

/**
 * The saved state of a session that is still going.
 *
 * `state` is an opaque blob to the store - it is a serialised LiveSession, and
 * the store deliberately does not know that shape. The caller parses it.
 */
export interface SessionDraft {
  sessionId: string;
  updatedAt: string;
  state: unknown;
}

/**
 * A model-written session summary as kept with its session (#65).
 *
 * `summary` is an opaque blob to the store, like a draft's state: it is a
 * serialised SessionSummary and the caller validates it on the way back out
 * (`storedSessionSummary` in lib/session-summary.ts).
 */
export interface StoredSessionSummary {
  sessionId: string;
  model: string;
  createdAt: string;
  summary: unknown;
}

/** What the Settings screen may know about a stored value. */
export interface SettingSummary {
  key: string;
  /** the value, or null when it is a secret */
  value: string | null;
  secret: boolean;
  isSet: boolean;
}

export interface Store {
  /** Which implementation answered — rendered in Settings, never guessed. */
  readonly kind: "sqlite" | "fixtures";
  /** Where the data lives, for the Settings screen. null for fixtures. */
  readonly location: string | null;
  /** True when writes will actually persist. */
  readonly writable: boolean;

  read(): Promise<Snapshot>;

  /**
   * Record (or clear) one metric on one day. `null` removes the entry —
   * "not logged" is a real state and must be reachable, not just
   * logged-with-a-zero.
   */
  putEntry(e: Entry | { metricId: string; observedOn: string; clear: true }): Promise<void>;

  /**
   * Add ANOTHER log for a metric on a day, alongside (never replacing) the
   * day's `entries` row. Logging is not a quota — this is how "already
   * logged today" stops being a ceiling: every call adds a new row, none of
   * them touch `entries`, and none feed the trend/coverage maths in
   * analysis.ts or piem-summary.ts. Returns the created row so the UI can
   * show it immediately.
   */
  addEntryLog(e: Omit<EntryLog, "id">): Promise<EntryLog>;

  /** Permanently delete one round — every entry_logs row sharing this exact
   *  (observedOn, loggedAt) pair. The person's own undo for a mistaken
   *  "Save". */
  deleteEntryLogRound(observedOn: string, loggedAt: string): Promise<void>;

  /** Keep a note — "anything worth keeping an eye on". Returns the row. */
  createInsight(e: Omit<Insight, "id">): Promise<Insight>;

  /** Mark a "raise next session" note as surfaced, so it is offered once —
   *  when the session it was raised for actually starts, not merely shown. */
  consumeInsight(id: string, consumedAt: string): Promise<void>;

  /** Record a completed sit's usefulness read (1-10). Returns the row. */
  createSit(e: Omit<Sit, "id">): Promise<Sit>;

  /**
   * Persist a finished live session. The store assigns the ordinal (next after
   * the current max) and the id; the caller gives the day and a short summary.
   */
  createSession(input: {
    date: string;
    summary: string;
    status?: SessionLike["status"];
    transcriptStatus?: SessionLike["transcriptStatus"];
    moodBefore?: number | null;
    moodAfter?: number | null;
    /** a real clock time, when there is one; omitted leaves it null */
    startedAt?: string | null;
    endedAt?: string | null;
  }): Promise<SessionLike>;

  /**
   * Patch a session in place — used to close out a live one (its summary and
   * ended_at) without rewriting the row the rest of the app already links to.
   */
  updateSession(
    id: string,
    patch: Partial<
      Pick<
        SessionLike,
        "summary" | "status" | "transcriptStatus" | "moodBefore" | "moodAfter" | "endedAt"
      >
    >,
  ): Promise<void>;

  /**
   * Remove a session entirely. For a session that was opened and left with
   * nothing in it — the alternative is a list cluttered with empty rows the
   * person cannot act on. Callers only offer this when nothing is attached.
   */
  deleteSession(id: string): Promise<void>;

  /**
   * Persist one modality's real reading of a session — a model's own
   * observations, quoting the transcript, plus its open questions and what
   * it cannot see. One row per modality per run; re-running the same
   * modality on the same session adds a new version rather than replacing
   * the old one, so an earlier reading is never silently lost.
   */
  createSessionAnalysis(input: {
    sessionId: string;
    modalityId: string;
    model: string;
    observations: ModalityObservation[];
    questions: string[];
    limits: string;
  }): Promise<ModalityAnalysis>;

  /** Add one reading. Returns the row. */
  createReading(input: Omit<Reading, "id" | "addedAt">): Promise<Reading>;
  updateReading(id: string, patch: Partial<Omit<Reading, "id">>): Promise<void>;
  deleteReading(id: string): Promise<void>;
  /** A reading's own summary, if it has run one — replaces any previous
   *  summary for the same reading, since only the latest reading of a
   *  reading is worth keeping. */
  setReadingSummary(input: Omit<ReadingSummary, "id">): Promise<ReadingSummary>;

  /**
   * Save the in-progress state of a live session, as it happens.
   *
   * Upsert, keyed by session id: one draft per session, rewritten on every
   * turn. Kept apart from the session row so that discarding an unfinished
   * session throws away only this, and wrapping one up can drop it once the
   * real summary has been written.
   */
  saveSessionDraft(sessionId: string, state: unknown): Promise<void>;

  /** The draft for a session, or null when there is none to pick up. */
  readSessionDraft(sessionId: string): Promise<SessionDraft | null>;

  /**
   * Drop a draft without touching the session row. Used both when the person
   * throws an unfinished session away and when they wrap one up - in the
   * second case the summary has already been written, so the draft is spent.
   */
  discardSessionDraft(sessionId: string): Promise<void>;

  /** Which sessions have something to resume. Ids only - a list screen does
   *  not need the transcripts, and loading them all would be wasteful. */
  listSessionDraftIds(): Promise<string[]>;

  /**
   * Keep the summary a model wrote for a session. Upsert: one per session, and
   * wrapping the same session up again replaces it. Throws on a summary whose
   * model is "stub" - the deterministic stand-in is never kept as a reading.
   */
  saveSessionSummary(
    sessionId: string,
    summary: { model: string; createdAt: string },
  ): Promise<void>;

  /** The kept model summary for a session, or null when there is none. */
  readSessionSummary(sessionId: string): Promise<StoredSessionSummary | null>;

  /**
   * Persist an artefact (a thought record and friends) against a session.
   * Until this existed the thought-record form set a flag and told the person
   * their record was stored, which was not true.
   */
  createArtefact(input: {
    kind: string;
    sessionId?: string | null;
    createdAt: string;
    /** the artefact itself; stored whole, read back as a CbtArtefact */
    body: unknown;
  }): Promise<{ id: string }>;

  /**
   * Record (or clear) one area's 1-10 reading on one day. `clear` removes it —
   * "not recorded" is a real state, distinct from a low number, and the
   * correlation math depends on that distinction.
   */
  putPiem(
    r: PiemRating | { observedOn: string; areaId: string; clear: true },
  ): Promise<void>;

  /**
   * Append one PIEM reading to the timestamped history — the low-level step
   * behind a Save. A person can read the areas many times a day and every save
   * is kept; the caller also upserts `piem_ratings` (via putPiem) so analysis
   * keeps its latest-per-day view. Prefer `savePiemRound` for a whole round,
   * which lands the rows and their day-view upserts in one transaction. A
   * round already saved is fixed with `updatePiemLogRound`, not by appending
   * over it. Returns the created row.
   */
  addPiemLog(e: Omit<PiemLog, "id">): Promise<PiemLog>;

  /** Permanently delete one round — every piem_logs row sharing this exact
   *  (observedOn, loggedAt) pair. For each area that round touched,
   *  piem_ratings (the latest-per-day view) is recomputed from whatever is
   *  left, so it never points at a reading that no longer exists; an area with
   *  no log left has its rating row removed, which is unrecorded, not zero. */
  deletePiemLogRound(observedOn: string, loggedAt: string): Promise<void>;

  /**
   * Save a whole round — every filled area stamped with the SAME `loggedAt`,
   * which is how a round is identified — in one transaction: the history rows
   * and their piem_ratings upserts land together or not at all. A half-saved
   * round is a reading the person never gave. Prefer this over looping
   * `addPiemLog` + `putPiem` from a caller; those stay for single-area writes.
   */
  savePiemRound(
    observedOn: string,
    loggedAt: string,
    readings: { areaId: string; value: number }[],
  ): Promise<void>;

  /**
   * Correct a round that is already saved, in place
   * (docs/decisions/0003-piem-edit-round-in-place.md). The round keeps its
   * timestamp and its rows: an area in `readings` updates its value, an area
   * newly filled is inserted under that same `loggedAt`, an area no longer
   * filled is deleted (a round emptied completely is gone, as a Delete does).
   *
   * Then piem_ratings is recomputed for every area the edit touched — exactly
   * as `deletePiemLogRound` does — so editing an EARLIER round of a day leaves
   * the day-view on the later one. One transaction, no audit trail.
   *
   * Returns false, having written nothing, when no such round exists: this
   * corrects a reading the person gave, it never creates a backdated one.
   */
  updatePiemLogRound(
    observedOn: string,
    loggedAt: string,
    readings: { areaId: string; value: number }[],
  ): Promise<boolean>;

  /**
   * Settings, with secrets redacted. A secret's value is NEVER returned —
   * callers get `isSet` and nothing more, so a settings page cannot leak a key
   * into the client bundle even by accident.
   */
  listSettings(): Promise<SettingSummary[]>;
  putSetting(key: string, value: string, opts?: { secret?: boolean }): Promise<void>;
  clearSetting(key: string): Promise<void>;
  /** Server-side only: the real value. Never call this from a component. */
  readSecret(key: string): Promise<string | null>;

  /**
   * Record one model call and what it cost. Deliberately NOT part of
   * `Snapshot` — every page read would carry the whole spend history, and
   * almost no page needs it. Read it back with `listModelCalls`.
   */
  logModelCall(call: Omit<ModelCall, "id">): Promise<ModelCall>;
  /** Most recent first. `limit` caps the rows a cost page pulls. */
  listModelCalls(limit?: number): Promise<ModelCall[]>;

  // ---- creating and editing what the person tracks -----------------------
  //
  // Every write is a Promise and never throws for a validation reason: the
  // caller is a UI action wrapped in a server action that returns a result.
  // FixtureStore implements each as a no-op (it is read-only and says so), so
  // a page can call these unconditionally and let `writable` decide the UX.

  createMetric(input: Omit<Metric, "id">): Promise<Metric>;
  updateMetric(id: string, patch: Partial<Omit<Metric, "id">>): Promise<void>;
  deleteMetric(id: string): Promise<void>;
  /** Replace a metric's area links wholesale. Empty array = uncategorised. */
  setMetricAreas(metricId: string, areaIds: AreaId[]): Promise<void>;

  createGoal(input: Omit<Goal, "id">): Promise<Goal>;
  updateGoal(id: string, patch: Partial<Omit<Goal, "id">>): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  setGoalAreas(goalId: string, areaIds: AreaId[]): Promise<void>;
  /** Replace a goal's associated measures wholesale. Empty = not measured. */
  setGoalMetrics(goalId: string, metricIds: string[]): Promise<void>;
  /** Replace a todo's linked habits wholesale. Empty = none linked. */
  setTaskMetrics(taskId: string, metricIds: string[]): Promise<void>;

  /** Replace the whole set of areas — FirstRun's "use four / own / none". */
  setAreas(areas: Area[]): Promise<void>;
  renameArea(id: string, name: string, blurb?: string): Promise<void>;

  createTask(input: Omit<Task, "id">): Promise<Task>;
  updateTask(id: string, patch: Partial<Omit<Task, "id">>): Promise<void>;
  deleteTask(id: string): Promise<void>;

  // ---- routines / check-ins ----------------------------------------------
  //
  // A routine is an ordered set of steps. There is deliberately NO run or
  // completion record: whether a routine was "done today" is derived from the
  // day's real rows (entries / piem_ratings / step_responses), never tallied.

  createRoutine(input: Omit<Routine, "id">): Promise<Routine>;
  updateRoutine(id: string, patch: Partial<Omit<Routine, "id">>): Promise<void>;
  /** Cascades its steps and their step_responses (FK ON DELETE CASCADE). */
  deleteRoutine(id: string): Promise<void>;
  reorderRoutines(orderedIds: string[]): Promise<void>;

  addStep(
    routineId: string,
    input: Omit<RoutineStep, "id" | "routineId">,
  ): Promise<RoutineStep>;
  updateStep(
    id: string,
    patch: Partial<Omit<RoutineStep, "id" | "routineId">>,
  ): Promise<void>;
  deleteStep(id: string): Promise<void>;
  reorderSteps(routineId: string, orderedIds: string[]): Promise<void>;

  /**
   * Record (or clear) one text step's answer for one day. `clear` removes it —
   * absent is a real state, distinct from an empty string.
   */
  putStepResponse(
    r: StepResponse | { stepId: string; observedOn: string; clear: true },
  ): Promise<void>;
}
