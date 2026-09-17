/**
 * Tests for the live-session reducer. Hand-written.
 *
 * The rules that matter: turns only advance in the right phase, the wrap-up
 * offer fires once after N person-turns and not before, and a reload closes
 * the session as incomplete rather than losing it silently.
 */
import { describe, expect, it } from "vitest";
import {
  advance,
  newLiveSession,
  shouldOfferWrap,
  isPersonsTurn,
  personTranscript,
  NUDGE_AT_PERSON_TURNS,
  type LiveSession,
} from "./live-session";
import { DEFAULT_SETUP } from "./session-setup";

const start = () => advance(newLiveSession("s1", "2026-09-03T00:00:00.000Z"), { type: "OPEN" });

function personTurn(s: LiveSession, text: string, n = 0): LiveSession {
  return advance(s, { type: "PERSON_TURN", text, now: `2026-09-03T00:0${n}:00.000Z`, id: `p${n}` });
}
function toolTurn(s: LiveSession, text = "reflection", kind = "grounding"): LiveSession {
  return advance(s, { type: "TOOL_TURN", text, moveKind: kind, id: `t-${s.turns.length}` });
}

describe("advance", () => {
  it("opens from opening to listening, once", () => {
    const s0 = newLiveSession("s1");
    expect(s0.phase).toBe("opening");
    const s1 = advance(s0, { type: "OPEN" });
    expect(s1.phase).toBe("listening");
    expect(s1.turns).toHaveLength(0);
    expect(advance(s1, { type: "OPEN" })).toBe(s1); // no-op, same ref
  });

  it("a chosen opener seeds the tool's first turn but it's still the person's move", () => {
    const s = advance(newLiveSession("s1"), {
      type: "OPEN",
      opener: "Where would you like to start?",
      id: "op",
    });
    expect(s.phase).toBe("listening");
    expect(s.turns).toEqual([
      expect.objectContaining({
        speaker: "tool",
        moveKind: "opener",
        text: "Where would you like to start?",
      }),
    ]);
    expect(s.personTurnCount).toBe(0);
  });

  it("an empty opener is treated as a free start", () => {
    const s = advance(newLiveSession("s1"), { type: "OPEN", opener: "   " });
    expect(s.phase).toBe("listening");
    expect(s.turns).toHaveLength(0);
  });

  it("alternates person → tool and counts only person turns", () => {
    let s = start();
    s = personTurn(s, "I had a hard night", 1);
    expect(s.phase).toBe("reflecting");
    expect(s.personTurnCount).toBe(1);
    s = toolTurn(s, "It sounds heavy.");
    expect(s.phase).toBe("listening");
    expect(s.personTurnCount).toBe(1);
    expect(s.turns.map((t) => t.speaker)).toEqual(["person", "tool"]);
  });

  it("ignores a person turn while the tool still has the floor", () => {
    let s = personTurn(start(), "first", 1); // now "reflecting"
    const same = personTurn(s, "second"); // rejected
    expect(same).toBe(s);
    expect(same.personTurnCount).toBe(1);
  });

  it("ignores an empty or whitespace person turn", () => {
    const s = start();
    expect(personTurn(s, "   ")).toBe(s);
  });

  it("REQUEST_WRAP works from listening or reflecting, not from closed", () => {
    let s = personTurn(start(), "x", 1); // reflecting
    s = advance(s, { type: "REQUEST_WRAP" });
    expect(s.phase).toBe("wrapping");
    s = advance(s, { type: "CLOSE" });
    expect(s.phase).toBe("closed");
    expect(advance(s, { type: "REQUEST_WRAP" })).toBe(s);
  });

  it("CLOSE only from wrapping", () => {
    const s = start();
    expect(advance(s, { type: "CLOSE" })).toBe(s);
  });

  it("MARK_INCOMPLETE closes and flags, from any open phase", () => {
    let s = personTurn(start(), "x", 1);
    s = advance(s, { type: "MARK_INCOMPLETE" });
    expect(s.phase).toBe("closed");
    expect(s.incomplete).toBe(true);
    // once closed, no further change
    expect(advance(s, { type: "MARK_INCOMPLETE" })).toBe(s);
  });

  it("OPEN carries the setup; UPDATE_SETUP edits it without re-arming the offer", () => {
    let s = advance(newLiveSession("s1"), {
      type: "OPEN",
      setup: { type: "venting", goal: "  say it out loud  ", target: { kind: "turns", count: 3 } },
    });
    expect(s.setup.type).toBe("venting");
    expect(s.setup.goal).toBe("say it out loud"); // trimmed
    expect(s.setup.target).toEqual({ kind: "turns", count: 3 });

    s = advance(s, { type: "DISMISS_NUDGE" });
    s = advance(s, { type: "UPDATE_SETUP", patch: { target: { kind: "none" } } });
    expect(s.setup.target).toEqual({ kind: "none" });
    expect(s.nudgeDismissed).toBe(true); // still dismissed — not re-armed
  });

  it("UPDATE_SETUP keeps the goal verbatim — no trim-on-keystroke (space bug)", () => {
    let s = advance(newLiveSession("s2"), { type: "OPEN" });
    // simulate the strip's goal field: each keystroke sends the whole value
    s = advance(s, { type: "UPDATE_SETUP", patch: { goal: "leave work" } });
    s = advance(s, { type: "UPDATE_SETUP", patch: { goal: "leave work " } });
    expect(s.setup.goal).toBe("leave work "); // trailing space survives
    s = advance(s, { type: "UPDATE_SETUP", patch: { goal: "leave work on time" } });
    expect(s.setup.goal).toBe("leave work on time");
  });

  it("ADD_CLOSING_NOTE stores the trimmed answer, empty → null", () => {
    let s = advance(start(), { type: "REQUEST_WRAP" });
    s = advance(s, { type: "ADD_CLOSING_NOTE", text: "  a bit better  " });
    expect(s.closingNote).toBe("a bit better");
    s = advance(s, { type: "ADD_CLOSING_NOTE", text: "   " });
    expect(s.closingNote).toBeNull();
  });

  it("UPDATE_SETUP is a no-op once closed", () => {
    let s = advance(advance(start(), { type: "REQUEST_WRAP" }), { type: "CLOSE" });
    expect(advance(s, { type: "UPDATE_SETUP", patch: { type: "planning" } })).toBe(s);
  });
});

