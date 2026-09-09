/**
 * /sessions/landing — the Self talk landing (View · Add · Analyse).
 *
 * Reads no mutable data, so it is statically rendered like any other
 * navigation page. A live session starts under Add; the record and the
 * analysis of it are under View and Analyse.
 */
import Link from "next/link";
import { LandingLinks } from "@/components/landing-links";

export default function SelfTalkLandingPage() {
  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href="/"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Home
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Self talk
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Say what came up, or read what past sessions left behind. A new live
        session starts under Add.
      </p>
      <LandingLinks
        view="/sessions"
        add="/sessions/live"
        analyse="/sessions/analysis"
      />
    </div>
  );
}
