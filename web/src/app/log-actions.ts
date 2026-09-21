"use server";

/**
 * Persisting a logged day. SERVER ONLY.
 *
 * QuickLog is a client island that has always held the day in React state, so
 * a reload lost it. This is the one write path: the island updates optimistically
 * (typing must not wait on a disk) and calls this, which is the only thing that
 * can actually touch the store.
 *
 * It returns a result rather than throwing, because the caller is a keystroke.
 * A failed save has to be something the UI can show calmly, not an exception in
 * the middle of typing a number.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import type { Entry } from "@/lib/measurements";
import type { EntryLog } from "@/lib/store/types";

export interface SaveResult {
  saved: boolean;
  /** why not, when saved is false — shown to the person, so plain words */
  reason?: string;
}

export interface LogResult extends SaveResult {
  log?: EntryLog;
}

export async function saveEntry(e: Entry): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.putEntry(e);
    revalidatePath("/goals");
    revalidatePath("/artefacts");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/**
 * Add another log for a metric today, alongside whatever `entries` already
 * holds. There is no ceiling — logging more often is always allowed, and
 * this never touches the day's `entries` row, so nothing downstream (trend,
 * coverage, verdicts) changes shape because of an extra log.
 *
 * `loggedAt`, when given, lets several metrics logged together share one
 * exact timestamp — that shared value is the real, stable key a "round" of
 * habits saved together is grouped and re-opened by (never a list position,
 * which a habit added or removed since would silently shift). Omitted for a
 * single "log again" click, which stamps its own moment as usual.
 */
export async function addEntryLog(
  metricId: string,
  observedOn: string,
  value?: number,
  loggedAt?: string,
): Promise<LogResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const log = await store.addEntryLog({
      metricId,
      observedOn,
      value,
      loggedAt: loggedAt ?? new Date().toISOString(),
    });
    revalidatePath("/goals/log");
    return { saved: true, log };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Permanently delete one saved round — every EntryLog sharing that exact
 *  timestamp. The person's own undo for a mistaken Save; never touches the
 *  day's live `entries` row, which is independent of any round. */
export async function deleteEntryLogRound(
  observedOn: string,
  loggedAt: string,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.deleteEntryLogRound(observedOn, loggedAt);
    revalidatePath("/goals/log");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the delete did not complete",
    };
  }
}

/** Remove a day's entry entirely — "not logged" is a state you can get back to. */
export async function clearEntry(
  metricId: string,
  observedOn: string,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.putEntry({ metricId, observedOn, clear: true });
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
