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
 * and a slot for whatever that surface wants beside it (the habits log puts
 * its filter there and its Save / Copy / Paste in a DayLogFooter below the
 * rows; the daily reading keeps its actions here). Those stay in the caller.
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
          <div className="text-sm font-medium">{relativeDayLabel(date, today)}</div>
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

/**
 * The bar under a day-log table's rows, for the actions that apply to the
 * whole table (answered count, Save, Copy, Paste). They sit after the rows
 * so the table reads top-down: pick what to show, fill in rows, then act on
 * them (#94). Same border and padding as the header, so the two frame the
 * rows as one card.
 */
export function DayLogFooter({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-testid="day-log-footer"
      className="flex flex-wrap items-center gap-2 border-t border-neutral-800 px-4 py-3"
    >
      {children}
    </div>
  );
}

/** "8:14:07 AM" — the chip's tooltip, so two rounds saved in the same
 *  minute can still be told apart (#84). */
export function clockLabelWithSeconds(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** "8:14 AM" — an exact time, never a rounded label like "Noon": which record
 *  a click reopens must be unambiguous, not approximate. */
export function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Whole calendar days between two "YYYY-MM-DD" strings, `b` minus `a` —
 *  positive when `b` is later. Local calendar days, not a 24h-multiple of
 *  real elapsed time, so this stays correct across a DST change. */
function daysBetween(a: string, b: string): number {
  const toLocalMidnight = (d: string) => new Date(`${d}T00:00:00`).getTime();
  return Math.round((toLocalMidnight(b) - toLocalMidnight(a)) / 86_400_000);
}

/** The local "YYYY-MM-DD" a round was actually saved on, from its ISO
 *  instant — the calendar day a person would say they saved it, not the
 *  UTC date the raw timestamp happens to carry. */
function localDateOf(at: string): string {
  const d = new Date(at);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** How many days after `viewedDate` a round's real `at` timestamp lands —
 *  the "+2d" in a backfilled round's chip. */
function daysBetweenSaves(viewedDate: string, at: string): number {
  return daysBetween(viewedDate, localDateOf(at));
}

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * "Today" / "Yesterday" / a weekday name for the rest of the last week /
 * "Wed 23rd Sep" beyond that — most people think in "which day was that",
 * not "how many days back", until it's far enough that the day name alone
 * is ambiguous.
 */
export function relativeDayLabel(date: string, today: string): string {
  const diff = daysBetween(date, today); // today − date; positive = past
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff === -1) return "Tomorrow";
  const d = new Date(`${date}T00:00:00`);
  if (diff > 1 && diff <= 6) {
    return d.toLocaleDateString(undefined, { weekday: "long" });
  }
  const weekday = d.toLocaleDateString(undefined, { weekday: "short" });
  const month = d.toLocaleDateString(undefined, { month: "short" });
  return `${weekday} ${ordinal(d.getDate())} ${month}`;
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
  viewedDate,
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
  /** the day being logged (the DayLogHeader's `date`), so a round actually
   *  saved on a DIFFERENT calendar day — backfilling a day you forgot —
   *  can be labelled "+2d" instead of a clock time that would otherwise
   *  read as "saved at 8:14 AM on the day you're looking at", which it
   *  wasn't. Optional only so callers without a day concept keep working. */
  viewedDate?: string;
}) {
  // toLocaleTimeString's exact output (whether "11:13" or "11:13 AM") can
  // differ between the server's ICU build and the browser's — rendering it
  // during SSR risks a hydration mismatch over a label, not the data. A
  // placeholder until mount costs one frame and sidesteps that entirely.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (rounds.length === 0 && !trailing) return null;

  // Backfilled rounds (saved on a day other than the one being viewed) sort
  // to the end — they're the exception, not what someone scanning "what did
  // I save today" is looking for first. A stable sort keeps same-day rounds
  // in their original (save) order.
  const ordered = viewedDate
    ? [...rounds].sort((a, b) => {
        const aSame = localDateOf(a.at) === viewedDate ? 0 : 1;
        const bSame = localDateOf(b.at) === viewedDate ? 0 : 1;
        return aSame - bSame;
      })
    : rounds;

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-800 bg-neutral-900/40 px-4 py-2 text-xs">
      {rounds.length > 0 && <span className="text-neutral-400">Saved:</span>}
      {ordered.map((r) => {
        const backfilled = viewedDate && localDateOf(r.at) !== viewedDate;
        return (
          <button
            key={r.at}
            type="button"
            onClick={() => {
              setConfirmingDelete(false);
              onSelect(r.at);
            }}
            aria-pressed={activeAt === r.at}
            title={
              !mounted
                ? undefined
                : backfilled
                  ? `Actually saved ${clockLabelWithSeconds(r.at)}`
                  : `Saved ${clockLabelWithSeconds(r.at)}`
            }
            className={`rounded px-2 py-0.5 ${
              activeAt === r.at
                ? "bg-amber-700 text-amber-50"
                : "border border-neutral-700 text-neutral-300 hover:border-neutral-500"
            }`}
          >
            {!mounted
              ? "…"
              : backfilled
                ? `+${daysBetweenSaves(viewedDate!, r.at)}d`
                : clockLabel(r.at)}
          </button>
        );
      })}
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
