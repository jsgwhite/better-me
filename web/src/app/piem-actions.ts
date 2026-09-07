"use server";

/**
 * Persisting the daily PIEM reading. SERVER ONLY.
 *
 * The same shape as log-actions.ts: PiemQuickEntry holds the four values in
 * React state and updates optimistically (typing a digit must not wait on a
 * disk), then calls this — the one path that actually writes. It returns a
 * result rather than throwing, because the caller is a keystroke, and a refused
 * write has to be something the island can show calmly.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import type { PiemRating } from "@/lib/store/types";

export interface SaveResult {
  saved: boolean;
  /** why not, when saved is false — shown to the person, so plain words */
  reason?: string;
}

function refresh() {
  revalidatePath("/goals");
  revalidatePath("/goals/log");
  revalidatePath("/do");
  revalidatePath("/artefacts");
  revalidatePath("/goals/analysis");
}

export async function savePiem(r: PiemRating): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.putPiem(r);
    refresh();
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Remove one area's reading for a day — "not recorded" is a state, not a low number. */
export async function clearPiem(
  observedOn: string,
  areaId: string,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.putPiem({ observedOn, areaId, clear: true });
    refresh();
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
