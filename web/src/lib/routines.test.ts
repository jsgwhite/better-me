import { describe, expect, it } from "vitest";
import { anchorLine, untrackedLine } from "./routines";

describe("anchorLine", () => {
  it("phrases the cue as 'After …'", () => {
    expect(anchorLine("the pharmacy visit")).toBe("After the pharmacy visit");
  });

  it("does not double an 'after' the person typed themselves", () => {
    expect(anchorLine("After I leave the pharmacy")).toBe("After I leave the pharmacy");
  });

  it("shows nothing for a missing or blank anchor", () => {
    expect(anchorLine(undefined)).toBeNull();
    expect(anchorLine("   ")).toBeNull();
  });
});

describe("untrackedLine", () => {
  it("is null when every routine can be read from the data", () => {
    expect(untrackedLine([])).toBeNull();
  });

  it("says 'today' by default and 'tonight' when asked (before 04:00)", () => {
    expect(untrackedLine(["Just sit"])).toMatch(/whether it was run today\.$/);
    expect(untrackedLine(["Just sit", "Talk"], "tonight")).toMatch(
      /whether they were run tonight\.$/,
    );
  });
});
