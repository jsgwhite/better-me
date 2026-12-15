import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

describe("logging more than once a day", () => {
  const day = "2026-09-04";

  it("adds another log without touching the day's one entries row", async () => {
    store.seed(fixtureSnapshot());
    await store.putEntry({
      metricId: "m_mood", observedOn: day, state: "logged", value: 6,
    });

    const first = await store.addEntryLog({
      metricId: "m_mood", observedOn: day, value: 7, loggedAt: "2026-09-04T09:00:00Z",
    });
    const second = await store.addEntryLog({
      metricId: "m_mood", observedOn: day, value: 8, loggedAt: "2026-09-04T18:00:00Z",
    });
    expect(first.id).not.toBe(second.id);

    const snap = await store.read();
    // entries still has exactly one row for the day — never overwritten
    const entryRows = snap.entries.filter(
      (e) => e.metricId === "m_mood" && e.observedOn === day,
    );
    expect(entryRows).toHaveLength(1);
    expect(entryRows[0].value).toBe(6);

    // both extra logs are there, additive
    const logs = snap.entryLogs.filter(
      (l) => l.metricId === "m_mood" && l.observedOn === day,
    );
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => l.value).sort()).toEqual([7, 8]);
  });

  it("there is no cap — many logs in one day all persist", async () => {
    store.seed(fixtureSnapshot());
    for (let i = 0; i < 5; i++) {
      await store.addEntryLog({
        metricId: "m_gym", observedOn: day, value: i, loggedAt: `2026-09-04T0${i}:00:00Z`,
      });
    }
    const logs = (await store.read()).entryLogs.filter(
      (l) => l.metricId === "m_gym" && l.observedOn === day,
    );
    expect(logs).toHaveLength(5);
  });

  it("FixtureStore.addEntryLog is read-only — reports a shaped row but persists nothing", async () => {
    const f = new FixtureStore();
    const before = (await f.read()).entryLogs.length;
    const log = await f.addEntryLog({
      metricId: "m_mood", observedOn: day, value: 7, loggedAt: "2026-09-04T09:00:00Z",
    });
    expect(log.id).toBeTruthy();
    expect((await f.read()).entryLogs).toHaveLength(before);
  });

  it("deleteEntryLogRound removes only the rows sharing that exact timestamp", async () => {
    store.seed(fixtureSnapshot());
    const roundAt = "2026-09-04T09:00:00Z";
    await store.addEntryLog({ metricId: "m_mood", observedOn: day, value: 7, loggedAt: roundAt });
    await store.addEntryLog({ metricId: "m_gym", observedOn: day, value: 1, loggedAt: roundAt });
    // a different round, same day — must survive
    await store.addEntryLog({ metricId: "m_mood", observedOn: day, value: 8, loggedAt: "2026-09-04T18:00:00Z" });

    await store.deleteEntryLogRound(day, roundAt);

    const remaining = (await store.read()).entryLogs.filter((l) => l.observedOn === day);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].loggedAt).toBe("2026-09-04T18:00:00Z");
  });

  it("deleting a round never touches the day's live entries row", async () => {
    store.seed(fixtureSnapshot());
    await store.putEntry({ metricId: "m_mood", observedOn: day, state: "logged", value: 6 });
    const roundAt = "2026-09-04T09:00:00Z";
    await store.addEntryLog({ metricId: "m_mood", observedOn: day, value: 7, loggedAt: roundAt });

    await store.deleteEntryLogRound(day, roundAt);

    const entry = (await store.read()).entries.find(
      (e) => e.metricId === "m_mood" && e.observedOn === day,
    );
    expect(entry?.value).toBe(6);
  });
});

