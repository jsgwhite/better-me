/**
 * /sessions/landing — Self talk (View · Talk · Analyse).
 *
 * View is the summary: past sessions, most recent first — the same list that
 * used to live at the bare `/sessions` route. Talk takes you to the live
 * session loop (the screen that used to be its own rail entry), Analyse to
 * the topic-map + dashboard.
 *
 * Server component — read-only rendering, no client JS. It reads the STORE,
 * not the fixtures: this is the page the rail actually links to, and while it
 * read `cbt-fixtures` a session you had just wrapped up appeared on /sessions
 * but never here — which is "saving does nothing" from where the person sits.
 * force-dynamic because that read is of mutable data.
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import { StepTabs } from "@/components/step-tabs";

export const dynamic = "force-dynamic";

export default async function SelfTalkLandingPage() {
  const { sessions } = await getStore().read();
  const ordered = [...sessions].sort((a, b) => b.ordinal - a.ordinal);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <Link
        href="/"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Home
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Self talk</h1>
      <p className="mb-6 max-w-prose text-sm text-neutral-400">
        Say what came up, or read what past sessions left behind.
      </p>

      <StepTabs
        viewHref="/sessions/landing"
        viewOn
        startHref="/sessions/live"
        startLabel="Talk"
        analyseHref="/sessions/analysis"
      />

      {ordered.length === 0 ? (
        <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-400">
          No sessions yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {ordered.map((s) => {
            const n = s.artefactIds.length;
            return (
              <li key={s.id}>
                <Link
                  href={`/sessions/${s.id}`}
                  className="block rounded-lg border border-neutral-800 bg-neutral-950 p-4 transition-colors hover:border-neutral-700"
                >
                  <div className="flex items-baseline gap-3">
                    <h2 className="text-[15px] font-medium">
                      Session {s.ordinal}
                    </h2>
                    <span className="text-xs text-neutral-400">
                      {s.date.slice(0, 10)}
                    </span>
                    {s.status === "in_progress" && (
                      <span className="rounded border border-amber-800 bg-amber-950/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                        in progress
                      </span>
                    )}
                  </div>
                  {s.summary && (
                    <p className="mt-2 line-clamp-2 max-w-prose text-[13px] leading-relaxed text-neutral-400">
                      {s.summary}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-neutral-400">
                    <span>
                      {n} artefact{n === 1 ? "" : "s"}
                    </span>
                    {s.moodBefore !== null && s.moodAfter !== null && (
                      <span className="tabular-nums">
                        mood {s.moodBefore} → {s.moodAfter}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
