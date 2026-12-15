/**
 * The fixture adapter — the fallback, and the reason the store can ship safely.
 *
 * A Tier-A deploy (Vercel) has a read-only filesystem, so SQLite cannot open
 * there. Rather than crash or ship a broken page, `getStore()` falls back to
 * this: the same interface, backed by the fixture modules, read-only.
 *
 * `writable` is false and the Settings screen says so, because a save button
 * that silently does nothing is worse than one that is honestly disabled.
 */

import type { SettingSummary, Snapshot, Store, EntryLog, Insight, Sit, PiemLog, ModelCall, SessionDraft, StoredSessionSummary, Reading, ReadingSummary } from "./types";
import type { ModalityAnalysis, ModalityObservation } from "../session-analysis";
import type { SessionLike } from "../timeline";
import type { Area, AreaId } from "../piem";
import type { Goal, Metric, Task } from "../measurements";
import type { Routine, RoutineStep, StepResponse } from "../routines";
import { newId } from "../ids";
import { metrics, entries, goals, tasks, piemRatings } from "../fixtures";
import { sessions, artefacts } from "../cbt-fixtures";
import { transcripts } from "../transcript-fixtures";
import { DEFAULT_AREAS } from "../piem";
import { DEFAULT_GOAL_AREAS, DEFAULT_METRIC_AREAS } from "../piem-seed";
import { materialiseDefaults } from "../routine-defaults";

export function fixtureSnapshot(): Snapshot {
  // The demo world's two routines: materialised here so the demo seed (which
  // reads fixtureSnapshot) gets them, while an empty SQLite store — never
  // seeded — stays blank. Defaults are a demo/prefill source, never an implicit
  // seed of a real store.
  const { routines, routineSteps } = materialiseDefaults();
  return {
    metrics: [...metrics],
    entries: [...entries],
    goals: [...goals],
    tasks: [...tasks],
    sessions: sessions.map((s) => ({ ...s })),
    artefacts: [...artefacts],
    transcripts: transcripts.map((t) => ({ ...t })),
    areas: DEFAULT_AREAS.map((a) => ({ ...a })),
    goalAreas: DEFAULT_GOAL_AREAS.map((x) => ({ ...x })),
    metricAreas: DEFAULT_METRIC_AREAS.map((x) => ({ ...x })),
    // the demo's goal↔measure links, mirroring the backfill from goals.metricId
    goalMetrics: goals
      .filter((g) => g.metricId)
      .map((g) => ({ goalId: g.id, metricId: g.metricId as string })),
    taskMetrics: [],
    piemRatings: piemRatings.map((r) => ({ ...r })),
    piemLogs: [],
    entryLogs: [],
    insights: [],
    sits: [],
    routines,
    routineSteps,
    stepResponses: [],
    // Nothing has been analysed; an empty list is the honest state.
    sessionAnalyses: [],
    readings: [],
    readingSummaries: [],
  };
}

export class FixtureStore implements Store {
  readonly kind = "fixtures" as const;
  readonly location = null;
  readonly writable = false;

  async read(): Promise<Snapshot> {
    return fixtureSnapshot();
  }

  async listSettings(): Promise<SettingSummary[]> {
    return [];
  }
  async putSetting(): Promise<void> {}
  async clearSetting(): Promise<void> {}
  async readSecret(): Promise<string | null> {
    return null;
  }

  // Read-only: a model call made against a fixture store is not recorded, and
  // the empty list says so rather than implying nothing was ever spent.
  async logModelCall(call: Omit<ModelCall, "id">): Promise<ModelCall> {
    return { ...call, id: newId("mc") };
  }
  async listModelCalls(): Promise<ModelCall[]> {
    return [];
  }

  // Read-only: every write is a no-op. `writable` is false and the UI checks
  // it before calling, so these exist only to satisfy the interface. The
  // create methods return a shaped object with an id so a caller that ignores
  // `writable` still type-checks; nothing is persisted.
  async createMetric(input: Omit<Metric, "id">): Promise<Metric> {
    return { ...input, id: newId("m") };
  }
  async updateMetric(): Promise<void> {}
  async deleteMetric(): Promise<void> {}
  async setMetricAreas(_m: string, _a: AreaId[]): Promise<void> {
    void _m; void _a;
  }
  async createGoal(input: Omit<Goal, "id">): Promise<Goal> {
    return { ...input, id: newId("g") };
  }
  async updateGoal(): Promise<void> {}
  async deleteGoal(): Promise<void> {}
  async setGoalAreas(_g: string, _a: AreaId[]): Promise<void> {
    void _g; void _a;
  }
  async setGoalMetrics(_g: string, _m: string[]): Promise<void> {
    void _g; void _m;
  }
  async setTaskMetrics(_t: string, _m: string[]): Promise<void> {
    void _t; void _m;
  }
  async setAreas(_areas: Area[]): Promise<void> {
    void _areas;
  }
  async renameArea(): Promise<void> {}
  async createTask(input: Omit<Task, "id">): Promise<Task> {
    return { ...input, id: newId("t") };
  }
  async updateTask(): Promise<void> {}
  async deleteTask(): Promise<void> {}

