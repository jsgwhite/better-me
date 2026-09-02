/**
 * Tests for the local Whisper engine's browser half.
 *
 * Hand-written. `parseWhisperJson` is the piece most likely to break when
 * whisper.cpp updates, so it is tested against real captured JSON shapes with
 * no subprocess. `LocalWhisperTranscriber` is tested with an injected `fetch`.
 */
import { describe, expect, it, vi } from "vitest";
import {
  parseWhisperJson,
  WhisperOutputError,
  LocalWhisperTranscriber,
  type WhisperCliJson,
} from "./transcription-local";

describe("parseWhisperJson", () => {
  it("maps millisecond offsets and trims the leading space whisper adds", () => {
    const raw: WhisperCliJson = {
      transcription: [
        { offsets: { from: 0, to: 2200 }, text: " I noticed I was worried." },
        { offsets: { from: 2200, to: 5000 }, text: " Then it passed." },
      ],
    };
    expect(parseWhisperJson(raw)).toEqual([
      { startMs: 0, endMs: 2200, text: "I noticed I was worried." },
      { startMs: 2200, endMs: 5000, text: "Then it passed." },
    ]);
  });

  it("drops the blank ' .' rows whisper emits for silence", () => {
    const raw: WhisperCliJson = {
      transcription: [
        { offsets: { from: 0, to: 30000 }, text: " ." },
        { offsets: { from: 30000, to: 32000 }, text: " Real words." },
        { offsets: { from: 32000, to: 34000 }, text: "   " },
      ],
    };
    expect(parseWhisperJson(raw)).toEqual([
      { startMs: 30000, endMs: 32000, text: "Real words." },
    ]);
  });

  it("returns [] when whisper ran but heard no speech at all", () => {
    expect(parseWhisperJson({ transcription: [] })).toEqual([]);
  });

  it("throws when the transcription array is missing (an incomplete run)", () => {
    expect(() => parseWhisperJson({} as WhisperCliJson)).toThrow(
      WhisperOutputError,
    );
    expect(() => parseWhisperJson(null as unknown as WhisperCliJson)).toThrow(
      WhisperOutputError,
    );
  });

  it("throws rather than guess when a row has no offsets", () => {
    const raw = {
      transcription: [{ text: "words with no timeline" }],
    } as WhisperCliJson;
    expect(() => parseWhisperJson(raw)).toThrow(/offsets/);
  });
});

describe("LocalWhisperTranscriber", () => {
  const okResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  it("posts the audio as multipart and returns a Transcript from the reply", async () => {
    const fetchImpl = vi.fn(async () =>
      okResponse({
        segments: [{ startMs: 0, endMs: 1000, text: "hello" }],
        audioDiscarded: true,
      }),
    );
    const t = new LocalWhisperTranscriber({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const out = await t.transcribe(new Blob(["x"], { type: "audio/webm" }));

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/transcribe");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);

    expect(out.engineId).toBe("local-whisper");
    expect(out.segments).toEqual([{ startMs: 0, endMs: 1000, text: "hello" }]);
    expect(out.audioDiscarded).toBe(true);
    expect(out.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("throws with the server status when transcription fails", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("no binary here", { status: 501 }),
    );
    const t = new LocalWhisperTranscriber({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      t.transcribe(new Blob(["x"], { type: "audio/webm" })),
    ).rejects.toThrow(/501/);
  });

  it("uses the global fetch without an illegal-invocation `this` error", async () => {
    // Regression: `this.fetchImpl = opts.fetchImpl ?? fetch` then calling
    // `this.fetchImpl(...)` invokes native fetch with the wrong `this` and
    // throws, which isAvailable()'s catch turned into a silent `false` and a
    // permanently dead mic button in the browser.
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));
    try {
      const t = new LocalWhisperTranscriber(); // no injected fetch
      expect(await t.isAvailable()).toBe(true);
      expect(spy).toHaveBeenCalledWith("/api/transcribe", { method: "OPTIONS" });
    } finally {
      spy.mockRestore();
    }
  });

  it("isAvailable() is true only when the OPTIONS probe is ok", async () => {
    const up = new LocalWhisperTranscriber({
      fetchImpl: (async () => new Response(null, { status: 200 })) as typeof fetch,
    });
    const down = new LocalWhisperTranscriber({
      fetchImpl: (async () => new Response(null, { status: 501 })) as typeof fetch,
    });
    const offline = new LocalWhisperTranscriber({
      fetchImpl: (async () => {
        throw new Error("network");
      }) as typeof fetch,
    });
    expect(await up.isAvailable()).toBe(true);
    expect(await down.isAvailable()).toBe(false);
    expect(await offline.isAvailable()).toBe(false);
  });
});
