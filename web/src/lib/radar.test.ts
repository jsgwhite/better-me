import { describe, expect, it } from "vitest";
import {
  previousReadingDay,
  radarPoint,
  radarShape,
  readingFor,
  ringPoints,
  spokeAngle,
} from "./radar";

const frame = { cx: 100, cy: 100, radius: 80 };

describe("radarPoint", () => {
  it("puts spoke 0 straight up and goes clockwise", () => {
    expect(spokeAngle(0, 4)).toBeCloseTo(-Math.PI / 2);
    expect(radarPoint(0, 4, 10, frame)).toEqual({ x: 100, y: 20 });
    expect(radarPoint(1, 4, 10, frame)).toEqual({ x: 180, y: 100 });
    expect(radarPoint(2, 4, 10, frame)).toEqual({ x: 100, y: 180 });
    expect(radarPoint(3, 4, 10, frame)).toEqual({ x: 20, y: 100 });
  });

  it("scales the value to the radius: 5 is half way out", () => {
    expect(radarPoint(1, 4, 5, frame)).toEqual({ x: 140, y: 100 });
  });

  it("0 is the centre and out-of-range values are clamped to the chart", () => {
    expect(radarPoint(0, 4, 0, frame)).toEqual({ x: 100, y: 100 });
    expect(radarPoint(0, 4, 14, frame)).toEqual({ x: 100, y: 20 });
    expect(radarPoint(0, 4, -3, frame)).toEqual({ x: 100, y: 100 });
  });
});

describe("ringPoints", () => {
  it("draws one corner per spoke", () => {
    expect(ringPoints(10, 4, frame)).toBe("100,20 180,100 100,180 20,100");
  });
});

describe("radarShape", () => {
  it("a full reading is one closed polygon, filled and outlined", () => {
    const s = radarShape([10, 5, 10, 5], frame);
    expect(s.complete).toBe(true);
    expect(s.fill).toBe("M100,20L140,100L100,180L60,100Z");
    expect(s.outline).toBe(s.fill);
  });

  it("a missing area has no point and is never drawn as zero", () => {
    const s = radarShape([10, null, 10, 5], frame);
    expect(s.complete).toBe(false);
    expect(s.points[1]).toBeNull();
    // nothing reaches the centre along spoke 1, and no line crosses it:
    // only the pairs (2,3) and (3,0) are joined
    expect(s.outline).toBe("M100,180L60,100M60,100L100,20");
    expect(s.fill).toBe("M100,100L100,180L60,100ZM100,100L60,100L100,20Z");
  });

  it("areas with no neighbour that has a value get a point only", () => {
    const s = radarShape([7, null, 4, null], frame);
    expect(s.points.filter(Boolean)).toHaveLength(2);
    expect(s.outline).toBe("");
    expect(s.fill).toBe("");
  });

  it("no reading at all draws nothing", () => {
    const s = radarShape([null, null, null, null], frame);
    expect(s.points.every((p) => p === null)).toBe(true);
    expect(s.fill).toBe("");
    expect(s.outline).toBe("");
    expect(s.complete).toBe(false);
  });

  it("treats a non-finite value as missing", () => {
    expect(radarShape([Number.NaN, 5, 5], frame).points[0]).toBeNull();
  });

  it("joins two spokes once, not twice", () => {
    const s = radarShape([10, 10], frame);
    expect(s.outline).toBe("M100,20L100,180");
  });
});

describe("readingFor and previousReadingDay", () => {
  const ratings = [
    { observedOn: "2026-08-25", areaId: "physical", value: 7 },
    { observedOn: "2026-08-25", areaId: "meaning", value: 4 },
    { observedOn: "2026-08-22", areaId: "emotional", value: 6 },
    { observedOn: "2026-08-20", areaId: "physical", value: 3 },
    { observedOn: "2026-08-23", areaId: "retired-area", value: 9 },
  ];
  const ids = ["physical", "intellectual", "emotional", "meaning"];

  it("gives one value per area in order, null where there is none", () => {
    expect(readingFor(ids, ratings, "2026-08-25")).toEqual([7, null, null, 4]);
    expect(readingFor(ids, ratings, "2026-08-24")).toEqual([null, null, null, null]);
  });

  it("previous reading is the last earlier day with a reading for these areas", () => {
    // 08-23 only has a rating for an area that is not shown, so it is skipped
    expect(previousReadingDay(ids, ratings, "2026-08-25")).toBe("2026-08-22");
    expect(previousReadingDay(ids, ratings, "2026-08-20")).toBeNull();
  });
});
