/**
 * Local Whisper engine — the real implementation of the `Transcriber` seam.
 *
 * How the audio flows:
 *
 *   browser (MediaRecorder)  ──POST──▶  /api/transcribe  ──spawn──▶  whisper-cli
 *        Blob, in memory              same-machine loopback         on this Mac
 *
 * Nothing leaves the device. The POST target is the app's own origin on
 * 127.0.0.1, the server writes a 0600 temp file, shells out to the local
 * `whisper-cli` binary, parses its JSON, and deletes the audio. That is why
 * `ENGINES["local-whisper"].audioLeavesDevice` stays `false`: a loopback
 * request to a local process is not the network.
 *
 * This file is the browser half. It knows only `fetch`. The subprocess lives
 * in `src/app/api/transcribe/route.ts`; the two are joined by the JSON shape
 * in `WhisperCliJson` below and nothing else.
 */

import {
  ENGINES,
  type Transcriber,
  type Transcript,
  type TranscriptSegment,
  type TranscribeOptions,
  type TranscriptionEngineId,
} from "./transcription";

/**
 * The subset of `whisper-cli --output-json` this app relies on. The binary
 * emits far more (system info, model params); we pin only what we parse so a
 * whisper.cpp version bump that adds fields cannot break us, and one that
 * removes `offsets` or `transcription` fails loudly in `parseWhisperJson`.
 */
export interface WhisperCliJson {
  transcription?: Array<{
    /** Millisecond offsets from the start of the audio. */
    offsets?: { from?: number; to?: number };
    text?: string;
  }>;
}

/** Raised when whisper-cli's JSON is missing the fields we transcribe from. */
export class WhisperOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhisperOutputError";
  }
}

/**
 * Turn one `whisper-cli` JSON document into the app's segment list.
 *
 * Pure and synchronous on purpose: this is the part most likely to drift when
 * the binary updates, so it is unit-tested in isolation with no subprocess and
 * no network. `route.ts` is a thin shell around it.
 *
 * Rules, each with a test:
 *  - `transcription` absent  → WhisperOutputError (the run produced nothing
 *    usable; a silent `[]` would look like a successful empty transcript).
 *  - `transcription: []`     → `[]` (whisper ran, the audio held no speech —
 *    a real, non-error outcome).
 *  - a row missing `offsets` → WhisperOutputError (we cannot place it on a
 *    timeline; guessing a timestamp is worse than failing).
 *  - contentless `text` rows → dropped. Whisper emits " .", " ...", "" and
 *    the like for silence between utterances. A row with no letter or digit
 *    is not speech and does not belong in a journal.
 */
export function parseWhisperJson(raw: WhisperCliJson): TranscriptSegment[] {
  if (!raw || !Array.isArray(raw.transcription)) {
    throw new WhisperOutputError(
      "whisper-cli produced no `transcription` array — the run did not complete or was interrupted.",
    );
  }

  const segments: TranscriptSegment[] = [];
  for (const row of raw.transcription) {
    const from = row.offsets?.from;
    const to = row.offsets?.to;
    if (typeof from !== "number" || typeof to !== "number") {
      throw new WhisperOutputError(
        "a transcription row is missing millisecond `offsets`; cannot place it on the timeline.",
      );
    }
    const text = (row.text ?? "").trim();
    if (!/[\p{L}\p{N}]/u.test(text)) continue; // punctuation / silence marker
    segments.push({ startMs: from, endMs: to, text });
  }
  return segments;
}

/** Response body of `POST /api/transcribe` on success. */
export interface TranscribeApiResponse {
  segments: TranscriptSegment[];
  /** True once the server has deleted the uploaded audio. */
  audioDiscarded: boolean;
}

export interface LocalWhisperOptions {
  /** Overridable for tests; defaults to the app's own transcribe route. */
  endpoint?: string;
  /** Injected in tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/**
 * `Transcriber` backed by the local whisper-cli via the app's own API route.
 *
 * `isAvailable()` probes the route with `OPTIONS` so the UI can offer the
 * engine only when the server half is actually wired and the binary is
 * installed — on a machine without whisper.cpp the route answers 501 and the
 * UI falls back to the sample-data flow instead of showing a dead button.
 */
export class LocalWhisperTranscriber implements Transcriber {
  readonly id: TranscriptionEngineId = "local-whisper";
  private readonly endpoint: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: LocalWhisperOptions = {}) {
    this.endpoint = opts.endpoint ?? "/api/transcribe";
    // Native `fetch` throws "Illegal invocation" if called with any `this`
    // other than the global object. Storing it as `this.fetchImpl` and calling
    // `this.fetchImpl(...)` does exactly that, so wrap the default. An injected
    // fetch (tests) is used as given.
    this.fetchImpl =
      opts.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(this.endpoint, { method: "OPTIONS" });
      return res.ok;
    } catch {
      return false;
    }
  }

  async transcribe(audio: Blob, opts: TranscribeOptions = {}): Promise<Transcript> {
    const form = new FormData();
    form.append("audio", audio, "recording.webm");

    const res = await this.fetchImpl(this.endpoint, {
      method: "POST",
      body: form,
      signal: opts.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Local transcription error (${res.status}). ${detail}`.trim(),
      );
    }

    const body = (await res.json()) as TranscribeApiResponse;
    opts.onProgress?.(100);

    return {
      id: `transcript-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      sessionId: "",
      engineId: this.id,
      segments: body.segments,
      createdAt: new Date().toISOString(),
      audioDiscarded: body.audioDiscarded,
    };
  }
}

/** Human-readable label for the engine, from the single source of truth. */
export const LOCAL_WHISPER_LABEL = ENGINES["local-whisper"].displayName;
