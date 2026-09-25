import Link from "next/link";
import { getStore } from "@/lib/store";

/**
 * /sessions — the list of past sessions.
 *
 * The multi-metric dashboard and the topic map now live on
 * `/sessions/analysis`; this page is just the list. Reads through the store so
 * a live session you wrapped up shows here alongside the seeded ones — so it
 * must be force-dynamic (a build-time snapshot would freeze the list).
 */
export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  const { sessions } = await getStore().read();
  const ordered = [...sessions].sort((a, b) => b.ordinal - a.ordinal);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Sessions</h1>
      <p className="mb-6 max-w-prose text-sm text-neutral-400">
        Sleep anxiety · CBT · {sessions.length} sessions since{" "}
        {sessions[0]?.date.slice(0, 10)}
      </p>

      <div className="mb-5 flex flex-wrap justify-end gap-2">
        <Link
          href="/sessions/analysis"
          className="rounded border border-neutral-700 px-3 py-1.5 text-[13px] text-neutral-200 hover:border-neutral-500"
        >
          Analysis
        </Link>
        <Link
          href="/sessions/new/thought-record"
          className="rounded border border-neutral-700 px-3 py-1.5 text-[13px] text-neutral-200 hover:border-neutral-500"
        >
          New thought record
        </Link>
        <Link
          href="/sessions/live"
          className="rounded border border-amber-800 bg-amber-950/40 px-3 py-1.5 text-[13px] text-amber-200 hover:border-amber-600"
        >
          Start a live session
        </Link>
      </div>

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
                  <h2 className="text-[15px] font-medium">Session {s.ordinal}</h2>
                  <span className="text-xs text-neutral-400">
                    {s.date.slice(0, 10)}
                  </span>
                  {s.status === "in_progress" && (
                    <span className="rounded border border-amber-800 bg-amber-950/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                      in progress
                    </span>
                  )}
                  {s.transcriptStatus !== "none" && (
                    <span
                      title={
                        s.transcriptStatus === "transcribed"
                          ? "Audio was transcribed on this device"
                          : "Audio recorded, not yet transcribed"
                      }
                      className="ml-auto text-[10px] uppercase tracking-widest text-neutral-400"
                    >
                      {s.transcriptStatus === "transcribed"
                        ? "◉ transcript"
                        : "◉ audio"}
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
    </div>
  );
}
