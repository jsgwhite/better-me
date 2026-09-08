/**
 * /do — Do the work (design/goals — Nav).
 *
 * The acting half of the app: what is due, and the three pieces it is made of.
 * Nothing here scores you for turning up, and a missed day is a missed day.
 *
 * The schedule is not built yet, so this page states what it knows from the
 * data rather than inventing a due time.
 */
import Link from "next/link";
import { AreaIcon, Face } from "@/components/piem";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { areaById } from "@/lib/piem";
import { readAreas } from "@/lib/piem-summary";
import type { AreaId } from "@/lib/piem";

/**
 * Reads mutable data, so it must never be statically prerendered — a
 * build-time snapshot made the store look broken (see app/page.tsx).
 */
export const dynamic = "force-dynamic";

export default async function DoPage() {
  const { metrics, entries, areas, metricAreas, goalAreas, sessions } =
    await getStore().read();

  const metricAreaMap = new Map<string, AreaId[]>();
  for (const { metricId, areaId } of metricAreas) {
    metricAreaMap.set(metricId, [...(metricAreaMap.get(metricId) ?? []), areaId]);
  }
  const goalAreaMap = new Map<string, AreaId[]>();
  for (const { goalId, areaId } of goalAreas) {
    goalAreaMap.set(goalId, [...(goalAreaMap.get(goalId) ?? []), areaId]);
  }
  const readings = readAreas({
    areas, metrics, entries, metricAreas: metricAreaMap, goalAreas: goalAreaMap,
  });

  const loggedToday = entries.some((e) => e.observedOn === today());
  const meditated = entries.filter(
    (e) => e.metricId === "m_meds" && e.state === "logged" && e.value === 1,
  ).length;
  const meditationDays = entries.filter((e) => e.metricId === "m_meds").length;
  const openSessions = sessions.filter((s) => s.status === "in_progress").length;

  const physical = areaById(areas, "physical");
  const emotional = areaById(areas, "emotional");
  const meaning = areaById(areas, "meaning");

  return (
    <div className="mx-auto max-w-3xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Do the work</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Run the whole thing, or take one piece of it. Nothing here keeps score
        of how often you turn up.
      </p>

      <section className="mb-8 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
        <div className="mb-2 flex flex-wrap items-baseline gap-3">
          <h2 className="text-base font-medium text-neutral-100">
            The full flow
          </h2>
          <span className="text-xs text-neutral-400">~20 min</span>
          <span className="ml-auto text-xs text-neutral-400">
            {loggedToday ? "today is logged" : "nothing logged today"}
          </span>
        </div>
        <ol className="mb-4 space-y-1 text-sm text-neutral-200">
          <li>1&nbsp;&nbsp;Log today, and pick something to carry</li>
          <li>2&nbsp;&nbsp;Sit for ten minutes</li>
          <li>3&nbsp;&nbsp;Say what came up, for about five</li>
        </ol>
        <Link
          href="/flow"
          className="inline-block rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
        >
          Start the full flow
        </Link>
        <p className="mt-3 text-xs text-neutral-400">
          Scheduled check-ins — a short morning one, a longer evening one — are
          designed but not built, so there is no due time to show you yet.
        </p>
      </section>

      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Or just one piece
      </h2>
      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <PieceCard
          href="/goals/log"
          icon={physical ? <AreaIcon area={physical} size={22} /> : null}
          title="Track numbers"
          note={loggedToday ? "Today is logged." : "Nothing logged for today."}
        />
        <PieceCard
          href="/meditate"
          icon={emotional ? <AreaIcon area={emotional} size={22} /> : null}
          title="Sit"
          note={
            meditationDays === 0
              ? "You haven’t sat yet."
              : `Ten minutes. Logged on ${meditated} of ${meditationDays} days.`
          }
        />
        <PieceCard
          href="/sessions/live"
          icon={meaning ? <AreaIcon area={meaning} size={22} /> : null}
          title="Talk"
          note={
            sessions.length === 0
              ? "No sessions yet."
              : openSessions > 0
                ? `${openSessions} session still open.`
                : `${sessions.length} sessions so far.`
          }
        />
      </div>

      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Where each area stands
      </h2>
      <ul className="space-y-2.5 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        {readings.map((r) => (
          <li key={r.area.id} className="flex flex-wrap items-center gap-3">
            <AreaIcon area={r.area} size={18} />
            <span className="w-24 shrink-0 text-sm text-neutral-200">
              {r.area.name}
            </span>
            <span className="flex-1 text-xs tabular-nums text-neutral-400">
              {r.metricCount === 0
                ? "nothing measured yet"
                : `${r.measures.filter((m) => m.position !== null).length} of ${r.metricCount} measures readable`}
            </span>
            <Face verdict={r.verdict} colour={r.area.colour} size={19} />
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-prose text-xs text-neutral-400">
        These say what the last month looked like, not whether any of this is
        working — that question lives in the analysis screens.
      </p>
    </div>
  );
}

function PieceCard({
  href,
  icon,
  title,
  note,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  note: string;
}) {
  return (
    <Link
      href={href}
      className="block rounded-lg border border-neutral-800 bg-neutral-950 p-4 transition-colors hover:border-neutral-700"
    >
      <div className="mb-2">{icon}</div>
      <div className="text-sm font-medium text-neutral-100">{title}</div>
      <div className="mt-1 text-xs text-neutral-400">{note}</div>
    </Link>
  );
}
