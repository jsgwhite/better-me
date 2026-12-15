/**
 * Tests for keeping a model-written session summary (#65). Hand-written.
 *
 * The claims: only a model's reading is kept, never the stub or a fallback;
 * nothing is kept without a session row or on a read-only copy; and a failed
 * write is reported, never thrown.
 */
import { describe, expect, it } from "vitest";
import { keepSessionSummary, SummaryRefused, type SummaryStore } from "./session-summary-keep";
import { stubSummary, type SessionSummary } from "./session-summary";
import { advance, newLiveSession } from "./live-session";

function session() {
  let s = advance(newLiveSession("live-1", "2026-09-03T00:00:00.000Z"), { type: "OPEN" });
  s = advance(s, { type: "PERSON_TURN", text: "I keep checking the clock", now: "2026-09-03T00:01:00.000Z", id: "p0" });
  return s;
}

const stub = () => stubSummary({ session: session(), recurringTopics: [] });
const modelWritten = (): SessionSummary => ({ ...stub(), model: "claude-test-model" });

function fakeStore(opts: { writable?: boolean; fail?: boolean } = {}) {
  const saved: { id: string; summary: SessionSummary }[] = [];
  const store: SummaryStore = {
    writable: opts.writable ?? true,
    async saveSessionSummary(id, summary) {
      if (opts.fail) throw new Error("disk full");
      saved.push({ id, summary });
    },
  };
  return { store, saved };
}

describe("keepSessionSummary", () => {
  it("keeps a model-written summary against the session row", async () => {
    const { store, saved } = fakeStore();
    const r = await keepSessionSummary(store, "s_1", modelWritten());
    expect(r).toEqual({ kept: true });
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe("s_1");
    expect(saved[0].summary.model).toBe("claude-test-model");
  });

  it("never keeps the stub, so it can never be shown as a model's reading", async () => {
    const { store, saved } = fakeStore();
    const r = await keepSessionSummary(store, "s_1", stub());
    expect(r).toEqual({ kept: false, reason: "not a model's reading" });
    expect(saved).toHaveLength(0);
  });

  it("keeps nothing when there is no session row to keep it with", async () => {
    const { store, saved } = fakeStore();
    for (const id of [null, undefined, "", "  "]) {
      const r = await keepSessionSummary(store, id, modelWritten());
      expect(r).toEqual({ kept: false, reason: "this session was not saved" });
    }
    expect(saved).toHaveLength(0);
  });

  it("says so on a read-only copy instead of trying", async () => {
    const { store, saved } = fakeStore({ writable: false });
    const r = await keepSessionSummary(store, "s_1", modelWritten());
    expect(r).toEqual({ kept: false, reason: "this copy is running read-only" });
    expect(saved).toHaveLength(0);
  });

  it("reports a write that did not complete rather than throwing", async () => {
    const { store } = fakeStore({ fail: true });
    await expect(keepSessionSummary(store, "s_1", modelWritten())).resolves.toEqual({
      kept: false,
      reason: "the write did not complete",
    });
  });

  it("passes the store's own refusal through, so the card names the real cause", async () => {
    const store: SummaryStore = {
      writable: true,
      async saveSessionSummary() {
        throw new SummaryRefused("that session was abandoned");
      },
    };
    const r = await keepSessionSummary(store, "s_1", modelWritten());
    expect(r).toEqual({ kept: false, reason: "that session was abandoned" });
  });
});
