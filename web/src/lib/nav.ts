export type NavItem = { href: string; label: string; glyph: string };

/**
 * Single source of truth for the left rail.
 *
 * The rail is data, not markup. Adding a screen is one entry here plus one
 * `page.tsx` — nothing else to wire.
 */
export const NAV_GROUPS: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/", label: "Home", glyph: "⌂" },
      // A static link to the recommended path — furniture, not a nudge; it
      // never changes and never counts anything.
      { href: "/flow", label: "Full flow", glyph: "◎" },
    ],
  },
  {
    // Its own group, above the Library — Meditation is a standalone tool, not
    // a session, and writes nothing.
    items: [{ href: "/meditate", label: "Meditation", glyph: "◌" }],
  },
  {
    heading: "Library",
    items: [
      { href: "/sessions", label: "Sessions", glyph: "◈" },
      { href: "/sessions/analysis", label: "Analysis", glyph: "◇" },
      { href: "/sessions/voice", label: "Voice journal", glyph: "◉" },
      { href: "/artefacts", label: "Artefacts", glyph: "◫" },
      { href: "/goals", label: "Goals & habits", glyph: "✓" },
      { href: "/timeline", label: "Timeline", glyph: "◷" },
      { href: "/sources", label: "Sources", glyph: "▤" },
    ],
  },
  {
    items: [{ href: "/settings", label: "Settings", glyph: "⚙" }],
  },
];
