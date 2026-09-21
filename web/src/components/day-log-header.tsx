"use client";

import { useEffect, useState } from "react";

/**
 * The day-scroller header bar shared by every "log a day" surface — the
 * habits table and the PIEM reading, and anything else that gets this
 * treatment later. One component so they stay pixel-identical by
 * construction instead of by two people remembering to copy each other's
 * classes.
 *
 * Pure presentation: it owns none of the date state, just the ‹ date › shell
 * and a slot for whatever action buttons that surface needs (Save, Copy,
 * Paste, …) — those differ per surface and stay in the caller.
 */
export function DayLogHeader({
  headingId,
  title,
  subtitle,
  date,
  today,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  children,
}: {
  /** id the enclosing <section> points at with aria-labelledby — the
   *  heading rendered here IS the section's accessible name, so the two
   *  must never drift (that's why this is one prop, not two strings kept
   *  in sync by hand). */
  headingId: string;
  /** Visible, not just announced: two identical cards with only a
   *  screen-reader-only label read as one confused thing, not two. */
  title: string;
  /** One line under the title — what this table is and isn't. */
  subtitle?: string;
  date: string;
  today: string;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="border-b border-neutral-800">
      <div className="px-4 pt-3">
        <h2 id={headingId} className="text-sm font-semibold text-neutral-100">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-neutral-400">{subtitle}</p>}
      </div>
      {/*
        Two explicit groups, not one flat flex-wrap list with `ml-auto` on
        whichever child needed to be pushed right. `ml-auto` mid-siblings
        only looks right while everything fits on one line — the moment the
        row wraps (a narrow viewport, or a long "Paste (from 2026-09-14)"
        label), that one pushed child strands alone on its own line while
        the rest wrap separately, reading as ragged rather than intentional.
        `justify-between` on two independently-wrapping groups keeps the
        date-nav and the actions each coherent as a block, however they
        wrap.
      */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onPrev}
            aria-label={prevLabel}
            className="rounded px-2 py-1.5 text-lg leading-none text-neutral-400 hover:bg-neutral-800"
          >
            ‹
          </button>
          <div className="text-sm font-medium">{date === today ? "Today" : date}</div>
          <button
            type="button"
            onClick={onNext}
            disabled={date >= today}
            aria-label={nextLabel}
            className="rounded px-2 py-1.5 text-lg leading-none text-neutral-400 hover:bg-neutral-800 disabled:opacity-30"
          >
            ›
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </div>
  );
}

/** "8:14 AM" — an exact time, never a rounded label like "Noon": which record
 *  a click reopens must be unambiguous, not approximate. */
export function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export interface SavedRound {
  /** the real loggedAt timestamp — the actual key a round is fetched by,
   *  never a list position (a habit added or removed since does not shift
   *  which round this points at). */
  at: string;
}

/**
 * The row of "8:14 AM" / "12:03 PM" links for a day that already has more
 * than one saved round. Selecting one is a read-only look-back — see the
 * caller for how it renders that round's values — never a live edit
 * surface, so glancing at an old round can never overwrite it by accident.
 *
 * Clicking the ALREADY-active chip deselects it — the caller wires that in
 * its own onSelect (toggling rather than always setting), so this component
 * stays a dumb list of buttons. While a round is active, an Edit link (back
 * to the current, writable entry) and a Delete link (with an inline
 * confirm — no browser confirm(), no surprise) sit next to it.
 */
export function SavedRounds({
  rounds,
  activeAt,
  onSelect,
  onBackToToday,
  onDelete,
  trailing,
}: {
  rounds: SavedRound[];
  activeAt: string | null;
  onSelect: (at: string) => void;
  onBackToToday: () => void;
  /** omit to hide Delete entirely (a surface with nothing worth deleting
   *  yet, or that doesn't support it) */
  onDelete?: (at: string) => void;
  /** rendered pinned to the right, always — even with zero rounds, so a
   *  permanent link (e.g. "See analysis") always has the same home. */
  trailing?: React.ReactNode;
}) {
  // toLocaleTimeString's exact output (whether "11:13" or "11:13 AM") can
  // differ between the server's ICU build and the browser's — rendering it
  // during SSR risks a hydration mismatch over a label, not the data. A
  // placeholder until mount costs one frame and sidesteps that entirely.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (rounds.length === 0 && !trailing) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-800 bg-neutral-900/40 px-4 py-2 text-xs">
      {rounds.length > 0 && <span className="text-neutral-400">Saved:</span>}
      {rounds.map((r) => (
        <button
          key={r.at}
          type="button"
          onClick={() => {
            setConfirmingDelete(false);
            onSelect(r.at);
          }}
          aria-pressed={activeAt === r.at}
          className={`rounded px-2 py-0.5 ${
            activeAt === r.at
              ? "bg-amber-700 text-amber-50"
              : "border border-neutral-700 text-neutral-300 hover:border-neutral-500"
          }`}
        >
          {mounted ? clockLabel(r.at) : "…"}
        </button>
      ))}
      {activeAt &&
        (confirmingDelete ? (
          <span className="flex items-center gap-2 text-neutral-300">
            Delete this round?
            <button
              type="button"
              onClick={() => {
                onDelete?.(activeAt);
                setConfirmingDelete(false);
              }}
              className="font-medium text-amber-400 underline hover:text-amber-300"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="underline hover:text-neutral-200"
            >
              Cancel
            </button>
          </span>
        ) : (
          <>
            <button
              type="button"
              onClick={onBackToToday}
              className="text-neutral-400 underline hover:text-neutral-200"
            >
              Edit
            </button>
            {onDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="text-neutral-400 underline hover:text-neutral-200"
              >
                Delete
              </button>
            )}
          </>
        ))}
      {trailing && <span className="ml-auto">{trailing}</span>}
    </div>
  );
}
