/**
 * The live session's test-only "Sample input (test)" toggle must not reach a
 * real user: it renders only when the host passes `sampleInput`, and the host
 * passes SAMPLE_INPUT_ENABLED, which is off unless the env var is "on".
 *
 * There is no jsdom here, so this checks the server-rendered markup (a
 * "use client" component still SSRs).
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { SessionTurnLoop } from "./session-turn-loop";

const props = {
  bridge: null,
  isFirstSession: true,
  orientation: [] as readonly string[],
  recurringTopics: [],
};

describe("SessionTurnLoop sample-input toggle", () => {
  it("is hidden when sampleInput is false", () => {
    const html = renderToString(<SessionTurnLoop {...props} sampleInput={false} />);
    expect(html).not.toContain("Sample input");
  });

  it("is hidden by default (the prop is omitted)", () => {
    const html = renderToString(<SessionTurnLoop {...props} />);
    expect(html).not.toContain("Sample input");
  });

  it("is shown when sampleInput is true", () => {
    const html = renderToString(<SessionTurnLoop {...props} sampleInput />);
    expect(html).toContain("Sample input (test)");
  });
});
