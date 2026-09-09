/**
 * /meditate/landing — the Meditation landing (View · Add · Analyse).
 *
 * Reads no mutable data, so it is statically rendered like any other
 * navigation page. The sit itself — ten minutes of noise, nothing saved —
 * is under View; this page is only the way in.
 */
import Link from "next/link";
import { LandingLinks } from "@/components/landing-links";

export default function MeditationLandingPage() {
  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href="/"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Home
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Meditation
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Sit, or look at what sitting has left behind. The sit itself is under
        View — ten minutes, nothing recorded.
      </p>
      <LandingLinks
        view="/meditate"
        add="/meditate"
        analyse="/meditate/analysis"
      />
    </div>
  );
}
