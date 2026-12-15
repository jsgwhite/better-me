/**
 * Fixture data — stands in for Supabase until P0 lands.
 *
 * Deliberately messy: skipped days, genuinely missing days, and one goal with
 * no metric at all, so the coverage line and the empty states have something
 * honest to render.
 */
import type { Entry, Goal, Metric, Task } from "@/lib/measurements";

export const TODAY = "2026-09-01";

export const metrics: Metric[] = [
  { id: "m_gym", name: "Gym", valueKind: "duration", evaluation: "at_least", unit: "min", target: 45 },
  { id: "m_coffee", name: "Coffee", valueKind: "count", evaluation: "at_most", unit: "cups", target: 3 },
  { id: "m_deep", name: "Deep work", valueKind: "quantity", evaluation: "at_least", unit: "hours", target: 4 },
  { id: "m_screen", name: "Screen time", valueKind: "quantity", evaluation: "at_most", unit: "hours", target: 2 },
  { id: "m_sleep", name: "Sleep", valueKind: "quantity", evaluation: "within_band", unit: "hours", bandLow: 7, bandHigh: 9 },
  { id: "m_mood", name: "Mood", valueKind: "rating", evaluation: "none" },
  { id: "m_meds", name: "Meditated", valueKind: "bool", evaluation: "at_least", target: 1 },
];

function seed(): Entry[] {
  const out: Entry[] = [];
  const vals: Record<string, (i: number) => number | null> = {
    m_gym: (i) => (i % 3 === 0 ? 0 : 30 + ((i * 7) % 40)),
    m_coffee: (i) => 1 + (i % 4),
    m_deep: (i) => (i % 5 === 0 ? null : 2 + ((i * 3) % 4)),
    m_screen: (i) => 1 + ((i * 5) % 4),
    m_sleep: (i) => 6 + ((i * 3) % 4),
    m_mood: (i) => 4 + ((i * 2) % 6),
    m_meds: (i) => (i % 4 === 0 ? 0 : 1),
  };
  for (let d = 29; d >= 1; d--) {
    const date = new Date(TODAY + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - d);
    const iso = date.toISOString().slice(0, 10);
    for (const m of metrics) {
      // a few explicit skips, so "skipped" and "no entry" are distinguishable
      if (m.id === "m_gym" && d % 11 === 0) {
        out.push({ metricId: m.id, observedOn: iso, state: "skipped" });
        continue;
      }
      const v = vals[m.id]?.(d) ?? null;
      if (v === null) continue; // genuinely no entry
      out.push({ metricId: m.id, observedOn: iso, state: "logged", value: v });
    }
  }
  return out;
}

export const entries: Entry[] = seed();

/**
 * Sample daily readings for the demo world only (BETTER_ME_SEED=demo). Built to
 * TRACK the habits above so the correlation screen has something honest to
 * show: Physical follows sleep, Emotional lifts on meditated days and tracks
 * mood, Intellectual follows deep work, Meaning is deliberately noisy. A few
 * days are left out entirely — unrecorded, not zero. Synthetic, like every
 * other fixture here; a real store starts with none of this.
 */
function seedPiem(): { observedOn: string; areaId: string; value: number }[] {
  const out: { observedOn: string; areaId: string; value: number }[] = [];
  const clamp = (n: number) => Math.max(1, Math.min(10, Math.round(n)));
  // deterministic per-day, per-area jitter in roughly [-1.5, 1.5], so the demo
  // readings TRACK the habits without perfectly mirroring them — a real
  // relationship reads as ρ≈0.5–0.8, not a suspicious 1.00.
  const jitter = (d: number, k: number) =>
    (((d * 9301 + k * 49297) % 233280) / 233280) * 3 - 1.5;
  for (let d = 29; d >= 1; d--) {
    if (d % 7 === 0) continue; // a genuinely unrecorded day
    const date = new Date(TODAY + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - d);
    const iso = date.toISOString().slice(0, 10);

    const sleep = 6 + ((d * 3) % 4); // mirrors m_sleep
    const mood = 4 + ((d * 2) % 6); // mirrors m_mood
    const deep = d % 5 === 0 ? null : 2 + ((d * 3) % 4); // mirrors m_deep
    const meds = d % 4 === 0 ? 0 : 1; // mirrors m_meds

    out.push({ observedOn: iso, areaId: "physical", value: clamp(sleep + jitter(d, 1)) });
    out.push({ observedOn: iso, areaId: "emotional", value: clamp(mood + (meds ? 1.5 : -1) + jitter(d, 2)) });
    if (deep !== null) {
      out.push({ observedOn: iso, areaId: "intellectual", value: clamp(2 + deep * 1.1 + jitter(d, 3)) });
    }
    // Meaning is mostly its own thing — a weak signal, so it reads as noise.
    out.push({ observedOn: iso, areaId: "meaning", value: clamp(5.5 + jitter(d, 4) * 2) });
  }
  return out;
}

export const piemRatings: { observedOn: string; areaId: string; value: number }[] =
  seedPiem();

export const goals: Goal[] = [
  // Demo dates (#74) are as synthetic as everything else here. They are set so
  // the goals list has one goal in each activity state: g_garden's target date
  // passed a week ago (going quiet) and g_father, with no habit and no date,
  // was added months ago (resting).
  {
    id: "g_sleep", statement: "Sleep between 7 and 9 hours", metricId: "m_sleep", targetDate: "2026-12-01",
    createdAt: "2026-07-20T09:00:00.000Z", updatedAt: "2026-08-10T09:00:00.000Z",
  },
  {
    id: "g_scroll", statement: "Less doomscrolling in the evening", metricId: "m_screen",
    createdAt: "2026-07-20T09:00:00.000Z", updatedAt: "2026-07-20T09:00:00.000Z",
  },
  {
    id: "g_move", statement: "Move most days", metricId: "m_gym",
    createdAt: "2026-07-22T09:00:00.000Z", updatedAt: "2026-07-22T09:00:00.000Z",
  },
  {
    id: "g_father",
    statement: "Make peace with my father",
    metricId: null,
    note: "Not measurable, and that is deliberate. Tracked with steps and notes, not a chart.",
    createdAt: "2026-06-10T09:00:00.000Z",
    updatedAt: "2026-06-10T09:00:00.000Z",
  },
  {
    id: "g_garden", statement: "Clear the garden beds before spring", metricId: null, targetDate: "2026-08-25",
    createdAt: "2026-07-28T09:00:00.000Z", updatedAt: "2026-07-28T09:00:00.000Z",
  },
];

export const tasks: Task[] = [
  { id: "t1", goalId: "g_sleep", title: "Move phone charger out of the bedroom", estimateMinutes: 15, actualMinutes: 5, doneOn: "2026-08-20" },
  { id: "t2", goalId: "g_sleep", title: "Set a wind-down alarm for 22:15", estimateMinutes: 5, actualMinutes: 15, doneOn: "2026-08-22" },
  { id: "t3", goalId: "g_sleep", title: "Try two weeks without late coffee", dueOn: "2026-09-14" },
  { id: "t4", goalId: "g_scroll", title: "Grayscale mode after 21:00", estimateMinutes: 15 },
  { id: "t5", goalId: "g_move", title: "Book a returner session at the gym", estimateMinutes: 30, dueOn: "2026-09-05" },
  { id: "t6", goalId: "g_father", title: "Draft the letter I will not send", estimateMinutes: 60 },
];
