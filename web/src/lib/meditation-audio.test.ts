/**
 * Tests for the pure parts of the meditation audio synth. Hand-written.
 * The `MeditationAudio` class needs a real AudioContext and is smoke-tested in
 * the browser, not here.
 */
import { describe, expect, it } from "vitest";
import { fillNoise, bellPartials, SOUND_BEDS } from "./meditation-audio";

describe("fillNoise", () => {
  const colors = ["white", "pink", "brown"] as const;

  it("fills the whole buffer within [-1, 1] and not with a constant", () => {
    for (const c of colors) {
      const buf = new Float32Array(2048);
      fillNoise(buf, c);
      let min = Infinity;
      let max = -Infinity;
      for (const v of buf) {
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      expect(max - min, `${c} noise is flat`).toBeGreaterThan(0.1);
    }
  });

  it("brown noise is lower-frequency than white (fewer sign changes)", () => {
    const w = new Float32Array(4096);
    const b = new Float32Array(4096);
    fillNoise(w, "white");
    fillNoise(b, "brown");
    const crossings = (a: Float32Array) => {
      let n = 0;
      for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 !== a[i] < 0) n++;
      return n;
    };
    expect(crossings(b)).toBeLessThan(crossings(w) * 0.6);
  });
});

describe("bellPartials", () => {
  it("returns the fundamental plus inharmonic overtones, decreasing gain", () => {
    const ps = bellPartials(210);
    expect(ps[0].freq).toBe(210);
    expect(ps.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < ps.length; i++) {
      expect(ps[i].freq).toBeGreaterThan(ps[i - 1].freq);
      expect(ps[i].gain).toBeLessThan(ps[i - 1].gain);
      expect(ps[i].decay).toBeLessThan(ps[i - 1].decay);
      // inharmonic: not an integer multiple of the fundamental
      expect(ps[i].freq % 210).not.toBe(0);
    }
  });

  it("scales with the fundamental", () => {
    expect(bellPartials(440)[0].freq).toBe(440);
  });
});

describe("SOUND_BEDS", () => {
  it("leads with silence and every id is unique", () => {
    expect(SOUND_BEDS[0].id).toBe("none");
    expect(new Set(SOUND_BEDS.map((s) => s.id)).size).toBe(SOUND_BEDS.length);
  });
});
