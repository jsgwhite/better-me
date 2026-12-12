/**
 * /goals — Goals & habits, organised by area (design/goals — Main).
 *
 * SERVER component. `?areas=physical,emotional` is a plain query param, so a
 * selection is a shareable URL, the area cards are real links, and the page
 * ships no client JS beyond the <QuickLog> island it already had.
 *
 * The rule this screen is built around: four areas are read SEPARATELY and
 * never blended into one number. Each carries its own icon, its own drawn
 * face, and a gauge per measure — a position, not a percentage, because hours
 * and a yes/no cannot share a scale.
 */
import Link from "next/link";
import { AreaIcon, Face, Gauge } from "@/components/piem";
import { getStore } from "@/lib/store";
import { today, now } from "@/lib/today";
import { coverage, type Entry, type Goal, type Metric, type Task } from "@/lib/measurements";
import { type Area, type AreaId } from "@/lib/piem";
import { readAreas, areaCaption, type AreaReading } from "@/lib/piem-summary";
import { StepTabs } from "@/components/step-tabs";
import { ManageHabits } from "@/components/manage-habits";
import { RoutinesStrip } from "@/components/routines-strip";

/**
 * Reads mutable data, so it must never be statically prerendered
 * (see the note in app/page.tsx — a build-time snapshot made the store look
 * broken).
 */
export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const snap = await getStore().read();
  const {
    entries, goals, metrics, tasks, areas, goalAreas, metricAreas,
  } = snap;
  // Defensive: an older cached store instance (e.g. a dev server that has not
  // restarted since these arrays were added to the Snapshot) may omit them.
  // An empty strip is the honest fallback — never a crashed page.
  const routines = snap.routines ?? [];
  const routineSteps = snap.routineSteps ?? [];
  const stepResponses = snap.stepResponses ?? [];
  const piemRatings = snap.piemRatings ?? [];

  const metricAreaMap = new Map<string, AreaId[]>();
  for (const { metricId, areaId } of metricAreas) {
    metricAreaMap.set(metricId, [...(metricAreaMap.get(metricId) ?? []), areaId]);
  }
  const goalAreaMap = new Map<string, AreaId[]>();
  for (const { goalId, areaId } of goalAreas) {
    goalAreaMap.set(goalId, [...(goalAreaMap.get(goalId) ?? []), areaId]);
  }

  const readings = readAreas({
    areas, metrics, entries,
    metricAreas: metricAreaMap,
    goalAreas: goalAreaMap,
  });

  // A blank store: no areas chosen, nothing tracked. Say so plainly rather than
  // rendering a "four areas" screen with no areas in it.
  if (areas.length === 0 && goals.length === 0 && metrics.length === 0) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">
          Habits
        </h1>
        <p className="mb-7 max-w-prose text-sm text-neutral-400">
          Nothing tracked yet.
        </p>
        <div className="rounded-lg border border-neutral-700 bg-neutral-950 p-5">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Start with something real
          </h2>
          <p className="mb-1 text-sm text-neutral-100">
            Is there an issue, goal or habit that comes to mind straight away —
            something you really want to improve?
          </p>
          <p className="max-w-prose text-xs text-neutral-400">
            Nothing is assumed about you — start with whatever you actually
            want to change.
          </p>
          <Link
            href="/first-run"
            className="mt-3 inline-block rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Start
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Habits
      </h1>
      <p className="mb-6 max-w-prose text-sm text-neutral-400">
        Four areas, read separately — nothing is blended into a single score.
        Open one to look inside it, over on the Analyse tab.
      </p>

      <StepTabs
        viewHref="/goals"
        viewOn
        startHref="/goals/log"
        startLabel="Track"
        analyseHref="/goals/analysis"
        routinesHref="/goals/routines"
      />

      {/* the areas */}
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {readings.map((r) => (
          <AreaCard
            key={r.area.id}
            reading={r}
            href={`/goals/analysis?area=${r.area.id}`}
          />
        ))}
      </div>
      <p className="mb-8 text-xs text-neutral-400">
        The face is an impression, not a score: how many measures in that area
        are going the way you said you wanted, against how many are not. An
        area with nothing to read shows no face at all.
      </p>

      {/* routines: what you've built, which is next to run, add one */}
      <RoutinesStrip
        routines={routines}
        steps={routineSteps}
        ctx={{ entries, piemRatings, stepResponses, today: today() }}
        now={now()}
      />

      {/* one section: habits and goals are the same thing — what you track */}
      <ManageHabits
        metrics={metrics}
        areas={areas}
        metricAreaMap={metricAreaMap}
        goalCount={goals.length}
        newGoalHref="/goals/new"
        goalsSlot={goals.map((g) => (
          <li key={g.id}>
            <GoalCard
              goal={g}
              areas={areas}
              areaIds={goalAreaMap.get(g.id) ?? []}
              metrics={metrics}
              entries={entries}
              tasks={tasks}
            />
          </li>
        ))}
      />
    </div>
  );
}

