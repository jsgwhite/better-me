"use client";

/**
 * The chalk month calendar (docs/UI-ARTEFACTS.md §3).
 *
 * Same split as `chalk-topic-map.tsx`: rough.js draws the FRAME so it looks
 * hand-ruled, and the content on top stays crisp, selectable, focusable text.
 *
 * INTERACTION MODEL — the day is the unit, not the mark.
 *
 * The first pass hung a hover-card off every individual mark. Three things
 * were wrong with that: the marks were not really clickable (the trigger was a
 * no-op focus target), a card opened over the neighbouring days and hid them,
 * and a cell with four marks meant four overlapping popovers fighting for the
 * same few pixels.
 *
 * Now the whole cell is one button, and the detail for the selected day opens
 * in a panel BENEATH the grid. Nothing ever covers the calendar, there is one
 * target per day instead of four, it works on touch, and arrow keys walk the
 * month. The marks are decoration; the cell's accessible name says what is
 * there.
 *
 * What this is deliberately NOT (docs/UI-ARTEFACTS.md §4): a heatmap. Nothing
 * is counted across days, the log mark is one size and one grey whether you
 * logged one metric or seven, future cells carry no invitation, and there is no
 * function anywhere that looks at whether two days are adjacent.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import rough from "roughjs";
import { SpeakButton } from "@/components/speak-button";
import { AreaIcon } from "@/components/piem";
import type { Area } from "@/lib/piem";
import type { PiemRating } from "@/lib/store/types";
import {
  ARTEFACT_GLYPH,
  dayLabel,
  type CalendarCell,
  type TimelineEvent,
} from "@/lib/timeline";
import type { Entry, Metric } from "@/lib/measurements";
import { formatTimestamp } from "@/lib/transcription";

const CELL_W = 122;
const CELL_H = 92;
const HEAD_H = 28;
const COLS = 7;
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_MARKS = 4;

export interface DayEvents {
  on: string;
  events: TimelineEvent[];
}

/** A short human summary of a day, used as the cell's accessible name. */
function describeDay(
  on: string,
  events: TimelineEvent[],
  hasReading = false,
): string {
  if (events.length === 0 && !hasReading)
    return `${dayLabel(on)} — nothing captured`;
  const bits: string[] = [];
  if (hasReading) bits.push("a daily reading");
  const sessions = events.filter((e) => e.kind === "session");
  const artefacts = events.filter((e) => e.kind === "artefact");
  const transcripts = events.filter((e) => e.kind === "transcript");
  const logs = events.filter((e) => e.kind === "log");
  for (const s of sessions) {
    if (s.kind === "session") bits.push(`session ${s.ordinal}`);
  }
  if (artefacts.length)
    bits.push(`${artefacts.length} artefact${artefacts.length === 1 ? "" : "s"}`);
  if (transcripts.length) bits.push("a transcript");
  for (const l of logs) {
    if (l.kind === "log")
      bits.push(`${l.metricIds.length} metrics logged`);
  }
  return `${dayLabel(on)} — ${bits.join(", ")}`;
}

