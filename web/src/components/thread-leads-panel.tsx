"use client";

/**
 * "Things you could look for" — on one thread in thread-list.tsx.
 *
 * Deliberately not a search result: this app's model layer cannot browse
 * (see thread-leads.ts), so every lead is a name the model recalled, or
 * invented, from training. The standing line stays visible whenever a
 * result is shown, not just on first render, so it can't be scrolled past
 * and forgotten. Each lead gets a copyable search phrase, never a link.
 */

import { useState, useTransition } from "react";
import type { ThreadLead } from "@/lib/thread-leads";

const REASON_LABEL: Record<string, string> = {
  no_goal: "This thread has no goal to work from.",
  distress: "This isn't a good fit for this feature right now.",
  too_short: "There's not enough said about this yet to suggest anything relevant.",
  no_key: "No model is configured for this app yet.",
  no_valid_leads: "Nothing the model offered held up — try again later.",
  not_found: "This thread could not be found.",
};

function reasonText(reason: string): string {
  return REASON_LABEL[reason] ?? "That didn't work — try again.";
}

export function ThreadLeadsPanel({ goalId }: { goalId: string }) {
  const [pending, startTransition] = useTransition();
  const [opened, setOpened] = useState(false);
  const [leads, setLeads] = useState<ThreadLead[] | null>(null);
  const [limits, setLimits] = useState<string | null>(null);
  const [searchTerms, setSearchTerms] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  function run() {
    setOpened(true);
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/thread-leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ goalId }),
      });
      const data = (await res.json()) as {
        leads?: ThreadLead[];
        limits?: string;
        searchTerms?: string[];
        rejected?: boolean;
        reason?: string;
      };
      if (data.rejected || !data.limits) {
        setError(reasonText(data.reason ?? "unknown"));
        setLeads(null);
        return;
      }
      setLeads(data.leads ?? []);
      setLimits(data.limits);
      setSearchTerms(data.searchTerms ?? []);
    });
  }

  if (!opened) {
    return (
      <button
        type="button"
        onClick={run}
        className="mt-2 text-[12px] text-amber-500 underline hover:text-amber-400"
      >
        Things you could look for
      </button>
    );
  }

  return (
    <div className="mt-2 rounded-md border border-neutral-800 bg-neutral-900 p-3">
      {pending && <p className="text-[12px] text-neutral-400">Thinking…</p>}
      {error && <p className="text-[12px] text-red-400">{error}</p>}
      {leads && (
        <>
          <p className="mb-2 text-[11px] text-neutral-400">
            Suggested from the model's memory, not searched. It may be
            misremembering a title — check before trusting one.
          </p>
          {leads.length === 0 ? (
            <p className="text-[12px] text-neutral-400">Nothing the model was confident enough to name.</p>
          ) : (
            <ul className="space-y-2">
              {leads.map((l, i) => (
                <li key={i} className="text-[13px] text-neutral-300">
                  <span className="font-medium text-neutral-100">{l.title}</span>
                  {l.author && <span className="text-neutral-400"> — {l.author}</span>}
                  <span className="text-neutral-500"> ({l.kind})</span>
                  <p className="text-[12px] text-neutral-400">{l.why}</p>
                </li>
              ))}
            </ul>
          )}
          {searchTerms.length > 0 && (
            <p className="mt-2 text-[11px] text-neutral-400">
              Try searching:{" "}
              {searchTerms.map((t, i) => (
                <span key={t}>
                  <span className="text-neutral-300">"{t}"</span>
                  {i < searchTerms.length - 1 ? ", " : ""}
                </span>
              ))}
            </p>
          )}
          {limits && <p className="mt-2 text-[11px] text-neutral-500">{limits}</p>}
        </>
      )}
    </div>
  );
}