describe("the piem daily reading", () => {
  const day = "2026-09-04";

  it("upserts one area's 1-10 reading and replaces rather than duplicates", async () => {
    store.seed(fixtureSnapshot()); // seeds the areas the FK points at
    await store.putPiem({ observedOn: day, areaId: "physical", value: 6 });
    let rows = (await store.read()).piemRatings.filter(
      (r) => r.observedOn === day && r.areaId === "physical",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe(6);

    // same day + area again -> one row, updated (PK enforces one per day/area)
    await store.putPiem({ observedOn: day, areaId: "physical", value: 8 });
    rows = (await store.read()).piemRatings.filter(
      (r) => r.observedOn === day && r.areaId === "physical",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe(8);
  });

  it("clears a reading — 'not recorded' is a real state, not a low number", async () => {
    store.seed(fixtureSnapshot());
    await store.putPiem({ observedOn: day, areaId: "emotional", value: 5 });
    await store.putPiem({ observedOn: day, areaId: "emotional", clear: true });
    const rows = (await store.read()).piemRatings.filter(
      (r) => r.observedOn === day && r.areaId === "emotional",
    );
    expect(rows).toHaveLength(0);
  });

  it("rejects a value outside 1-10 at the schema, not just in the UI", async () => {
    store.seed(fixtureSnapshot());
    await expect(
      store.putPiem({ observedOn: day, areaId: "physical", value: 0 }),
    ).rejects.toThrow();
    await expect(
      store.putPiem({ observedOn: day, areaId: "physical", value: 11 }),
    ).rejects.toThrow();
  });

  it("FixtureStore.putPiem is a no-op — a write never changes what it reports", async () => {
    const f = new FixtureStore();
    const before = (await f.read()).piemRatings.length;
    await f.putPiem({ observedOn: day, areaId: "physical", value: 7 });
    expect((await f.read()).piemRatings).toHaveLength(before);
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

describe("the write path — metrics", () => {
  it("creates a metric with a generated id and reads it back", async () => {
    store.seed(fixtureSnapshot());
    const before = (await store.read()).metrics.length;
    const m = await store.createMetric({
      name: "Reading", valueKind: "duration", evaluation: "at_least",
      unit: "min", target: 20,
    });
    expect(m.id).toMatch(/^m_/);
    const after = await store.read();
    expect(after.metrics).toHaveLength(before + 1);
    const got = after.metrics.find((x) => x.id === m.id)!;
    expect(got.name).toBe("Reading");
    expect(got.target).toBe(20);
    expect(got.bandLow).toBeUndefined();
  });

  it("updates only the fields given, leaving the rest", async () => {
    store.seed(fixtureSnapshot());
    await store.updateMetric("m_gym", { target: 60 });
    const got = (await store.read()).metrics.find((x) => x.id === "m_gym")!;
    expect(got.target).toBe(60);
    expect(got.name).toBe("Gym"); // untouched
    expect(got.evaluation).toBe("at_least");
  });

  it("deleting a metric cascades its entries and area links", async () => {
    store.seed(fixtureSnapshot());
    const s0 = await store.read();
    expect(s0.entries.some((e) => e.metricId === "m_gym")).toBe(true);
    expect(s0.metricAreas.some((x) => x.metricId === "m_gym")).toBe(true);

    await store.deleteMetric("m_gym");
    const s1 = await store.read();
    expect(s1.metrics.some((x) => x.id === "m_gym")).toBe(false);
    expect(s1.entries.some((e) => e.metricId === "m_gym")).toBe(false);
    expect(s1.metricAreas.some((x) => x.metricId === "m_gym")).toBe(false);
  });

  it("replaces a metric's area set wholesale", async () => {
    store.seed(fixtureSnapshot());
    await store.setMetricAreas("m_gym", ["emotional", "meaning"]);
    const links = (await store.read()).metricAreas
      .filter((x) => x.metricId === "m_gym")
      .map((x) => x.areaId)
      .sort();
    expect(links).toEqual(["emotional", "meaning"]);
    // empty array clears it — uncategorised is a real state
    await store.setMetricAreas("m_gym", []);
    expect(
      (await store.read()).metricAreas.filter((x) => x.metricId === "m_gym"),
    ).toHaveLength(0);
  });
});

describe("the write path — goals", () => {
  it("creates a goal, including an unmeasured one", async () => {
    store.seed(fixtureSnapshot());
    const g = await store.createGoal({
      statement: "Write more letters", metricId: null,
    });
    expect(g.id).toMatch(/^g_/);
    const got = (await store.read()).goals.find((x) => x.id === g.id)!;
    expect(got.metricId).toBeNull();
    expect(got.statement).toBe("Write more letters");
  });

  it("stamps a goal when it is added and on every change, including its links (#74)", async () => {
    store.seed(fixtureSnapshot());
    const before = new Date().toISOString();
    const g = await store.createGoal({ statement: "Walk at lunch", metricId: null });
    const read = async () => (await store.read()).goals.find((x) => x.id === g.id)!;
    const made = await read();
    expect(made.createdAt! >= before).toBe(true);
    expect(made.updatedAt).toBe(made.createdAt);

    const stamps = [made.updatedAt!];
    const tick = () => new Promise((r) => setTimeout(r, 5));
    await tick();
    await store.updateGoal(g.id, { targetDate: "2027-01-01" });
    stamps.push((await read()).updatedAt!);
    await tick();
    await store.setGoalMetrics(g.id, ["m_gym"]);
    stamps.push((await read()).updatedAt!);
    await tick();
    await store.setGoalAreas(g.id, ["physical"]);
    stamps.push((await read()).updatedAt!);
    for (let i = 1; i < stamps.length; i++) expect(stamps[i] > stamps[i - 1]).toBe(true);
    expect((await read()).createdAt).toBe(made.createdAt);
  });

  it("a save that changes nothing does not stamp the goal (#74)", async () => {
    store.seed(fixtureSnapshot());
    const g = await store.createGoal({ statement: "Walk at lunch", metricId: null, targetDate: "2027-01-01" });
    await store.setGoalMetrics(g.id, ["m_gym"]);
    await store.setGoalAreas(g.id, ["physical"]);
    const read = async () => (await store.read()).goals.find((x) => x.id === g.id)!;
    const stamp = (await read()).updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    // what the editor sends on Save with no edit
    await store.updateGoal(g.id, { statement: "Walk at lunch", targetDate: "2027-01-01", note: undefined });
    await store.setGoalMetrics(g.id, ["m_gym"]);
    await store.setGoalAreas(g.id, ["physical"]);
    expect((await read()).updatedAt).toBe(stamp);
  });

  it("an existing database from before v14 keeps its goals undated, never backfilled (#74)", async () => {
    const file = path.join(dir, "goals-v13.db");
    const old = new SqliteStore(file);
    old.close();
    const raw = new DatabaseSync(file);
    // rebuild goals in its v13 shape, with one goal in it
    raw.exec("PRAGMA foreign_keys = OFF");
    raw.exec("DROP TABLE goals");
    raw.exec(`CREATE TABLE goals (id TEXT PRIMARY KEY, statement TEXT NOT NULL,
      metric_id TEXT, target_date TEXT, note TEXT, sort INTEGER NOT NULL DEFAULT 0)`);
    raw.exec("INSERT INTO goals (id,statement) VALUES ('g_old','From before')");
    raw.close();

    const reopened = new SqliteStore(file);
    const g = (await reopened.read()).goals.find((x) => x.id === "g_old")!;
    expect(g.createdAt).toBeUndefined();
    expect(g.updatedAt).toBeUndefined();
    await reopened.updateGoal("g_old", { note: "now edited" });
    const after = (await reopened.read()).goals.find((x) => x.id === "g_old")!;
    expect(after.createdAt).toBeUndefined();
    expect(typeof after.updatedAt).toBe("string");
    reopened.close();
  });

  it("sets a goal's areas, many-to-many", async () => {
    store.seed(fixtureSnapshot());
    const g = await store.createGoal({ statement: "Read at night", metricId: null });
    await store.setGoalAreas(g.id, ["intellectual", "emotional"]);
    const areas = (await store.read()).goalAreas
      .filter((x) => x.goalId === g.id)
      .map((x) => x.areaId)
      .sort();
    expect(areas).toEqual(["emotional", "intellectual"]);
  });

  it("deleting a goal cascades its area links and tasks", async () => {
    store.seed(fixtureSnapshot());
    await store.deleteGoal("g_sleep");
    const s = await store.read();
    expect(s.goals.some((x) => x.id === "g_sleep")).toBe(false);
    expect(s.goalAreas.some((x) => x.goalId === "g_sleep")).toBe(false);
    expect(s.tasks.some((t) => t.goalId === "g_sleep")).toBe(false);
  });
});

describe("the write path — areas and tasks", () => {
  it("replaces the whole area set — 'name my own'", async () => {
    store.seed(fixtureSnapshot());
    await store.setAreas([
      { id: "work", name: "Work", blurb: "", colour: "oklch(70% 0.15 240)", icon: "M2 12h4", sort: 0 },
      { id: "home", name: "Home", blurb: "", colour: "oklch(70% 0.15 30)", icon: "M2 12h4", sort: 1 },
    ]);
    const { areas } = await store.read();
    expect(areas.map((a) => a.id)).toEqual(["work", "home"]);
  });

  it("'no categories' clears the set and its links", async () => {
    store.seed(fixtureSnapshot());
    await store.setAreas([]);
    const s = await store.read();
    expect(s.areas).toHaveLength(0);
    expect(s.goalAreas).toHaveLength(0);
    expect(s.metricAreas).toHaveLength(0);
  });

  it("renames an area without disturbing its links", async () => {
    store.seed(fixtureSnapshot());
    const before = (await store.read()).metricAreas.filter((x) => x.areaId === "physical").length;
    await store.renameArea("physical", "Body");
    const s = await store.read();
    expect(s.areas.find((a) => a.id === "physical")!.name).toBe("Body");
    expect(s.metricAreas.filter((x) => x.areaId === "physical")).toHaveLength(before);
  });

  it("creates a standalone task with a null goal", async () => {
    store.seed(fixtureSnapshot());
    const t = await store.createTask({ goalId: null, title: "Book the dentist" });
    expect(t.id).toMatch(/^t_/);
    const got = (await store.read()).tasks.find((x) => x.id === t.id)!;
    expect(got.goalId).toBeNull();
    expect(got.title).toBe("Book the dentist");
  });

  it("marks a task done and clears it back", async () => {
    store.seed(fixtureSnapshot());
    await store.updateTask("t3", { doneOn: "2026-09-06" });
    expect((await store.read()).tasks.find((x) => x.id === "t3")!.doneOn).toBe("2026-09-06");
    await store.updateTask("t3", { doneOn: undefined });
    expect((await store.read()).tasks.find((x) => x.id === "t3")!.doneOn).toBeUndefined();
  });
});

describe("writes persist across a reopen", () => {
  it("a created metric survives closing and reopening the file", async () => {
    const file = path.join(dir, "writes.db");
    const a = new SqliteStore(file);
    a.seed(fixtureSnapshot());
    const m = await a.createMetric({
      name: "Journalled", valueKind: "bool", evaluation: "at_least", target: 1,
    });
    a.close();
    const b = new SqliteStore(file);
    expect((await b.read()).metrics.some((x) => x.id === m.id)).toBe(true);
    b.close();
  });
});

describe("sits and enhanced insights", () => {
  it("records a sit's usefulness read and reads it back", async () => {
    store.seed(fixtureSnapshot());
    await store.createSit({
      observedOn: "2026-09-04",
      useful: 8,
      createdAt: new Date().toISOString(),
    });
    const snap = await store.read();
    expect(snap.sits).toHaveLength(1);
    expect(snap.sits[0].useful).toBe(8);
  });

  it("an insight can link to a goal it raised", async () => {
    store.seed(fixtureSnapshot());
    await store.createInsight({
      text: "worry about sleep",
      source: "meditation",
      goalId: "g_sleep",
      createdAt: new Date().toISOString(),
      observedOn: "2026-09-04",
    });
    const snap = await store.read();
    const insight = snap.insights.find((i) => i.text === "worry about sleep");
    expect(insight).toBeDefined();
    expect(insight?.goalId).toBe("g_sleep");
  });
});

describe("additive migration of an existing database", () => {
  it("adds insights.goal_id/metric_id to an old DB without losing data", async () => {
    const file = path.join(dir, "old.db");

    // Simulate a v6 database: an insights table WITHOUT the provenance columns.
    const raw = new DatabaseSync(file);
    raw.exec(
      `CREATE TABLE insights (
         id TEXT PRIMARY KEY, text TEXT NOT NULL, source TEXT NOT NULL,
         session_id TEXT, created_at TEXT NOT NULL, observed_on TEXT NOT NULL
       );`,
    );
    raw
      .prepare(
        "INSERT INTO insights (id,text,source,created_at,observed_on) VALUES (?,?,?,?,?)",
      )
      .run("in_old", "kept note", "self", "2026-09-01T00:00:00Z", "2026-09-01");
    raw.close();

    // Opening through the store migrates it: the columns now exist, and a
    // write to the new column (which used to throw "no column named goal_id")
    // succeeds — while the old row is preserved.
    const s = new SqliteStore(file);
    await s.createInsight({
      text: "linked",
      source: "meditation",
      goalId: "g_x",
      createdAt: "2026-09-02T00:00:00Z",
      observedOn: "2026-09-02",
    });
    const { insights } = await s.read();
    expect(insights.find((i) => i.id === "in_old")?.text).toBe("kept note");
    expect(insights.find((i) => i.text === "linked")?.goalId).toBe("g_x");
    s.close();
  });
});

describe("additive migration: routines.anchor", () => {
  it("adds the anchor column to an old routines table, keeping its rows", async () => {
    const file = path.join(dir, "old-routines.db");
    const raw = new DatabaseSync(file);
    raw.exec(
      `CREATE TABLE routines (
         id TEXT PRIMARY KEY, name TEXT NOT NULL, part TEXT NOT NULL DEFAULT 'other',
         time_of_day TEXT, remind INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0
       );`,
    );
    raw.prepare("INSERT INTO routines (id,name,part) VALUES (?,?,?)").run("r_old", "Old", "other");
    raw.close();

    const s = new SqliteStore(file);
    await s.updateRoutine("r_old", { anchor: "leave the pharmacy" });
    const { routines } = await s.read();
    expect(routines.find((r) => r.id === "r_old")).toMatchObject({
      name: "Old",
      anchor: "leave the pharmacy",
    });
    s.close();
  });
});

describe("sessions: real times only, and artefacts that actually persist", () => {
  it("keeps an artefact against its session, and never invents a start time", async () => {
    const opened = await store.createSession({
      date: "2026-09-11",
      summary: "",
      status: "in_progress",
      startedAt: "2026-09-11T09:00:00Z",
    });
    await store.createArtefact({
      kind: "thought_record",
      sessionId: opened.id,
      createdAt: "2026-09-11T09:05:00Z",
      body: { kind: "thought_record", situation: "a late night" },
    });

    const { sessions, artefacts } = await store.read();
    const mine = sessions.find((s) => s.id === opened.id)!;
    expect(mine.startedAt).toBe("2026-09-11T09:00:00Z");
    // not wrapped up yet, so no end time — null, never a stand-in
    expect(mine.endedAt).toBeNull();
    expect(mine.artefactIds).toHaveLength(1);
    expect(artefacts.some((a) => a.id === mine.artefactIds[0])).toBe(true);

    // a session created without times reads back null, not a date
    const plain = await store.createSession({ date: "2026-09-11", summary: "x" });
    const after = await store.read();
    const p = after.sessions.find((s) => s.id === plain.id)!;
    expect(p.startedAt).toBeNull();
    expect(p.endedAt).toBeNull();
  });

  it("updateSession closes a live session without replacing the row", async () => {
    const opened = await store.createSession({
      date: "2026-09-11",
      summary: "",
      status: "in_progress",
      startedAt: "2026-09-11T09:00:00Z",
    });
    await store.updateSession(opened.id, {
      summary: "what I said",
      status: "complete",
      endedAt: "2026-09-11T09:30:00Z",
    });
    const { sessions } = await store.read();
    const s = sessions.find((x) => x.id === opened.id)!;
    expect(s.summary).toBe("what I said");
    expect(s.status).toBe("complete");
    expect(s.endedAt).toBe("2026-09-11T09:30:00Z");
    expect(s.startedAt).toBe("2026-09-11T09:00:00Z"); // untouched
  });
});

describe("session analyses (a model's own reading of a session)", () => {
  it("createSessionAnalysis persists one modality, readable back with the session", async () => {
    const s = await store.createSession({ date: "2026-09-11", summary: "x" });
    const a = await store.createSessionAnalysis({
      sessionId: s.id,
      modalityId: "cognitive",
      model: "test/model",
      observations: [{ text: "noticed a pattern", quote: "I kept thinking" }],
      questions: ["What made that thought feel certain?"],
      limits: "Cannot see what happened after the session.",
    });
    expect(a.version).toBe(1);

    const { sessionAnalyses } = await store.read();
    const mine = sessionAnalyses.find((x) => x.sessionId === s.id);
    expect(mine?.modalities).toHaveLength(1);
    expect(mine?.modalities[0]).toMatchObject({
      modalityId: "cognitive",
      model: "test/model",
      version: 1,
    });
  });

  it("re-running the same modality adds a new version rather than replacing it", async () => {
    const s = await store.createSession({ date: "2026-09-11", summary: "x" });
    await store.createSessionAnalysis({
      sessionId: s.id, modalityId: "cognitive", model: "m",
      observations: [], questions: [], limits: "x",
    });
    const second = await store.createSessionAnalysis({
      sessionId: s.id, modalityId: "cognitive", model: "m",
      observations: [], questions: [], limits: "x",
    });
    expect(second.version).toBe(2);

    const { sessionAnalyses } = await store.read();
    const mine = sessionAnalyses.find((x) => x.sessionId === s.id);
    expect(mine?.modalities.map((m) => m.version).sort()).toEqual([1, 2]);
  });

  it("FixtureStore.createSessionAnalysis is read-only — reports a shaped row but persists nothing", async () => {
    const f = new FixtureStore();
    const a = await f.createSessionAnalysis({
      sessionId: "s1", modalityId: "cognitive", model: "m",
      observations: [], questions: [], limits: "x",
    });
    expect(a.version).toBe(1);
    expect((await f.read()).sessionAnalyses).toHaveLength(0);
  });
});

describe("goal ↔ metrics (many-to-many)", () => {
  it("backfills goal_metrics from a seeded goal's primary metric", async () => {
    store.seed(fixtureSnapshot());
    const { goalMetrics } = await store.read();
    // g_sleep is seeded with metricId m_sleep
    expect(goalMetrics).toContainEqual({ goalId: "g_sleep", metricId: "m_sleep" });
  });

  it("setGoalMetrics replaces the whole set and adopts a primary when none", async () => {
    const g = await store.createGoal({ statement: "Lose weight", metricId: null });
    const a = await store.createMetric({ name: "Weight", valueKind: "quantity", evaluation: "at_most" });
    const b = await store.createMetric({ name: "Steps", valueKind: "count", evaluation: "at_least" });

    await store.setGoalMetrics(g.id, [a.id, b.id]);
    let snap = await store.read();
    expect(snap.goalMetrics.filter((x) => x.goalId === g.id).map((x) => x.metricId).sort())
      .toEqual([a.id, b.id].sort());
    // primary adopted since the goal had none
    expect(snap.goals.find((x) => x.id === g.id)?.metricId).toBe(a.id);

    // replacing narrows the set
    await store.setGoalMetrics(g.id, [b.id]);
    snap = await store.read();
    expect(snap.goalMetrics.filter((x) => x.goalId === g.id).map((x) => x.metricId)).toEqual([b.id]);
  });
});

describe("todo ↔ habits (association only)", () => {
  it("setTaskMetrics replaces the whole set; zero links is valid", async () => {
    const t = await store.createTask({ goalId: null, title: "Book the dentist" });
    const a = await store.createMetric({ name: "Flossing", valueKind: "bool", evaluation: "at_least" });
    const b = await store.createMetric({ name: "Water", valueKind: "count", evaluation: "at_least" });

    expect((await store.read()).taskMetrics.filter((x) => x.taskId === t.id)).toEqual([]);

    await store.setTaskMetrics(t.id, [a.id, b.id]);
    let snap = await store.read();
    expect(snap.taskMetrics.filter((x) => x.taskId === t.id).map((x) => x.metricId).sort())
      .toEqual([a.id, b.id].sort());

    await store.setTaskMetrics(t.id, [b.id]);
    snap = await store.read();
    expect(snap.taskMetrics.filter((x) => x.taskId === t.id).map((x) => x.metricId)).toEqual([b.id]);
  });

  it("links vanish with the todo or the habit, and never complete the todo", async () => {
    const t = await store.createTask({ goalId: null, title: "Stretch" });
    const m = await store.createMetric({ name: "Stretching", valueKind: "bool", evaluation: "at_least" });
    await store.setTaskMetrics(t.id, [m.id]);

    // logging the linked habit does not touch the todo
    await store.putEntry({ metricId: m.id, observedOn: "2026-09-10", state: "logged", value: 1 });
    expect((await store.read()).tasks.find((x) => x.id === t.id)?.doneOn).toBeUndefined();

    await store.deleteMetric(m.id);
    expect((await store.read()).taskMetrics).toEqual([]);

    const m2 = await store.createMetric({ name: "Walk", valueKind: "bool", evaluation: "at_least" });
    await store.setTaskMetrics(t.id, [m2.id]);
    await store.deleteTask(t.id);
    expect((await store.read()).taskMetrics).toEqual([]);
  });

  it("an existing v12 database gains task_metrics on open, keeping its todos", async () => {
    const t = await store.createTask({ goalId: null, title: "Survives the upgrade" });
    store.close();
    const file = path.join(dir, "t.db");
    const raw = new DatabaseSync(file);
    raw.exec("DROP TABLE task_metrics");
    raw.close();

    store = new SqliteStore(file);
    const snap = await store.read();
    expect(snap.tasks.map((x) => x.id)).toContain(t.id);
    expect(snap.taskMetrics).toEqual([]);
    await store.setTaskMetrics(t.id, []);
  });

  it("the read-only fixture store accepts the call and keeps nothing", async () => {
    const f = new FixtureStore();
    await f.setTaskMetrics("t", ["m"]);
    expect((await f.read()).taskMetrics).toEqual([]);
  });
});

describe("piem logs (the timestamped history)", () => {
  it("keeps every save, including two the same day and area", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    await store.addPiemLog({ areaId: area, observedOn: "2026-09-10", value: 5, loggedAt: "2026-09-10T08:00:00Z" });
    await store.addPiemLog({ areaId: area, observedOn: "2026-09-10", value: 8, loggedAt: "2026-09-10T20:00:00Z" });

    const { piemLogs } = await store.read();
    const mine = piemLogs.filter((l) => l.observedOn === "2026-09-10" && l.areaId === area);
    expect(mine).toHaveLength(2);
    expect(mine.map((l) => l.value).sort()).toEqual([5, 8]);
  });

  it("deletePiemLogRound removes only that round and falls piem_ratings back to what's left", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-10";
    await store.addPiemLog({ areaId: area, observedOn: day, value: 5, loggedAt: `${day}T08:00:00Z` });
    await store.putPiem({ observedOn: day, areaId: area, value: 5 });
    await store.addPiemLog({ areaId: area, observedOn: day, value: 8, loggedAt: `${day}T20:00:00Z` });
    await store.putPiem({ observedOn: day, areaId: area, value: 8 });

    // Delete the LATEST round — piem_ratings must fall back to the morning
    // one still on record, never keep pointing at the deleted reading.
    await store.deletePiemLogRound(day, `${day}T20:00:00Z`);

    const snap = await store.read();
    const logs = snap.piemLogs.filter((l) => l.observedOn === day && l.areaId === area);
    expect(logs).toHaveLength(1);
    expect(logs[0].value).toBe(5);
    const rating = snap.piemRatings.find((r) => r.observedOn === day && r.areaId === area);
    expect(rating?.value).toBe(5);
  });

  it("deletePiemLogRound clears piem_ratings entirely when no round is left", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-12";
    await store.addPiemLog({ areaId: area, observedOn: day, value: 6, loggedAt: `${day}T08:00:00Z` });
    await store.putPiem({ observedOn: day, areaId: area, value: 6 });

    await store.deletePiemLogRound(day, `${day}T08:00:00Z`);

    const snap = await store.read();
    expect(snap.piemLogs.some((l) => l.observedOn === day && l.areaId === area)).toBe(false);
    expect(snap.piemRatings.some((r) => r.observedOn === day && r.areaId === area)).toBe(false);
  });

  it("savePiemRound writes the whole round under one timestamp, in one call", async () => {
    store.seed(fixtureSnapshot());
    const [a, b] = (await store.read()).areas.map((x) => x.id);
    const day = "2026-09-14";
    await store.savePiemRound(day, `${day}T09:00:00Z`, [
      { areaId: a, value: 4 },
      { areaId: b, value: 7 },
    ]);

    const snap = await store.read();
    const round = snap.piemLogs.filter((l) => l.observedOn === day);
    expect(round.map((l) => l.value).sort()).toEqual([4, 7]);
    expect([...new Set(round.map((l) => l.loggedAt))]).toEqual([`${day}T09:00:00Z`]);
    expect(
      snap.piemRatings.filter((r) => r.observedOn === day).map((r) => r.value).sort(),
    ).toEqual([4, 7]);
  });

  it("savePiemRound leaves nothing behind when one area of the round is refused", async () => {
    // The whole round is one transaction: three of four areas saved would be a
    // reading nobody gave, and the day-view would summarise it.
    store.seed(fixtureSnapshot());
    const [a, b] = (await store.read()).areas.map((x) => x.id);
    const day = "2026-09-15";
    await expect(
      store.savePiemRound(day, `${day}T09:00:00Z`, [
        { areaId: a, value: 4 },
        { areaId: b, value: 11 }, // outside 1-10, which the table refuses
      ]),
    ).rejects.toThrow();

    const snap = await store.read();
    expect(snap.piemLogs.some((l) => l.observedOn === day)).toBe(false);
    expect(snap.piemRatings.some((r) => r.observedOn === day)).toBe(false);
  });

  it("savePiemRound does not let a second save start inside its transaction", async () => {
    // One shared connection: if savePiemRound yielded between BEGIN and COMMIT,
    // a second save started in that gap (a double click, a second tab) would hit
    // "cannot start a transaction within a transaction", roll back the first
    // round's rows, and leave the rest of that round half saved.
    store.seed(fixtureSnapshot());
    const [a, b] = (await store.read()).areas.map((x) => x.id);
    const day = "2026-09-13";
    const [first, second] = await Promise.allSettled([
      store.savePiemRound(day, `${day}T09:00:00Z`, [
        { areaId: a, value: 4 },
        { areaId: b, value: 11 }, // refused by the table, so this whole round goes
      ]),
      store.savePiemRound(day, `${day}T10:00:00Z`, [{ areaId: a, value: 7 }]),
    ]);
    expect(first.status).toBe("rejected");
    expect(second.status).toBe("fulfilled");

    const snap = await store.read();
    const logs = snap.piemLogs.filter((l) => l.observedOn === day);
    expect(logs.map((l) => [l.areaId, l.value, l.loggedAt])).toEqual([
      [a, 7, `${day}T10:00:00Z`],
    ]);
    expect(
      snap.piemRatings.filter((r) => r.observedOn === day).map((r) => [r.areaId, r.value]),
    ).toEqual([[a, 7]]);
  });

  it("updatePiemLogRound corrects the day's latest round in place and moves the day-view", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-16";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [{ areaId: area, value: 5 }]);
    await store.savePiemRound(day, `${day}T20:00:00Z`, [{ areaId: area, value: 8 }]);
    const before = (await store.read()).piemLogs.find(
      (l) => l.observedOn === day && l.loggedAt === `${day}T20:00:00Z`,
    )!;

    const updated = await store.updatePiemLogRound(day, `${day}T20:00:00Z`, [
      { areaId: area, value: 6 },
    ]);
    expect(updated).toBe(true);

    const snap = await store.read();
    const logs = snap.piemLogs.filter((l) => l.observedOn === day && l.areaId === area);
    // corrected, not a third round added to the day
    expect(logs).toHaveLength(2);
    const after = logs.find((l) => l.loggedAt === `${day}T20:00:00Z`)!;
    expect(after.value).toBe(6);
    // the round keeps when the person read themselves, and stays the same row
    expect(after.loggedAt).toBe(before.loggedAt);
    expect(after.id).toBe(before.id);
    // the latest round IS the day-view, so the analysis number follows the fix
    expect(
      snap.piemRatings.find((r) => r.observedOn === day && r.areaId === area)?.value,
    ).toBe(6);
  });

  it("updatePiemLogRound on an earlier round leaves the day-view on the later one", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-17";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [{ areaId: area, value: 5 }]);
    await store.savePiemRound(day, `${day}T20:00:00Z`, [{ areaId: area, value: 8 }]);

    await store.updatePiemLogRound(day, `${day}T08:00:00Z`, [{ areaId: area, value: 3 }]);

    const snap = await store.read();
    const morning = snap.piemLogs.find(
      (l) => l.observedOn === day && l.loggedAt === `${day}T08:00:00Z`,
    )!;
    expect(morning.value).toBe(3);
    expect(
      snap.piemRatings.find((r) => r.observedOn === day && r.areaId === area)?.value,
    ).toBe(8);
  });

  it("updatePiemLogRound clearing an area falls the day-view back to the previous log", async () => {
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-18";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [{ areaId: area, value: 5 }]);
    await store.savePiemRound(day, `${day}T20:00:00Z`, [{ areaId: area, value: 8 }]);

    await store.updatePiemLogRound(day, `${day}T20:00:00Z`, []);

    const snap = await store.read();
    const logs = snap.piemLogs.filter((l) => l.observedOn === day && l.areaId === area);
    expect(logs).toHaveLength(1);
    expect(logs[0].value).toBe(5);
    expect(
      snap.piemRatings.find((r) => r.observedOn === day && r.areaId === area)?.value,
    ).toBe(5);
  });

  it("updatePiemLogRound adds an area the round never had, under its own timestamp", async () => {
    store.seed(fixtureSnapshot());
    const [a, b] = (await store.read()).areas.map((x) => x.id);
    const day = "2026-09-19";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [{ areaId: a, value: 5 }]);

    await store.updatePiemLogRound(day, `${day}T08:00:00Z`, [
      { areaId: a, value: 5 },
      { areaId: b, value: 7 },
    ]);

    const snap = await store.read();
    const round = snap.piemLogs.filter((l) => l.observedOn === day);
    expect(round).toHaveLength(2);
    // the added area carries the round's timestamp, not the moment of the fix
    expect([...new Set(round.map((l) => l.loggedAt))]).toEqual([`${day}T08:00:00Z`]);
    expect(round.find((l) => l.areaId === b)?.value).toBe(7);
    expect(snap.piemRatings.find((r) => r.observedOn === day && r.areaId === b)?.value).toBe(7);
  });

  it("updatePiemLogRound emptying the last round leaves the day unrecorded, not zero", async () => {
    store.seed(fixtureSnapshot());
    const [a, b] = (await store.read()).areas.map((x) => x.id);
    const day = "2026-09-20";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [
      { areaId: a, value: 5 },
      { areaId: b, value: 7 },
    ]);

    await store.updatePiemLogRound(day, `${day}T08:00:00Z`, []);

    const snap = await store.read();
    expect(snap.piemLogs.some((l) => l.observedOn === day)).toBe(false);
    expect(snap.piemRatings.some((r) => r.observedOn === day)).toBe(false);
  });

  it("updatePiemLogRound on a round that is not there writes nothing", async () => {
    // A stale tab must not invent a reading and back-date it.
    store.seed(fixtureSnapshot());
    const area = (await store.read()).areas[0].id;
    const day = "2026-09-21";
    await store.savePiemRound(day, `${day}T08:00:00Z`, [{ areaId: area, value: 5 }]);
    const before = await store.read();

    const updated = await store.updatePiemLogRound(day, `${day}T13:00:00Z`, [
      { areaId: area, value: 9 },
    ]);
    expect(updated).toBe(false);

    const snap = await store.read();
    expect(snap.piemLogs).toEqual(before.piemLogs);
    expect(
      snap.piemRatings.find((r) => r.observedOn === day && r.areaId === area)?.value,
    ).toBe(5);
  });

  it("FixtureStore saves and corrects nothing, and says no round was updated", async () => {
    const f = new FixtureStore();
    const before = await f.read();

    await f.savePiemRound("2026-09-10", "2026-09-10T08:00:00Z", [
      { areaId: "physical", value: 4 },
    ]);
    const updated = await f.updatePiemLogRound(
      "2026-09-10",
      "2026-09-10T08:00:00Z",
      [{ areaId: "physical", value: 9 }],
    );

    expect(updated).toBe(false);
    const after = await f.read();
    expect(after.piemLogs).toEqual(before.piemLogs);
    expect(after.piemRatings).toEqual(before.piemRatings);
  });
});

