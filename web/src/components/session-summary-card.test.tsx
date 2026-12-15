/**
 * The summary card says whether the summary is kept with the session (#65).
 * Hand-written.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { SessionSummaryCard } from "./session-summary-card";
import type { SessionSummary } from "@/lib/session-summary";

const summary = (model: string): SessionSummary => ({
  sessionId: "live-1",
  createdAt: "2026-09-17T00:05:00.000Z",
  model,
  version: 1,
  incomplete: false,
  forToday: { type: "Talk it through", goal: null, closingNote: null },
  topics: [{ label: "the clock", quote: "I keep checking the clock" }],
  openThreads: [],
  recurrence: [],
});

describe("SessionSummaryCard", () => {
  it("names the model and says a kept summary is kept", () => {
    const html = renderToString(<SessionSummaryCard summary={summary("claude-test-model")} kept />);
    expect(html).toContain("Written by claude-test-model.");
    expect(html).toContain("Kept with this session.");
    expect(html).not.toContain("Not kept");
  });

  it("says the stub is not kept, and why", () => {
    const html = renderToString(
      <SessionSummaryCard summary={summary("stub")} kept={false} notKeptReason="not a model's reading" />,
    );
    expect(html).toMatch(/Generated locally without a model/);
    expect(html).toMatch(/Not kept: not a model(&#x27;|')s reading\./);
    expect(html).not.toContain("Kept with this session.");
  });

  it("says not kept without inventing a reason when none was given", () => {
    const html = renderToString(<SessionSummaryCard summary={summary("claude-test-model")} kept={false} />);
    expect(html).toContain("Not kept.");
  });
});
