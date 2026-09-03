/**
 * Guided-mindfulness script generator.
 *
 * Most mindfulness meditations follow the same arc; this allocates a chosen
 * duration across those phases proportionally and drops sparse spoken cues from
 * small hand-written banks. Long silences between cues are the point.
 *
 *   arrival → settling the body → breath anchor (the bulk) → [open awareness,
 *   longer sessions only] → closing / return
 *
 * A "noticing the mind has wandered, gently return" reminder is woven once into
 * the breath phase rather than being its own timed section.
 *
 * Deterministic: the same duration always produces the same script (line choice
 * is seeded by the duration), so it can be pinned in a test and a person hears
 * the same words each time. Pure module — no audio, no timers, no React.
 */

export type MeditationPhase =
  | "arrival"
  | "body"
  | "breath"
  | "open"
  | "closing";

export interface MeditationCue {
  /** seconds from the start */
  atSec: number;
  text: string;
  phase: MeditationPhase;
}

export interface MeditationOptions {
  /** reserved — style ("secular" | "body-scan" | …) slots in here later */
  style?: string;
}

export interface Meditation {
  totalSec: number;
  cues: MeditationCue[];
  /** where each phase begins — for the bell / UI phase label */
  phaseStarts: { atSec: number; phase: MeditationPhase }[];
}

export const MIN_SEC = 60;
export const MAX_SEC = 60 * 60;
/** open-awareness only appears once the session is at least this long */
export const OPEN_AWARENESS_MIN_SEC = 600;

const LINES: Record<MeditationPhase, string[]> = {
  arrival: [
    "Find a position you can hold comfortably for a while. Let your eyes close, or rest them on a point on the floor.",
    "There is nowhere to be for the next few minutes. Let the body settle.",
    "Take one slower breath, and then let the breath find its own rhythm.",
  ],
  body: [
    "Notice the points where your body meets the chair or the floor — the weight of it, held.",
    "Let the shoulders drop. Unclench the jaw. Soften the space between the eyebrows.",
    "Bring attention slowly down through the body — the head, the neck, the chest, the belly, the legs — not fixing anything, just noticing.",
    "Feel the hands, wherever they rest. The temperature of the air on the skin.",
  ],
  breath: [
    "Rest your attention on the breath, wherever you feel it most clearly — the nose, the chest, or the belly.",
    "You do not need to control it. Just follow one breath in, and one breath out.",
    "If it helps, count: one on the in-breath, two on the out, up to ten, then begin again.",
    "Each time you return is a small repetition, like lifting a light weight. There is no need to judge the drift.",
    "Let the breath be exactly as it is — shallow or deep, smooth or uneven. Just company for it.",
  ],
  open: [
    "Let the attention widen now, beyond the breath, out to sounds — near, and far.",
    "Let sounds come and go without following any of them. Just the field of hearing.",
    "Widen once more, to the whole body sitting here, breathing, held by the ground.",
  ],
  closing: [
    "Let the breath fade into the background. Notice how you feel now, without needing it to be anything in particular.",
    "If there is one small intention you would like to carry into the rest of the day, let it form.",
    "Begin to bring small movements back — the fingers, the toes, a slightly fuller breath.",
    "When you are ready, and in your own time, let your eyes open.",
  ],
};

/** The one mid-breath "you've drifted, come back" reminder. */
const RETURNING =
  "The mind has probably wandered by now. That is what minds do. Notice where it went, and come back to the breath.";

function clampDuration(sec: number): number {
  return Math.max(MIN_SEC, Math.min(MAX_SEC, Math.round(sec)));
}

/** Phase lengths in seconds. Floors keep short sessions coherent. */
function phaseSpans(total: number) {
  const hasOpen = total >= OPEN_AWARENESS_MIN_SEC;
  const arrival = Math.max(20, Math.round(total * 0.1));
  const closing = Math.max(25, Math.round(total * 0.12));
  const open = hasOpen ? Math.max(60, Math.round(total * 0.12)) : 0;
  const middle = Math.max(0, total - arrival - closing - open);
  const body = Math.round(middle * 0.34);
  const breath = middle - body;
  return { arrival, body, breath, open, closing };
}

/** Spread `count` cues across `[start+lead, end-tail)` — never at the very end. */
function placeCues(
  start: number,
  span: number,
  count: number,
  phase: MeditationPhase,
  lines: string[],
  seed: number,
): MeditationCue[] {
  if (span <= 0 || count <= 0 || lines.length === 0) return [];
  const lead = Math.min(4, span * 0.15);
  const tail = Math.min(10, span * 0.3);
  const usable = Math.max(1, span - lead - tail);
  const out: MeditationCue[] = [];
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1);
    const atSec = Math.round(start + lead + frac * usable);
    out.push({ atSec, text: lines[(i + seed) % lines.length], phase });
  }
  return out;
}

export function buildMeditation(
  durationSec: number,
  _opts: MeditationOptions = {},
): Meditation {
  const totalSec = clampDuration(durationSec);
  const span = phaseSpans(totalSec);
  const seed = Math.floor(totalSec / 30); // varies line choice by length

  let t = 0;
  const phaseStarts: Meditation["phaseStarts"] = [];
  const cues: MeditationCue[] = [];
  const add = (phase: MeditationPhase, len: number, per: number) => {
    if (len <= 0) return;
    phaseStarts.push({ atSec: t, phase });
    const count = Math.max(1, Math.round(len / per));
    cues.push(...placeCues(t, len, count, phase, LINES[phase], seed));
    t += len;
  };

  add("arrival", span.arrival, 25);
  add("body", span.body, 75);
  add("breath", span.breath, 95);
  add("open", span.open, 80);
  add("closing", span.closing, 40);

  // the single mid-breath returning reminder
  const breathStart = phaseStarts.find((p) => p.phase === "breath");
  if (breathStart && span.breath > 90) {
    cues.push({
      atSec: Math.round(breathStart.atSec + span.breath * 0.55),
      text: RETURNING,
      phase: "breath",
    });
  }

  cues.sort((a, b) => a.atSec - b.atSec);

  // The very last thing spoken is always the invitation to open the eyes.
  if (cues.length > 0) {
    cues[cues.length - 1] = {
      ...cues[cues.length - 1],
      phase: "closing",
      text: LINES.closing[LINES.closing.length - 1],
    };
  }

  return { totalSec, cues, phaseStarts };
}
