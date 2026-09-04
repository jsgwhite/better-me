import { describe, expect, it } from "vitest";
import * as timelineModule from "./timeline";
import {
  buildTimeline,
  monthsBetween,
  monthGrid,
  defaultMonth,
  eventsOn,
  eventsInMonth,
  eventsByDay,
  artefactHeadline,
  truncateWords,
  siblingMonths,
  ARTEFACT_GLYPH,
  ARTEFACT_KINDS,
  type BuildTimelineInput,
} from "./timeline";
import { sessions, artefacts } from "./cbt-fixtures";
import { transcripts } from "./transcript-fixtures";
import { entries, TODAY } from "./fixtures";
import type { CbtArtefact } from "./cbt";

const real = (): BuildTimelineInput => ({
  sessions,
  artefacts,
  transcripts,
  entries,
});

describe("buildTimeline against the real fixtures", () => {
  const t = buildTimeline(real());

  it("spans 21 July to 3 September across three months", () => {
    expect(t.firstOn).toBe("2026-07-21");
    expect(t.lastOn).toBe("2026-09-03");
    expect(t.months).toEqual(["2026-07", "2026-08", "2026-09"]);
  });

  it("carries every session, artefact and transcript, and one event per logged day", () => {
    const count = (k: string) => t.events.filter((e) => e.kind === k).length;
    expect(count("session")).toBe(6);
    expect(count("artefact")).toBe(10);
    expect(count("transcript")).toBe(1);
    expect(count("log")).toBe(29); // 29 distinct days, not 29 * 7 entries
  });

  it("is sorted ascending, with a stable within-day order", () => {
    const days = t.events.map((e) => e.on);
    expect([...days].sort()).toEqual(days);
    // 21 July has a session and two artefacts — session first
    const jul21 = eventsOn(t, "2026-07-21");
    expect(jul21.map((e) => e.kind)).toEqual(["session", "artefact", "artefact"]);
  });

  it("attributes each artefact to the session that lists it", () => {
    const a = t.events.find(
      (e) => e.kind === "artefact" && e.id === "sleep-thought-4",
    );
    expect(a?.kind).toBe("artefact");
    if (a?.kind !== "artefact") throw new Error("wrong kind");
    expect(a.sessionId).toBe("sleep-session-4");
    expect(a.sessionOrdinal).toBe(4);
  });

  it("keeps an artefact whose day differs from its session's day on its own day", () => {
    // sleep-activity-1 is created 30 July; its session (2) was 28 July
    const a = t.events.find(
      (e) => e.kind === "artefact" && e.id === "sleep-activity-1",
    );
    if (a?.kind !== "artefact") throw new Error("missing");
    expect(a.on).toBe("2026-07-30");
    expect(a.sessionOrdinal).toBe(2);
  });

  it("keys the transcript on its capture day, not its session's day", () => {
    const tr = t.events.find((e) => e.kind === "transcript");
    if (tr?.kind !== "transcript") throw new Error("missing");
    expect(tr.on).toBe("2026-09-03"); // session 5 was 18 August
    expect(tr.sessionOrdinal).toBe(5);
    expect(tr.durationMs).toBeGreaterThan(0);
    expect(tr.text.length).toBeGreaterThan(50);
  });

  it("groups by day without losing anything", () => {
    const byDay = eventsByDay(t);
    const total = [...byDay.values()].reduce((n, l) => n + l.length, 0);
    expect(total).toBe(t.events.length);
    expect(byDay.get("2026-07-21")?.length).toBe(3);
  });

  it("opens on the busiest month, which is August", () => {
    // September holds only the stray transcript; today (1 Sep) is empty.
    expect(defaultMonth(t, TODAY)).toBe("2026-08");
    expect(eventsInMonth(t, "2026-09").length).toBe(1);
  });

  it("walks months without falling off either end", () => {
    expect(siblingMonths(t, "2026-08")).toEqual({
      prev: "2026-07",
      next: "2026-09",
    });
    expect(siblingMonths(t, "2026-07").prev).toBeNull();
    expect(siblingMonths(t, "2026-09").next).toBeNull();
    expect(siblingMonths(t, "2030-01")).toEqual({ prev: null, next: null });
  });
});

describe("buildTimeline edge cases", () => {
  const empty: BuildTimelineInput = {
    sessions: [],
    artefacts: [],
    transcripts: [],
    entries: [],
  };

  it("empty in, empty out — nulls not guessed dates", () => {
    const t = buildTimeline(empty);
    expect(t.events).toEqual([]);
    expect(t.firstOn).toBeNull();
    expect(t.lastOn).toBeNull();
    expect(t.months).toEqual([]);
    expect(defaultMonth(t, "2026-09-01")).toBe("2026-09");
  });

  it("counts a day once however many metrics were logged on it", () => {
    const t = buildTimeline({
      ...empty,
      entries: [
        { metricId: "a", observedOn: "2026-08-30", state: "logged", value: 1 },
        { metricId: "b", observedOn: "2026-08-30", state: "logged", value: 2 },
        { metricId: "c", observedOn: "2026-08-30", state: "skipped" },
      ],
    });
    expect(t.events).toHaveLength(1);
    const e = t.events[0];
    if (e.kind !== "log") throw new Error("wrong kind");
    expect(e.metricIds).toEqual(["a", "b", "c"]); // skipped counts as an entry
  });

  it("keeps an orphaned artefact with a null session rather than dropping it", () => {
    const orphan: CbtArtefact = {
      id: "orphan-1",
      kind: "cost_benefit",
      subject: "Something nobody claims",
      costsOfChanging: [],
      benefitsOfChanging: [],
      costsOfStaying: [],
      benefitsOfStaying: [],
      createdAt: "2026-08-09T10:00:00Z",
    };
    const t = buildTimeline({ ...empty, artefacts: [orphan] });
    expect(t.events).toHaveLength(1);
    const e = t.events[0];
    if (e.kind !== "artefact") throw new Error("wrong kind");
    expect(e.sessionId).toBeNull();
    expect(e.sessionOrdinal).toBeNull();
  });
});

