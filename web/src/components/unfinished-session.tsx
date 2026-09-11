"use client";

/**
 * What to do with a session that was left open.
 *
 * A live session's conversation lives in React state only — it is never
 * written down turn by turn — so a session cannot honestly be "resumed" after
 * the page has gone. Saying "continue" would promise something the app cannot
 * do. What it CAN offer is the truth plus two real choices: close it off, or,
 * when nothing at all was attached to it, remove it.
 *
 * Closing marks it `abandoned` rather than `complete`, because that is what
 * happened.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { endOpenSession, discardSession } from "@/app/session-actions";

export function UnfinishedSession({
  id,
  isEmpty,
}: {
  id: string;
  /** nothing was said, made or captured — so removing it loses nothing */
  isEmpty: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  function run(action: () => Promise<{ saved: boolean; reason?: string }>, to?: string) {
    setProblem(null);
    start(async () => {
      const r = await action();
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      if (to) router.push(to);
      else router.refresh();
    });
  }

  return (
    <section className="mb-8 rounded-lg border border-amber-900/60 bg-amber-950/20 p-5">
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-amber-300">
        This session was left open
      </h2>
      <p className="mb-3 max-w-prose text-sm text-neutral-300">
        {isEmpty
          ? "Nothing was said, made or kept in it."
          : "It was never wrapped up, so no closing summary was written."}{" "}
        A session&apos;s conversation is only held while the page is open, so
        this one cannot be picked up where it left off.
      </p>

      {problem && (
        <p role="alert" className="mb-3 text-xs text-amber-300">
          Not saved — {problem}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => endOpenSession(id))}
          className="rounded border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-400 disabled:opacity-50"
        >
          Mark it ended
        </button>

        {isEmpty &&
          (confirmDiscard ? (
            <span className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400">Remove this empty session?</span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => discardSession(id), "/sessions")}
                className="text-amber-400 underline hover:text-amber-300 disabled:opacity-50"
              >
                Yes, remove it
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="text-neutral-400 underline hover:text-neutral-200"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDiscard(true)}
              className="text-xs text-neutral-400 underline hover:text-neutral-200"
            >
              Remove it
            </button>
          ))}

        <Link
          href="/sessions/live"
          className="ml-auto rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
        >
          Start a new session
        </Link>
      </div>
    </section>
  );
}
