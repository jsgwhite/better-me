/**
 * The three-step row every reduced-nav landing uses: View · [do it] · Analyse.
 *
 * Visually identical to the artefacts page's Calendar/List/Analysis row (the
 * "standard buttons" pattern) — a segmented row, the active step picked out
 * in amber. Each tab is a REAL link to a real route (server-rendered, no
 * client JS needed to show the row), which is also why this takes explicit
 * hrefs per tab rather than composing a `?step=` query itself: the "do it"
 * step for each of the three landings is a full existing screen (the sit
 * player, the live session, the day's log), not a fragment worth cramming
 * into the landing's own route.
 */
import Link from "next/link";

export function StepTabs({
  viewHref,
  viewOn,
  startHref,
  startLabel,
  startOn = false,
  analyseHref,
  analyseOn = false,
  routinesHref,
  routinesOn = false,
}: {
  viewHref: string;
  viewOn: boolean;
  startHref: string;
  startLabel: string;
  startOn?: boolean;
  analyseHref: string;
  analyseOn?: boolean;
  /** an optional 4th tab — the Habits landing uses it for /goals/routines */
  routinesHref?: string;
  routinesOn?: boolean;
}) {
  return (
    <nav aria-label="Step" className="mb-6 flex flex-wrap gap-2">
      <StepTab href={viewHref} on={viewOn}>
        View
      </StepTab>
      <StepTab href={startHref} on={startOn}>
        {startLabel}
      </StepTab>
      <StepTab href={analyseHref} on={analyseOn}>
        Analyse
      </StepTab>
      {routinesHref && (
        <StepTab href={routinesHref} on={routinesOn}>
          Routines
        </StepTab>
      )}
    </nav>
  );
}

function StepTab({
  href,
  on,
  children,
}: {
  href: string;
  on: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded border px-3 py-1 text-[13px] ${
        on
          ? "border-amber-600 bg-amber-950/40 text-amber-200"
          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
      }`}
    >
      {children}
    </Link>
  );
}

/**
 * The back link atop a screen reached via a landing's "do it" step — every
 * such screen (the sit player, the live session, the day's log) is an
 * "extra screen" per the step-UI rule, and gets exactly this back link.
 */
export function StepBackLink({
  href,
  label = "Back",
}: {
  href: string;
  label?: string;
}) {
  return (
    <Link
      href={href}
      className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
    >
      ← {label}
    </Link>
  );
}
