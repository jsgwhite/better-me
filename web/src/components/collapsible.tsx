/**
 * A disclosure section built on native <details>/<summary>.
 *
 * Native gives us keyboard operation, the open/closed state and correct
 * semantics for free — no `aria-expanded` bookkeeping, no client state, works
 * in a server component. The summary is styled as a section head so a
 * collapsed section reads like the headings around it.
 */
export function Collapsible({
  summary,
  defaultOpen = false,
  children,
  className,
}: {
  summary: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <details open={defaultOpen} className={className}>
      <summary className="cursor-pointer list-none text-[11px] font-semibold uppercase tracking-widest text-neutral-400 hover:text-neutral-200 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="mr-1 inline-block transition-transform">
          ▸
        </span>
        {summary}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
