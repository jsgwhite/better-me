import { describe, expect, it } from "vitest";
import { PIEM_DUPLICATE_WINDOW_MS, recentDuplicateRound } from "./piem-rounds";
import type { PiemLog } from "@/lib/store/types";

const DAY = "2026-09-10";
const AT = "2026-09-10T11:01:00.000Z";
const atMs = Date.parse(AT);
const min = 60_000;

function round(loggedAt: string, values: Record<string, number>, observedOn = DAY): PiemLog[] {
  return Object.entries(values).map(([areaId, value]) => ({
    id: `${loggedAt}-${areaId}`,
    areaId,
    observedOn,
    value,
    loggedAt,
  }));
}

const fives = [
  { areaId: "p", value: 5 },
  { areaId: "i", value: 5 },
  { areaId: "e", value: 5 },
  { areaId: "m", value: 5 },
];
const saved = round(AT, { p: 5, i: 5, e: 5, m: 5 });

describe("recentDuplicateRound", () => {
  it("the window is ten minutes", () => {
    expect(PIEM_DUPLICATE_WINDOW_MS).toBe(10 * min);
  });

  it("identical values 9 minutes after the latest round are a repeat", () => {
    expect(recentDuplicateRound(saved, DAY, fives, atMs + 9 * min)).toEqual({ at: AT });
  });

  it("identical values 11 minutes after are a new reading", () => {
    expect(recentDuplicateRound(saved, DAY, fives, atMs + 11 * min)).toBeNull();
  });

  it("exactly at the window edge is a new reading", () => {
    expect(recentDuplicateRound(saved, DAY, fives, atMs + 10 * min)).toBeNull();
  });

  it("one changed value is a new reading", () => {
    const changed = fives.map((r) => (r.areaId === "e" ? { ...r, value: 6 } : r));
    expect(recentDuplicateRound(saved, DAY, changed, atMs + min)).toBeNull();
  });

  it("a different set of areas is a new reading, even with matching values", () => {
    expect(recentDuplicateRound(saved, DAY, fives.slice(0, 3), atMs + min)).toBeNull();
    const one = round(AT, { p: 5 });
    expect(recentDuplicateRound(one, DAY, fives, atMs + min)).toBeNull();
  });

  it("compares only against the latest round of that day", () => {
    const later = "2026-09-10T11:05:00.000Z";
    const logs = [...saved, ...round(later, { p: 7, i: 5, e: 5, m: 5 })];
    // matches the 11:01 round, but 11:05 is the latest, so it is a new reading
    expect(recentDuplicateRound(logs, DAY, fives, atMs + 6 * min)).toBeNull();
    const sevens = fives.map((r) => (r.areaId === "p" ? { ...r, value: 7 } : r));
    expect(recentDuplicateRound(logs, DAY, sevens, atMs + 6 * min)).toEqual({ at: later });
  });

  it("a round saved for another day does not count", () => {
    expect(recentDuplicateRound(saved, "2026-09-11", fives, atMs + min)).toBeNull();
  });

  it("nothing saved, or nothing filled, is never a repeat", () => {
    expect(recentDuplicateRound([], DAY, fives, atMs)).toBeNull();
    expect(recentDuplicateRound(saved, DAY, [], atMs + min)).toBeNull();
  });
});