describe("shouldOfferWrap", () => {
  /** open with an explicit target */
  const startWith = (target: LiveSession["setup"]["target"]) =>
    advance(newLiveSession("s1", "2026-09-03T00:00:00.000Z"), {
      type: "OPEN",
      setup: { target },
    });

  it("time target: fires only once the elapsed time is reached", () => {
    const s = startWith({ kind: "time", minutes: 10 });
    expect(shouldOfferWrap(s, 9 * 60_000)).toBe(false);
    expect(shouldOfferWrap(s, 10 * 60_000)).toBe(true);
  });

  it("turn target: fires at the turn count, not before", () => {
    let s = startWith({ kind: "turns", count: 3 });
    s = toolTurn(personTurn(s, "one", 1));
    s = toolTurn(personTurn(s, "two", 2));
    expect(shouldOfferWrap(s, 0)).toBe(false);
    s = personTurn(s, "three", 3);
    expect(shouldOfferWrap(s, 0)).toBe(true);
  });

  it("no target: falls back to the 6-person-turn floor", () => {
    let s = startWith({ kind: "none" });
    for (let i = 1; i < NUDGE_AT_PERSON_TURNS; i++) s = toolTurn(personTurn(s, `t${i}`, i));
    expect(shouldOfferWrap(s, 999 * 60_000)).toBe(false); // time is irrelevant
    s = personTurn(s, "sixth", 6);
    expect(shouldOfferWrap(s, 0)).toBe(true);
  });

  it("stops once dismissed, and dismissing is not a wrap", () => {
    let s = startWith({ kind: "turns", count: 1 });
    s = personTurn(s, "one", 1);
    expect(shouldOfferWrap(s, 0)).toBe(true);
    s = advance(s, { type: "DISMISS_NUDGE" });
    expect(shouldOfferWrap(s, 999_000)).toBe(false);
    s = toolTurn(s);
    s = personTurn(s, "still going", 2);
    expect(s.phase).toBe("reflecting");
  });

  it("is false once wrapping/closed even if the target is met", () => {
    let s = startWith({ kind: "turns", count: 1 });
    s = personTurn(s, "one", 1);
    s = advance(s, { type: "REQUEST_WRAP" });
    expect(shouldOfferWrap(s, 0)).toBe(false);
  });
});

