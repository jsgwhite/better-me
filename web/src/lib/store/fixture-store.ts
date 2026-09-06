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

import type { SettingSummary, Snapshot, Store } from "./types";
import { metrics, entries, goals, tasks } from "../fixtures";
import { sessions, artefacts } from "../cbt-fixtures";
import { transcripts } from "../transcript-fixtures";
import { DEFAULT_AREAS } from "../piem";
import { DEFAULT_GOAL_AREAS, DEFAULT_METRIC_AREAS } from "../piem-seed";

export function fixtureSnapshot(): Snapshot {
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

  async putEntry(_e: unknown): Promise<void> {
    void _e;
    // Deliberately a no-op rather than a throw: the caller is a UI action, and
    // the UI already knows `writable` is false and says so.
  }
}
