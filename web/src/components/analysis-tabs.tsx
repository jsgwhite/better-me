/**
 * The tab row of the Analysis place (#95): one place for everything that reads
 * back what was recorded. The calendar and list of what was captured, the
 * findings across it all, the four areas read one by one, and what moves with
 * the daily reading. Every tab is a real link to a server-rendered route, the
 * same segmented style as the step row (`step-tabs.tsx`).
 *
 * The old addresses redirect here (`next.config.ts`): /artefacts and
 * /timeline to /analysis, /goals/analysis to /analysis/areas,
 * /goals/analysis/patterns to /analysis/patterns.
 */
import Link from "next/link";

export type AnalysisTab = "calendar" | "list" | "findings" | "areas" | "patterns";

const TABS: { id: AnalysisTab; href: string; label: string }[] = [
  { id: "calendar", href: "/analysis?view=calendar", label: "Calendar" },
  { id: "list", href: "/analysis?view=list", label: "List" },
  { id: "findings", href: "/analysis?view=analysis", label: "Findings" },
  { id: "areas", href: "/analysis/areas", label: "Your areas" },
  { id: "patterns", href: "/analysis/patterns", label: "Patterns" },
];

export function AnalysisTabs({ current }: { current: AnalysisTab }) {
  return (
    <nav aria-label="Analysis" className="mb-6 flex flex-wrap gap-2">
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === current ? "page" : undefined}
          className={`rounded border px-3 py-1 text-[13px] ${
            t.id === current
              ? "border-amber-600 bg-amber-950/40 text-amber-200"
              : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
