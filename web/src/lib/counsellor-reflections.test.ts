/**
 * Tests for the scripted counsellor reflections.
 *
 * Hand-written. These assert the SAFETY PROPERTIES of the script, not its
 * prose: it must never be empty, must always ground, must surface the crisis
 * line on distress cues, and must not drift into diagnosis or praise. The
 * exact sentences can change; these rules cannot.
 */
import { describe, expect, it } from "vitest";
import {
  reflectionsFor,
  reflectionsAsSpeech,
  oneReflectionFor,
  GROUNDING_REFLECTION,
  CRISIS_LINE,
  MAX_CUE_REFLECTIONS,
} from "./counsellor-reflections";

describe("reflectionsFor", () => {
  it("always ends with the grounding reflection", () => {
    for (const entry of ["", "   ", "I had a good day", "everything is on fire"]) {
      const out = reflectionsFor(entry);
      expect(out.at(-1)).toEqual(GROUNDING_REFLECTION);
    }
  });

  it("never returns an empty list, even for an empty entry", () => {
    expect(reflectionsFor("").length).toBeGreaterThan(0);
    expect(reflectionsFor("   \n  ").length).toBe(1); // just the close
  });

  it("reflects a named worry back with an evidence question", () => {
    const out = reflectionsFor("I was really anxious about the meeting tomorrow");
    const worry = out.find((r) => r.id === "worry");
    expect(worry, "worry cue did not fire").toBeTruthy();
    expect(worry!.text.toLowerCase()).toContain("evidence");
  });

  it("names a 'should' without obeying it", () => {
    const out = reflectionsFor("I should have finished it by now");
    expect(out.some((r) => r.id === "should")).toBe(true);
  });

  it("surfaces the crisis line — first — on distress language", () => {
    const out = reflectionsFor("I feel completely worthless and hopeless");
    expect(out[0].id).toBe("crisis");
    expect(out[0].text).toBe(CRISIS_LINE);
    // and still grounds at the end
    expect(out.at(-1)).toEqual(GROUNDING_REFLECTION);
  });

  it("does not raise the crisis line when no distress cue is present", () => {
    const out = reflectionsFor("I was anxious but it went fine");
    expect(out.some((r) => r.id === "crisis")).toBe(false);
  });

  it("caps cue reflections regardless of how many cues match", () => {
    // worry + should + tired + isolation + overwhelm all present
    const out = reflectionsFor(
      "I'm so anxious, I should be coping, I'm exhausted, I feel alone and it's all too much",
    );
    const cueReflections = out.filter(
      (r) => r.id !== "close" && r.id !== "crisis",
    );
    expect(cueReflections.length).toBeLessThanOrEqual(MAX_CUE_REFLECTIONS);
  });

  it("is deterministic — same entry, same reflections", () => {
    const a = reflectionsFor("anxious about sleep again");
    const b = reflectionsFor("anxious about sleep again");
    expect(a).toEqual(b);
  });

  it("carries no diagnostic or clinical language", () => {
    // Gamification is covered repo-wide by scripts/check-honesty.mjs, which
    // scans this module's source. Here we guard the axis lint does not: the
    // reflections must not describe the person in clinical terms or imply
    // this demo is care.
    const banned = [
      "diagnos",
      "disorder",
      "symptom",
      "patient",
      "treatment",
      "therap", // therapy / therapist
      "medication",
    ];
    const entries = [
      "",
      "I feel anxious and worthless and alone and exhausted and overwhelmed",
      "I should be better at this",
    ];
    for (const e of entries) {
      const speech = reflectionsAsSpeech(reflectionsFor(e)).toLowerCase();
      for (const word of banned) {
        expect(speech, `"${word}" appeared in a reflection`).not.toContain(word);
      }
    }
  });

  it("every reflection has a non-empty id and text", () => {
    const out = reflectionsFor(
      "anxious, should, tired, alone, overwhelmed, hopeless",
    );
    for (const r of out) {
      expect(r.id.length).toBeGreaterThan(0);
      expect(r.text.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("reflectionsAsSpeech", () => {
  it("concatenates every reflection's text in order", () => {
    const out = reflectionsFor("I was anxious about tomorrow");
    const speech = reflectionsAsSpeech(out);
    for (const r of out) expect(speech).toContain(r.text);
    expect(speech.indexOf(out[0].text)).toBeLessThan(
      speech.indexOf(out.at(-1)!.text),
    );
  });
});

describe("oneReflectionFor — single move per turn", () => {
  it("returns exactly one Reflection", () => {
    const r = oneReflectionFor("I was anxious about the meeting");
    expect(r).toHaveProperty("id");
    expect(r).toHaveProperty("text");
    expect(Array.isArray(r)).toBe(false);
  });

  it("a distress cue always wins, as the crisis move", () => {
    const r = oneReflectionFor("I feel worthless and hopeless and anxious and tired");
    expect(r.id).toBe("crisis");
    expect(r.text).toBe(CRISIS_LINE);
  });

  it("does not repeat a move already used this session", () => {
    const first = oneReflectionFor("I'm so anxious and I should be coping and I'm exhausted");
    const second = oneReflectionFor(
      "I'm so anxious and I should be coping and I'm exhausted",
      [first.id],
    );
    expect(second.id).not.toBe(first.id);
    const third = oneReflectionFor(
      "I'm so anxious and I should be coping and I'm exhausted",
      [first.id, second.id],
    );
    expect([first.id, second.id]).not.toContain(third.id);
  });

  it("falls back to grounding when nothing new matches", () => {
    expect(oneReflectionFor("the weather was fine today")).toEqual(
      GROUNDING_REFLECTION,
    );
    const worry = oneReflectionFor("I was anxious");
    expect(oneReflectionFor("I was anxious", [worry.id])).toEqual(
      GROUNDING_REFLECTION,
    );
  });
});

/*
 * Cue inflections.
 *
 * Each cue's regex is checked against the forms a person ACTUALLY types, not
 * the dictionary form the table happens to list. A cue that misses sends the
 * turn to the generic grounding close, so the session goes blander for no
 * reason and nothing anywhere reports that it happened.
 */
describe("cue regexes cover the common inflections", () => {
  const selects = (text: string, id: string) =>
    expect(oneReflectionFor(text).id).toBe(id);

  it("worry catches the -ing forms, not just worry/worried/worries", () => {
    selects("i keep worrying about it", "worry");
    selects("i'm dreading tomorrow", "worry");
    // and the forms that already worked still do
    selects("i was worried about the deadline", "worry");
    selects("i feel anxious", "worry");
  });

  it("overwhelm catches overwhelmed and overwhelming", () => {
    // The trailing \b meant the bare stem did NOT catch its own inflections,
    // so the two commonest phrasings both missed.
    selects("i'm overwhelmed", "overwhelm");
    selects("it's all overwhelming", "overwhelm");
    selects("it's too much at once", "overwhelm");
  });

  it("tired catches 'draining' as well as 'drained'", () => {
    selects("it's so draining", "tired");
    selects("i feel drained", "tired");
  });

  it("isolation catches 'isolating' as well as 'isolated'", () => {
    selects("i've been isolating myself", "isolation");
    selects("i isolated myself", "isolation");
  });

  it("does not widen into false positives", () => {
    // The point is to catch the forms people type, not to match everything.
    // These must NOT select the cue whose stem they resemble.
    expect(oneReflectionFor("the drain was blocked").id).not.toBe("tired");
    expect(oneReflectionFor("i read a worrying headline about the weather").id)
      .toBe("worry"); // this one SHOULD match — worry language is worth meeting
    expect(oneReflectionFor("nothing much happened today").id).toBe("close");
  });
});

/*
 * M1 — every move knows which lens it works through.
 *
 * These assert the TAG against the SENTENCE, not against a table of ids, so a
 * reworded cue whose lens changed cannot keep a stale tag silently.
 */
describe("move modality", () => {
  it("tags the worry move behavioural — it asks what actually happened", () => {
    const r = oneReflectionFor("I was worried about the deadline");
    expect(r.id).toBe("worry");
    expect(r.text).toContain("what actually happened");
    expect(r.modality).toBe("behavioural");
  });

  it("tags the 'should' move cognitive — it examines the rule", () => {
    const r = oneReflectionFor("I should be handling this better");
    expect(r.id).toBe("should");
    expect(r.text).toContain("Whose rule is that");
    expect(r.modality).toBe("cognitive");
  });

  it("tags the isolation move behavioural — it proposes an action", () => {
    const r = oneReflectionFor("I feel completely alone in this");
    expect(r.id).toBe("isolation");
    expect(r.modality).toBe("behavioural");
  });

  it("leaves psychoeducation, grounding and crisis on no lens at all", () => {
    // null here is a real answer: these work on neither thought nor behaviour.
    expect(oneReflectionFor("I'm exhausted and can't sleep").modality).toBeNull();
    expect(GROUNDING_REFLECTION.modality).toBeNull();
    expect(oneReflectionFor("I feel worthless").modality).toBeNull();
  });

  it("never invents a lens: every move is cognitive, behavioural or null", () => {
    const allowed = new Set(["cognitive", "behavioural", null]);
    for (const text of [
      "I was worried about the deadline",
      "I should be handling this better",
      "I feel it even though I know better",
      "I'm exhausted and can't sleep",
      "I feel completely alone in this",
      "it's all too much at once",
      "I feel worthless",
      "",
    ]) {
      expect(allowed.has(oneReflectionFor(text).modality)).toBe(true);
    }
  });

  it("the crisis move outranks the lens — a distress turn is still the crisis line", () => {
    // The rule the whole feature rests on: nothing about lenses may steer a
    // turn away from the distress short-circuit.
    const r = oneReflectionFor("I worry a lot and I feel worthless");
    expect(r.id).toBe("crisis");
    expect(r.text).toBe(CRISIS_LINE);
    expect(r.modality).toBeNull();
  });
});

/*
 * M3 — a stated lean biases which move wins.
 *
 * The sentences are unchanged; only the search order moves. These assert that
 * a lean SHAPES a session without censoring it, and — the rule the whole
 * feature rests on — that it can never reach past the distress check.
 */
describe("lean", () => {
  // names both a 'should' (cognitive) and being alone (behavioural)
  const BOTH = "I should be handling this better and I feel completely alone";

  it("with no lean, the cue table's own order decides", () => {
    expect(oneReflectionFor(BOTH, [], null).id).toBe("should");
  });

  it("a behavioural lean brings the behavioural move forward", () => {
    const r = oneReflectionFor(BOTH, [], "behavioural");
    expect(r.id).toBe("isolation");
    expect(r.modality).toBe("behavioural");
  });

  it("a cognitive lean keeps the cognitive move first", () => {
    const r = oneReflectionFor(BOTH, [], "cognitive");
    expect(r.id).toBe("should");
    expect(r.modality).toBe("cognitive");
  });

  it("biases, never filters — the un-preferred move is still reachable", () => {
    // with the preferred move already used, the other lens still gets a turn
    const r = oneReflectionFor(BOTH, ["isolation"], "behavioural");
    expect(r.id).toBe("should");
  });

  it("a lean never invents a sentence — every leaned move is one the text already offered", () => {
    // The safety property behind "biases, never generates": with a lean set,
    // the move must still be one of the cues that this person's own words
    // matched. A lean can reorder that set; it can never add to it.
    for (const t of CUES_SAMPLE) {
      const offered = new Set(reflectionsFor(t).map((r) => r.text));
      for (const lean of [null, "cognitive", "behavioural"] as const) {
        expect(offered.has(oneReflectionFor(t, [], lean).text)).toBe(true);
      }
    }
  });

  it("NEVER outranks the crisis line — with any lean set", () => {
    // The rule that cannot be traded. A distress turn yields the crisis line
    // whatever approach the person asked for.
    const distress = "I should be coping and I feel worthless";
    for (const lean of [null, "cognitive", "behavioural"] as const) {
      const r = oneReflectionFor(distress, [], lean);
      expect(r.id).toBe("crisis");
      expect(r.text).toBe(CRISIS_LINE);
      expect(r.modality).toBeNull();
    }
  });
});

const CUES_SAMPLE = [
  "I was worried about the deadline",
  "I should be handling this better",
  "I feel completely alone in this",
  "it's all too much at once",
  "I'm exhausted and can't sleep",
  "",
];
