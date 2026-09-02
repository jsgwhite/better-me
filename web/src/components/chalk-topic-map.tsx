"use client";

/**
 * Chalk topic map — the "what came up, when, how often" picture.
 *
 * rough.js draws the marks so they look chalked rather than plotted, and they
 * animate in on mount as if a hand were drawing them (respecting
 * `prefers-reduced-motion`). The picture is decoration over the real thing:
 * every value is also in the "Show the numbers" table, and the SVG carries an
 * aria-label with the actual counts (the repo's G-D2 / G-D4 rules).
 *
 * Honesty rules kept here:
 *  - the n caption ("n = 3 of 6 sessions analysed") is always shown
 *  - a recurrence line is only drawn for a topic seen in 3+ sessions
 *    (`canDrawRecurrenceLine`) — two points never assert a trajectory
 *  - each analysis point takes an insight reaction; an unrated point is never
 *    shown or counted as a low one
 */

import { useEffect, useMemo, useRef, useState } from "react";
import rough from "roughjs";
import {
  canDrawRecurrenceLine,
  analysisCaption,
  type TopicAnalysis,
} from "@/lib/topic-analysis";
import {
  INSIGHT_LEVELS,
  summariseInsight,
  insightCaption,
  ratingFor,
  type InsightLevel,
  type InsightRatings,
} from "@/lib/insight-rating";

const ROW_H = 34;
const COL_W = 78;
const PAD_L = 168;
const PAD_T = 34;
const PAD_B = 16;

