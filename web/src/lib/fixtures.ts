/**
 * Fixture data — stands in for Supabase until P0 lands.
 *
 * Deliberately mixed: three different measurement kinds, one goal with no
 * metric at all, and a couple of days of gaps so the "12 of the last 30"
 * display has something honest to show.
 */
import type { Entry, Goal, Metric, Task } from "@/lib/measurements";

export const TODAY = "2026-09-01";

export const metrics: Metric[] = [
  { id: "m_gym", name: "Gym", kind: "duration", unit: "min", target: 45 },
  { id: "m_coffee", name: "Coffee", kind: "count", unit: "cups", target: 3 },
  { id: "m_deep", name: "Deep work", kind: "quantity", unit: "hours", target: 4 },
  { id: "m_screen", name: "Screen time", kind: "limit", unit: "hours", target: 2 },
  { id: "m_sleep", name: "Sleep", kind: "band", unit: "hours", bandLow: 7, bandHigh: 9 },
  { id: "m_mood", name: "Mood", kind: "rating" },
  { id: "m_meds", name: "Meditated", kind: "binary" },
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
      const v = vals[m.id]?.(d) ?? null;
      if (v === null) continue;
      out.push({ metricId: m.id, observedOn: iso, value: v });
    }
  }
  return out;
}

export const entries: Entry[] = seed();

export const goals: Goal[] = [
  {
    id: "g_sleep",
    statement: "Sleep between 7 and 9 hours",
    metricId: "m_sleep",
    targetDate: "2026-12-01",
  },
  {
    id: "g_scroll",
    statement: "Less doomscrolling in the evening",
    metricId: "m_screen",
  },
  {
    id: "g_move",
    statement: "Move most days",
    metricId: "m_gym",
  },
  {
    id: "g_father",
    statement: "Make peace with my father",
    metricId: null,
    note: "Not measurable, and that is deliberate. Tracked with check-ins, not a chart.",
  },
];

export const tasks: Task[] = [
  { id: "t1", goalId: "g_sleep", title: "Move phone charger out of the bedroom", estimateMinutes: 10, actualMinutes: 5, doneOn: "2026-08-20" },
  { id: "t2", goalId: "g_sleep", title: "Set a wind-down alarm for 22:15", estimateMinutes: 5, actualMinutes: 15, doneOn: "2026-08-22" },
  { id: "t3", goalId: "g_sleep", title: "Try two weeks without late coffee", estimateMinutes: 0, dueOn: "2026-09-14" },
  { id: "t4", goalId: "g_scroll", title: "Grayscale mode after 21:00", estimateMinutes: 15 },
  { id: "t5", goalId: "g_move", title: "Book a returner session at the gym", estimateMinutes: 20, dueOn: "2026-09-05" },
  { id: "t6", goalId: "g_father", title: "Draft the letter I will not send", estimateMinutes: 60 },
];
