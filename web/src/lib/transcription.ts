/**
 * Transcription seam.
 *
 * Audio of someone reflecting on their mental health is the most sensitive
 * data this app will ever hold — more sensitive than any journal text,
 * because voice betrays affect that words on a page do not. The architectural
 * decision is therefore absolute: by default, recorded audio NEVER leaves the
 * user's machine. No upload, no vendor API, no "anonymized" processing.
 *
 * This file is the seam. Engines are described by data (`ENGINES`) and
 * consumed through one interface (`Transcriber`), so a local engine can be
 * swapped for another later without touching callers. Callers must consult
 * `ENGINES` (via `requiresConsent`) instead of hardcoding privacy facts,
 * so the privacy story has a single source of truth.
 *
 * Types and pure functions only — no React, no engine integration here.
 */

/**
 * Every engine this app knows about. 'none' exists so "no transcription" is
 * an explicit, first-class configuration rather than a null/undefined smell.
 */
export type TranscriptionEngineId =
  | "local-whisper"
  | "browser-webspeech"
  | "cloud-optin"
  | "none";

/**
 * Static description of an engine. This is the privacy contract, in data.
 * UI warnings, consent gates, and settings copy should all derive from these
 * fields rather than restating them — if the facts live in two places, one
 * of them will eventually lie.
 */
export interface EngineCapability {
  id: TranscriptionEngineId;
  displayName: string;
  /**
   * Whether audio is sent off the user's device at any point during
   * transcription. The single most important field in this file: it is what
   * the UI must surface before a user records a single word.
   */
  audioLeavesDevice: boolean;
  /** Engines that ship audio elsewhere must never run without a yes. */
  requiresExplicitConsent: boolean;
  /**
   * Rough speed vs. real time. 10 means a 10-minute recording transcribes in
   * about 1 minute. Informational only — for UX copy ("this will take ~20s"),
   * not for scheduling.
   */
  approxRealtimeFactor: number;
  notes: string;
}

/**
 * The known engines. Facts stated here should be conservative: if unsure how
 * an engine behaves, err on the side of "audio leaves the device".
 */
export const ENGINES: Record<TranscriptionEngineId, EngineCapability> = {
  "local-whisper": {
    id: "local-whisper",
    displayName: "Whisper, on-device (large-v3-turbo)",
    audioLeavesDevice: false,
    requiresExplicitConsent: false,
    approxRealtimeFactor: 10,
    notes:
      "Runs entirely on the user's machine (e.g. whisper.cpp / WebGPU-WASM). " +
      "Roughly 8-15x realtime on Apple Silicon; slower elsewhere. " +
      "One-time model download (~800MB). The default choice: privacy and " +
      "accuracy, at the cost of setup and battery.",
  },
  "browser-webspeech": {
    id: "browser-webspeech",
    displayName: "Browser Web Speech API",
    // The trap of this option: the name says "browser", so users assume
    // local. On Chrome and Edge, recognition audio is streamed to vendor
    // servers. Only Safari's implementation stays on-device. Treat the API
    // as cloud until proven otherwise per-browser.
    audioLeavesDevice: true,
    requiresExplicitConsent: true,
    approxRealtimeFactor: 1,
    notes:
      "Built into the browser, free, zero setup — but on Chrome/Edge audio " +
      "goes to vendor servers, and accuracy, punctuation, and segment " +
      "timing are poor. Streaming recognition, so roughly realtime.",
  },
  "cloud-optin": {
    id: "cloud-optin",
    displayName: "Cloud transcription (opt-in)",
    audioLeavesDevice: true,
    requiresExplicitConsent: true,
    approxRealtimeFactor: 5,
    notes:
      "Uploads audio to a paid transcription API (e.g. hosted Whisper). " +
      "Best accuracy and no local setup, but the most sensitive data in the " +
      "app leaves the machine. Must always be an explicit, revocable choice " +
      "— never a default, never a dark pattern.",
  },
  none: {
    id: "none",
    displayName: "No transcription",
    // Nothing is transcribed, so nothing can leave the device. Not a lie,
    // just a very boring truth.
    audioLeavesDevice: false,
    requiresExplicitConsent: false,
    approxRealtimeFactor: 0,
    notes:
      "Null engine. Audio can still be recorded and kept locally, but no " +
      "transcript is produced. The UI must say this plainly.",
  },
};

