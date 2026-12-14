/**
 * The per-session summary view (docs/UI-SESSION-FLOW.md §4, screen G).
 *
 * Every section states what it is and where it came from. It describes one
 * session; it does not assess the person, and it never says a goal was met.
 * `n` is stated on the recurrence section; two sessions is two observations,
 * not a trend.
 */

import type { SessionSummary } from "@/lib/session-summary";

export function SessionSummaryCard({
  summary,
  kept,
  notKeptReason,
}: {
  summary: SessionSummary;
  /** whether this summary is kept with its session (#65) */
  kept: boolean;
  /** why it was not kept, when the server said */
  notKeptReason?: string;
}) {
  const { forToday, topics, openThreads, recurrence } = summary;

  return (
    <section
      aria-label="Session summary"
      className="space-y-5 rounded-lg border border-neutral-800 bg-neutral-950 p-5"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-100">
          Notes from this session
        </h3>
        {summary.incomplete && (
          <span className="rounded border border-amber-700 px-2 py-0.5 text-[11px] text-amber-300">
            ended early
          </span>
        )}
      </header>

      <div className="space-y-1.5">
        <p className="text-[11px] uppercase tracking-widest text-neutral-400">
          What today was for
        </p>
        <p className="text-sm text-neutral-200">{forToday.type}</p>
        {forToday.goal && (
          <p className="text-sm text-neutral-300">
            You said you wanted:{" "}
            <span className="text-neutral-100">“{forToday.goal}”</span>
          </p>
        )}
        {forToday.closingNote && (
          <p className="text-[13px] text-neutral-400">
            Afterwards you added: “{forToday.closingNote}”
          </p>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-widest text-neutral-400">
          Topics you raised
        </p>
        {topics.length === 0 ? (
          <p className="text-sm text-neutral-400">Nothing clear enough to name.</p>
        ) : (
          <ul className="space-y-2">
            {topics.map((t, i) => (
              <li
                key={i}
                className="rounded border border-neutral-800 bg-neutral-900/50 p-3"
              >
                <p className="text-sm text-neutral-200">{t.label}</p>
                <p className="mt-1 text-[12px] italic text-neutral-400">
                  “{t.quote}”
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {openThreads.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            Left open
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-300">
            {openThreads.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {recurrence.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            Where this came up before
          </p>
          <ul className="space-y-1 text-sm text-neutral-300">
            {recurrence.map((r, i) => (
              <li key={i}>
                “{r.label}” also came up in session
                {r.sessionIds.length === 1 ? "" : "s"}{" "}
                {r.sessionIds.join(", ")} — seen in {r.sessionCount} of{" "}
                {r.sessionsTotal} sessions analysed.
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="border-t border-neutral-800 pt-3 text-[11px] text-neutral-400">
        {summary.model === "stub"
          ? "Generated locally without a model — labels are the first words of each turn, nothing inferred."
          : `Written by ${summary.model}.`}{" "}
        {new Date(summary.createdAt).toLocaleString()} · a description of one
        session, not an assessment of you.{" "}
        {kept
          ? "Kept with this session."
          : `Not kept${notKeptReason ? `: ${notKeptReason}` : ""}.`}
      </p>
    </section>
  );
}
