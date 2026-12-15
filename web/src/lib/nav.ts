export type NavItem = {
  href: string;
  label: string;
  glyph: string;
  /** one line under the parent — what the section is for, not marketing */
  note?: string;
  /** indented entries beneath a section head */
  children?: NavItem[];
  /**
   * Paths under `href` that belong to another rail entry, so this one must
   * not light up there (Habits lives at /goals, Routines at /goals/routines).
   */
  notUnder?: string[];
};

/**
 * Single source of truth for the left rail (design/goals — Nav).
 *
 * THREE practice places, not seven, not two groups of them — plus Goals,
 * the plain list of what you're working toward (ongoing goals) and what is
 * next (short-term goals), added on request. The rail says "Goals" only:
 * todos are being folded into short-term goals (#70, #71). Routines got their
 * own entry too (#90): a routine strings the practices together, so it is
 * not a part of any one of them. And PIEM (#92), the daily 1-10 reading's
 * own page: a read of the four areas, not a practice. So the practice places
 * are still three (Habits, Mindfulness, Self talk); the other entries are
 * the picture, the reading, the routines and the goals around them.
 *
 *   Home        the picture — everything Overview used to hold, now here
 *   PIEM        the daily 1-10 reading of the four areas, logged and seen as
 *               a radar or as the area cards (#92; the name is not settled)
 *   Habits      track numbers, or read what they add up to
 *   Routines    build a short set of steps, then run it (#90 moved them out
 *               of Habits; the routes stay at /goals/routines so old links
 *               keep working, and Habits is told not to light up there)
 *   Goals       ongoing and short-term goals, each linked to habits
 *   Mindfulness sit, or read what sitting has left behind
 *   Self talk   talk it through, or read past sessions
 *   Analysis    the one place that reads it all back (#95): the calendar and
 *               list of what was captured, findings, the four areas one by
 *               one, and what moves with the daily reading. It replaced the
 *               Calendar entry; /artefacts, /timeline and /goals/analysis
 *               redirect into it (next.config.ts)
 *
 * Habits, Mindfulness and Self talk share one shape, the step UI: land on a
 * summary (View), one button starts the actual practice (a full existing
 * screen — QuickLog, the sit player, the live session loop), one button
 * goes to Analyse. There is no separate "Track numbers" / "Sit" / "Talk"
 * item any more — those are the middle step of the place they came from,
 * not siblings of it. `Overview` is gone the same way: everything it said
 * moved onto Home, so there is nothing left to click through to.
 *
 * The rail is data, not markup. Adding a place is one entry here plus one
 * `page.tsx` — nothing else to wire.
 *
 * Deliberately NOT in the rail: `/do` (the full-flow launcher, reached from
 * Home), `/flow` (started from `/do`), `/sessions` and `/sessions/voice`
 * (reached from Self talk's View step). A rail entry per route is how an earlier version reached
 * eleven items, then seven — three practice places is the version this
 * note is pinning.
 */
export const NAV_GROUPS: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/", label: "Home", glyph: "⌂" },
      { href: "/piem", label: "PIEM", glyph: "✦" },
      { href: "/goals", label: "Habits", glyph: "◈", notUnder: ["/goals/routines"] },
      { href: "/goals/routines", label: "Routines", glyph: "↻" },
      { href: "/plans", label: "Goals", glyph: "◆" },
      { href: "/meditate/landing", label: "Mindfulness", glyph: "◎" },
      { href: "/sessions/landing", label: "Self talk", glyph: "◇" },
    ],
  },
  {
    items: [
      { href: "/analysis", label: "Analysis", glyph: "◷" },
      { href: "/readings", label: "Readings", glyph: "▤" },
    ],
  },
  {
    items: [{ href: "/settings", label: "Settings", glyph: "⚙" }],
  },
];

/**
 * Is this entry the current page?
 *
 * - "/" (Home) is current only on "/" itself, or it would light up everywhere.
 * - An entry with `notUnder` is never current on those paths or below them.
 *   That is how two overlapping entries are told apart: Habits (`/goals`) lists
 *   `/goals/routines` in `notUnder`, so only Routines lights up there.
 * - Otherwise the entry is current on its own href and on any path below it.
 */
export function isCurrent(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  if (
    item.notUnder?.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    return false;
  }
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
