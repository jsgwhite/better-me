/**
 * /first-run — where a blank store begins (design/goals — FirstRun).
 *
 * Home redirects here when there is genuinely nothing tracked. It introduces
 * the four areas as ONE way to think about habits (not a rule), lets the person
 * keep them or skip them, and then creates their first real habit. Everything
 * is optional; the "I'll just look around" link is always there.
 *
 * Server component + two small islands (the area choice, the new-habit form).
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import { AreaChoice } from "@/components/area-choice";
import { NewHabitForm } from "@/components/new-habit-form";

export const dynamic = "force-dynamic";

export default async function FirstRunPage() {
  const { areas, metrics } = await getStore().read();
  const hasHabits = metrics.length > 0;

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Let&apos;s start with something real
      </h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        Nothing here is set up yet — which is the point. Add whatever you
        actually want to change, and the app fills in around it.
      </p>

      <section className="mb-8">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          One way to think about it
        </h2>
        <p className="mb-4 max-w-prose text-sm text-neutral-300">
          Most habits people track fall into one of four areas. It is not a
          rule, just a pattern common enough to be useful — and many people find
          it easier to start with what they want to change and notice how it
          groups itself.
        </p>
        <AreaChoice current={areas} />
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          {hasHabits ? "Add another" : "Add your first habit"}
        </h2>
        <NewHabitForm areas={areas} />
      </section>

      <div className="flex flex-wrap items-center gap-4">
        {hasHabits ? (
          <Link
            href="/"
            className="rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Done — take me in
          </Link>
        ) : (
          <Link href="/" className="text-sm text-neutral-400 underline hover:text-neutral-200">
            I&apos;ll just look around for now
          </Link>
        )}
      </div>
    </div>
  );
}