export function ChalkTopicMap({ analysis }: { analysis: TopicAnalysis }) {
  const { topics, sessionsTotal } = analysis;
  const cols = Math.max(sessionsTotal, 1);
  const width = PAD_L + cols * COL_W + 20;
  const height = PAD_T + topics.length * ROW_H + PAD_B;

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [ratings, setRatings] = useState<InsightRatings>({});

  const reducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  // Draw the chalk marks with rough.js once the SVG is mounted.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // clear any previous render (StrictMode double-invoke, prop changes)
    svg.querySelectorAll("[data-rough]").forEach((n) => n.remove());

    const rc = rough.svg(svg);
    const chalk = { stroke: "#e7e5e4", strokeWidth: 1.4, roughness: 2.1, bowing: 1.5 };
    const faint = { ...chalk, stroke: "#a8a29e", strokeWidth: 1 };
    const drawn: SVGGElement[] = [];

    // column ticks + labels
    for (let c = 0; c < cols; c++) {
      const x = PAD_L + c * COL_W + COL_W / 2;
      const g = rc.line(x, PAD_T - 10, x, height - PAD_B, faint) as SVGGElement;
      g.setAttribute("data-rough", "grid");
      svg.appendChild(g);
      drawn.push(g);
    }

    topics.forEach((t, i) => {
      const y = PAD_T + i * ROW_H + ROW_H / 2;
      const xs = t.sessionOrdinals.map(
        (o) => PAD_L + (o - 1) * COL_W + COL_W / 2,
      );

      if (canDrawRecurrenceLine(t) && xs.length >= 2) {
        const path = xs
          .map((x, k) => `${k ? "L" : "M"}${x},${y}`)
          .join(" ");
        const g = rc.path(path, { ...chalk, strokeWidth: 1.6 }) as SVGGElement;
        g.setAttribute("data-rough", "flow");
        svg.appendChild(g);
        drawn.push(g);
      }

      xs.forEach((x) => {
        const r = 6 + Math.min(t.totalMentions, 6);
        const g = rc.circle(x, y, r, {
          ...chalk,
          fill: "#d97706",
          fillStyle: "hachure",
          fillWeight: 1.4,
          hachureGap: 3.5,
        }) as SVGGElement;
        g.setAttribute("data-rough", "mark");
        svg.appendChild(g);
        drawn.push(g);
      });
    });

    // draw-in animation
    if (!reducedMotion) {
      drawn.forEach((g, idx) => {
        g.querySelectorAll("path").forEach((p) => {
          const len = (p as SVGPathElement).getTotalLength?.() ?? 0;
          if (!len) return;
          p.style.strokeDasharray = String(len);
          p.style.strokeDashoffset = String(len);
          p.style.transition = "stroke-dashoffset 700ms ease-out";
          p.style.transitionDelay = `${Math.min(idx * 45, 900)}ms`;
        });
      });
      // next frame: release
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          drawn.forEach((g) =>
            g.querySelectorAll("path").forEach((p) => {
              p.style.strokeDashoffset = "0";
            }),
          );
        });
      });
    }

    return () => {
      drawn.forEach((g) => g.remove());
    };
  }, [topics, cols, height, reducedMotion]);

  const ariaLabel =
    topics.length === 0
      ? "No topics extracted yet."
      : `Topic map. ${analysisCaption(analysis)}. ` +
        topics
          .map(
            (t) =>
              `${t.label}: ${t.sessionCount} session${t.sessionCount === 1 ? "" : "s"}, ${t.totalMentions} mentions`,
          )
          .join("; ") +
        ".";

  const insight = summariseInsight(
    topics.map((t) => t.label),
    ratings,
  );

  function react(label: string, level: InsightLevel) {
    setRatings((r) => ({
      ...r,
      [label]: ratingFor(r, label) === level ? undefined : level,
    }));
  }

  return (
    <div className="space-y-5">
      <p className="text-[11px] uppercase tracking-widest text-neutral-400">
        {analysisCaption(analysis)}
      </p>

      {topics.length === 0 ? (
        <p className="text-sm text-neutral-400">
          No topics have been extracted yet. Analyse a session transcript to
          populate this.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              width={width}
              height={height}
              role="img"
              aria-label={ariaLabel}
              className="max-w-none"
            >
              {topics.map((t, i) => (
                <text
                  key={t.label}
                  x={PAD_L - 12}
                  y={PAD_T + i * ROW_H + ROW_H / 2 + 4}
                  textAnchor="end"
                  className="fill-neutral-300"
                  style={{ font: "13px ui-sans-serif, system-ui" }}
                >
                  {t.label.length > 22 ? t.label.slice(0, 21) + "…" : t.label}
                </text>
              ))}
              {Array.from({ length: cols }, (_, c) => (
                <text
                  key={c}
                  x={PAD_L + c * COL_W + COL_W / 2}
                  y={PAD_T - 16}
                  textAnchor="middle"
                  className="fill-neutral-400"
                  style={{ font: "11px ui-sans-serif, system-ui" }}
                >
                  S{c + 1}
                </text>
              ))}
            </svg>
          </div>

          <details className="text-sm">
            <summary className="cursor-pointer text-neutral-400 hover:text-neutral-200">
              Show the numbers
            </summary>
            <table className="mt-2 w-full border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-neutral-400">
                  <th className="border-b border-neutral-800 py-1 pr-3">Topic</th>
                  <th className="border-b border-neutral-800 py-1 pr-3">Sessions</th>
                  <th className="border-b border-neutral-800 py-1 pr-3">Mentions</th>
                  <th className="border-b border-neutral-800 py-1">First → last</th>
                </tr>
              </thead>
              <tbody>
                {topics.map((t) => (
                  <tr key={t.label} className="align-top">
                    <td className="border-b border-neutral-900 py-1 pr-3 text-neutral-200">
                      {t.label}
                    </td>
                    <td className="border-b border-neutral-900 py-1 pr-3 tabular-nums">
                      {t.sessionCount} ({t.sessionOrdinals.join(", ")})
                    </td>
                    <td className="border-b border-neutral-900 py-1 pr-3 tabular-nums">
                      {t.totalMentions}
                    </td>
                    <td className="border-b border-neutral-900 py-1 tabular-nums">
                      S{t.firstSeenOrdinal} → S{t.lastSeenOrdinal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          <section aria-labelledby="insight-h" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3
                id="insight-h"
                className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
              >
                Does this land?
              </h3>
              <span className="text-[11px] text-neutral-400">
                {insightCaption(insight)}
              </span>
            </div>
            <ul className="space-y-2">
              {topics.map((t) => (
                <li
                  key={t.label}
                  className="rounded border border-neutral-800 bg-neutral-950 p-3"
                >
                  <p className="text-sm text-neutral-200">
                    <span className="font-medium">{t.label}</span>
                    <span className="text-neutral-400">
                      {" "}
                      — {t.sessionCount} session
                      {t.sessionCount === 1 ? "" : "s"}, {t.totalMentions}{" "}
                      mention{t.totalMentions === 1 ? "" : "s"}
                    </span>
                  </p>
                  {t.quotes[0] && (
                    <p className="mt-1 text-[12px] italic text-neutral-400">
                      “{t.quotes[0].quote}”
                    </p>
                  )}
                  <div
                    className="mt-2 flex gap-1.5"
                    role="group"
                    aria-label={`Insight reaction for ${t.label}`}
                  >
                    {INSIGHT_LEVELS.map((lvl) => {
                      const active = ratingFor(ratings, t.label) === lvl.id;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => react(t.label, lvl.id)}
                          aria-pressed={active}
                          className={`rounded border px-2 py-1 text-[12px] ${
                            active
                              ? "border-amber-600 bg-amber-950/40 text-amber-200"
                              : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-neutral-400">
              Reactions stay on this page only — nothing is saved yet. An
              unmarked point is not a low score, just unmarked.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