export function ChalkCalendar({
  month,
  weeks,
  days,
  today,
  metrics,
  entries,
  piemRatings,
  areas,
}: {
  month: string;
  weeks: CalendarCell[][];
  days: DayEvents[];
  today: string;
  metrics: Metric[];
  entries: Entry[];
  piemRatings: PiemRating[];
  areas: Area[];
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const byDay = useMemo(
    () => new Map(days.map((d) => [d.on, d.events])),
    [days],
  );
  // Days that carry a self-recorded reading — used for the cell's accessible
  // name and the day panel. A reading is a capture too, even with no events.
  const readingDays = useMemo(
    () => new Set(piemRatings.map((r) => r.observedOn)),
    [piemRatings],
  );
  const width = COLS * CELL_W;
  const height = HEAD_H + weeks.length * CELL_H;

  // Open on the last day of this month that actually has something on it, so
  // the panel is never empty on arrival. Falls back to no selection.
  const initial = useMemo(() => {
    const inMonth = weeks
      .flat()
      .filter((c) => c.inMonth && (byDay.get(c.on)?.length ?? 0) > 0);
    return inMonth.length > 0 ? inMonth[inMonth.length - 1].on : null;
  }, [weeks, byDay]);

  const [selected, setSelected] = useState<string | null>(initial);
  useEffect(() => setSelected(initial), [initial]);

  // Chalk frame. Redrawn whenever the month changes; every generated node is
  // tagged so a StrictMode double-invoke cannot leave two frames stacked.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.querySelectorAll("[data-rough]").forEach((n) => n.remove());

    const rc = rough.svg(svg);
    const faint = {
      stroke: "#a8a29e",
      strokeWidth: 1,
      roughness: 1.4,
      bowing: 1.2,
    };
    const drawn: SVGGElement[] = [];

    const rule = rc.line(0, HEAD_H - 2, width, HEAD_H - 2, {
      ...faint,
      strokeWidth: 1.2,
    }) as SVGGElement;
    rule.setAttribute("data-rough", "rule");
    svg.appendChild(rule);
    drawn.push(rule);

    for (let r = 0; r < weeks.length; r++) {
      for (let c = 0; c < COLS; c++) {
        const g = rc.rectangle(
          c * CELL_W + 1,
          HEAD_H + r * CELL_H + 1,
          CELL_W - 2,
          CELL_H - 2,
          faint,
        ) as SVGGElement;
        g.setAttribute("data-rough", "cell");
        svg.appendChild(g);
        drawn.push(g);
      }
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!reduced) {
      drawn.forEach((g, i) => {
        g.querySelectorAll("path").forEach((p) => {
          const len = (p as SVGPathElement).getTotalLength?.() ?? 0;
          if (!len) return;
          p.style.strokeDasharray = String(len);
          p.style.strokeDashoffset = String(len);
          p.style.transition = "stroke-dashoffset 500ms ease-out";
          p.style.transitionDelay = `${Math.min(i * 12, 600)}ms`;
        });
      });
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          drawn.forEach((g) =>
            g.querySelectorAll("path").forEach((p) => {
              p.style.strokeDashoffset = "0";
            }),
          ),
        ),
      );
    }

    return () => drawn.forEach((g) => g.remove());
  }, [month, weeks, width]);

  /** Arrow keys walk the grid, the way a calendar should. */
  function onGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step =
      e.key === "ArrowRight" ? 1
      : e.key === "ArrowLeft" ? -1
      : e.key === "ArrowDown" ? COLS
      : e.key === "ArrowUp" ? -COLS
      : 0;
    if (step === 0) return;
    const flat = weeks.flat();
    const i = flat.findIndex((c) => c.on === selected);
    if (i === -1) return;
    const next = flat[i + step];
    if (!next) return;
    e.preventDefault();
    setSelected(next.on);
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`button[data-day="${next.on}"]`)
      ?.focus();
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <div className="relative" style={{ width, height }}>
          <svg
            ref={svgRef}
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          />

          <div
            ref={gridRef}
            role="grid"
            aria-label="Days this month"
            onKeyDown={onGridKeyDown}
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${COLS}, ${CELL_W}px)`,
              gridTemplateRows: `${HEAD_H}px repeat(${weeks.length}, ${CELL_H}px)`,
            }}
          >
            {/*
              `display: contents` on each row keeps the ARIA structure honest
              (grid > row > gridcell, which axe requires) while letting the
              cells lay themselves out in the parent CSS grid.
            */}
            <div role="row" style={{ display: "contents" }}>
              {DOW.map((d) => (
                <div
                  key={d}
                  role="columnheader"
                  className="px-2 text-[10px] uppercase tracking-widest text-neutral-400"
                >
                  {d}
                </div>
              ))}
            </div>

            {weeks.map((week) => (
              <div
                key={week[0].on}
                role="row"
                style={{ display: "contents" }}
              >
                {week.map((cell) => (
                  <DayCell
                    key={cell.on}
                    cell={cell}
                    events={byDay.get(cell.on) ?? []}
                    isToday={cell.on === today}
                    isSelected={cell.on === selected}
                    hasReading={readingDays.has(cell.on)}
                    onSelect={() => setSelected(cell.on)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <DayPanel
        on={selected}
        events={selected ? (byDay.get(selected) ?? []) : []}
        metrics={metrics}
        entries={entries}
        piemRatings={piemRatings}
        areas={areas}
      />
    </div>
  );
}

function DayCell({
  cell,
  events,
  isToday,
  isSelected,
  hasReading,
  onSelect,
}: {
  cell: CalendarCell;
  events: TimelineEvent[];
  isToday: boolean;
  isSelected: boolean;
  hasReading: boolean;
  onSelect: () => void;
}) {
  const shown = events.slice(0, MAX_MARKS);
  const extra = events.length - shown.length;
  const dayNum = Number(cell.on.slice(8, 10));

  return (
    <button
      type="button"
      role="gridcell"
      data-day={cell.on}
      aria-label={describeDay(cell.on, events, hasReading)}
      aria-selected={isSelected}
      // Only the selected cell is in the tab order; arrow keys move within the
      // grid. Standard roving-tabindex, so a month is one Tab stop, not 42.
      tabIndex={isSelected ? 0 : -1}
      onClick={onSelect}
      className={[
        "flex flex-col items-start gap-1 overflow-hidden rounded-md p-1.5 text-left transition-colors",
        "outline-none focus-visible:ring-1 focus-visible:ring-amber-600",
        isSelected ? "bg-amber-950/30" : "hover:bg-neutral-800/40",
      ].join(" ")}
    >
      <span
        className={[
          "text-[11px] tabular-nums",
          !cell.inMonth
            ? "text-neutral-600"
            : isSelected
              ? "text-amber-200"
              : isToday
                ? "text-neutral-100"
                : "text-neutral-300",
        ].join(" ")}
      >
        {dayNum}
      </span>

      <span
        aria-hidden="true"
        className="flex flex-wrap items-center gap-1 leading-none"
      >
        {shown.map((e) => (
          <CellMark key={e.id} event={e} />
        ))}
        {extra > 0 && (
          <span className="text-[10px] text-neutral-400">+{extra}</span>
        )}
      </span>
    </button>
  );
}

/** Purely visual — the cell's aria-label carries the meaning. */
function CellMark({ event }: { event: TimelineEvent }) {
  switch (event.kind) {
    case "session":
      return (
        <span className="rounded bg-amber-900/50 px-1 py-px text-[10px] font-medium text-amber-200">
          S{event.ordinal}
        </span>
      );
    case "artefact":
      return (
        <span className="text-[11px] text-neutral-300">
          {ARTEFACT_GLYPH[event.artefactKind].glyph}
        </span>
      );
    case "transcript":
      return <span className="text-[11px] text-neutral-300">◉</span>;
    case "log":
      return (
        <span className="inline-block h-1 w-1 rounded-full bg-neutral-500" />
      );
  }
}

/**
 * Everything on the selected day, with room to breathe and real controls.
 * Below the grid, never over it.
 */
function DayPanel({
  on,
  events,
  metrics,
  entries,
  piemRatings,
  areas,
}: {
  on: string | null;
  events: TimelineEvent[];
  metrics: Metric[];
  entries: Entry[];
  piemRatings: PiemRating[];
  areas: Area[];
}) {
  if (!on) {
    return (
      <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-400">
        Pick a day to see what was captured.
      </p>
    );
  }

  const readings = piemRatings.filter((r) => r.observedOn === on);
  const hasReading = readings.length > 0;
  const empty = events.length === 0 && !hasReading;

  return (
    <section
      aria-live="polite"
      aria-label={`What happened on ${dayLabel(on)}`}
      className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
    >
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        {dayLabel(on)}
      </h3>

      {/* The day's self-recorded reading. Shown as the four values as recorded
          — a position 1-10, never a score or a percentage, and no face is
          drawn from a single day. A day with no reading is UNRECORDED. */}
      {hasReading ? (
        <div className="mb-4">
          <div className="mb-1.5 text-[11px] font-medium text-neutral-400">
            Daily reading
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
            {areas.map((a) => {
              const r = readings.find((x) => x.areaId === a.id);
              if (!r) return null;
              return (
                <li
                  key={a.id}
                  className="flex items-center gap-1.5 text-sm text-neutral-200"
                >
                  <AreaIcon area={a} size={14} />
                  <span className="text-neutral-400">{a.name}</span>
                  <span className="font-medium tabular-nums">{r.value}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        events.length > 0 && (
          <p className="mb-4 text-xs text-neutral-400">No reading recorded.</p>
        )
      )}

      {empty ? (
        <p className="text-sm text-neutral-400">Nothing captured on this day.</p>
      ) : (
        events.length > 0 && (
          <ul className="space-y-3">
            {events.map((e) => (
              <li key={e.id}>
                <DayEntry event={e} metrics={metrics} entries={entries} />
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}

/** A session's summary on the calendar — clamped to 2 lines by default, since
 *  a long typed/dictated session otherwise pushed the whole day's other
 *  events far down the list. "Show more" reveals it in place, same spot,
 *  rather than navigating to the session page just to read past line 2. */
function SessionSummaryText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="mt-1 max-w-prose">
      <p
        className={`text-xs leading-relaxed text-neutral-400 ${expanded ? "" : "line-clamp-2"}`}
      >
        {text}
      </p>
      {text.length > 140 && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="mt-0.5 text-[11px] text-amber-500 underline hover:text-amber-400"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function DayEntry({
  event,
  metrics,
  entries,
}: {
  event: TimelineEvent;
  metrics: Metric[];
  entries: Entry[];
}) {
  switch (event.kind) {
    case "session":
      return (
        <div className="border-l-2 border-amber-800 pl-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm font-medium text-amber-200">
              Session {event.ordinal}
            </span>
            <span className="text-xs text-neutral-400">
              mood {event.moodBefore ?? "—"} → {event.moodAfter ?? "—"} ·{" "}
              {event.artefactCount} artefact
              {event.artefactCount === 1 ? "" : "s"}
              {event.transcriptStatus !== "none" && " · transcript"}
            </span>
          </div>
          {event.summary && <SessionSummaryText text={event.summary} />}
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={`/sessions/${event.id}`}
              className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:border-neutral-500"
            >
              ↗ Open session
            </Link>
            {event.status === "in_progress" && (
              <Link
                href="/sessions/live"
                className="rounded border border-amber-700 px-2 py-1 text-xs text-amber-300 hover:border-amber-500"
              >
                ▸ Continue
              </Link>
            )}
          </div>
        </div>
      );

    case "artefact": {
      const g = ARTEFACT_GLYPH[event.artefactKind];
      return (
        <div className="border-l-2 border-neutral-700 pl-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm text-neutral-200">
              {g.glyph} {g.label}
            </span>
            <span className="text-xs text-neutral-400">
              {event.sessionOrdinal !== null
                ? `from session ${event.sessionOrdinal}`
                : "not tied to a session"}
            </span>
          </div>
          <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
            {event.headline}
          </p>
          <Link
            href={`/artefacts?view=list#a-${event.id}`}
            className="mt-2 inline-block rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:border-neutral-500"
          >
            ↗ Open artefact
          </Link>
        </div>
      );
    }

    case "transcript":
      return (
        <div className="border-l-2 border-neutral-700 pl-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm text-neutral-200">
              ◉ Transcript · {formatTimestamp(event.durationMs)}
            </span>
            <span className="text-xs text-neutral-400">
              {event.sessionOrdinal !== null
                ? `from session ${event.sessionOrdinal}`
                : "no session"}{" "}
              · {event.engineId}
            </span>
          </div>
          <p className="mt-1 line-clamp-3 max-w-prose text-xs leading-relaxed text-neutral-400">
            {event.text}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            The audio was discarded after transcription — this reads the text.
          </p>
          <div className="mt-2">
            <SpeakButton text={event.text} label="Read aloud" />
          </div>
        </div>
      );

    case "log": {
      const logged = metrics.filter((m) => event.metricIds.includes(m.id));
      return (
        <div className="border-l-2 border-neutral-800 pl-3">
          <span className="text-sm text-neutral-200">
            Logged {logged.length} of {metrics.length} metrics
          </span>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {logged.map((m) => (
              <li key={m.id} className="text-xs text-neutral-300">
                {m.name}
              </li>
            ))}
          </ul>
        </div>
      );
    }
  }
}
