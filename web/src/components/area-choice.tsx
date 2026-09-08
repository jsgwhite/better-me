"use client";

/**
 * The PIEM opening choice (design/goals — FirstRun): keep the four areas, or
 * skip categories entirely. Writes the whole area set through `setAreas`.
 *
 * "Name my own" — a custom set with your own labels — is deferred: it needs a
 * per-area colour/icon editor, and a dead button would be worse than an honest
 * "coming" note. The two choices here both work fully today.
 */

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { setAreas } from "@/app/goals/actions";
import { AreaIcon } from "@/components/piem";
import { DEFAULT_AREAS, type Area } from "@/lib/piem";

export function AreaChoice({ current }: { current: Area[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = current.length > 0;

  function choose(areas: Area[]) {
    start(async () => {
      const r = await setAreas(areas);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setProblem(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2">
        {DEFAULT_AREAS.map((a) => (
          <div key={a.id} className="flex items-start gap-3">
            <AreaIcon area={a} size={22} />
            <div>
              <div className="text-sm font-medium text-neutral-100">{a.name}</div>
              <div className="text-xs text-neutral-400">{a.blurb}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => choose([...DEFAULT_AREAS])}
          disabled={pending}
          aria-pressed={chosen}
          className={`rounded border px-3 py-1.5 text-sm disabled:opacity-50 ${
            chosen
              ? "border-amber-600 bg-amber-950/40 text-amber-200"
              : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
          }`}
        >
          {chosen ? "Using these four" : "Use these four"}
        </button>
        <button
          type="button"
          onClick={() => choose([])}
          disabled={pending}
          className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500 disabled:opacity-50"
        >
          Skip categories
        </button>
        <span className="text-xs text-neutral-400">
          Changeable later. Naming your own comes soon; for now it is these four
          or none.
        </span>
      </div>

      {problem && (
        <p role="alert" className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {problem === "this copy is running read-only"
            ? "This copy is running read-only, so the choice cannot be saved."
            : `Not saved — ${problem}.`}
        </p>
      )}
    </div>
  );
}