function AreaCard({
  reading: r,
  href,
}: {
  reading: AreaReading;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={`block rounded-lg border bg-neutral-950 p-4 transition-colors ${
        r.metricCount === 0
          ? "border-dashed border-neutral-800 hover:border-neutral-700"
          : "border-neutral-800 hover:border-neutral-700"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className={r.verdict === null ? "opacity-55" : undefined}>
          <AreaIcon area={r.area} size={26} />
        </span>
        {r.verdict === null ? (
          <span className="rounded border border-dashed border-neutral-700 px-1.5 text-xs text-neutral-400">
            —
          </span>
        ) : (
          <Face verdict={r.verdict} colour={r.area.colour} />
        )}
      </div>
      <div className="text-sm font-medium text-neutral-100">{r.area.name}</div>
      <p className="mb-2 text-[11px] leading-snug text-neutral-400">
        {r.area.blurb}
      </p>
      <div className="mb-2.5 text-[11px] text-neutral-400">
        {areaCaption(r)}
      </div>
      {r.position === null ? (
        <p className="text-[11px] leading-snug text-neutral-400">
          No reading to show yet.
        </p>
      ) : (
        <>
          <Gauge
            position={r.position}
            label={`${r.area.name}: an impression from ${r.measures.filter((m) => m.position !== null).length} measures`}
            width={110}
          />
          <div className="mt-0.5 flex justify-between text-[10px] text-neutral-400">
            <span>worse</span>
            <span>better</span>
          </div>
        </>
      )}
    </Link>
  );
}

function GoalCard({
  goal,
  areas,
  areaIds,
  metrics,
  entries,
  tasks,
}: {
  goal: Goal;
  areas: Area[];
  areaIds: AreaId[];
  metrics: Metric[];
  entries: Entry[];
  tasks: Task[];
}) {
  const metric = metrics.find((m) => m.id === goal.metricId);
  const mine = tasks.filter((t) => t.goalId === goal.id);
  const done = mine.filter((t) => t.doneOn).length;
  const mineAreas = areas.filter((a) => areaIds.includes(a.id));

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex shrink-0 gap-1">
          {mineAreas.map((a) => (
            <AreaIcon key={a.id} area={a} size={16} title={a.name} />
          ))}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-medium">
            <Link
              href={`/goals/${goal.id}`}
              className="hover:text-amber-400 hover:underline"
            >
              {goal.statement}
            </Link>
          </h3>
          {metric ? (
            <p className="mt-1 text-[11px] text-neutral-400">
              {metric.name} · logged {coverage(entries, metric.id, 30, today())} of
              the last 30 days
            </p>
          ) : (
            <p className="mt-1 text-xs italic text-neutral-400">
              Not measured — tracked with steps and notes
            </p>
          )}
          {goal.note && (
            <p className="mt-2 border-l-2 border-neutral-800 pl-3 text-xs text-neutral-400">
              {goal.note}
            </p>
          )}
        </div>
      </div>

      {mine.length > 0 && (
        <>
          <ul className="mt-3 space-y-1 border-t border-neutral-800 pt-3">
            {mine.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <span className={t.doneOn ? "text-emerald-500" : "text-neutral-400"}>
                  {t.doneOn ? "✓" : "○"}
                </span>
                <span className={t.doneOn ? "text-neutral-400 line-through" : ""}>
                  {t.title}
                </span>
                {t.estimateMinutes !== undefined && (
                  <span className="ml-auto shrink-0 text-[11px] tabular-nums text-neutral-400">
                    {t.actualMinutes !== undefined
                      ? `est ${t.estimateMinutes}m · took ${t.actualMinutes}m`
                      : `est ${t.estimateMinutes}m`}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {/* "3 of 7 steps", never a percentage — a goal's step list is never
              a correct denominator */}
          <p className="mt-2 text-[11px] text-neutral-400">
            {done} of {mine.length} steps done
          </p>
        </>
      )}
    </div>
  );
}
