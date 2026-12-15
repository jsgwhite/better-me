/**
 * Keep a model-written session summary with its session (#65, decision
 * record 0005).
 *
 * The gate is here, in code, not in the prompt or the client: only a summary a
 * model actually wrote is kept. The deterministic stub (stub mode, no key, or a
 * call that failed and fell back) is never stored, because a stored summary is
 * later shown as the model's reading and the stub is not one.
 *
 * Never throws: the summary has already been shown, and failing to keep it must
 * not turn into an error on the wrap-up screen. The result says what happened.
 */

import type { SessionSummary } from "./session-summary";

/**
 * A refusal the store gives on purpose, with a reason fit to show the person.
 * Any other throw is reported as an incomplete write.
 */
export class SummaryRefused extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "SummaryRefused";
  }
}

export type KeepResult =
  | { kept: true }
  | { kept: false; reason: string };

/** The slice of the store this needs, so it can be tested without SQLite. */
export interface SummaryStore {
  writable: boolean;
  saveSessionSummary(sessionId: string, summary: SessionSummary): Promise<void>;
}

export async function keepSessionSummary(
  store: SummaryStore,
  storeId: string | null | undefined,
  summary: SessionSummary,
): Promise<KeepResult> {
  if (summary.model === "stub") {
    return { kept: false, reason: "not a model's reading" };
  }
  if (typeof storeId !== "string" || !storeId.trim()) {
    return { kept: false, reason: "this session was not saved" };
  }
  if (!store.writable) {
    return { kept: false, reason: "this copy is running read-only" };
  }
  try {
    await store.saveSessionSummary(storeId, summary);
    return { kept: true };
  } catch (e) {
    if (e instanceof SummaryRefused) return { kept: false, reason: e.reason };
    return { kept: false, reason: "the write did not complete" };
  }
}