export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  text: string;
  /** 0..1 when the engine reports one. Absent means "engine didn't say". */
  confidence?: number;
}

export interface Transcript {
  id: string;
  /** The reflection session this transcript belongs to. */
  sessionId: string;
  engineId: TranscriptionEngineId;
  segments: TranscriptSegment[];
  /** ISO 8601, matching the rest of the app's serialized timestamps. */
  createdAt: string;
  /**
   * True once the raw audio file has been deleted after transcription.
   * Carried on the record so the app can PROVE the discard promise ("audio
   * deleted after processing") instead of merely asserting it in a policy
   * string nobody reads.
   */
  audioDiscarded: boolean;
}

export interface TranscribeOptions {
  /** 0-100, best-effort progress for long local runs. */
  onProgress?: (pct: number) => void;
  /** Cooperative cancellation. Engines should check it between chunks. */
  signal?: AbortSignal;
}

/**
 * The seam itself. Implementations (local Whisper, a cloud client, the null
 * engine) all look like this to callers; callers never import an engine
 * directly, only an instance chosen at wiring time.
 */
export interface Transcriber {
  readonly id: TranscriptionEngineId;
  isAvailable(): Promise<boolean>;
  transcribe(audio: Blob, opts: TranscribeOptions): Promise<Transcript>;
}

/**
 * The engine you get when none is configured. isAvailable() is always false
 * and transcribe() always throws, loudly.
 *
 * The point: this app must never silently pretend to transcribe. A user
 * pouring their heart out deserves a "no transcript available" message, not
 * an empty transcript pretending to be one — a fake success here is a
 * privacy and trust bug, not just a UX one.
 */
export class NullTranscriber implements Transcriber {
  readonly id: TranscriptionEngineId = "none";

  async isAvailable(): Promise<boolean> {
    return false;
  }

  /**
   * Parameters are declared even though they are unused.
   *
   * TypeScript permits an implementation with fewer parameters than its
   * interface, so `transcribe()` type-checked fine — but it made the null
   * engine structurally different from every real one, and a caller passing
   * an AbortSignal would have had it silently dropped. Matching the full
   * signature keeps the seam honest: swapping engines must never change what
   * a caller can pass.
   */
  async transcribe(_audio: Blob, _opts: TranscribeOptions): Promise<Transcript> {
    throw new Error(
      "No transcription engine is configured. The recording is safe on this " +
        "device, but it cannot be transcribed. Configure an engine (or pick " +
        "one in settings) before calling transcribe().",
    );
  }
}

/**
 * Concatenate a transcript's segments into one string, joined with spaces.
 * Order is the caller's concern: segments are used as stored.
 */
export function transcriptText(t: Transcript): string {
  return t.segments
    .map((s) => s.text.trim())
    .filter((text) => text.length > 0)
    .join(" ");
}

/**
 * Whether an engine needs explicit user consent before use. Derived from
 * ENGINES so the consent gate and the engine facts can never disagree —
 * a hardcoded copy of this logic is how "requires consent" engines end up
 * running without it.
 */
export function requiresConsent(id: TranscriptionEngineId): boolean {
  return ENGINES[id].requiresExplicitConsent;
}

/**
 * Format milliseconds as 'M:SS' (e.g. 65000 -> "1:05"). Minutes are not
 * zero-padded and may exceed 59; reflections are short enough that a
 * dedicated hours field would be noise.
 */
export function formatTimestamp(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