describe("routines", () => {
  it("createRoutine + addStep round-trip through read()", async () => {
    const r = await store.createRoutine({
      name: "Morning",
      part: "morning",
      remind: false,
    });
    await store.addStep(r.id, { kind: "intention", prompt: "Point the day" });
    await store.addStep(r.id, { kind: "sit", prompt: "Sit" });

    const { routines, routineSteps } = await store.read();
    expect(routines.find((x) => x.id === r.id)?.name).toBe("Morning");
    const mine = routineSteps.filter((s) => s.routineId === r.id);
    expect(mine.map((s) => s.kind)).toEqual(["intention", "sit"]);
  });

  it("keeps a routine's anchor, and a blank edit clears it", async () => {
    const r = await store.createRoutine({
      name: "First action",
      part: "morning",
      anchor: "leave the pharmacy",
      remind: false,
    });
    let { routines } = await store.read();
    expect(routines.find((x) => x.id === r.id)?.anchor).toBe("leave the pharmacy");

    await store.updateRoutine(r.id, { anchor: "  " });
    ({ routines } = await store.read());
    expect(routines.find((x) => x.id === r.id)?.anchor).toBeUndefined();
  });

  it("deleteRoutine cascades its steps and their responses", async () => {
    const r = await store.createRoutine({ name: "R", part: "other", remind: false });
    const step = await store.addStep(r.id, { kind: "intention", prompt: "x" });
    await store.putStepResponse({
      stepId: step.id,
      observedOn: "2026-09-10",
      text: "hello",
    });

    await store.deleteRoutine(r.id);
    const { routineSteps, stepResponses } = await store.read();
    expect(routineSteps.some((s) => s.routineId === r.id)).toBe(false);
    expect(stepResponses.some((x) => x.stepId === step.id)).toBe(false);
  });

  it("putStepResponse upserts, and {clear:true} removes it", async () => {
    const r = await store.createRoutine({ name: "R", part: "other", remind: false });
    const step = await store.addStep(r.id, { kind: "question", prompt: "q" });

    await store.putStepResponse({ stepId: step.id, observedOn: "2026-09-10", text: "a" });
    await store.putStepResponse({ stepId: step.id, observedOn: "2026-09-10", text: "b" });
    let { stepResponses } = await store.read();
    const row = stepResponses.filter((x) => x.stepId === step.id);
    expect(row).toHaveLength(1);
    expect(row[0].text).toBe("b");

    await store.putStepResponse({ stepId: step.id, observedOn: "2026-09-10", clear: true });
    ({ stepResponses } = await store.read());
    expect(stepResponses.some((x) => x.stepId === step.id)).toBe(false);
  });

  it("the demo seed materialises the two default routines with their steps", () => {
    const seed = fixtureSnapshot();
    expect(seed.routines).toHaveLength(2);
    const morning = seed.routines.find((r) => r.part === "morning")!;
    const morningSteps = seed.routineSteps
      .filter((s) => s.routineId === morning.id)
      .map((s) => s.kind);
    expect(morningSteps).toEqual(["intention", "sit"]);
  });
});

