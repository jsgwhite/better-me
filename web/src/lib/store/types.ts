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

/** Everything a page needs in one round trip. */
export interface Snapshot {
  metrics: Metric[];
  entries: Entry[];
  goals: Goal[];
  tasks: Task[];
  sessions: SessionLike[];
  artefacts: CbtArtefact[];
  transcripts: TranscriptLike[];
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
}
