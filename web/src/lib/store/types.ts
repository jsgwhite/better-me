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
import type { Area } from "../piem";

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
   * Settings, with secrets redacted. A secret's value is NEVER returned —
   * callers get `isSet` and nothing more, so a settings page cannot leak a key
   * into the client bundle even by accident.
   */
  listSettings(): Promise<SettingSummary[]>;
  putSetting(key: string, value: string, opts?: { secret?: boolean }): Promise<void>;
  clearSetting(key: string): Promise<void>;
  /** Server-side only: the real value. Never call this from a component. */
  readSecret(key: string): Promise<string | null>;
}
