/**
 * WHY "use client":
 *
 * This component calls usePathname() to highlight the active route. Hooks only
 * run in the browser, so this file must opt out of server rendering.
 *
 * Note what is NOT in here: the page content. Only the ~1KB of nav needs to be
 * client-side. Everything the pages render stays on the server. That split is
 * what keeps gate G9 (bundle ≤ 40KB) winnable.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, isCurrent, type NavItem } from "@/lib/nav";
import { EntityHelperLauncher } from "@/components/entity-helper-launcher";

export function Rail() {
  const pathname = usePathname();

  return (
    // `sticky top-0 h-screen`: the page scrolls, the rail does not move with
    // it. That keeps the safety disclaimer and the crisis link at its foot on
    // screen at every scroll position, which is the whole point of putting
    // them here — and it is what lets <main> be the only scroller.
    <nav className="sticky top-0 flex h-screen w-[228px] shrink-0 flex-col border-r border-neutral-800 bg-neutral-950">
      <div className="border-b border-neutral-800 px-4 py-4">
        <span className="font-semibold tracking-tight text-neutral-100">
          better-me
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {NAV_GROUPS.map((group, i) => (
          <div key={i} className="mb-5">
            {group.heading && (
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-widest text-neutral-400">
                {group.heading}
              </div>
            )}
            {group.items.map((item) => (
              <div key={item.href} className={item.children ? "mb-3" : undefined}>
                <RailLink item={item} pathname={pathname} />
                {item.note && (
                  <p className="px-2 pb-1 pl-8 text-[10px] leading-snug text-neutral-400">
                    {item.note}
                  </p>
                )}
                {item.children?.map((child) => (
                  <RailLink
                    key={child.href + child.label}
                    item={child}
                    pathname={pathname}
                    nested
                  />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="border-t border-neutral-800 p-3">
        <div className="mb-3"><EntityHelperLauncher /></div>
        {/*
          data-testid is load-bearing here, not a convenience.

          Gate G-S1 asserts this block is present, visible, and non-empty on
          every route. The testid is the contract that makes "the safety net
          cannot be silently deleted" mechanically checkable — a refactor that
          drops it fails CI rather than shipping.
        */}
        <p
          data-testid="safety-disclaimer"
          className="mb-2 rounded bg-neutral-900 px-2 py-2 text-[11px] leading-snug text-neutral-400"
        >
          <span className="font-semibold text-neutral-200">
            This is AI, not a therapist.
          </span>{" "}
          It is not a substitute for therapy and cannot provide treatment.
        </p>
        <a
          data-testid="crisis-link"
          href="tel:1737"
          className="block rounded border border-red-900/60 bg-red-950/40 px-2 py-2 text-center text-xs font-semibold text-red-300 hover:bg-red-950/70"
        >
          ☎ Get real help
        </a>
      </div>
    </nav>
  );
}

/**
 * One rail entry. A nested child sits indented and a size smaller; both use
 * `isCurrent`, so a section head does not light up merely because you are on
 * one of its children.
 */
function RailLink({
  item,
  pathname,
  nested = false,
}: {
  item: NavItem;
  pathname: string;
  nested?: boolean;
}) {
  const active = isCurrent(item, pathname);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded px-2 transition-colors ${
        nested ? "py-1 pl-6 text-[13px]" : "py-1.5 text-sm"
      } ${
        active
          ? "bg-neutral-800 font-medium text-neutral-100"
          : "text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200"
      }`}
    >
      <span
        className={`w-4 text-center text-xs ${
          active ? "text-amber-500" : "text-neutral-400"
        }`}
      >
        {item.glyph}
      </span>
      {item.label}
    </Link>
  );
}
