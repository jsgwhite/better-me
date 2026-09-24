/**
 * /readings — the library (design/goals — Readings).
 *
 * Real rows now, grouped by origin — replacing the five hand-authored blurbs
 * that used to describe research/*.md uncredited and link nowhere.
 * scripts/import-research.mjs is what actually populates the "research"
 * group; nothing here reads the filesystem at runtime.
 */
import Link from "next/link";
import { getStore } from "@/lib/store";
import type { Reading } from "@/lib/store/types";

export const dynamic = "force-dynamic";

const GROUP_LABEL: Record<Reading["origin"], string> = {
  research: "From this app's own research",
  session: "Saved from a session",
  pasted: "Kept",
  url: "Links",
};

const GROUP_ORDER: Reading["origin"][] = ["research", "session", "pasted", "url"];

/** A rough word-count-based estimate, not a fabricated fixed number — only
 *  shown when there's a real body to count. */
function estimateMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export default async function ReadingsPage() {
  const { readings } = await getStore().read();

  const byOrigin = new Map<Reading["origin"], Reading[]>();
  for (const r of readings) {
    byOrigin.set(r.origin, [...(byOrigin.get(r.origin) ?? []), r]);
  }

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="mb-1 text-2xl font-semibold tracking-tight">Readings</h1>
          <p className="max-w-prose text-sm text-neutral-400">
            Short pieces on the approaches this app borrows from, and anything
            you want to keep. Nothing here is required and nothing tracks
            whether you read it.
          </p>
        </div>
        <Link
          href="/readings/new"
          className="rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600"
        >
          Add content
        </Link>
      </div>

      {readings.length === 0 ? (
        <p className="text-sm text-neutral-400">
          Nothing kept yet —{" "}
          <Link href="/readings/new" className="underline text-neutral-300 hover:text-neutral-100">
            add the first one
          </Link>
          .
        </p>
      ) : (
        GROUP_ORDER.filter((o) => (byOrigin.get(o)?.length ?? 0) > 0).map((origin) => (
          <section key={origin} className="mb-7">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
              {GROUP_LABEL[origin]}
            </h2>
            <ul className="space-y-2">
              {(byOrigin.get(origin) ?? []).map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/readings/${r.id}`}
                    className="block rounded-lg border border-neutral-800 bg-neutral-950 p-4 hover:border-neutral-700"
                  >
                    <div className="flex flex-wrap items-baseline gap-3">
                      <h3 className="flex-1 text-[15px] font-medium text-neutral-100">
                        {r.title}
                      </h3>
                      {r.body && (
                        <span className="text-[11px] tabular-nums text-neutral-400">
                          ~{estimateMinutes(r.body)} min
                        </span>
                      )}
                    </div>
                    {!r.body && !r.excerpt && r.origin === "url" && (
                      <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
                        Saved as a link — {r.sourceRef}
                      </p>
                    )}
                    {r.excerpt && !r.body && (
                      <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
                        {r.excerpt.slice(0, 160)}
                        {r.excerpt.length > 160 ? "…" : ""}
                      </p>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