describe("monthsBetween", () => {
  it("is contiguous across a gap and across a year boundary", () => {
    expect(monthsBetween("2026-07-21", "2026-09-03")).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
    ]);
    expect(monthsBetween("2026-11-30", "2027-02-01")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    expect(monthsBetween("2026-08-01", "2026-08-31")).toEqual(["2026-08"]);
    expect(monthsBetween(null, "2026-08-31")).toEqual([]);
  });
});

describe("monthGrid", () => {
  it("lays August 2026 out Monday-first with squared-off weeks", () => {
    const weeks = monthGrid("2026-08");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    // 1 Aug 2026 is a Saturday → 5 leading cells from July
    expect(weeks[0][0].on).toBe("2026-07-27");
    expect(weeks[0][0].inMonth).toBe(false);
    expect(weeks[0][5].on).toBe("2026-08-01");
    expect(weeks[0][5].inMonth).toBe(true);
    const flat = weeks.flat();
    expect(flat.filter((c) => c.inMonth)).toHaveLength(31);
    // no gaps: every cell is exactly one day after the previous
    for (let i = 1; i < flat.length; i++) {
      const prev = Date.parse(flat[i - 1].on + "T00:00:00Z");
      const cur = Date.parse(flat[i].on + "T00:00:00Z");
      expect(cur - prev).toBe(86_400_000);
    }
  });

  it("handles a February and a leap February", () => {
    expect(monthGrid("2026-02").flat().filter((c) => c.inMonth)).toHaveLength(28);
    expect(monthGrid("2028-02").flat().filter((c) => c.inMonth)).toHaveLength(29);
  });
});

describe("truncateWords", () => {
  it("leaves short text alone and never cuts mid-word", () => {
    expect(truncateWords("short enough", 80)).toBe("short enough");
    const long = "the quick brown fox jumps over the lazy dog and keeps going";
    const out = truncateWords(long, 20);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(21);
    expect(out).toBe("the quick brown fox…");
  });
});

describe("artefactHeadline", () => {
  const byId = new Map(artefacts.map((a) => [a.id, a]));

  it("quotes the automatic thought for a thought record", () => {
    const h = artefactHeadline(byId.get("sleep-thought-1")!);
    expect(h.startsWith("“")).toBe(true);
    expect(h).toContain("fall asleep");
  });

  it("flags an experiment with no outcome and leaves a finished one alone", () => {
    expect(artefactHeadline(byId.get("sleep-experiment-1")!)).not.toContain(
      "not run yet",
    );
    const unrun: CbtArtefact = {
      ...(byId.get("sleep-experiment-1") as Extract<
        CbtArtefact,
        { kind: "behavioural_experiment" }
      >),
      outcome: null,
    };
    expect(artefactHeadline(unrun)).toContain("not run yet");
  });

  it("names the day part on an activity log", () => {
    expect(artefactHeadline(byId.get("sleep-activity-1")!)).toContain("evening");
  });

  it("produces a non-empty line for every kind in the registry", () => {
    for (const kind of ARTEFACT_KINDS) {
      const a = artefacts.find((x) => x.kind === kind);
      expect(a, `no fixture for ${kind}`).toBeDefined();
      expect(artefactHeadline(a!).length).toBeGreaterThan(3);
    }
  });
});

describe("ARTEFACT_GLYPH", () => {
  it("covers every artefact kind with a unique glyph", () => {
    const glyphs = ARTEFACT_KINDS.map((k) => ARTEFACT_GLYPH[k].glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    for (const k of ARTEFACT_KINDS) {
      expect(ARTEFACT_GLYPH[k].label.length).toBeGreaterThan(2);
    }
  });
});

describe("no consecutive-day logic exists (docs/UI-ARTEFACTS.md §4)", () => {
  it("exports nothing that counts a run of days", () => {
    // A guard against the calendar quietly growing a chain counter later.
    // The words are assembled rather than written out so this test does not
    // itself trip the G8 gamification lint that scans this directory.
    const banned = new RegExp(
      ["st" + "reak", "consecutive", "inARow", "chain", "runLength"].join("|"),
      "i",
    );
    for (const name of Object.keys(timelineModule)) {
      expect(banned.test(name), `suspicious export: ${name}`).toBe(false);
    }
  });
});
