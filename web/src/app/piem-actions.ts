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
import { PIEM_DUPLICATE_WINDOW_MS, recentDuplicateRound } from "@/lib/piem-rounds";

export interface SaveResult {
  saved: boolean;
  /** why not, when saved is false — shown to the person, so plain words */
  reason?: string;
}

function refresh() {
  revalidatePath("/piem");
  revalidatePath("/");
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

/**
 * Save a whole reading at once — the explicit Save button. Each filled area is
 * appended to the timestamped history (piem_logs) AND upserts piem_ratings to
 * this latest value (the one-per-day view analysis reads). Called on Save, not
 * per keystroke, and may be called many times a day — every call is kept,
 * except an exact repeat of the day's latest round saved within the last
 * PIEM_DUPLICATE_WINDOW_MS (a second press of Save, #84), which is refused
 * with a plain reason. The Save button already stays disabled in that case;
 * this guard covers a double click or a second tab.
 * Returns the timestamp it recorded so the UI can show "saved HH:MM".
 */
export async function savePiemReading(
  observedOn: string,
  readings: { areaId: string; value: number }[],
): Promise<SaveResult & { loggedAt?: string }> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  if (readings.length === 0) {
    return { saved: false, reason: "nothing was filled in" };
  }
  const now = new Date();
  const loggedAt = now.toISOString();
  try {
    const { piemLogs } = await store.read();
    if (recentDuplicateRound(piemLogs, observedOn, readings, now.getTime())) {
      return {
        saved: false,
        reason: `it is the same as the reading saved less than ${PIEM_DUPLICATE_WINDOW_MS / 60_000} minutes ago, so there was nothing new to save`,
      };
    }
    for (const r of readings) {
      await store.addPiemLog({ areaId: r.areaId, observedOn, value: r.value, loggedAt });
      await store.putPiem({ observedOn, areaId: r.areaId, value: r.value });
    }
    refresh();
    return { saved: true, loggedAt };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Permanently delete one saved round — every piem_logs row sharing that
 *  exact timestamp. The store also recomputes piem_ratings from whatever's
 *  left for the areas that round touched, so the latest-per-day view never
 *  quietly points at a reading that no longer exists. */
export async function deletePiemLogRound(
  observedOn: string,
  loggedAt: string,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.deletePiemLogRound(observedOn, loggedAt);
    refresh();
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the delete did not complete",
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
