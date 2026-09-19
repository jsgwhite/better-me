/**
 * PiemHomePanel — Home's PIEM surface: a read, with a way in to write.
 *
 * Home is a report (see app/page.tsx's header comment) — it states, it does
 * not ask. So the default view here is the same summary the /goals area
 * cards give: one drawn face and gauge per area, no numbers to type. The icon
 * button swaps to the actual entry form (`PiemQuickEntry`) for anyone who
 * wants to log today's read right there, without leaving Home. It swaps back
 * on its own affordance too — this is a toggle, not a one-way door.
 */
"use client";

import { useState } from "react";
import { AreaIcon, Face, Gauge } from "@/components/piem";
import { areaCaption, type AreaReading } from "@/lib/piem-summary";
import { PiemQuickEntry } from "@/components/piem-quick-entry";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating } from "@/lib/store/types";

export function PiemHomePanel({
  readings,
  areas,
  initial,
  logs,
  today,
}: {
  readings: AreaReading[];
  areas: Area[];
  initial: PiemRating[];
  logs: PiemLog[];
  today: string;
}) {
  const [entering, setEntering] = useState(false);

  if (entering) {
    return (
      <div className="mb-6 space-y-2">
        <ToggleButton entering onClick={() => setEntering(false)} />
        <PiemQuickEntry areas={areas} initial={initial} logs={logs} today={today} />
      </div>
    );
  }

  return (
    <section className="mb-6 space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-neutral-100">
          How the areas are reading
        </h2>
        <ToggleButton entering={false} onClick={() => setEntering(true)} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {readings.map((r) => (
          <div
            key={r.area.id}
            className="rounded-lg border border-neutral-800 bg-neutral-950 p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className={r.verdict === null ? "opacity-55" : undefined}>
                <AreaIcon area={r.area} size={20} />
              </span>
              {r.verdict === null ? (
                <span className="rounded border border-dashed border-neutral-700 px-1.5 text-xs text-neutral-400">
                  —
                </span>
              ) : (
                <Face verdict={r.verdict} colour={r.area.colour} size={18} />
              )}
            </div>
            <div className="text-xs font-medium text-neutral-100">
              {r.area.name}
            </div>
            <p className="mb-1.5 text-[10px] leading-snug text-neutral-400">
              {r.area.blurb}
            </p>
            <div className="mb-2 text-[10px] text-neutral-400">
              {areaCaption(r)}
            </div>
            {r.position === null ? (
              <p className="text-[10px] leading-snug text-neutral-400">
                No reading to show yet.
              </p>
            ) : (
              <Gauge
                position={r.position}
                label={`${r.area.name}: an impression from ${r.measures.filter((m) => m.position !== null).length} measures`}
                width={90}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function ToggleButton({
  entering,
  onClick,
}: {
  entering: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={entering ? "Back to the summary view" : "Log today's read"}
      title={entering ? "Back to the summary view" : "Log today's read"}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-neutral-100"
    >
      {entering ? (
        // back arrow
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      ) : (
        // pencil / edit
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
        </svg>
      )}
    </button>
  );
}
