/**
 * /plans — goals (ongoing) and todos (short term), each with any number of
 * linked habits. Server shell; the editing is one client island.
 */
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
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
  const taskHabits = group((snap.taskMetrics ?? []).map((x) => ({ a: x.taskId, b: x.metricId })));

  return (
    <div className="mx-auto max-w-3xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Goals &amp; todos</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Goals are what you are working toward over time; todos are the short-term things. Either can be linked to any
        number of habits. A link only says they belong together — it does not complete or score anything.
      </p>
      <PlansBoard
        goals={snap.goals}
        tasks={snap.tasks}
        habits={snap.metrics.map((m) => ({ id: m.id, name: m.name }))}
        goalHabits={goalHabits}
        taskHabits={taskHabits}
        todayIso={today()}
      />
    </div>
  );
}
