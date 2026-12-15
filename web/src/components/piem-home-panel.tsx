/**
 * PiemHomePanel — Home's PIEM surface: a read, with a way in to write.
 *
 * Home is a report (see app/page.tsx's header comment) — it states, it does
 * not ask. So it shows the same summary the PIEM page's score view gives: one
 * drawn face and gauge per area, no numbers to type. Logging today's reading
 * moved to its own page, /piem (#92); the pencil button is now a link there
 * rather than a toggle that swapped the entry form in place.
 *
 * Server component.
 */
import Link from "next/link";
import type { AreaReading } from "@/lib/piem-summary";
import { PiemAreasSummary } from "@/components/piem-areas-summary";

export function PiemHomePanel({ readings }: { readings: AreaReading[] }) {
  return (
    <section className="mb-6 space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-neutral-100">
          How the areas are reading
        </h2>
        <Link
          href="/piem"
          aria-label="Log today's reading"
          title="Log today's reading"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-neutral-100"
        >
          {/* pencil / edit */}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
          </svg>
        </Link>
      </div>
      <PiemAreasSummary readings={readings} />
    </section>
  );
}
