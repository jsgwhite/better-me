"use client";

/**
 * The chalk month calendar (docs/UI-ARTEFACTS.md §3).
 *
 * Same split as `chalk-topic-map.tsx`: rough.js draws the FRAME so it looks
 * hand-ruled, and the content on top stays crisp, selectable, focusable text.
 * The chalk is decoration over real DOM — every mark is a focusable element
 * with a revealed card, and the same events are listed in plain markup beneath
 * the grid.
 *
 * What this is deliberately NOT (docs/UI-ARTEFACTS.md §4): a heatmap. Nothing
 * is counted across days, the log mark is one size and one grey whether you
 * logged one metric or seven, future cells carry no invitation, and there is no
 * function anywhere that looks at whether two days are adjacent.
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import rough from "roughjs";
import { HoverCard } from "@/components/hover-card";
import { SpeakButton } from "@/components/speak-button";
import { Sparkline } from "@/components/sparkline";
import {
  ARTEFACT_GLYPH,
  dayLabel,
  type CalendarCell,
  type TimelineEvent,
} from "@/lib/timeline";
import type { Entry, Metric } from "@/lib/measurements";
import { formatTimestamp } from "@/lib/transcription";

const CELL_W = 118;
const CELL_H = 86;
const HEAD_H = 26;
const COLS = 7;
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_MARKS = 4;

export interface DayEvents {
  on: string;
  events: TimelineEvent[];
}

export function ChalkCalendar({
  month,
  weeks,
  days,
  today,
  metrics,
  entries,
}: {
  month: string;
  weeks: CalendarCell[][];
  days: DayEvents[];
  today: string;
  metrics: Metric[];
  entries: Entry[];
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const byDay = new Map(days.map((d) => [d.on, d.events]));
  const width = COLS * CELL_W;
  const height = HEAD_H + weeks.length * CELL_H;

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

    // the rule under the weekday header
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

  return (
    <div className="overflow-x-auto">
      <div className="relative" style={{ width, height }}>
        <svg
          ref={svgRef}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
        />

        <div
          className="absolute inset-0 grid"
          style={{
            gridTemplateColumns: `repeat(${COLS}, ${CELL_W}px)`,
            gridTemplateRows: `${HEAD_H}px repeat(${weeks.length}, ${CELL_H}px)`,
          }}
        >
          {DOW.map((d) => (
            <div
              key={d}
              className="px-2 text-[10px] uppercase tracking-widest text-neutral-400"
            >
              {d}
            </div>
          ))}

          {weeks.flat().map((cell) => (
            <DayCell
              key={cell.on}
              cell={cell}
              events={byDay.get(cell.on) ?? []}
              isToday={cell.on === today}
              metrics={metrics}
              entries={entries}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DayCell({
  cell,
  events,
  isToday,
  metrics,
  entries,
}: {
  cell: CalendarCell;
  events: TimelineEvent[];
  isToday: boolean;
  metrics: Metric[];
  entries: Entry[];
}) {
  const shown = events.slice(0, MAX_MARKS);
  const extra = events.length - shown.length;
  const dayNum = Number(cell.on.slice(8, 10));

  return (
    <div className="overflow-hidden p-1.5">
      <div
        className={`text-[11px] tabular-nums ${
          !cell.inMonth
            ? "text-neutral-600"
            : isToday
              ? "text-neutral-100"
              : "text-neutral-300"
        }`}
      >
        {dayNum}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {shown.map((e) => (
          <Mark
            key={e.id}
            event={e}
            metrics={metrics}
            entries={entries}
          />
        ))}
        {extra > 0 && (
          <span className="text-[10px] text-neutral-400">+{extra}</span>
        )}
      </div>
    </div>
  );
}

function Mark({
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
        <HoverCard
          label={`Session ${event.ordinal} on ${dayLabel(event.on)}`}
          trigger={
            <span className="text-[11px] font-medium text-amber-500">
              ◈ S{event.ordinal}
            </span>
          }
        >
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            Session {event.ordinal} · {dayLabel(event.on)}
          </p>
          <p className="mt-1 text-xs text-neutral-300">
            mood {event.moodBefore ?? "—"} → {event.moodAfter ?? "—"} ·{" "}
            {event.artefactCount} artefact
            {event.artefactCount === 1 ? "" : "s"}
            {event.transcriptStatus !== "none" && " · transcript"}
          </p>
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-neutral-400">
            {event.summary}
          </p>
          <div className="mt-2 flex gap-1.5">
            <Link
              href={`/sessions/${event.id}`}
              className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:border-neutral-500"
            >
              ↗ Open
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
        </HoverCard>
      );

    case "artefact": {
      const g = ARTEFACT_GLYPH[event.artefactKind];
      return (
        <HoverCard
          label={`${g.label} on ${dayLabel(event.on)}`}
          trigger={
            <span className="text-[11px] text-neutral-300" title={g.label}>
              {g.glyph}
            </span>
          }
        >
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            {g.label}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-neutral-300">
            {event.headline}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            {event.sessionOrdinal !== null
              ? `from session ${event.sessionOrdinal}`
              : "not tied to a session"}
          </p>
          <div className="mt-2">
            <Link
              href={`/artefacts?view=list#a-${event.id}`}
              className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:border-neutral-500"
            >
              ↗ Open
            </Link>
          </div>
        </HoverCard>
      );
    }

    case "transcript":
      return (
        <HoverCard
          label={`Transcript captured ${dayLabel(event.on)}`}
          trigger={<span className="text-[11px] text-neutral-300">◉</span>}
        >
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            Transcript · {formatTimestamp(event.durationMs)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            {event.sessionOrdinal !== null
              ? `from session ${event.sessionOrdinal}`
              : "no session"}{" "}
            · {event.engineId}
          </p>
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-neutral-300">
            {event.text}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            The audio was discarded after transcription — this reads the text.
          </p>
          <div className="mt-2">
            <SpeakButton text={event.text} label="Read aloud" />
          </div>
        </HoverCard>
      );

    case "log": {
      const logged = metrics.filter((m) => event.metricIds.includes(m.id));
      return (
        <HoverCard
          label={`Logged metrics on ${dayLabel(event.on)}`}
          trigger={
            <span className="text-[11px] leading-none text-neutral-400">·</span>
          }
        >
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            {dayLabel(event.on)} · logged {logged.length} of {metrics.length}
          </p>
          <ul className="mt-1.5 space-y-1">
            {logged.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <span className="w-20 shrink-0 truncate text-[11px] text-neutral-300">
                  {m.name}
                </span>
                <Sparkline
                  metric={m}
                  entries={entries}
                  days={14}
                  endOn={event.on}
                  width={96}
                  height={20}
                />
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-neutral-400">
            The last 14 days up to this one. Nothing here is a target.
          </p>
        </HoverCard>
      );
    }
  }
}
