import { describe, expect, it } from "vitest";
import { ROUTINE_NOTE_ABOVE, routineMayBeALot, routineSizeNote } from "./routine-size";

describe("routine size note", () => {
  it("stays quiet up to and including 7 habits", () => {
    expect(ROUTINE_NOTE_ABOVE).toBe(7);
    expect(routineMayBeALot(0)).toBe(false);
    expect(routineMayBeALot(7)).toBe(false);
  });

  it("shows past 7 habits, and leaves the call to the person", () => {
    expect(routineMayBeALot(8)).toBe(true);
    const note = routineSizeNote(8);
    expect(note).toContain("8 habits");
    expect(note).toContain("your call");
  });
});
