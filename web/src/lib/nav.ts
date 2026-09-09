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
 * ONE group now, seven places, every one reachable in a click:
 *
 *   Overview · Habits · Meditation · Self talk · Track numbers · Sit · Talk
 *
 * The pattern is the View·Add·Analyse landing. Meditation and Self talk are
 * landing pages (/meditate/landing, /sessions/landing) that offer the same
 * three moves every feature offers: View the thing itself, Add to it,
 * Analyse what is there. The other five children go straight to a screen —
 * the earlier two-group split (Home for looking, "Do the work" for acting)
 * made the same routes appear twice, once as a reading and once as a doing,
 * which is how the rail reached two heads for one app.
 *
 * The rail is data, not markup. Adding a screen is one entry here plus one
 * `page.tsx` — nothing else to wire.
 *
 * Deliberately NOT in the rail: `/do` (still a page — it fronts the full
 * flow — but its pieces are the children above), `/flow` (started from
 * /do), `/sessions` and `/sessions/voice` (reached from the Self talk
 * landing's View link), `/timeline` (it redirects into the Calendar). A
 * rail entry per route is how the last one reached eleven items.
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
          { href: "/", label: "Overview", glyph: "✦" },
          { href: "/goals", label: "Habits", glyph: "◈" },
          { href: "/meditate/landing", label: "Meditation", glyph: "◎" },
          { href: "/sessions/landing", label: "Self talk", glyph: "◇" },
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
