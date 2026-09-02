import Link from "next/link";
import { SessionRecorder } from "@/components/session-recorder";

/**
 * /sessions/new — starting a session.
 *
 * Two ways in, deliberately unequal:
 *   - Talk it out (recorder) — the one being built now.
 *   - Work through a thought record — the existing structured form.
 *
 * The recorder is a client island. Everything around it stays on the server,
 * so the JS cost of this page is the recorder's state machine and nothing else.
 */
export default function NewSessionPage() {
  return (
    <div className="mx-auto max-w-2xl p-8">
      <nav className="mb-6 text-[12px] text-neutral-400">
        <Link href="/sessions" className="hover:text-neutral-200">
          Sessions
        </Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-300">New</span>
      </nav>

      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Start a session
      </h1>
      <p className="mb-8 max-w-prose text-sm text-neutral-400">
        Two ways in. Talking is easier when you do not yet know what the problem
        is; the thought record is better once you have a specific moment to
        examine.
      </p>

      <section className="mb-8">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Talk it out
        </h2>
        <SessionRecorder />
      </section>

      <section>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Or work through a thought record
        </h2>
        <Link
          href="/sessions/new/thought-record"
          className="block rounded-lg border border-neutral-800 bg-neutral-950 p-4 transition-colors hover:border-neutral-700"
        >
          <span className="text-[14px] font-medium text-neutral-100">
            Structured thought record
          </span>
          <p className="mt-1 max-w-prose text-[13px] leading-relaxed text-neutral-400">
            Situation, automatic thought, evidence for and against, balanced
            alternative. Seven fields, about ten minutes.
          </p>
        </Link>
      </section>
    </div>
  );
}
