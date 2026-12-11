export type NavItem = {
  href: string;
  label: string;
  glyph: string;
  /** one line under the parent — what the section is for, not marketing */
  note?: string;
  /** indented entries beneath a section head */
  children?: NavItem[];
};

/**
 * Single source of truth for the left rail (design/goals — Nav).
 *
 * THREE practice places, not seven, not two groups of them — plus Goals,
 * the plain list of what you're working toward (ongoing goals) and what is
 * next (short-term goals), added on request. The rail says "Goals" only:
 * todos are being folded into short-term goals (#70, #71).
 *
 *   Home        the picture — everything Overview used to hold, now here
 *   Habits      track numbers, or read what they add up to
 *   Goals       ongoing and short-term goals, each linked to habits
 *   Mindfulness sit, or read what sitting has left behind
 *   Self talk   talk it through, or read past sessions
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
 * (reached from Self talk's View step), `/timeline` (redirects into the
 * Calendar). A rail entry per route is how an earlier version reached
 * eleven items, then seven — three is the version this note is pinning.
 */
export const NAV_GROUPS: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/", label: "Home", glyph: "⌂" },
      { href: "/goals", label: "Habits", glyph: "◈" },
      { href: "/plans", label: "Goals", glyph: "◆" },
      { href: "/meditate/landing", label: "Mindfulness", glyph: "◎" },
      { href: "/sessions/landing", label: "Self talk", glyph: "◇" },
    ],
  },
  {
    items: [
      { href: "/artefacts", label: "Calendar", glyph: "◷" },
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
 * Exact match for "/" and for any entry that has children — a section head
 * must not light up merely because you are on one of its children, or Home
 * would be current everywhere.
 */
export function isCurrent(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
