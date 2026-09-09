/**
 * The app's idea of "today".
 *
 * Until now "today" was the hardcoded fixture date (`TODAY = "2026-09-01"`),
 * imported straight into six pages. That is correct for the seeded demo — every
 * gate keys off it and the calendar opens on the month the fixtures live in —
 * but wrong for a real tester logging on a real date, who would land on the
 * wrong month with "nothing logged today" pointing at September 2026.
 *
 * So "today" depends on which world we are in:
 *   - demo seed  → the fixture date, so every existing gate stays deterministic
 *   - otherwise  → the real calendar date
 *
 * Server-side; a page reads it once per request and passes it down to the pure
 * summary modules, which still take `today` as a parameter and are unchanged.
 */
import { TODAY } from "./fixtures";

/** True when the store was seeded with the demo fixtures. */
export function isDemoSeed(): boolean {
  return process.env.BETTER_ME_SEED === "demo";
}

export function today(): string {
  if (isDemoSeed()) return TODAY;
  // LOCAL date, not UTC. toISOString() is UTC, so for anyone east of UTC (e.g.
  // NZ, UTC+12/13) the first half of the day reads as yesterday — which made
  // Track numbers open on yesterday. The app runs on the person's own machine,
  // so the server's local date is their date.
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
