/**
 * Grouping for the meditation voice picker (docs/UI-MEDITATION.md).
 *
 * The macOS "Enhanced" / "Premium" voices are downloaded separately and are far
 * clearer than the default concatenative ones, so they lead the list in their
 * own group. A "Recently used" group comes next, filled from a small list of
 * voiceURIs the player remembers per browser. Everything else falls back to the
 * on-device / network split.
 *
 * Pure and unit-tested. The component owns the `SpeechSynthesisVoice[]` and the
 * recency list; this just orders them.
 */

export interface VoiceGroup {
  /** stable id for keys / tests */
  id: "enhanced" | "recent" | "device" | "network";
  label: string;
  voices: SpeechSynthesisVoice[];
}

/** macOS names its high-quality voices "Ava (Enhanced)", "Zoe (Premium)", etc. */
export function isEnhancedVoice(v: SpeechSynthesisVoice): boolean {
  return /\b(enhanced|premium)\b/i.test(v.name);
}

const GROUP_LABELS: Record<VoiceGroup["id"], string> = {
  enhanced: "Enhanced",
  recent: "Recently used",
  device: "On this device",
  network: "Sent to a network service",
};

/**
 * Order the voices into groups: Enhanced → Recently used → On this device →
 * Sent to a network service. A voice appears in exactly one group — the first
 * it qualifies for. `recentURIs` is most-recent-first; that order is preserved
 * inside the "Recently used" group. Empty groups are dropped.
 */
export function groupVoices(
  voices: SpeechSynthesisVoice[],
  recentURIs: readonly string[],
): VoiceGroup[] {
  const used = new Set<string>();
  const take = (pred: (v: SpeechSynthesisVoice) => boolean) => {
    const out: SpeechSynthesisVoice[] = [];
    for (const v of voices) {
      if (used.has(v.voiceURI) || !pred(v)) continue;
      used.add(v.voiceURI);
      out.push(v);
    }
    return out;
  };

  const enhanced = take(isEnhancedVoice);

  const byUri = new Map(voices.map((v) => [v.voiceURI, v]));
  const recent: SpeechSynthesisVoice[] = [];
  for (const uri of recentURIs) {
    const v = byUri.get(uri);
    if (v && !used.has(uri)) {
      used.add(uri);
      recent.push(v);
    }
  }

  const device = take((v) => v.localService);
  const network = take((v) => !v.localService);

  return (
    [
      { id: "enhanced", voices: enhanced },
      { id: "recent", voices: recent },
      { id: "device", voices: device },
      { id: "network", voices: network },
    ] as const
  )
    .filter((g) => g.voices.length > 0)
    .map((g) => ({ id: g.id, label: GROUP_LABELS[g.id], voices: g.voices }));
}

/** The voiceURI to select by default: first Enhanced, else the OS default, else first. */
export function preferredVoiceURI(
  voices: SpeechSynthesisVoice[],
  recentURIs: readonly string[],
): string {
  if (recentURIs.length > 0) {
    const stillHere = voices.find((v) => v.voiceURI === recentURIs[0]);
    if (stillHere) return stillHere.voiceURI;
  }
  const enhanced = voices.find(isEnhancedVoice);
  if (enhanced) return enhanced.voiceURI;
  return (
    voices.find((v) => v.default)?.voiceURI ?? voices[0]?.voiceURI ?? ""
  );
}

const RECENT_KEY = "better-me:meditation:voices";
const RECENT_CAP = 8;

/** Read the per-browser recent-voice list. Storage may be unavailable — never throws. */
export function readRecentVoices(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, RECENT_CAP)
      : [];
  } catch {
    return [];
  }
}

/** Move `uri` to the front of the recent list and persist. Returns the new list. */
export function rememberVoice(uri: string, current: readonly string[]): string[] {
  if (!uri) return [...current];
  const next = [uri, ...current.filter((u) => u !== uri)].slice(0, RECENT_CAP);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* private mode / disabled — the list just won't persist */
  }
  return next;
}