  async putEntry(_e: unknown): Promise<void> {
    void _e;
    // Deliberately a no-op rather than a throw: the caller is a UI action, and
    // the UI already knows `writable` is false and says so.
  }

  async addEntryLog(e: Omit<EntryLog, "id">): Promise<EntryLog> {
    return { ...e, id: newId("el") };
  }

  async addPiemLog(e: Omit<PiemLog, "id">): Promise<PiemLog> {
    return { ...e, id: newId("pl") };
  }

  async deleteEntryLogRound(): Promise<void> {
    // no-op: read-only fixture world, same as every other write here
  }

  async deletePiemLogRound(): Promise<void> {
    // no-op: read-only fixture world, same as every other write here
  }

  async savePiemRound(
    _observedOn: string,
    _loggedAt: string,
    _readings: { areaId: string; value: number }[],
  ): Promise<void> {
    void _observedOn;
    void _loggedAt;
    void _readings;
    // no-op: read-only fixture world, same as every other write here
  }

  async updatePiemLogRound(
    _observedOn: string,
    _loggedAt: string,
    _readings: { areaId: string; value: number }[],
  ): Promise<boolean> {
    void _observedOn;
    void _loggedAt;
    void _readings;
    // No-op, and false because nothing was updated: the fixture world persists
    // no writes, so it must not claim a round it did not change.
    return false;
  }

  async createInsight(e: Omit<Insight, "id">): Promise<Insight> {
    // Read-only: hand back a shaped row so callers type-check, persist nothing.
    return { ...e, id: newId("in") };
  }

  async consumeInsight(): Promise<void> {
    // no-op: read-only fixture world, same as every other write here
  }

  async createSit(e: Omit<Sit, "id">): Promise<Sit> {
    return { ...e, id: newId("sit") };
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
    return {
      id: newId("sess"),
      ordinal: 0,
      date: input.date,
      status: input.status ?? "complete",
      moodBefore: input.moodBefore ?? null,
      moodAfter: input.moodAfter ?? null,
      summary: input.summary,
      artefactIds: [],
      transcriptStatus: input.transcriptStatus ?? "none",
      startedAt: input.startedAt ?? null,
      endedAt: input.endedAt ?? null,
    };
  }

  async updateSession(): Promise<void> {}

  async deleteSession(): Promise<void> {}

  async createSessionAnalysis(input: {
    sessionId: string;
    modalityId: string;
    model: string;
    observations: ModalityObservation[];
    questions: string[];
    limits: string;
  }): Promise<ModalityAnalysis> {
    // Read-only: hand back a shaped row so callers type-check, persist nothing.
    return { ...input, version: 1, createdAt: new Date().toISOString() };
  }

  async createReading(input: Omit<Reading, "id" | "addedAt">): Promise<Reading> {
    return { ...input, id: newId("rd"), addedAt: new Date().toISOString() };
  }
  async updateReading(): Promise<void> {}
  async deleteReading(): Promise<void> {}
  async setReadingSummary(input: Omit<ReadingSummary, "id">): Promise<ReadingSummary> {
    return { ...input, id: newId("rs") };
  }

  // Read-only: a draft cannot be kept, so there is never one to resume. Empty
  // and null are the honest answers here, not an error.
  async saveSessionDraft(): Promise<void> {}
  async readSessionDraft(): Promise<SessionDraft | null> {
    return null;
  }
  async discardSessionDraft(): Promise<void> {}
  async listSessionDraftIds(): Promise<string[]> {
    return [];
  }
  // Read-only too: nothing is kept, so there is never a kept summary to show.
  async saveSessionSummary(): Promise<void> {}
  async readSessionSummary(): Promise<StoredSessionSummary | null> {
    return null;
  }

  async createArtefact(): Promise<{ id: string }> {
    // Read-only: hand back a shaped id so callers type-check, persist nothing.
    return { id: newId("art") };
  }

  async putPiem(_r: unknown): Promise<void> {
    void _r;
    // No-op for the same reason as putEntry: read-only, and the UI honours it.
  }

  // Routines — read-only no-ops; create methods hand back a shaped row.
  async createRoutine(input: Omit<Routine, "id">): Promise<Routine> {
    return { ...input, id: newId("r") };
  }
  async updateRoutine(): Promise<void> {}
  async deleteRoutine(): Promise<void> {}
  async reorderRoutines(_ids: string[]): Promise<void> {
    void _ids;
  }
  async addStep(
    routineId: string,
    input: Omit<RoutineStep, "id" | "routineId">,
  ): Promise<RoutineStep> {
    return { ...input, id: newId("rs"), routineId };
  }
  async updateStep(): Promise<void> {}
  async deleteStep(): Promise<void> {}
  async reorderSteps(_r: string, _ids: string[]): Promise<void> {
    void _r; void _ids;
  }
  async putStepResponse(_r: StepResponse | unknown): Promise<void> {
    void _r;
  }
}
