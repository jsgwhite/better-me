/**
 * The four areas as summary cards: one drawn face and gauge per area, read
 * from the habits linked to it (`readAreas`). No numbers to type, nothing
 * graded beyond what piem-summary.ts can honestly say.
 *
 * Shared by Home and the PIEM page's score view (#92), so the two never drift.
 * Server component: inline SVG only.
 */
import { AreaIcon, Face, Gauge } from "@/components/piem";
import { areaCaption, type AreaReading } from "@/lib/piem-summary";

export function PiemAreasSummary({ readings }: { readings: AreaReading[] }) {
  return (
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
          <div className="text-xs font-medium text-neutral-100">{r.area.name}</div>
          <p className="mb-1.5 text-[10px] leading-snug text-neutral-400">
            {r.area.blurb}
          </p>
          <div className="mb-2 text-[10px] text-neutral-400">{areaCaption(r)}</div>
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
  );
}
