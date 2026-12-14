import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PiemLog } from "@/lib/store/types";

/**
 * The server guard in savePiemReading (#84): an exact repeat of the day's
 * latest round, within 10 minutes of it, is refused with a plain reason and
 * writes nothing. After the window, the same values are a new reading.
 *
 * The store is an in-memory stand-in so the test controls the clock and the
 * history; the real SQLite append is covered by store.test.ts and the e2e.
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
};

vi.mock("@/lib/store", () => ({ getStore: () => store }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { savePiemReading } = await import("./piem-actions");

const DAY = "2026-09-10";
const fives = ["p", "i", "e", "m"].map((areaId) => ({ areaId, value: 5 }));

beforeEach(() => {
  logs.length = 0;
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
});
