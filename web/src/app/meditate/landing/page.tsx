/**
 * /meditate/landing — Mindfulness (View · Sit · Analyse).
 *
 * View is the summary: what sitting has left behind, the short version (the
 * full "what this cannot tell you" honesty section stays on Analyse so it is
 * not said twice). Sit takes you to the actual player — the screen that used
 * to be its own rail entry — and Analyse to the existing deeper page.
 *
 * Reads mutable data (the meditated-count summary), so force-dynamic like
 * every other screen that reads the store.
 */
import Link from "next/link";
import { AreaIcon, Gauge } from "@/components/piem";
import { getStore } from "@/lib/store";
import { areaById } from "@/lib/piem";
import { readMeasure } from "@/lib/piem-summary";
import { StepTabs } from "@/components/step-tabs";

export const dynamic = "force-dynamic";

const MEDITATED = "m_meds";

export default async function MindfulnessLandingPage() {
  const { metrics, entries, areas, sits } = await getStore().read();
  const metric = metrics.find((m) => m.id === MEDITATED);
  const emotional = areaById(areas, "emotional");
  const reading = metric ? readMeasure(metric, entries) : null;
  const logged = entries.filter((e) => e.metricId === MEDITATED);
  const sat = logged.filter((e) => e.state === "logged" && e.value === 1).length;

  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href="/"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Home
      </Link>
      <div className="mb-1 flex items-center gap-3">
        {emotional && <AreaIcon area={emotional} size={26} />}
        <h1 className="text-2xl font-semibold tracking-tight">Mindfulness</h1>
      </div>
      <p className="mb-6 max-w-prose text-sm text-neutral-400">
        Sit for a while, or see what sitting has left behind.
      </p>

      <StepTabs
        viewHref="/meditate/landing"
        viewOn
        startHref="/meditate"
        startLabel="Sit"
        analyseHref="/meditate/analysis"
      />

      {reading === null || logged.length === 0 ? (
        <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-400">
          Nothing logged yet. A sit shows up here once it is recorded in your
          daily log.
        </p>
      ) : (
        <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="mb-2 flex flex-wrap items-baseline gap-3">
            <h2 className="text-sm font-medium text-neutral-100">
              Days you sat
            </h2>
            <span className="text-xs tabular-nums text-neutral-400">
              n = {logged.length}
            </span>
          </div>
          <p className="mb-3 text-sm text-neutral-200">
            {sat} of {logged.length} logged days.
            {sits.length > 0 &&
              ` ${sits.length} usefulness read${sits.length === 1 ? "" : "s"} kept.`}
          </p>
          <Gauge
            position={reading.position}
            label={`Meditated: ${reading.detail}`}
            width={140}
          />
        </section>
      )}

      <p className="mt-6 text-xs text-neutral-400">
        The fuller picture — what this cannot tell you, and why — is on{" "}
        <Link
          href="/meditate/analysis"
          className="underline text-amber-500 hover:text-amber-400"
        >
          Analyse
        </Link>
        .
      </p>
    </div>
  );
}
