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
 * Four places, split by INTENT rather than by feature:
 *
 *   Home         where you LOOK — four ways of reading what is there
 *   Do the work  where you ACT — and what is due
 *   Calendar     the record
 *   Readings     the library
 *
 * Every earlier version mixed looking and doing on the same screen, which is
 * why `/goals` now holds the reading and `/goals/log` holds the logging.
 *
 * The rail is data, not markup. Adding a screen is one entry here plus one
 * `page.tsx` — nothing else to wire.
 *
 * Deliberately NOT in the rail: `/flow` (started from Do the work), `/sessions`
 * and `/sessions/voice` (reached from Self talk), `/timeline` (it redirects
 * into the Calendar). A rail entry per route is how the last one reached
 * eleven items.
 */
export const NAV_GROUPS: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      {
        href: "/",
        label: "Home",
        glyph: "⌂",
        note: "the picture, and your routines",
        children: [
          { href: "/", label: "Big picture", glyph: "✦" },
          { href: "/goals", label: "Habits", glyph: "◈" },
          { href: "/meditate/analysis", label: "Meditation", glyph: "◎" },
          { href: "/sessions/analysis", label: "Self talk", glyph: "◇" },
        ],
      },
      {
        href: "/do",
        label: "Do the work",
        glyph: "▶",
        note: "start a check-in, or one piece of it",
        children: [
          { href: "/goals/log", label: "Track numbers", glyph: "✓" },
          { href: "/meditate", label: "Sit", glyph: "○" },
          { href: "/sessions/live", label: "Talk", glyph: "◉" },
        ],
      },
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
