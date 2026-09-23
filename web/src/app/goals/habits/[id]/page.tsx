/**
 * /goals/habits/[id] — one habit in depth, mirroring /goals/[id]'s shape:
 * the same honest Sparkline, then an edit form (an edit version of
 * NewHabitForm — see EditHabitForm), then delete.
 *
 * Server component. Existing history is never touched by an edit here — see
 * EditHabitForm's own note on why a value-kind change is warned about rather
 * than blocked.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaIcon } from "@/components/piem";
import { Sparkline } from "@/components/sparkline";
import { EditHabitForm } from "@/components/edit-habit-form";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { coverage } from "@/lib/measurements";
import type { AreaId } from "@/lib/piem";

export const dynamic = "force-dynamic";

export default async function HabitDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { metrics, entries, areas, metricAreas, routineSteps, routines } =
    await getStore().read();

  const metric = metrics.find((m) => m.id === id);
  if (!metric) notFound();

  const myAreaIds = metricAreas
    .filter((x) => x.metricId === metric.id)
    .map((x) => x.areaId as AreaId);
  const myAreas = areas.filter((a) => myAreaIds.includes(a.id));
  const history = entries
    .filter((e) => e.metricId === metric.id)
    .sort((a, b) => (a.observedOn < b.observedOn ? 1 : -1));
  const inRoutines = (routineSteps ?? [])
    .filter((s) => s.kind === "measure" && s.metricId === metric.id)
    .map((s) => (routines ?? []).find((r) => r.id === s.routineId)?.name)
    .filter((n): n is string => !!n);

  return (
    <div className="mx-auto max-w-2xl p-8">
      <p className="mb-4 text-sm">
        <Link href="/goals/habits" className="text-neutral-400 hover:text-neutral-200">
          ← Manage habits
        </Link>
      </p>

      <div className="mb-1 flex items-start gap-3">
        <span className="mt-1 flex shrink-0 gap-1">
          {myAreas.map((a) => (
            <AreaIcon key={a.id} area={a} size={18} title={a.name} />
          ))}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{metric.name}</h1>
      </div>
      {inRoutines.length > 0 && (
        <p className="mt-2 text-xs text-neutral-400">
          Tracked in {inRoutines.join(", ")}.
        </p>
      )}

      <section className="mb-8 mt-6 space-y-2 rounded-lg border border-neutral-800 bg-neutral-950 p-5">
        <div className="mb-2 flex flex-wrap items-baseline gap-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Last 30 days
          </h2>
          <span className="text-xs text-neutral-400">
            logged {coverage(entries, metric.id, 30, today())} of the last 30 days
          </span>
        </div>
        <Sparkline metric={metric} entries={entries} />
      </section>

      {history.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Full history
          </h2>
          <ul className="max-h-64 space-y-1 overflow-y-auto rounded border border-neutral-800 bg-neutral-950 p-3 text-xs text-neutral-300">
            {history.map((e) => (
              <li key={e.observedOn} className="flex gap-3 tabular-nums">
                <span className="w-24 shrink-0 text-neutral-400">{e.observedOn}</span>
                <span>
                  {e.state === "skipped"
                    ? "skipped"
                    : e.value !== undefined
                      ? String(e.value)
                      : "yes"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <EditHabitForm
        metric={metric}
        areas={areas}
        areaIds={myAreaIds}
        loggedCount={history.filter((e) => e.state === "logged").length}
      />
    </div>
  );
}
