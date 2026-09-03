/**
 * Tests for the meditation script generator. Hand-written.
 *
 * The rules that matter: the phase arc, the proportional split, open-awareness
 * only for longer sits, sparse cues that stop before the end, and determinism.
 */
import { describe, expect, it } from "vitest";
import {
  buildMeditation,
  MIN_SEC,
  MAX_SEC,
  OPEN_AWARENESS_MIN_SEC,
} from "./meditation-script";

describe("buildMeditation", () => {
  it("clamps the duration into [MIN, MAX]", () => {
    expect(buildMeditation(5).totalSec).toBe(MIN_SEC);
    expect(buildMeditation(99999).totalSec).toBe(MAX_SEC);
    expect(buildMeditation(300).totalSec).toBe(300);
  });

  it("always runs arrival → … → closing, in order", () => {
    const m = buildMeditation(600);
    const order = m.phaseStarts.map((p) => p.phase);
    expect(order[0]).toBe("arrival");
    expect(order.at(-1)).toBe("closing");
    // phase starts strictly increase
    for (let i = 1; i < m.phaseStarts.length; i++) {
      expect(m.phaseStarts[i].atSec).toBeGreaterThan(m.phaseStarts[i - 1].atSec);
    }
  });

  it("omits open awareness below the threshold and includes it above", () => {
    expect(
      buildMeditation(OPEN_AWARENESS_MIN_SEC - 60).phaseStarts.some(
        (p) => p.phase === "open",
      ),
    ).toBe(false);
    expect(
      buildMeditation(OPEN_AWARENESS_MIN_SEC + 120).phaseStarts.some(
        (p) => p.phase === "open",
      ),
    ).toBe(true);
  });

  it("breath is the largest phase", () => {
    const m = buildMeditation(900);
    const starts = m.phaseStarts;
    const len = (i: number) =>
      (i + 1 < starts.length ? starts[i + 1].atSec : m.totalSec) -
      starts[i].atSec;
    const breathIdx = starts.findIndex((p) => p.phase === "breath");
    const breathLen = len(breathIdx);
    starts.forEach((_, i) => {
      if (i !== breathIdx) expect(breathLen).toBeGreaterThanOrEqual(len(i));
    });
  });

  it("the first cue opens, the last cue closes and is before the end", () => {
    const m = buildMeditation(420);
    expect(m.cues[0].phase).toBe("arrival");
    expect(m.cues[0].atSec).toBeLessThan(15);
    const last = m.cues.at(-1)!;
    expect(last.phase).toBe("closing");
    expect(last.text.toLowerCase()).toContain("open");
    expect(last.atSec).toBeLessThan(m.totalSec); // silence to the end
  });

  it("cues are sparse (well under one per 20s) and every one has text", () => {
    const m = buildMeditation(600);
    expect(m.cues.length).toBeLessThan(600 / 20);
    for (const c of m.cues) expect(c.text.trim().length).toBeGreaterThan(0);
    // sorted
    for (let i = 1; i < m.cues.length; i++) {
      expect(m.cues[i].atSec).toBeGreaterThanOrEqual(m.cues[i - 1].atSec);
    }
  });

  it("weaves exactly one 'come back to the breath' reminder into a long sit", () => {
    const m = buildMeditation(900);
    const returns = m.cues.filter((c) =>
      c.text.toLowerCase().includes("come back to the breath"),
    );
    expect(returns).toHaveLength(1);
    expect(returns[0].phase).toBe("breath");
  });

  it("is deterministic — same duration, same script", () => {
    expect(buildMeditation(480)).toEqual(buildMeditation(480));
  });

  it("carries no spiritual jargon or outcome promises in the default script", () => {
    const all = buildMeditation(1200)
      .cues.map((c) => c.text)
      .join(" ")
      .toLowerCase();
    for (const w of ["chakra", "energy", "spirit", "cleanse", "heal", "cure", "enlighten"]) {
      expect(all).not.toContain(w);
    }
  });
});
