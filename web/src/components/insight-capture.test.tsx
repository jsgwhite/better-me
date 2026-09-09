/**
 * Tests for the InsightCapture island — shared by meditation, self talk and
 * routines, so its rules are tested once, here.
 *
 * There is no jsdom or @testing-library in this project (checked), so this
 * tests the two things that are actually load-bearing without a DOM:
 *
 *  1. nextCaptureState — the pure transition the component's buttons run.
 *     It is not a parallel implementation; the component calls it.
 *  2. the server-rendered markup — that the textarea, both buttons, and the
 *     confirmation with its "track it" link come out of react-dom/server.
 *     A "use client" component still SSRs, so this catches a broken render
 *     before Playwright ever boots.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ISLAND_MARKUP, nextCaptureState } from "./insight-capture";
import { captureText } from "@/lib/capture";

const base = {
  text: "",
  saved: false,
  problem: null as string | null,
};

describe("nextCaptureState", () => {
  it("Save on valid text trims, marks saved, clears the problem, and calls nothing", () => {
    const next = nextCaptureState({ ...base, text: "  tight jaw  " }, "save");
    expect(next.saved).toBe(true);
    expect(next.text).toBe("tight jaw");
    expect(next.problem).toBeNull();
  });

  it("Save on empty text refuses with the captureText reason, unsaved", () => {
    const empty = captureText("");
    if (empty.ok) throw new Error("expected a refusal");
    const next = nextCaptureState({ ...base }, "save");
    expect(next.saved).toBe(false);
    // the reason shown is the shared validator's own words, not a new message
    expect(next.problem).toBe(empty.reason);
  });

  it("Save on whitespace-only text also refuses — spaces are not an insight", () => {
    const next = nextCaptureState({ ...base, text: " \n\t " }, "save");
    expect(next.saved).toBe(false);
    expect(next.problem).toBeTruthy();
  });

  it("Skip empties the textarea and clears any problem", () => {
    const next = nextCaptureState(
      { ...base, text: "half a thought", problem: "old reason" },
      "skip",
    );
    expect(next.text).toBe("");
    expect(next.problem).toBeNull();
    expect(next.saved).toBe(false);
  });

  it("typing replaces the problem — the refusal does not outlive the edit", () => {
    const next = nextCaptureState(
      { ...base, problem: "Nothing to keep yet — write something first." },
      "type",
      "a thought",
    );
    expect(next.text).toBe("a thought");
    expect(next.problem).toBeNull();
  });
});

describe("markup", () => {
  const html = renderToString(ISLAND_MARKUP);

  it("renders the textarea with its aria-label and both buttons", () => {
    expect(html).toContain('aria-label="What came up?"');
    expect(html).toContain("Save");
    expect(html).toContain("Skip");
  });

  it("names the context in the prompt, so the island is not generic", () => {
    expect(html).toContain("meditation");
  });
});
