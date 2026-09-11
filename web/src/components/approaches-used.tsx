import { approachesUsed } from "@/lib/session-analysis";

/**
 * Which approaches were actually practised — read off the artefacts that exist.
 *
 * This is the model-free half of the modality picture. A thought record IS
 * cognitive work and a behavioural experiment IS behavioural work, so naming
 * them requires no inference and no model: it is a description of what was
 * made, not a reading of the person.
 *
 * Every approach in the registry is listed, including ones with nothing against
 * them. "You have not used this one" is as true as the counts, and hiding it
 * would quietly imply the list is only of things you already do. Counts only —
 * an approach is not a score and there is no target number of them.
 */
export function ApproachesUsed({
  artefacts,
  scope,
}: {
  artefacts: { kind: string }[];
  /** what the counts are over, so the reader knows the denominator */
  scope: "this session" | "all sessions";
}) {
  const uses = approachesUsed(artefacts);
  const anyUsed = uses.some((u) => u.count > 0);

  return (
    <section className="mb-8" aria-labelledby="approaches-h">
      <h2
        id="approaches-h"
        className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
      >
        Approaches used
      </h2>

      {!anyUsed ? (
        <p className="text-sm text-neutral-400">
          {scope === "this session"
            ? "No cognitive or behavioural work was recorded in this session."
            : "No cognitive or behavioural work has been recorded yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {uses.map((u) => (
            <li key={u.modality.id}>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-medium text-neutral-100">
                  {u.modality.label}
                </span>
                <span className="text-[11px] text-neutral-400">
                  {u.count === 0
                    ? `not used in ${scope}`
                    : u.kinds
                        .map((k) => `${k.count} × ${k.label.toLowerCase()}`)
                        .join(", ")}
                </span>
              </div>
              <p className="mt-0.5 max-w-prose text-[11px] leading-snug text-neutral-400">
                {u.modality.blurb}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
