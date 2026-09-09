/**
 * The View · Add · Analyse row — the one pattern every landing page offers.
 *
 * Three moves, same three words everywhere, so a person who learns them on
 * the Meditation landing already knows the Self talk landing. Server-safe:
 * plain links, no state, no hooks.
 */
import Link from "next/link";

export function LandingLinks({
  view,
  add,
  analyse,
}: {
  view: string;
  add: string;
  analyse: string;
}) {
  return (
    <p className="flex items-center gap-2 text-sm text-neutral-400">
      <Link href={view} className="underline hover:text-neutral-200">
        View
      </Link>
      <span aria-hidden className="text-neutral-600">
        ·
      </span>
      <Link href={add} className="underline hover:text-neutral-200">
        Add
      </Link>
      <span aria-hidden className="text-neutral-600">
        ·
      </span>
      <Link href={analyse} className="underline hover:text-neutral-200">
        Analyse
      </Link>
    </p>
  );
}
