"use client";

/**
 * The reveal primitive for the artefacts calendar (docs/UI-ARTEFACTS.md §3.3).
 *
 * Shows detail on **hover AND focus**, never hover alone — a keyboard user gets
 * exactly the same content, which is the only reason this is allowed to hold
 * the "jump to session" and "read aloud" controls at all.
 *
 * The trigger is a real `<button>`, not a `tabIndex`-ed span: it needs a role
 * and an accessible name so a screen reader announces the mark as something you
 * can act on, and so a tap (which cannot hover) reveals the card too.
 *
 * Visibility is CSS-only (`group-hover` / `group-focus-within`) — there is no
 * open/closed state to get stuck, no portal, no library. The card is a labelled
 * region rather than `role="tooltip"`, because a tooltip may not contain
 * focusable children and this one does.
 */

import { useId, type ReactNode } from "react";

export function HoverCard({
  trigger,
  label,
  children,
  align = "left",
}: {
  /** the always-visible mark */
  trigger: ReactNode;
  /** accessible name for both the trigger and the revealed region */
  label: string;
  children: ReactNode;
  align?: "left" | "right";
}) {
  const id = useId();

  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        // The card opens on hover/focus; the button itself is a no-op target
        // that exists to be focusable and named.
        className="cursor-default rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-amber-600"
      >
        {trigger}
      </button>

      <span
        id={id}
        role="group"
        aria-label={label}
        className={[
          "pointer-events-none invisible absolute top-full z-20 mt-1 w-64 rounded-lg",
          "border border-neutral-700 bg-neutral-900 p-3 text-left shadow-lg",
          "group-hover:pointer-events-auto group-hover:visible",
          "group-focus-within:pointer-events-auto group-focus-within:visible",
          align === "right" ? "right-0" : "left-0",
        ].join(" ")}
        onKeyDown={(e) => {
          // Escape closes it the only way a CSS-driven card can: by moving
          // focus out of the group.
          if (e.key === "Escape") (document.activeElement as HTMLElement)?.blur?.();
        }}
      >
        {children}
      </span>
    </span>
  );
}
