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
import { today } from "@/lib/today";
import { coverage, type Entry, type Goal, type Metric, type Task } from "@/lib/measurements";
import {
  parseAreaParam,
  toAreaParam,
  toggleArea,
  type Area,
  type AreaId,
} from "@/lib/piem";
import { readAreas, areaCaption, type AreaReading } from "@/lib/piem-summary";

/**
 * Reads mutable data, so it must never be statically prerendered
 * (see the note in app/page.tsx — a build-time snapshot made the store look
 * broken).
 */
export const dynamic = "force-dynamic";

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ areas?: string }>;
}) {
  const sp = await searchParams;
  const {
    entries, goals, metrics, tasks, areas, goalAreas, metricAreas,
  } = await getStore().read();

  const selected = parseAreaParam(sp.areas, areas);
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
  const shown = readings.filter((r) => selected.includes(r.area.id));

  // A blank store: no areas chosen, nothing tracked. Say so plainly rather than
  // rendering a "four areas" screen with no areas in it.
  if (areas.length === 0 && goals.length === 0 && metrics.length === 0) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">
          Goals &amp; habits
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
        Goals &amp; habits
      </h1>
      <p className="mb-3 max-w-prose text-sm text-neutral-400">
        Four areas. Select one or more to look inside — nothing is blended into
        a single score.
      </p>
      <p className="mb-6 text-sm">
        <Link
          href="/goals/analysis"
          className="underline text-amber-500 hover:text-amber-400"
        >
          See what moves with your daily reading
        </Link>
      </p>

      {/* the areas */}
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {readings.map((r) => (
          <AreaCard
            key={r.area.id}
            reading={r}
            on={selected.includes(r.area.id)}
            href={`/goals?areas=${toAreaParam(toggleArea(selected, r.area.id))}`}
          />
        ))}
      </div>
      <p className="mb-8 text-xs text-neutral-400">
        The face is an impression, not a score: how many measures in that area
        are going the way you said you wanted, against how many are not. An
        area with nothing to read shows no face at all.
      </p>

      {/* what was selected */}
      {shown.length > 0 && (
        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-baseline gap-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
              {shown.map((r) => r.area.name).join(" and ")}
            </h2>
            <span className="text-xs text-neutral-400">
              {shown.length} of {readings.length} areas selected
            </span>
            <Link
              href="/goals"
              className="ml-auto rounded border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-500"
            >
              Clear selection
            </Link>
          </div>

          <ul className="space-y-3">
            {shown.map((r) => (
              <li key={r.area.id}>
                <AreaDetail
                  reading={r}
                  goals={goals}
                  goalAreaMap={goalAreaMap}
                  metricAreaMap={metricAreaMap}
                />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-neutral-400">
            A mark near the right end means that measure is going the way you
            said you wanted. It is a position, not a percentage — a yes/no habit
            and a number of hours cannot share a scale, so they share a
            direction instead.
          </p>
        </section>
      )}

      {/* start something new */}
      <section className="mb-8 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Start something new
        </h2>
        <p className="mb-1 text-sm text-neutral-100">
          Is there an issue, goal or habit that comes to mind straight away —
          something you really want to improve?
        </p>
        <p className="mb-4 max-w-prose text-xs text-neutral-400">
          Write it in your own words. It does not need a measure, a category or
          a plan yet.
        </p>
        <p className="text-xs text-neutral-400">
          Adding and editing goals arrives with the next phase — the areas above
          are read from the store, but nothing here can create one yet.{" "}
          <Link href="/goals/log" className="underline text-amber-500 hover:text-amber-400">
            Logging a day
          </Link>{" "}
          moved to its own screen.
        </p>
      </section>

      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        All goals
      </h2>
      <ul className="space-y-3">
        {goals.map((g) => (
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
      </ul>
      <p className="mt-3 max-w-prose text-xs text-neutral-400">
        A goal can sit in more than one area — forcing a single choice would
        record something untrue.
      </p>
    </div>
  );
}

function AreaCard({
  reading: r,
  on,
  href,
}: {
  reading: AreaReading;
  on: boolean;
  href: string;
}) {
  return (
    <Link
      href={href}
      // aria-pressed is invalid on a link; aria-current is the allowed
      // "this one is selected" state for an anchor.
      aria-current={on ? "true" : undefined}
      className={`block rounded-lg border bg-neutral-950 p-4 transition-colors ${
        on
          ? "border-amber-600 ring-1 ring-amber-600"
          : r.metricCount === 0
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
      <div className="mb-2.5 text-[11px] text-neutral-400">
        {areaCaption(r)}
      </div>
      {r.position === null ? (
        <p className="text-[11px] leading-snug text-neutral-400">
          No face here — there is nothing to read one from.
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

function AreaDetail({
  reading: r,
  goals,
  goalAreaMap,
  metricAreaMap,
}: {
  reading: AreaReading;
  goals: Goal[];
  goalAreaMap: Map<string, AreaId[]>;
  metricAreaMap: Map<string, AreaId[]>;
}) {
  const mine = goals.filter((g) =>
    (goalAreaMap.get(g.id) ?? []).includes(r.area.id),
  );
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="mb-3 flex items-center gap-2.5">
        <AreaIcon area={r.area} size={20} />
        <span className="text-sm font-medium text-neutral-100">
          {r.area.name}
        </span>
        <Face verdict={r.verdict} colour={r.area.colour} size={19} />
      </div>

      {r.measures.length === 0 ? (
        <p className="text-sm text-neutral-400">
          Nothing is measuring this area yet.
          {mine.length > 0 &&
            ` ${mine.length} goal${mine.length === 1 ? " sits" : "s sit"} here without one.`}
        </p>
      ) : (
        <ul className="space-y-2 border-l-2 border-neutral-800 pl-3.5">
          {r.measures.map((m) => (
            <li key={m.metricId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-24 shrink-0 truncate text-xs text-neutral-300">
                {m.name}
              </span>
              <Gauge position={m.position} label={`${m.name}: ${m.detail}`} width={110} />
              <span className="text-xs tabular-nums text-neutral-400">
                {m.detail}
              </span>
              {/* a measure with no target is read by direction only, and says so */}
              {m.basis === "direction" && (
                <span className="rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-400">
                  no target
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {mine.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-neutral-900 pt-3">
          {mine.map((g) => (
            <li key={g.id} className="text-xs text-neutral-400">
              {g.statement}
              {!g.metricId && (
                <span className="ml-2 italic">not measured — deliberately</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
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
          <h3 className="text-[15px] font-medium">{goal.statement}</h3>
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
