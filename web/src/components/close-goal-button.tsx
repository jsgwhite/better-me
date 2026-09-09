"use client";

/**
 * Close a goal — a deliberate, confirmed action, not a stray click. Closing
 * removes it (steps cascade); this is honest about being permanent rather than
 * hiding it behind a soft "archive" the data model doesn't have.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteGoal } from "@/app/goals/actions";

export function CloseGoalButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
      >
        Close this goal
      </button>
    );
  }

  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-neutral-300">Close it for good?</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await deleteGoal(id);
            if (res.saved) {
              router.push("/goals");
              router.refresh();
            } else {
              setProblem(res.reason ?? "the write did not complete");
            }
          })
        }
        className="rounded border border-amber-600 bg-amber-950/40 px-3 py-1.5 text-amber-200 hover:bg-amber-900/40 disabled:opacity-40"
      >
        {pending ? "Closing…" : "Yes, close"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="text-neutral-400 hover:text-neutral-200"
      >
        Keep it
      </button>
      {problem && (
        <span className="text-xs text-amber-400" role="status">
          Not closed — {problem}.
        </span>
      )}
    </span>
  );
}
