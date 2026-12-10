/**
 * The live session's "Sample input (test)" control is test scaffolding: it
 * must only render when the host passes `sampleInput` (which /sessions/live
 * does only when BETTER_ME_SAMPLE_INPUT=on — see lib/flags.ts). flags.test.ts
 * covers the flag's value; this covers the component actually honouring it,
 * so a change that renders the toggle unconditionally fails a gate.
 *
 * No jsdom here (see insight-capture.test.tsx), so this checks the
 * server-rendered markup. It deliberately says nothing about the "Add a
 * sample turn" button: that renders only in the person's turn AND with the
 * toggle ticked, and server rendering reaches neither, so an absence check
 * here would pass whatever the guard said. The e2e gate exercises it.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { SessionTurnLoop, type SessionTurnLoopProps } from "./session-turn-loop";

const base: SessionTurnLoopProps = {
  bridge: null,
  isFirstSession: false,
  orientation: [],
  recurringTopics: [],
};

const TOGGLE = "Sample input (test)";

describe("SessionTurnLoop sample-input scaffolding", () => {
  it("hides the toggle when sampleInput is unset", () => {
    const html = renderToString(<SessionTurnLoop {...base} />);
    expect(html).not.toContain(TOGGLE);
  });

  it("hides the toggle when sampleInput is false", () => {
    const html = renderToString(<SessionTurnLoop {...base} sampleInput={false} />);
    expect(html).not.toContain(TOGGLE);
  });

  it("shows the toggle when sampleInput is true", () => {
    const html = renderToString(<SessionTurnLoop {...base} sampleInput />);
    expect(html).toContain(TOGGLE);
  });
});
