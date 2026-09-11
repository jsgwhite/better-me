/**
 * The thread from a session to what actually came of it.
 *
 * An issue raised in a session becomes a goal, a goal grows steps and measures,
 * and a measure either gets logged or it does not. Every one of those links is
 * already recorded — `insights.sessionId` → `insights.goalId` → `goals` →
 * `tasks` / `goal_metrics` → `entries` — and until now nothing read the chain
 * end to end. This does, as pure data.
 *
 * The point of the view it feeds is borrowed from 1:1 practice rather than from
 * wellness apps: a commitment nobody ever looks at again quietly stops being
 * real. So the honest thing is to show the chain as it stands — including the
 * goals with nothing logged against them — without comment, congratulation or
 * nagging.
 *
 * Rules this module exists to keep:
 *  - counts with their denominator, never a percentage;
 *  - "never logged" is `null`, never `0` and never `""`;
 *  - a goal the person created outside a session is NOT a thread. It is counted
 *    separately so the caller can say so, rather than silently redefining
 *    "your goals" to mean "the ones a session produced".
 *
 * No React, no formatting, no copy — the strings are the caller's problem.
 */
import { coverage, type Entry, type Goal, type Metric, type Task } from "./measurements";
import type { SessionLike } from "./timeline";
import type { Insight } from "./store/types";

/** How a measure attached to a goal has actually been logged since. */
export interface ThreadMeasure {
  metric: Metric;
  /** days with an entry inside the window — a count, never a rate */
  daysLogged: number;
  /** the window that count is out of: raised-on → today, in days */
  windowDays: number;
  /** null when nothing has ever been logged for this measure */
  firstLoggedOn: string | null;
  lastLoggedOn: string | null;
}

export interface ThreadSteps {
  withDoneDate: number;
  withoutDoneDate: number;
  items: Task[];
}

export interface Thread {
  /** the capture that raised it, carrying the session link */
  insight: Insight;
  /** null when the session it names is no longer there */
  session: SessionLike | null;
  goal: Goal;
  steps: ThreadSteps;
  measures: ThreadMeasure[];
  /** the day the issue was raised */
  raisedOn: string;
}

export interface ThreadsResult {
  /** oldest raised first — the ones most likely to have quietly died, first */
  threads: Thread[];
  /** goals that no session raised; excluded above, counted here */
  orphanGoalCount: number;
}

export interface ThreadsInput {
  insights: Insight[];
  goals: Goal[];
  tasks: Task[];
  metrics: Metric[];
  entries: Entry[];
  sessions: SessionLike[];
  goalMetrics: { goalId: string; metricId: string }[];
}

/** Whole days between two YYYY-MM-DD days, at least 1 so a count has a window. */
function daysBetween(from: string, to: string): number {
  const a = new Date(from + "T00:00:00Z").getTime();
  const b = new Date(to + "T00:00:00Z").getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 1;
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

export function sessionThreads(
  input: ThreadsInput,
  opts: { today: string; sessionId?: string },
): ThreadsResult {
  const { insights, goals, tasks, metrics, entries, sessions, goalMetrics } = input;
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // A thread starts at a capture that BOTH names a session and created a goal.
  // One goal can only be threaded once: if several captures point at it, the
  // earliest is the one that raised it.
  const raising = insights
    .filter((i) => i.sessionId && i.goalId && goalById.has(i.goalId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const seenGoal = new Set<string>();
  const threads: Thread[] = [];

  for (const insight of raising) {
    const goalId = insight.goalId as string;
    if (seenGoal.has(goalId)) continue;
    seenGoal.add(goalId);
    if (opts.sessionId && insight.sessionId !== opts.sessionId) continue;

    const goal = goalById.get(goalId) as Goal;
    const items = tasks.filter((t) => t.goalId === goalId);
    const withDoneDate = items.filter((t) => t.doneOn).length;

    const metricIds = [
      ...new Set(
        goalMetrics
          .filter((x) => x.goalId === goalId)
          .map((x) => x.metricId)
          .concat(goal.metricId ? [goal.metricId] : []),
      ),
    ];

    const raisedOn = insight.observedOn;
    const windowDays = daysBetween(raisedOn, opts.today);

    const measures: ThreadMeasure[] = metricIds
      .map((id) => metrics.find((m) => m.id === id))
      .filter((m): m is Metric => !!m)
      .map((metric) => {
        // Only entries at or after the day it was raised: logging that predates
        // the goal is not something the goal produced.
        const mine = entries
          .filter((e) => e.metricId === metric.id && e.observedOn >= raisedOn)
          .map((e) => e.observedOn)
          .sort();
        return {
          metric,
          daysLogged: coverage(entries, metric.id, windowDays, opts.today),
          windowDays,
          // null, never 0 and never "" — nothing logged is a real state
          firstLoggedOn: mine.length ? mine[0] : null,
          lastLoggedOn: mine.length ? mine[mine.length - 1] : null,
        };
      });

    threads.push({
      insight,
      session: sessionById.get(insight.sessionId as string) ?? null,
      goal,
      steps: { withDoneDate, withoutDoneDate: items.length - withDoneDate, items },
      measures,
      raisedOn,
    });
  }

  // Oldest first. Deliberate: the quietly-dead threads surface at the top,
  // which is the opposite of what an engagement product would choose.
  threads.sort((a, b) => a.raisedOn.localeCompare(b.raisedOn));

  return {
    threads,
    orphanGoalCount: goals.filter((g) => !seenGoal.has(g.id)).length,
  };
}
