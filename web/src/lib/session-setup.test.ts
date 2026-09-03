/**
 * Tests for session setup. Hand-written.
 */
import { describe, expect, it } from "vitest";
import {
  SESSION_TYPES,
  sessionType,
  DEFAULT_SETUP,
  DEFAULT_TARGET,
  makeSetup,
  describeSetup,
  setupIsBare,
  openersForType,
  targetReached,
} from "./session-setup";
import { OPENER_BANK } from "./session-openers";

describe("SESSION_TYPES", () => {
  it("default is open reflection with the reflection responder", () => {
    expect(DEFAULT_SETUP.type).toBe("open");
    expect(sessionType("open").responder).toBe("reflection");
  });

  it("'just listening' uses the eliza responder and says it is not real listening", () => {
    const t = sessionType("just_listening");
    expect(t.responder).toBe("eliza");
    expect(t.blurb.toLowerCase()).toMatch(/not real listening|scripted/);
  });

  it("every lead-opener index is inside the bank", () => {
    for (const t of SESSION_TYPES) {
      expect(t.leadOpener).toBeGreaterThanOrEqual(0);
      expect(t.leadOpener).toBeLessThan(OPENER_BANK.length);
    }
  });
});

describe("DEFAULT_TARGET", () => {
  it("is a 10-minute time guess", () => {
    expect(DEFAULT_TARGET).toEqual({ kind: "time", minutes: 10 });
  });
});

describe("makeSetup", () => {
  it("trims the goal and turns empty into null", () => {
    expect(makeSetup({ goal: "  " }).goal).toBeNull();
    expect(makeSetup({ goal: "  stop rehearsing  " }).goal).toBe("stop rehearsing");
  });
  it("fills every field from the default", () => {
    expect(makeSetup({})).toEqual(DEFAULT_SETUP);
  });
});

describe("describeSetup / setupIsBare", () => {
  it("omits parts still at their default", () => {
    // default type (open) + default target (10 min) + no goal
    expect(describeSetup(DEFAULT_SETUP)).toBe("~10 min");
  });
  it("shows type, target and quoted goal when set", () => {
    const s = makeSetup({
      type: "planning",
      goal: "one next step",
      target: { kind: "turns", count: 6 },
    });
    expect(describeSetup(s)).toBe('Planning · ~6 turns · “one next step”');
  });
  it("is bare only when type is open, no goal, and no target", () => {
    expect(setupIsBare(makeSetup({ target: { kind: "none" } }))).toBe(true);
    expect(setupIsBare(DEFAULT_SETUP)).toBe(false); // the 10-min target shows
  });
});

describe("openersForType", () => {
  it("leads with the type's opener, then fills from the bank", () => {
    const forListening = openersForType("just_listening", 3);
    expect(forListening[0]).toBe(OPENER_BANK[sessionType("just_listening").leadOpener]);
    expect(forListening).toHaveLength(3);
    expect(new Set(forListening).size).toBe(3); // no dupes
  });
});

describe("targetReached", () => {
  it("time: at or past the minute mark", () => {
    const t = { kind: "time", minutes: 10 } as const;
    expect(targetReached(t, { elapsedMs: 599_999, personTurnCount: 99 })).toBe(false);
    expect(targetReached(t, { elapsedMs: 600_000, personTurnCount: 0 })).toBe(true);
  });
  it("turns: at or past the count", () => {
    const t = { kind: "turns", count: 6 } as const;
    expect(targetReached(t, { elapsedMs: 9e9, personTurnCount: 5 })).toBe(false);
    expect(targetReached(t, { elapsedMs: 0, personTurnCount: 6 })).toBe(true);
  });
  it("none: never on its own", () => {
    expect(targetReached({ kind: "none" }, { elapsedMs: 9e9, personTurnCount: 99 })).toBe(false);
  });
});
