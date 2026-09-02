/**
 * Tests for the transcription privacy contract.
 *
 * Hand-written on purpose: the implementation came from a model, so the tests
 * must not. These assert the FACTS, not the shape — a schema that compiles
 * while claiming Web Speech is on-device would be worse than no schema.
 */
import { describe, expect, it } from "vitest";
import {
  ENGINES,
  NullTranscriber,
  formatTimestamp,
  requiresConsent,
  transcriptText,
  type Transcript,
  type TranscriptionEngineId,
} from "./transcription";

describe("the privacy contract", () => {
  it("marks only local-whisper as keeping audio on the device", () => {
    const local = Object.values(ENGINES).filter((e) => !e.audioLeavesDevice);
    expect(local.map((e) => e.id).sort()).toEqual(["local-whisper", "none"]);
  });

  /**
   * The single most important assertion in this file.
   *
   * "Browser Web Speech API" sounds local. On Chrome and Edge the audio is
   * streamed to vendor servers. Anyone reading the name and assuming otherwise
   * ships a privacy breach, so the data must contradict the name.
   */
  it("flags browser-webspeech as leaving the device, despite its name", () => {
    expect(ENGINES["browser-webspeech"].audioLeavesDevice).toBe(true);
    expect(ENGINES["browser-webspeech"].requiresExplicitConsent).toBe(true);
  });

  it("requires explicit consent from every engine that transmits audio", () => {
    for (const e of Object.values(ENGINES)) {
      if (e.audioLeavesDevice) {
        expect(e.requiresExplicitConsent, `${e.id} transmits without consent`).toBe(true);
      }
    }
  });

  it("derives requiresConsent from ENGINES rather than a second list", () => {
    for (const id of Object.keys(ENGINES) as TranscriptionEngineId[]) {
      expect(requiresConsent(id)).toBe(ENGINES[id].requiresExplicitConsent);
    }
  });

  it("keeps every engine self-consistent on its own id", () => {
    for (const [key, e] of Object.entries(ENGINES)) {
      expect(e.id).toBe(key);
      expect(e.displayName.length).toBeGreaterThan(0);
      expect(e.notes.length).toBeGreaterThan(20);
    }
  });
});

describe("NullTranscriber", () => {
  it("reports itself unavailable", async () => {
    expect(await new NullTranscriber().isAvailable()).toBe(false);
  });

  /**
   * The default engine must FAIL LOUDLY. An app that silently returns an empty
   * transcript looks like it worked and quietly loses the session.
   */
  it("throws rather than returning an empty transcript", async () => {
    const t = new NullTranscriber();
    await expect(
      t.transcribe(new Blob(["x"]), {}),
    ).rejects.toThrow();
  });
});

describe("transcriptText", () => {
  const t = (segments: Transcript["segments"]): Transcript => ({
    id: "t1",
    sessionId: "s1",
    engineId: "local-whisper",
    segments,
    createdAt: "2026-09-01T00:00:00Z",
    audioDiscarded: true,
  });

  it("joins segments in order", () => {
    expect(
      transcriptText(
        t([
          { startMs: 0, endMs: 1000, text: "hello" },
          { startMs: 1000, endMs: 2000, text: "world" },
        ]),
      ),
    ).toBe("hello world");
  });

  it("returns empty string for no segments rather than throwing", () => {
    expect(transcriptText(t([]))).toBe("");
  });
});

describe("formatTimestamp", () => {
  it.each([
    [0, "0:00"],
    [5_000, "0:05"],
    [65_000, "1:05"],
    [3_675_000, "61:15"],
  ])("formats %ims as %s", (ms, expected) => {
    expect(formatTimestamp(ms)).toBe(expected);
  });

  it("always zero-pads the seconds", () => {
    for (let s = 0; s < 60; s++) {
      expect(formatTimestamp(s * 1000)).toMatch(/^\d+:\d{2}$/);
    }
  });
});
