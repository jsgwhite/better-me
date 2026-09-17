"use client";

/**
 * What to do with a session that was left open.
 *
 * A live session's conversation is now written down as it happens (the
 * session_drafts table), so "pick it up where you left off" is a promise this
 * component can actually keep — but ONLY when a draft is really there. An
 * older session from before drafts existed, or one whose draft was discarded,
 * still has nothing to resume, and says so rather than offering a button that
 * would open an empty conversation.
 *
 * Throwing the conversation away and closing the session off are deliberately
 * different things: discarding removes the draft only, leaving the session row
 * and anything raised or made during it untouched.
 *
 * Closing marks it `abandoned` rather than `complete`, because that is what
 * happened.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { endOpenSession, discardSession, discardDraft } from "@/app/session-actions";

export function UnfinishedSession({
  id,
  isEmpty,
  hasDraft = false,
}: {
  id: string;
  /** nothing was said, made or captured — so removing it loses nothing */
  isEmpty: boolean;
  /** a saved conversation exists, so this one can genuinely be resumed */
  hasDraft?: boolean;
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
        {hasDraft
          ? "The conversation itself was saved, so you can pick it up where you left off and wrap it up properly."
          : "No conversation was saved for it, so there is nothing to pick up — only to close it off."}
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

        {hasDraft && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => discardDraft(id))}
            className="text-xs text-neutral-400 underline hover:text-neutral-200 disabled:opacity-50"
          >
            Throw the conversation away
          </button>
        )}

        {hasDraft ? (
          <Link
            href={`/sessions/live?resume=${encodeURIComponent(id)}`}
            className="ml-auto rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Pick it up where you left off
          </Link>
        ) : (
          <Link
            href="/sessions/live"
            className="ml-auto rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Start a new session
          </Link>
        )}
      </div>
    </section>
  );
}
