import Link from "next/link";
import type { Insight } from "@/lib/store/types";

/**
 * What was captured while a session was open.
 *
 * Three plain lists, split by what the capture produced: an issue became a goal
 * (goalId), a habit became a measure (metricId), anything else is a kept note.
 * Nothing is scored or counted against the session — an empty session says so
 * in a sentence rather than showing "0 insights", because none captured is a
 * fact about the session, not a shortfall in it.
 *
 * Shared by the session detail and the per-session analysis so the two can
 * never describe the same session differently.
 */
export function RaisedDuringSession({ raised }: { raised: Insight[] }) {
  const issues = raised.filter((i) => i.goalId);
  const habits = raised.filter((i) => !i.goalId && i.metricId);
  const notes = raised.filter((i) => !i.goalId && !i.metricId);

  return (
    <section className="mb-8" aria-labelledby="raised-h">
      <h2
        id="raised-h"
        className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
      >
        Raised during this session
      </h2>
      {raised.length === 0 ? (
        <p className="text-sm text-neutral-400">
          Nothing was captured during this session.
        </p>
      ) : (
        <div className="space-y-4">
          {issues.length > 0 && (
            <Group title="Issues raised">
              {issues.map((i) => (
                <li key={i.id} className="text-sm text-neutral-200">
                  <Link
                    href={`/goals/${i.goalId}`}
                    className="underline hover:text-neutral-100"
                  >
                    {i.text}
                  </Link>
                </li>
              ))}
            </Group>
          )}
          {habits.length > 0 && (
            <Group title="Habits & measures started">
              {habits.map((i) => (
                <li key={i.id} className="text-sm text-neutral-200">
                  {i.text}
                </li>
              ))}
            </Group>
          )}
          {notes.length > 0 && (
            <Group title="Notes kept">
              {notes.map((i) => (
                <li key={i.id} className="text-sm text-neutral-200">
                  {i.text}
                </li>
              ))}
            </Group>
          )}
        </div>
      )}
    </section>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-1.5 text-[11px] uppercase tracking-wide text-neutral-400">
        {title}
      </h3>
      <ul className="space-y-1">{children}</ul>
    </div>
  );
}
