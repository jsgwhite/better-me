/**
 * PiemViewToggle — the PIEM page's switch between the radar and the score
 * cards (#92). Both views are rendered on the server and passed in; this only
 * chooses which one shows, and remembers the choice in localStorage
 * (lib/settings.ts, a cosmetic preference — no reading is stored there).
 *
 * The server render is always the radar; a stored "scores" swaps in as soon
 * as the page hydrates (useSyncExternalStore over localStorage).
 */
"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import {
  getPiemView,
  onPiemViewChange,
  setPiemView,
  type PiemView,
} from "@/lib/settings";

export function PiemViewToggle({
  radar,
  scores,
  radarLabel = "Radar",
}: {
  radar: ReactNode;
  scores: ReactNode;
  /** "Table" when there are too few areas for a radar (PiemRadar then
   *  shows only the table), so the button names what it shows. */
  radarLabel?: string;
}) {
  const OPTIONS: { view: PiemView; label: string }[] = [
    { view: "radar", label: radarLabel },
    { view: "scores", label: "Area cards" },
  ];
  // The server (and the first client render) always says "radar"; the
  // stored choice takes over once hydrated.
  const view = useSyncExternalStore<PiemView>(
    onPiemViewChange,
    getPiemView,
    () => "radar",
  );

  function choose(next: PiemView) {
    setPiemView(next);
  }

  return (
    <section aria-labelledby="piem-view-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="piem-view-heading" className="text-sm font-medium text-neutral-100">
          How the areas look
        </h2>
        <div role="group" aria-label="View" className="flex rounded border border-neutral-800 p-0.5">
          {OPTIONS.map((o) => (
            <button
              key={o.view}
              type="button"
              aria-pressed={view === o.view}
              onClick={() => choose(o.view)}
              className={
                "rounded px-2.5 py-1 text-xs " +
                (view === o.view
                  ? "bg-neutral-800 text-neutral-100"
                  : "text-neutral-400 hover:text-neutral-200")
              }
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {view === "radar" ? radar : scores}
    </section>
  );
}
