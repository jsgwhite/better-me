/**
 * Tests for captureText — the one validator every insight capture shares.
 *
 * Hand-written, one claim per test, same rule as the rest of the suite: the
 * refusal must carry a reason, and the acceptance must trim, because both
 * halves are user-visible.
 */
import { describe, expect, it } from "vitest";
import { captureText } from "./capture";

describe("captureText", () => {
  it("accepts non-empty text and returns it trimmed", () => {
    const verdict = captureText("  noticing the breath  ");
    if (!verdict.ok) throw new Error("expected a save");
    expect(verdict.text).toBe("noticing the breath");
  });

  it("refuses empty input with a reason", () => {
    const verdict = captureText("");
    if (verdict.ok) throw new Error("expected a refusal");
    expect(verdict.reason).toBeTruthy();
  });

  it("refuses whitespace-only input — spaces are not an insight", () => {
    const verdict = captureText("   \n\t  ");
    if (verdict.ok) throw new Error("expected a refusal");
    expect(verdict.reason).toBeTruthy();
  });

  it("trims leading and trailing whitespace from a real thought", () => {
    const verdict = captureText("\n shoulders held tight \n");
    if (!verdict.ok) throw new Error("expected a save");
    expect(verdict.text).toBe("shoulders held tight");
  });
});