describe("helpers", () => {
  it("isPersonsTurn is true only while listening", () => {
    expect(isPersonsTurn(start())).toBe(true);
    expect(isPersonsTurn(personTurn(start(), "x", 1))).toBe(false);
  });

  it("personTranscript joins only the person's turns", () => {
    let s = personTurn(start(), "one", 1);
    s = toolTurn(s, "a reflection");
    s = personTurn(s, "two", 2);
    expect(personTranscript(s)).toBe("one\n\ntwo");
  });
});

/*
 * M5 — a change of approach mid-session is part of the record.
 */
describe("lens change", () => {
  /** a session under way, with one person turn taken */
  function underWay(lean: "cognitive" | "behavioural" | null = null) {
    let s = advance(newLiveSession("s1"), {
      type: "OPEN",
      setup: { ...DEFAULT_SETUP, lean },
      now: "2026-01-01T10:00:00.000Z",
    });
    s = advance(s, {
      type: "PERSON_TURN",
      text: "something happened",
      now: "2026-01-01T10:01:00.000Z",
      id: "p1",
    });
    return s;
  }

  it("appends a turn naming the new approach", () => {
    const before = underWay(null);
    const after = advance(before, {
      type: "UPDATE_SETUP",
      patch: { lean: "behavioural" },
      now: "2026-01-01T10:02:00.000Z",
      id: "x1",
    });
    expect(after.turns.length).toBe(before.turns.length + 1);
    const last = after.turns.at(-1)!;
    expect(last.moveKind).toBe("lens_change");
    expect(last.text).toContain("behavioural");
    expect(last.at).toBe("2026-01-01T10:02:00.000Z");
    expect(after.setup.lean).toBe("behavioural");
  });

  it("the note about a lens is not itself a move through one", () => {
    const after = advance(underWay(null), {
      type: "UPDATE_SETUP",
      patch: { lean: "cognitive" },
      id: "x1",
    });
    expect(after.turns.at(-1)!.moveModality).toBeNull();
  });

  it("records clearing a preference too — that is also a change of course", () => {
    const after = advance(underWay("cognitive"), {
      type: "UPDATE_SETUP",
      patch: { lean: null },
      id: "x1",
    });
    expect(after.turns.at(-1)!.moveKind).toBe("lens_change");
    expect(after.turns.at(-1)!.text).toContain("cleared");
  });

  it("does not record a turn when the lean did not actually move", () => {
    const before = underWay("cognitive");
    const after = advance(before, {
      type: "UPDATE_SETUP",
      patch: { lean: "cognitive" },
      id: "x1",
    });
    expect(after.turns.length).toBe(before.turns.length);
  });

  it("does not record a turn when some OTHER setting is edited", () => {
    const before = underWay("cognitive");
    const after = advance(before, {
      type: "UPDATE_SETUP",
      patch: { goal: "sleep better" },
      id: "x1",
    });
    expect(after.turns.length).toBe(before.turns.length);
    expect(after.setup.goal).toBe("sleep better");
  });

  it("does not record one before the session is under way", () => {
    // the opening screen sets the lean through OPEN, not UPDATE_SETUP
    const fresh = newLiveSession("s1");
    expect(fresh.phase).toBe("opening");
    const after = advance(fresh, {
      type: "UPDATE_SETUP",
      patch: { lean: "behavioural" },
      id: "x1",
    });
    expect(after.turns.length).toBe(0);
    expect(after.setup.lean).toBe("behavioural");
  });
});
