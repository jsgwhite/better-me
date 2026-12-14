/**
 * The small plain-text tags on the right of a habits-log row, naming the
 * goal(s) or routine(s) that habit belongs to (#94).
 *
 * Plain text in a neutral outline: association only, never a progress colour.
 * A habit linked to nothing renders nothing at all, not a warning: plenty of
 * things are worth tracking without a goal behind them.
 *
 * Long goal statements are cut with an ellipsis and the full name sits in the
 * tooltip. At most two tags show; the rest fold into "+N", whose tooltip
 * lists them, so one well-linked habit cannot push its row out of line.
 */
import type { HabitLink } from "@/lib/habit-links";

const SHOWN = 2;

export function HabitLinkTags({ links }: { links: HabitLink[] | undefined }) {
  if (!links || links.length === 0) return null;
  const shown = links.slice(0, SHOWN);
  const rest = links.slice(SHOWN);
  return (
    // Spans, not a nested list: each row is already a listitem, and specs
    // (and screen readers) find rows by role, so tags stay plain text in it.
    <div
      className="flex flex-col items-end gap-0.5"
      data-testid="habit-link-tags"
    >
      {shown.map((l) => (
        <span
          key={l.key}
          title={`${l.kind === "goal" ? "Goal" : "Routine"}: ${l.name}`}
          className="block max-w-full truncate rounded border border-neutral-700 px-1.5 py-px text-[10px] text-neutral-400"
        >
          {l.name}
        </span>
      ))}
      {rest.length > 0 && (
        <span
          title={rest.map((l) => `${l.kind === "goal" ? "Goal" : "Routine"}: ${l.name}`).join("\n")}
          className="block text-[10px] text-neutral-500"
        >
          {`+${rest.length} more`}
        </span>
      )}
    </div>
  );
}
