/**
 * Grouping for the meditation voice picker (docs/UI-MEDITATION.md).
 *
 * A real macOS browser reports ~194 voices. Almost all of them are in other
 * languages, and a dozen are the old novelty voices ("Bad News", "Boing",
 * "Bubbles", "Cellos"). Dropped into one flat list, the handful actually worth
 * meditating to are invisible — which is exactly what happened.
 *
 * So the list is grouped, best-first, and filtered to the page's language by
 * default:
 *
 *   Enhanced → Recommended → Recently used → On this device
 *   → Other languages → Novelty
 *
 * On naming, honestly: we cannot reliably detect Apple's downloadable
 * high-quality voices. Safari appends "(Enhanced)" / "(Premium)" to the name;
 * Chrome reports the same voice as a bare "Ava". So `Enhanced` is the suffix
 * match (right when the browser tells us), and `Recommended` is a curated list
 * of Apple's modern natural-sounding voices matched by name — labelled
 * "Recommended" rather than "Premium" precisely because it is our judgement,
 * not something the browser reported.
 *
 * Pure and unit-tested. The component owns the `SpeechSynthesisVoice[]` and the
 * recency list; this just orders them.
 */

export type VoiceGroupId =
  | "enhanced"
  | "recommended"
  | "recent"
  | "device"
  | "other-lang"
  | "novelty";

export interface VoiceGroup {
  id: VoiceGroupId;
  label: string;
  voices: SpeechSynthesisVoice[];
}

/** Safari (and some Chromium builds) mark the downloadable high-quality set. */
export function isEnhancedVoice(v: SpeechSynthesisVoice): boolean {
  return /\b(enhanced|premium)\b/i.test(v.name);
}

/**
 * The classic macOS joke voices. They are genuinely fun and genuinely wrong for
 * a meditation, so they go last rather than being hidden — someone may want
 * "Bells" and that is their business.
 */
const NOVELTY = new Set(
  [
    "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos",
    "Deranged", "Good News", "Hysterical", "Jester", "Junior", "Kathy",
    "Organ", "Pipe Organ", "Princess", "Ralph", "Superstar", "Trinoids",
    "Whisper", "Wobble", "Zarvox", "Bruce", "Fred", "Agnes", "Victoria",
  ].map((n) => n.toLowerCase()),
);

/**
 * Apple's modern natural-sounding voices. Matched on the leading name only,
 * because the browser may report "Ava" or "Ava (Enhanced)" or
 * "Eddy (English (United Kingdom))" for the same voice.
 */
const RECOMMENDED = new Set(
  [
    "Ava", "Allison", "Samantha", "Susan", "Tom", "Nicky", "Aaron", "Arthur",
    "Catherine", "Daniel", "Evan", "Flo", "Gordon", "Jamie", "Joelle", "Karen",
    "Kate", "Matilda", "Moira", "Nathan", "Noelle", "Oliver", "Reed", "Rishi",
    "Rocko", "Sandy", "Serena", "Shelley", "Tessa", "Tina", "Zoe", "Eddy",
    "Grandma", "Grandpa", "Isha", "Sinead",
  ].map((n) => n.toLowerCase()),
);

