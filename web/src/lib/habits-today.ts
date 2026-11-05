/**
 * "What does today look like?" as plain data — the shape the MCP server's
 * `get_today` tool returns to a model.
 *
 * Pure: it takes a Snapshot and a date and does no I/O, so it is tested like
 * every other summary module and the MCP layer stays a thin adapter.
 *
 * Neutral by design, like `verdictFor`: states, never scores. A habit with no
 * entry today is "not logged", which is a fact about the data, not a miss.
 */
import { verdictFor, type Verdict } from "./measurements";
import { anchorLine } from "./routines";
import { coversToday } from "./routine-coverage";
import type { Snapshot } from "./store/types";

export interface HabitToday {
  name: string;
  unit?: string;
  /** undefined when nothing was logged today */
  value?: number;
  state: "logged" | "skipped" | "not logged";
  verdict: Verdict;
  note?: string;
}

export interface RoutineToday {
  name: string;
  /** "After the pharmacy visit", when the routine has a cue */
  cue: string | null;
  timeOfDay?: string;
  steps: number;
  doneToday: boolean;
}

export interface Today {
  date: string;
  habits: HabitToday[];
  routines: RoutineToday[];
}

export function habitsToday(snap: Snapshot, date: string): Today {
  const entries = snap.entries ?? [];
  const habits: HabitToday[] = (snap.metrics ?? []).map((m) => {
    const entry = entries.find(
      (e) => e.metricId === m.id && e.observedOn === date,
    );
    return {
      name: m.name,
      unit: m.unit,
      value: entry?.state === "logged" ? entry.value : undefined,
      state: entry ? entry.state : "not logged",
      verdict: verdictFor(m, entry),
      note: entry?.note,
    };
  });

  const steps = snap.routineSteps ?? [];
  const ctx = {
    entries,
    piemRatings: snap.piemRatings ?? [],
    stepResponses: snap.stepResponses ?? [],
    today: date,
  };
  const routines: RoutineToday[] = (snap.routines ?? []).map((r) => ({
    name: r.name,
    cue: anchorLine(r.anchor),
    timeOfDay: r.timeOfDay,
    steps: steps.filter((s) => s.routineId === r.id).length,
    doneToday: coversToday(r, steps, ctx),
  }));

  return { date, habits, routines };
}
