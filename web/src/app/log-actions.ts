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

export interface SaveResult {
  saved: boolean;
  /** why not, when saved is false — shown to the person, so plain words */
  reason?: string;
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
