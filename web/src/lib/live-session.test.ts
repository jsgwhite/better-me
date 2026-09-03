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
});

describe("shouldOfferWrap", () => {
  it("is false before the nudge threshold", () => {
    let s = start();
    for (let i = 1; i < NUDGE_AT_PERSON_TURNS; i++) {
      s = toolTurn(personTurn(s, `turn ${i}`, i));
    }
    expect(s.personTurnCount).toBe(NUDGE_AT_PERSON_TURNS - 1);
    expect(shouldOfferWrap(s)).toBe(false);
  });

  it("becomes true at the threshold and stops once dismissed", () => {
    let s = start();
    for (let i = 1; i <= NUDGE_AT_PERSON_TURNS; i++) {
      s = personTurn(s, `turn ${i}`, i);
      s = toolTurn(s);
    }
    expect(s.personTurnCount).toBe(NUDGE_AT_PERSON_TURNS);
    expect(shouldOfferWrap(s)).toBe(true);
    s = advance(s, { type: "DISMISS_NUDGE" });
    expect(shouldOfferWrap(s)).toBe(false);
    // and the loop keeps going — dismissing the nudge is not a wrap
    s = personTurn(s, "still talking", 9);
    expect(s.phase).toBe("reflecting");
  });

  it("is false once wrapping/closed even if the count qualifies", () => {
    let s = start();
    for (let i = 1; i <= NUDGE_AT_PERSON_TURNS; i++) s = toolTurn(personTurn(s, `t${i}`, i));
    s = advance(s, { type: "REQUEST_WRAP" });
    expect(shouldOfferWrap(s)).toBe(false);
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
