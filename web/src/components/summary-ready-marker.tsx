"use client";

/**
 * The persistent "notes ready" / "notes didn't come back" strip
 * (docs/UI-SESSION-FLOW.md §4, screens E/F).
 *
 * Does NOT auto-dismiss — a self-hiding toast loses the only pointer to the
 * summary. In this scaffold the summary is shown inline on the same page
 * (there is no per-live-session route until persistence lands), so "Open" just
 * expands it below.
 */

export type SummaryJobStatus = "running" | "ready" | "errored";

export function SummaryReadyMarker({
  status,
  open,
  onOpen,
  onDismiss,
  onRetry,
}: {
  status: SummaryJobStatus;
  open: boolean;
  onOpen: () => void;
  onDismiss: () => void;
  onRetry: () => void;
}) {
  if (status === "running") {
    return (
      <p
        role="status"
        aria-live="polite"
        className="rounded border border-neutral-700 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-300"
      >
        Looking over this session… you don't have to wait here.
      </p>
    );
  }

  if (status === "errored") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center gap-3 rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
      >
        <span>The notes didn&apos;t come back.</span>
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-amber-500 px-2 py-1 text-xs hover:bg-amber-900/40"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs text-amber-300/80 hover:text-amber-200"
        >
          Not now
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center gap-3 rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
    >
      <span>Notes from this session are ready.</span>
      <button
        type="button"
        onClick={onOpen}
        className="rounded border border-amber-500 px-2 py-1 text-xs hover:bg-amber-900/40"
      >
        {open ? "Hide" : "Open"}
      </button>
      {!open && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs text-amber-300/80 hover:text-amber-200"
        >
          Later
        </button>
      )}
    </div>
  );
}
