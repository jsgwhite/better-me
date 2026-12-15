import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PiemLog } from "@/lib/store/types";

/**
 * The server actions over the PIEM history — the parts that are the action's
 * own business, not the store's:
 *
 *  - savePiemReading refuses an exact repeat of the day's latest round within
 *    10 minutes (#84) and sends a save as ONE round call, so a half-written
 *    round cannot reach the disk.
 *  - updatePiemReading corrects a round in place and, when it cannot do the job
 *    (a read-only copy, a round that is no longer there), says so plainly
 *    instead of reporting a save that did not happen.
 *
 * The in-place write and the day-view recompute are SQLite's, covered by
 * store.test.ts; the stand-in here only reflects enough of it to test what the
 * action returns.
 */

const logs: PiemLog[] = [];
const store = {
  writable: true,
  read: vi.fn(async () => ({ piemLogs: logs })),
  addPiemLog: vi.fn(async (e: Omit<PiemLog, "id">) => {
    const row = { ...e, id: `l${logs.length}` };
    logs.push(row);
    return row;
  }),
  putPiem: vi.fn(async () => {}),
  // The real one is one transaction; the stand-in just has to land the rows.
  savePiemRound: vi.fn(
    async (
      observedOn: string,
      loggedAt: string,
      readings: { areaId: string; value: number }[],
    ) => {
      for (const r of readings) {
        logs.push({
          id: `l${logs.length}`,
          areaId: r.areaId,
          observedOn,
          value: r.value,
          loggedAt,
        });
      }
    },
  ),
  // The store's rule in miniature: a (observedOn, loggedAt) pair with no rows
  // is not a round the person gave, so nothing changes and false comes back.
  // What the real one writes is store.test.ts's business, not this file's.
  updatePiemLogRound: vi.fn(
    async (
      observedOn: string,
      loggedAt: string,
      readings: { areaId: string; value: number }[],
    ) => {
      const round = logs.filter(
        (l) => l.observedOn === observedOn && l.loggedAt === loggedAt,
      );
      if (round.length === 0) return false;
      const wanted = new Map(readings.map((r) => [r.areaId, r.value]));
      for (const row of round) {
        const value = wanted.get(row.areaId);
        if (value === undefined) logs.splice(logs.indexOf(row), 1);
        else row.value = value;
      }
      return true;
    },
  ),
};

vi.mock("@/lib/store", () => ({ getStore: () => store }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { savePiemReading, updatePiemReading } = await import("./piem-actions");

const DAY = "2026-09-10";
const fives = ["p", "i", "e", "m"].map((areaId) => ({ areaId, value: 5 }));

beforeEach(() => {
  logs.length = 0;
  store.writable = true;
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-10T11:01:00.000Z"));
});
afterEach(() => vi.useRealTimers());

describe("savePiemReading duplicate guard", () => {
  it("refuses the same values 9 minutes later, says why, and writes nothing", async () => {
    expect((await savePiemReading(DAY, fives)).saved).toBe(true);
    expect(logs).toHaveLength(4);

    vi.setSystemTime(new Date("2026-09-10T11:10:00.000Z"));
    const again = await savePiemReading(DAY, fives);
    expect(again.saved).toBe(false);
    expect(again.reason).toMatch(/same as the reading saved less than 10 minutes ago/);
    expect(logs).toHaveLength(4);
  });

  it("saves the same values 11 minutes later as a new reading", async () => {
    await savePiemReading(DAY, fives);
    vi.setSystemTime(new Date("2026-09-10T11:12:00.000Z"));
    const again = await savePiemReading(DAY, fives);
    expect(again.saved).toBe(true);
    expect(logs).toHaveLength(8);
  });

  it("saves a changed value straight away", async () => {
    await savePiemReading(DAY, fives);
    vi.setSystemTime(new Date("2026-09-10T11:02:00.000Z"));
    const changed = fives.map((r) => (r.areaId === "m" ? { ...r, value: 6 } : r));
    expect((await savePiemReading(DAY, changed)).saved).toBe(true);
    expect(logs).toHaveLength(8);
  });

  it("sends a round to the store as one call, not an area by area loop", async () => {
    const res = await savePiemReading(DAY, fives);
    expect(store.savePiemRound).toHaveBeenCalledTimes(1);
    expect(store.savePiemRound).toHaveBeenCalledWith(DAY, res.loggedAt, fives);
    // every area of it carries the timestamp the action returned
    expect([...new Set(logs.map((l) => l.loggedAt))]).toEqual([res.loggedAt]);
  });

  it("says so on a read-only copy, and writes nothing", async () => {
    store.writable = false;
    expect(await savePiemReading(DAY, fives)).toEqual({
      saved: false,
      reason: "this copy is running read-only",
    });
    expect(logs).toHaveLength(0);
  });
});

describe("updatePiemReading", () => {
  it("corrects the named round in place, keeping its timestamp", async () => {
    const saved = await savePiemReading(DAY, fives);
    const at = saved.loggedAt!;
    const corrected = fives.map((r) => (r.areaId === "m" ? { ...r, value: 7 } : r));

    expect((await updatePiemReading(DAY, at, corrected)).saved).toBe(true);
    expect(store.updatePiemLogRound).toHaveBeenCalledWith(DAY, at, corrected);

    // the round was fixed, not followed by a second one
    expect(logs).toHaveLength(4);
    expect(logs.find((l) => l.areaId === "m")?.value).toBe(7);
    expect([...new Set(logs.map((l) => l.loggedAt))]).toEqual([at]);
  });

  it("says the round is gone rather than inventing it back", async () => {
    await savePiemReading(DAY, fives);

    const res = await updatePiemReading(DAY, "2026-09-10T09:00:00.000Z", fives);
    expect(res.saved).toBe(false);
    expect(res.reason).toMatch(/not there any more/);
    expect(logs).toHaveLength(4);
  });

  it("says so on a read-only copy, and writes nothing", async () => {
    store.writable = false;
    expect(await updatePiemReading(DAY, "2026-09-10T09:00:00.000Z", fives)).toEqual({
      saved: false,
      reason: "this copy is running read-only",
    });
    expect(store.updatePiemLogRound).not.toHaveBeenCalled();
    expect(logs).toHaveLength(0);
  });
});