/*
 * Session drafts — an unfinished conversation, kept while it is still going.
 *
 * These assert the SEPARATION the feature exists for, not just that a row can
 * be written: discarding a draft must leave the session and everything raised
 * in it alone, and wrapping up must write the real summary before the draft is
 * dropped. Both were verified by hand against a live database first; these are
 * the versions that stay.
 */
describe("session drafts", () => {
  /** a realistic unfinished session: a lens, real turns, a dismissed nudge */
  const live = {
    id: "live-1",
    startedAt: "2026-09-17T00:00:00Z",
    phase: "listening",
    setup: { type: "open", goal: null, target: { kind: "none" }, lean: "cognitive" },
    turns: [
      { id: "p1", speaker: "person", text: "time is slipping by", at: "2026-09-17T00:01:00Z" },
      {
        id: "t1",
        speaker: "tool",
        text: "What would it look like if it were not?",
        at: "2026-09-17T00:01:05Z",
        moveKind: "model:claude-haiku-4-5",
        moveModality: "cognitive",
      },
    ],
    personTurnCount: 1,
    nudgeShown: true,
    nudgeDismissed: true,
    closingNote: null,
    incomplete: false,
  };

  async function openSession() {
    return store.createSession({ date: "2026-09-17", summary: "", status: "in_progress" });
  }

  describe("kept model summaries (#65)", () => {
    const summary = (model: string, createdAt = "2026-09-17T00:05:00.000Z") => ({
      sessionId: "live-1",
      createdAt,
      model,
      version: 1,
      incomplete: false,
      forToday: { type: "Talk it through", goal: null, closingNote: null },
      topics: [{ label: "the clock", quote: "I keep checking the clock" }],
      openThreads: [],
      recurrence: [],
    });

    it("keeps one per session, apart from the person's own words", async () => {
      const s = await openSession();
      expect(await store.readSessionSummary(s.id)).toBeNull();

      await store.saveSessionSummary(s.id, summary("claude-test-model"));
      const back = (await store.readSessionSummary(s.id))!;
      expect(back.model).toBe("claude-test-model");
      expect(back.createdAt).toBe("2026-09-17T00:05:00.000Z");
      expect((back.summary as { topics: unknown[] }).topics).toHaveLength(1);
      // the session row's own summary (the person's words) is untouched
      const row = (await store.read()).sessions.find((x) => x.id === s.id)!;
      expect(row.summary).toBe("");
    });

    it("wrapping up again replaces the kept summary rather than piling up", async () => {
      const s = await openSession();
      await store.saveSessionSummary(s.id, summary("model-a"));
      await store.saveSessionSummary(s.id, summary("model-b", "2026-09-17T00:09:00.000Z"));
      const back = (await store.readSessionSummary(s.id))!;
      expect(back.model).toBe("model-b");
      expect(back.createdAt).toBe("2026-09-17T00:09:00.000Z");
    });

    it("refuses to keep the stub", async () => {
      const s = await openSession();
      await expect(store.saveSessionSummary(s.id, summary("stub"))).rejects.toThrow(
        /model-written/,
      );
      expect(await store.readSessionSummary(s.id)).toBeNull();
    });

    it("cannot be kept against a session that does not exist", async () => {
      await expect(
        store.saveSessionSummary("no-such-session", summary("claude-test-model")),
      ).rejects.toThrow(/no saved session/);
    });

    it("is kept against a session closed while the model was writing", async () => {
      // End session is offered at once on the wrap-up screen, so the row is
      // often closed before a live summary returns.
      const s = await openSession();
      await store.updateSession(s.id, { status: "complete", endedAt: "2026-09-17T00:06:00.000Z" });
      await store.saveSessionSummary(s.id, summary("claude-test-model"));
      expect((await store.readSessionSummary(s.id))!.model).toBe("claude-test-model");
    });

    it("is refused against an abandoned session, with a reason", async () => {
      const s = await store.createSession({ date: "2026-09-17", summary: "", status: "abandoned" });
      await expect(
        store.saveSessionSummary(s.id, summary("claude-test-model")),
      ).rejects.toThrow(/abandoned/);
      expect(await store.readSessionSummary(s.id)).toBeNull();
    });

    it("an existing database from before v15 gains the table on open", async () => {
      const file = path.join(dir, "old.db");
      const old = new SqliteStore(file);
      old.close();
      const raw = new DatabaseSync(file);
      raw.exec("DROP TABLE session_summaries");
      raw.close();

      const reopened = new SqliteStore(file);
      const s = await reopened.createSession({ date: "2026-09-17", summary: "", status: "in_progress" });
      await reopened.saveSessionSummary(s.id, summary("claude-test-model"));
      expect((await reopened.readSessionSummary(s.id))!.model).toBe("claude-test-model");
      reopened.close();
    });

    it("goes with its session when the session is deleted", async () => {
      const s = await openSession();
      await store.saveSessionSummary(s.id, summary("claude-test-model"));
      await store.deleteSession(s.id);
      expect(await store.readSessionSummary(s.id)).toBeNull();
    });

    it("the read-only fixture store keeps nothing and has nothing to show", async () => {
      const f = new FixtureStore();
      await f.saveSessionSummary();
      expect(await f.readSessionSummary()).toBeNull();
    });
  });

  it("restores the WHOLE session, not just the turns", async () => {
    const s = await openSession();
    await store.saveSessionDraft(s.id, live);

    const back = (await store.readSessionDraft(s.id))!.state as typeof live;
    expect(back.turns).toHaveLength(2);
    // the lens and the dismissed offer are the parts a turns-only save would
    // silently drop, leaving a resumed session subtly different from the one
    // that was left
    expect(back.setup.lean).toBe("cognitive");
    expect(back.nudgeDismissed).toBe(true);
    expect(back.turns[1].moveModality).toBe("cognitive");
  });

  it("keeps one draft per session, replacing it rather than piling up", async () => {
    const s = await openSession();
    await store.saveSessionDraft(s.id, live);
    await store.saveSessionDraft(s.id, { ...live, phase: "wrapping" });

    expect(await store.listSessionDraftIds()).toEqual([s.id]);
    const back = (await store.readSessionDraft(s.id))!.state as typeof live;
    expect(back.phase).toBe("wrapping");
  });

  it("DISCARDING the conversation leaves the session and its captures alone", async () => {
    const s = await openSession();
    await store.saveSessionDraft(s.id, live);
    await store.createInsight({
      text: "worth keeping an eye on",
      source: "session",
      sessionId: s.id,
      createdAt: "2026-09-17T00:02:00Z",
      observedOn: "2026-09-17",
    });

    await store.discardSessionDraft(s.id);

    const snap = await store.read();
    expect(await store.readSessionDraft(s.id)).toBeNull();
    expect(snap.sessions.some((x) => x.id === s.id)).toBe(true);
    expect((snap.insights ?? []).some((i) => i.sessionId === s.id)).toBe(true);
    // and it is still unfinished — discarding the transcript is not the same
    // as deciding the session is over
    expect(snap.sessions.find((x) => x.id === s.id)!.status).toBe("in_progress");
  });

  it("wrapping up writes the summary and only then spends the draft", async () => {
    const s = await openSession();
    await store.saveSessionDraft(s.id, live);

    await store.updateSession(s.id, {
      summary: "Talked about time slipping by",
      status: "complete",
      endedAt: "2026-09-17T00:10:00Z",
    });
    await store.discardSessionDraft(s.id);

    const snap = await store.read();
    const wrapped = snap.sessions.find((x) => x.id === s.id)!;
    expect(wrapped.summary).toBe("Talked about time slipping by");
    expect(wrapped.status).toBe("complete");
    expect(await store.readSessionDraft(s.id)).toBeNull();
  });

  it("deleting the session takes its draft with it", async () => {
    const s = await openSession();
    await store.saveSessionDraft(s.id, live);
    await store.deleteSession(s.id);
    expect(await store.readSessionDraft(s.id)).toBeNull();
    expect(await store.listSessionDraftIds()).toEqual([]);
  });

  it("a session with no draft has nothing to resume", async () => {
    const s = await openSession();
    expect(await store.readSessionDraft(s.id)).toBeNull();
  });
});
