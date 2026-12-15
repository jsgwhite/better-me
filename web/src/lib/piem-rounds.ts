/**
 * Telling a repeat Save apart from a new reading (#84).
 *
 * A PIEM round is every piem_logs row sharing one (observedOn, loggedAt). Two
 * rounds with the same values hours apart are real, separate readings (a
 * 5/5/5/5 morning and a 5/5/5/5 evening). The same values again within a few
 * minutes are almost always a second press of Save, which used to show as two
 * identical chips (11:01, 11:01). Only that case is treated as a duplicate.
 *
 * Pure module: no React, no store. Used by the Save button (to disable it and
 * say why) and by savePiemReading (to refuse the write), so both agree.
 */

import type { PiemLog } from "@/lib/store/types";

/** How recent the latest round must be for identical values to count as a repeat. */
export const PIEM_DUPLICATE_WINDOW_MS = 10 * 60_000;

/**
 * The latest saved round for `observedOn`, if `readings` are exactly its
 * values (same areas, same numbers) and it was saved less than the window
 * before `nowMs`. Otherwise null: the reading is new and should be saved.
 */
export function recentDuplicateRound(
  logs: readonly PiemLog[],
  observedOn: string,
  readings: readonly { areaId: string; value: number }[],
  nowMs: number,
  windowMs: number = PIEM_DUPLICATE_WINDOW_MS,
): { at: string } | null {
  if (readings.length === 0) return null;
  let latest: string | null = null;
  for (const l of logs) {
    if (l.observedOn === observedOn && (latest === null || l.loggedAt > latest)) {
      latest = l.loggedAt;
    }
  }
  if (latest === null) return null;

  const savedMs = Date.parse(latest);
  if (!Number.isFinite(savedMs) || nowMs - savedMs >= windowMs) return null;

  const round = new Map<string, number>();
  for (const l of logs) {
    if (l.observedOn === observedOn && l.loggedAt === latest) round.set(l.areaId, l.value);
  }
  if (round.size !== readings.length) return null;
  for (const r of readings) {
    if (round.get(r.areaId) !== r.value) return null;
  }
  return { at: latest };
}
