import Link from "next/link";
import type { Thread } from "@/lib/session-threads";
import { ThreadLeadsPanel } from "@/components/thread-leads-panel";

/**
 * What came of the issues raised — the chain, as recorded.
 *
 * Every line here is a fact with its denominator: "2 of 3 steps have a done
 * date", "6 days logged since 3 Sep". Never a percentage, never a verdict, and
 * never a prompt to go and do something about it. The value of this view is
 * that it can be looked at; the moment it starts nudging it becomes a
 * compliance machine with a nicer font.
 *
 * A goal with nothing logged is stated plainly rather than shown as a zero:
 * nothing recorded is not the same as a recorded nothing.
 */

/** "3 Sep" — a real stored day, never a stand-in. */
function dayShort(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
}

export function ThreadList({
  threads,
  /** show which session each came from — the cross-session view wants this */
  showSession = false,
}: {
  threads: Thread[];
  showSession?: boolean;
}) {
  return (
    <ul className="space-y-5">
      {threads.map((t) => (
        <li
          key={t.goal.id}
          className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
        >
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Link
              href={`/goals/${t.goal.id}`}
              className="text-[15px] font-medium text-neutral-100 underline decoration-neutral-700 hover:decoration-neutral-400"
            >
              {t.goal.statement}
            </Link>
            <span className="text-[11px] text-neutral-400">
              raised {dayShort(t.raisedOn)}
              {showSession && t.session ? (
                <>
                  {" in "}
                  <Link
                    href={`/sessions/${t.session.id}/analysis`}
                    className="underline hover:text-neutral-200"
                  >
                    session {t.session.ordinal}
                  </Link>
                </>
              ) : null}
            </span>
          </div>

          {/* steps — a count against its own total, never a rate */}
          <p className="text-sm text-neutral-300">
            {t.steps.items.length === 0
              ? "No steps yet."
              : `${t.steps.withDoneDate} of ${t.steps.items.length} ${
                  t.steps.items.length === 1 ? "step has" : "steps have"
                } a done date.`}
          </p>
          {t.steps.items.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {t.steps.items.map((s) => (
                <li key={s.id} className="flex gap-2 text-[13px]">
                  <span
                    aria-hidden="true"
                    className={s.doneOn ? "text-neutral-300" : "text-neutral-500"}
                  >
                    {s.doneOn ? "✓" : "○"}
                  </span>
                  <span className="text-neutral-300">{s.title}</span>
                  <span className="text-[11px] text-neutral-400">
                    {s.doneOn ? `done ${dayShort(s.doneOn)}` : "no done date"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* measures — what has actually been logged since it was set up */}
          {t.measures.length === 0 ? (
            <p className="mt-2 text-[13px] text-neutral-400">
              Not measured — tracked with steps and notes. That may be deliberate.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {t.measures.map((m) => (
                <li key={m.metric.id} className="text-[13px] text-neutral-300">
                  <span className="text-neutral-200">{m.metric.name}</span>{" "}
                  {m.lastLoggedOn === null ? (
                    <span className="text-neutral-400">
                      — never logged. Nothing has been recorded against this
                      since it was raised on {dayShort(t.raisedOn)}.
                    </span>
                  ) : (
                    <span className="text-neutral-400">
                      — {m.daysLogged} of the {m.windowDays} days since{" "}
                      {dayShort(t.raisedOn)} have a log. Last logged{" "}
                      {dayShort(m.lastLoggedOn)}.
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <ThreadLeadsPanel goalId={t.goal.id} />
        </li>
      ))}
    </ul>
  );
}
