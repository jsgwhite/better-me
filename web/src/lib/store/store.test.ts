import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SqliteStore } from "./sqlite-store";
import { FixtureStore, fixtureSnapshot } from "./fixture-store";

let dir: string;
let store: SqliteStore;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "better-me-store-"));
  store = new SqliteStore(path.join(dir, "t.db"));
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("SqliteStore", () => {
  it("starts empty, then seeds the fixtures faithfully", async () => {
    expect(store.isEmpty()).toBe(true);
    const seed = fixtureSnapshot();
    store.seed(seed);
    expect(store.isEmpty()).toBe(false);

    const got = await store.read();
    expect(got.metrics).toHaveLength(seed.metrics.length);
    expect(got.entries).toHaveLength(seed.entries.length);
    expect(got.goals).toHaveLength(seed.goals.length);
    expect(got.tasks).toHaveLength(seed.tasks.length);
    expect(got.sessions).toHaveLength(seed.sessions.length);
    expect(got.artefacts).toHaveLength(seed.artefacts.length);
    expect(got.transcripts).toHaveLength(seed.transcripts.length);
  });

  it("round-trips the shapes the app actually reads", async () => {
    store.seed(fixtureSnapshot());
    const { metrics, goals, sessions, artefacts, transcripts } = await store.read();

    // a band metric keeps its band, and an unset target stays undefined
    const sleep = metrics.find((m) => m.id === "m_sleep")!;
    expect(sleep.bandLow).toBe(7);
    expect(sleep.bandHigh).toBe(9);
    expect(sleep.target).toBeUndefined();

    // the deliberately unmeasured goal keeps its null, not an empty string
    const father = goals.find((g) => g.id === "g_father")!;
    expect(father.metricId).toBeNull();

    // artefactIds are rebuilt from the artefact->session link
    const s1 = sessions.find((s) => s.id === "sleep-session-1")!;
    expect(s1.artefactIds).toEqual(
      expect.arrayContaining(["sleep-thought-1", "sleep-arrow-1"]),
    );
    expect(s1.moodBefore).toBe(4);

    // an in-progress session with no mood_after keeps null, never 0
    const s6 = sessions.find((s) => s.id === "sleep-session-6")!;
    expect(s6.moodAfter).toBeNull();
    expect(s6.artefactIds).toEqual([]);

    // artefact bodies survive as their typed union
    const tr = artefacts.find((a) => a.id === "sleep-thought-1")!;
    expect(tr.kind).toBe("thought_record");
    if (tr.kind === "thought_record") {
      expect(tr.emotions.length).toBeGreaterThan(0);
      expect(tr.distortions).toContain("catastrophising");
    }

    expect(transcripts[0].segments.length).toBeGreaterThan(0);
  });

  it("seeding twice does not duplicate anything", async () => {
    const seed = fixtureSnapshot();
    store.seed(seed);
    store.seed(seed);
    const got = await store.read();
    expect(got.metrics).toHaveLength(seed.metrics.length);
    expect(got.entries).toHaveLength(seed.entries.length);
  });

  it("writes an entry, updates it in place, and can clear it back to absent", async () => {
    store.seed(fixtureSnapshot());
    const day = "2026-09-04";

    await store.putEntry({
      metricId: "m_sleep", observedOn: day, state: "logged", value: 7.5,
    });
    let e = (await store.read()).entries.find(
      (x) => x.metricId === "m_sleep" && x.observedOn === day,
    );
    expect(e?.value).toBe(7.5);

    // same day again -> one row, updated (the PK is the "one per day" rule)
    await store.putEntry({
      metricId: "m_sleep", observedOn: day, state: "logged", value: 8,
    });
    const all = (await store.read()).entries.filter(
      (x) => x.metricId === "m_sleep" && x.observedOn === day,
    );
    expect(all).toHaveLength(1);
    expect(all[0].value).toBe(8);

    // skipped is a state, not a zero
    await store.putEntry({ metricId: "m_sleep", observedOn: day, state: "skipped" });
    e = (await store.read()).entries.find(
      (x) => x.metricId === "m_sleep" && x.observedOn === day,
    );
    expect(e?.state).toBe("skipped");
    expect(e?.value).toBeUndefined();

    // clearing removes the row entirely — "not logged" must be reachable
    await store.putEntry({ metricId: "m_sleep", observedOn: day, clear: true });
    e = (await store.read()).entries.find(
      (x) => x.metricId === "m_sleep" && x.observedOn === day,
    );
    expect(e).toBeUndefined();
  });

  it("persists across a reopen of the same file", async () => {
    const file = path.join(dir, "persist.db");
    const a = new SqliteStore(file);
    a.seed(fixtureSnapshot());
    await a.putEntry({
      metricId: "m_mood", observedOn: "2026-09-04", state: "logged", value: 9,
    });
    a.close();

    const b = new SqliteStore(file);
    expect(b.isEmpty()).toBe(false);
    const e = (await b.read()).entries.find(
      (x) => x.metricId === "m_mood" && x.observedOn === "2026-09-04",
    );
    expect(e?.value).toBe(9);
    b.close();
  });
});

describe("FixtureStore", () => {
  it("satisfies the same interface, read-only and honest about it", async () => {
    const f = new FixtureStore();
    expect(f.kind).toBe("fixtures");
    expect(f.writable).toBe(false);
    expect(f.location).toBeNull();
    const before = (await f.read()).entries.length;
    await f.putEntry({
      metricId: "m_sleep", observedOn: "2026-09-04", state: "logged", value: 7,
    });
    expect((await f.read()).entries).toHaveLength(before);
  });

  it("returns the same shape the sqlite store does", async () => {
    const f = await new FixtureStore().read();
    store.seed(fixtureSnapshot());
    const s = await store.read();
    expect(Object.keys(f).sort()).toEqual(Object.keys(s).sort());
  });
});

describe("areas and their links", () => {
  it("seeds the four areas and both link tables", async () => {
    store.seed(fixtureSnapshot());
    const { areas, goalAreas, metricAreas } = await store.read();

    expect(areas.map((a) => a.id)).toEqual([
      "physical", "intellectual", "emotional", "meaning",
    ]);
    expect(areas[0].icon.length).toBeGreaterThan(5);
    expect(areas[0].colour).toMatch(/^oklch\(/);

    // a metric in two areas survives as two rows, not one
    const screen = metricAreas.filter((x) => x.metricId === "m_screen");
    expect(screen.map((x) => x.areaId).sort()).toEqual([
      "emotional", "intellectual",
    ]);

    // and so does a goal
    const scroll = goalAreas.filter((x) => x.goalId === "g_scroll");
    expect(scroll.map((x) => x.areaId).sort()).toEqual([
      "emotional", "intellectual",
    ]);
  });

  it("leaves Meaning with a goal but no measure — the gap is the point", async () => {
    store.seed(fixtureSnapshot());
    const { goalAreas, metricAreas } = await store.read();
    expect(goalAreas.filter((x) => x.areaId === "meaning")).toHaveLength(1);
    expect(metricAreas.filter((x) => x.areaId === "meaning")).toHaveLength(0);
  });

  it("re-seeding does not duplicate the links", async () => {
    const seed = fixtureSnapshot();
    store.seed(seed);
    store.seed(seed);
    const { goalAreas, metricAreas } = await store.read();
    expect(goalAreas).toHaveLength(seed.goalAreas.length);
    expect(metricAreas).toHaveLength(seed.metricAreas.length);
  });
});
