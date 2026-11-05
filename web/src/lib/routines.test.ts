import { describe, expect, it } from "vitest";
import { anchorLine } from "./routines";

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
