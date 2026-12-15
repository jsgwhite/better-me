import { describe, it, expect } from "vitest";
import { NAV_GROUPS, isCurrent, type NavItem } from "./nav";

const items: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
const byLabel = (label: string) => {
  const item = items.find((i) => i.label === label);
  if (!item) throw new Error(`no rail entry ${label}`);
  return item;
};
const currentAt = (pathname: string) =>
  items.filter((i) => isCurrent(i, pathname)).map((i) => i.label);

describe("the rail", () => {
  it("lists Routines as its own entry, right after Habits (#90)", () => {
    const labels = NAV_GROUPS[0].items.map((i) => i.label);
    expect(labels).toEqual([
      "Home",
      "PIEM",
      "Habits",
      "Routines",
      "Goals",
      "Mindfulness",
      "Self talk",
    ]);
    expect(byLabel("Routines").href).toBe("/goals/routines");
  });

  it("lists the daily reading as PIEM, lit only on its own page (#92)", () => {
    expect(byLabel("PIEM").href).toBe("/piem");
    expect(currentAt("/piem")).toEqual(["PIEM"]);
    expect(currentAt("/goals/log")).toEqual(["Habits"]);
  });

  it("lights only Routines on the routines list and on a run", () => {
    expect(currentAt("/goals/routines")).toEqual(["Routines"]);
    expect(currentAt("/goals/routines/abc-123/run")).toEqual(["Routines"]);
  });

  it("still lights Habits on its own pages", () => {
    for (const p of ["/goals", "/goals/log", "/goals/habits"]) {
      expect(currentAt(p)).toEqual(["Habits"]);
    }
  });

  it("does not treat a path that merely starts with the same letters as a child", () => {
    expect(currentAt("/goals/routinesque")).toEqual(["Habits"]);
  });

  it("has one Analysis entry in place of Calendar, lit on every tab of it (#95)", () => {
    expect(items.map((i) => i.label)).not.toContain("Calendar");
    expect(byLabel("Analysis").href).toBe("/analysis");
    for (const p of ["/analysis", "/analysis/areas", "/analysis/patterns"]) {
      expect(currentAt(p)).toEqual(["Analysis"]);
    }
  });

  it("lights Home only on /", () => {
    expect(currentAt("/")).toEqual(["Home"]);
    expect(currentAt("/plans")).toEqual(["Goals"]);
  });
});
