/**
 * /plans — goals, ongoing and short term, each with any number of linked
 * habits. Short-term goals are still stored as Task rows (#75 retires that). Server shell; the editing is one client island.
 */
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { goalActivity, type GoalActivity } from "@/lib/plans";
import { PlansBoard } from "@/components/plans-board";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const snap = await getStore().read();

  const group = (rows: { a: string; b: string }[]) => {
    const out: Record<string, string[]> = {};
    for (const { a, b } of rows) (out[a] ??= []).push(b);
    return out;
  };
  const goalHabits = group(snap.goalMetrics.map((x) => ({ a: x.goalId, b: x.metricId })));
  const now = today();
  const activity: Record<string, GoalActivity> = {};
  for (const g of snap.goals) {
    activity[g.id] = goalActivity(g, goalHabits[g.id] ?? [], snap.entries, now);
  }
  const taskHabits = group((snap.taskMetrics ?? []).map((x) => ({ a: x.taskId, b: x.metricId })));

  return (
    <div className="mx-auto max-w-3xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Goals</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Goals are what you are working toward. Ongoing goals run over time; short-term goals are the next concrete
        things, and can sit under an ongoing goal. Any goal can be linked to any number of habits. A link only says
        they belong together — it does not complete or score anything.
      </p>
      <PlansBoard
        goals={snap.goals}
        tasks={snap.tasks}
        habits={snap.metrics.map((m) => ({ id: m.id, name: m.name }))}
        goalHabits={goalHabits}
        taskHabits={taskHabits}
        todayIso={now}
        activity={activity}
      />
    </div>
  );
}
