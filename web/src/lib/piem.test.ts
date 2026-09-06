import { describe, expect, it } from "vitest";
import {
  DEFAULT_AREAS,
  areaById,
  pickAreas,
  parseAreaParam,
  toggleArea,
  toAreaParam,
} from "./piem";

describe("DEFAULT_AREAS", () => {
  it("has four areas with unique ids, colours and icons", () => {
    expect(DEFAULT_AREAS).toHaveLength(4);
    for (const k of ["id", "colour", "icon"] as const) {
      const vals = DEFAULT_AREAS.map((a) => a[k]);
      expect(new Set(vals).size, `${k} repeats`).toBe(vals.length);
    }
    for (const a of DEFAULT_AREAS) {
      expect(a.blurb.length).toBeGreaterThan(10);
      expect(a.colour).toMatch(/^oklch\(/);
    }
  });

  it("varies only hue across the set, so no area shouts louder than another", () => {
    const parsed = DEFAULT_AREAS.map((a) =>
      a.colour.match(/oklch\(([\d.]+)% ([\d.]+) /)!.slice(1, 3).join(","),
    );
    expect(new Set(parsed).size, "lightness/chroma differ between areas").toBe(1);
  });
});

describe("selection", () => {
  it("parses the query param, dropping anything unknown or repeated", () => {
    expect(parseAreaParam("physical,emotional", DEFAULT_AREAS)).toEqual([
      "physical",
      "emotional",
    ]);
    expect(parseAreaParam("physical,nope,physical", DEFAULT_AREAS)).toEqual([
      "physical",
    ]);
    expect(parseAreaParam(undefined, DEFAULT_AREAS)).toEqual([]);
    expect(parseAreaParam("", DEFAULT_AREAS)).toEqual([]);
  });

  it("round-trips through the param", () => {
    const ids = ["emotional", "meaning"];
    expect(parseAreaParam(toAreaParam(ids), DEFAULT_AREAS)).toEqual(ids);
  });

  it("toggles without mutating, and selecting none is a real state", () => {
    const a = ["physical"];
    expect(toggleArea(a, "emotional")).toEqual(["physical", "emotional"]);
    expect(toggleArea(a, "physical")).toEqual([]);
    expect(a).toEqual(["physical"]);
  });

  it("picks in display order however the ids were given", () => {
    const got = pickAreas(DEFAULT_AREAS, ["meaning", "physical"]);
    expect(got.map((a) => a.id)).toEqual(["physical", "meaning"]);
    expect(pickAreas(DEFAULT_AREAS, ["nope"])).toEqual([]);
  });

  it("looks one up by id", () => {
    expect(areaById(DEFAULT_AREAS, "emotional")?.name).toBe("Emotional");
    expect(areaById(DEFAULT_AREAS, "nope")).toBeUndefined();
  });
});
