/**
 * The three marks the PIEM screens are built from (design/goals).
 *
 * All three are server components — inline SVG, no client JS. They take a
 * colour rather than choosing one, so an area's hue is decided in one place
 * (`lib/piem.ts`) and never duplicated in a stylesheet.
 */

import type { Area } from "@/lib/piem";
import type { Verdict } from "@/lib/piem-summary";

/** An area's icon. Stroke-based on a 24 grid, so it holds up at 16px. */
export function AreaIcon({
  area,
  size = 24,
  title,
}: {
  area: Area;
  size?: number;
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={area.colour}
      strokeWidth={size <= 16 ? 2 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className="shrink-0"
    >
      <path d={area.icon} />
    </svg>
  );
}

const MOUTH: Record<Exclude<Verdict, "unknown">, string> = {
  good: "M8 14.5q4 3.5 8 0",
  mixed: "M8.5 14.8h7",
  poor: "M8 15.8q4-3.5 8 0",
};

const FACE_LABEL: Record<Exclude<Verdict, "unknown">, string> = {
  good: "mostly going the way you wanted",
  mixed: "mixed",
  poor: "mostly not going the way you wanted",
};

/**
 * The impression face. Drawn rather than an emoji: it takes the area colour,
 * stays crisp at any size, and does not change shape between platforms.
 *
 * There is deliberately no face for `unknown` — this returns null. A neutral
 * face would claim we looked and found nothing much; the truth is we cannot
 * look yet, and the caller renders that instead.
 */
export function Face({
  verdict,
  colour,
  size = 22,
}: {
  verdict: Verdict | null;
  colour: string;
  size?: number;
}) {
  if (verdict === null || verdict === "unknown") return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={colour}
      strokeWidth={1.5}
      strokeLinecap="round"
      role="img"
      aria-label={FACE_LABEL[verdict]}
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="9" cy="10" r="0.9" fill={colour} stroke="none" />
      <circle cx="15" cy="10" r="0.9" fill={colour} stroke="none" />
      <path d={MOUTH[verdict]} />
    </svg>
  );
}

/** Left is worse, right is better. Three stops, red through amber to green. */
function tickColour(pos: number): string {
  if (pos < 38) return "oklch(66% 0.16 25)";
  if (pos < 62) return "oklch(72% 0.14 75)";
  return "oklch(70% 0.15 150)";
}

/**
 * A position on a line — NOT a percentage, and the number is never rendered.
 *
 * Hours, a 0–10 rating and a yes/no cannot share a scale, so they share a
 * direction instead. `label` carries the real reading for screen readers and
 * is repeated as text beside the gauge for everyone else.
 */
export function Gauge({
  position,
  label,
  width = 96,
}: {
  position: number | null;
  label: string;
  width?: number;
}) {
  if (position === null) {
    return (
      <span
        className="inline-block shrink-0 text-xs text-neutral-400"
        style={{ width }}
      >
        not enough yet
      </span>
    );
  }
  const x = 6 + (Math.max(0, Math.min(100, position)) * (width - 12)) / 100;
  return (
    <svg
      width={width}
      height={16}
      viewBox={`0 0 ${width} 16`}
      role="img"
      aria-label={label}
      className="shrink-0 overflow-visible"
    >
      <line x1={6} y1={8} x2={width - 6} y2={8} stroke="oklch(32% 0 0)" strokeWidth={3} strokeLinecap="round" />
      <line x1={6} y1={8} x2={width - 6} y2={8} stroke="oklch(45% 0 0)" strokeWidth={1} strokeLinecap="round" />
      {/* a dark halo so the tick reads wherever it lands on the track */}
      <line x1={x} y1={2} x2={x} y2={14} stroke="oklch(14.5% 0 0)" strokeWidth={4.5} strokeLinecap="round" />
      <line x1={x} y1={2.5} x2={x} y2={13.5} stroke={tickColour(position)} strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  );
}
