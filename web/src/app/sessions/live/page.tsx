import { notFound } from "next/navigation";
import Link from "next/link";
import { LIVE_SESSION_ENABLED } from "@/lib/flags";
import { SessionTurnLoop } from "@/components/session-turn-loop";

/**
 * /sessions/live — the interactive turn loop (docs/PLAN-SESSION-WORKFLOW.md).
 *
 * Phase 1 scaffold: a fresh session every visit, client-only state, no model.
 * Behind `BETTER_ME_LIVE_SESSION` (on unless the env var is "off"). The loop
 * folds into `/sessions/[id]/live` and the standalone `/sessions/voice` retires
 * in later phases.
 */
export default function LiveSessionPage() {
  if (!LIVE_SESSION_ENABLED) notFound();

  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href="/sessions"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← All sessions
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Live session
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A back-and-forth: you talk, it transcribes on this device, and it
        reflects one thing back before handing the turn to you again. Early
        scaffold — the reflections are scripted, and nothing is saved yet.
      </p>
      <SessionTurnLoop />
    </div>
  );
}