/** "Eddy (English (United Kingdom))" -> "eddy"; "Ava (Premium)" -> "ava" */
export function baseVoiceName(name: string): string {
  return name.replace(/\s*\(.*$/, "").trim().toLowerCase();
}

export function isNoveltyVoice(v: SpeechSynthesisVoice): boolean {
  return NOVELTY.has(baseVoiceName(v.name));
}

export function isRecommendedVoice(v: SpeechSynthesisVoice): boolean {
  return RECOMMENDED.has(baseVoiceName(v.name)) && !isNoveltyVoice(v);
}

/** "en-GB" and "en-US" are the same language for grouping purposes. */
export function sameLanguage(a: string, b: string): boolean {
  return a.slice(0, 2).toLowerCase() === b.slice(0, 2).toLowerCase();
}

const GROUP_LABELS: Record<VoiceGroupId, string> = {
  enhanced: "Enhanced",
  recommended: "Recommended",
  recent: "Recently used",
  device: "On this device",
  "other-lang": "Other languages",
  novelty: "Novelty",
};

/**
 * Order the voices into groups. A voice appears in exactly one group — the
 * first it qualifies for. `recentURIs` is most-recent-first and that order is
 * preserved. Empty groups are dropped.
 *
 * `lang` is the page/browser language; voices in other languages are gathered
 * at the end rather than interleaved.
 */
export function groupVoices(
  voices: SpeechSynthesisVoice[],
  recentURIs: readonly string[],
  lang = "en",
): VoiceGroup[] {
  const used = new Set<string>();
  const here = (v: SpeechSynthesisVoice) => sameLanguage(v.lang, lang);

  const take = (pred: (v: SpeechSynthesisVoice) => boolean) => {
    const out: SpeechSynthesisVoice[] = [];
    for (const v of voices) {
      if (used.has(v.voiceURI) || !pred(v)) continue;
      used.add(v.voiceURI);
      out.push(v);
    }
    return out;
  };

  // Novelty is claimed first so a joke voice can never be "Recommended",
  // but the group itself is rendered last.
  const novelty = take((v) => isNoveltyVoice(v) && here(v));
  const enhanced = take((v) => isEnhancedVoice(v) && here(v));

  // Recently used is claimed BEFORE Recommended: a voice the person actually
  // chose outranks one we merely think sounds good.
  const byUri = new Map(voices.map((v) => [v.voiceURI, v]));
  const recent: SpeechSynthesisVoice[] = [];
  for (const uri of recentURIs) {
    const v = byUri.get(uri);
    if (v && !used.has(uri)) {
      used.add(uri);
      recent.push(v);
    }
  }

  const recommended = take((v) => isRecommendedVoice(v) && here(v));
  const device = take(here);
  const otherLang = take(() => true);

  return (
    [
      { id: "enhanced", voices: enhanced },
      { id: "recent", voices: recent },
      { id: "recommended", voices: recommended },
      { id: "device", voices: device },
      { id: "other-lang", voices: otherLang },
      { id: "novelty", voices: novelty },
    ] as const
  )
    .filter((g) => g.voices.length > 0)
    .map((g) => ({ id: g.id, label: GROUP_LABELS[g.id], voices: g.voices }));
}

/**
 * The voiceURI to select by default: the last one used if it is still here,
 * else the best-sounding one we can identify, else the OS default.
 *
 * Restricted to `localService` voices when any exist. Chrome's "network"
 * voices (server-rendered TTS, not Apple's on-device Enhanced set — those
 * report `localService: true` even when downloaded) are the documented
 * trigger for a real Chromium bug where speech silently never starts and the
 * whole engine wedges for the rest of the page's life (crbug 41346274,
 * 41294170). voice-journal.tsx and session-turn-loop.tsx's own inline speech
 * already avoid this by filtering to `.localService`; this is the same rule
 * applied where SpeakButton (and the meditation picker's own default) choose
 * automatically. It is NOT applied to a voice the person explicitly picked
 * by name in the meditation bench — that remains their call.
 */
export function preferredVoiceURI(
  voices: SpeechSynthesisVoice[],
  recentURIs: readonly string[],
  lang = "en",
): string {
  const local = voices.filter((v) => v.localService);
  const pool = local.length > 0 ? local : voices;

  if (recentURIs.length > 0) {
    const stillHere = pool.find((v) => v.voiceURI === recentURIs[0]);
    if (stillHere) return stillHere.voiceURI;
  }
  const groups = groupVoices(pool, [], lang);
  const best = groups.find(
    (g) => g.id === "enhanced" || g.id === "recommended",
  );
  if (best) return best.voices[0].voiceURI;
  return pool.find((v) => v.default)?.voiceURI ?? pool[0]?.voiceURI ?? "";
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
