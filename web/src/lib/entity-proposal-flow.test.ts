import { describe, it, expect, vi } from "vitest";
import { proposeEntities } from "./entity-proposal-flow";

const base = {
  goals: [{ id: "g1", statement: "Sleep better" }],
  habits: [{ id: "m1", name: "Sleep hours", valueKind: "quantity" as const }],
  todayIso: "2026-10-09",
};

describe("proposeEntities", () => {
  it("never calls the model for distress text", async () => {
    const callModel = vi.fn();
    const r = await proposeEntities({ ...base, text: "everyone would be better off without me", callModel });
    expect(r).toEqual({ ok: false, reason: "distress" });
    expect(callModel).not.toHaveBeenCalled();
  });

  it("returns a validated proposal", async () => {
    const callModel = vi.fn().mockResolvedValue({
      text: JSON.stringify({ items: [{ ref: "n1", kind: "habit", name: "Stretching", valueKind: "bool" }], questions: [] }),
      model: "m",
    });
    const r = await proposeEntities({ ...base, text: "track stretching every day", callModel });
    expect(r.ok && r.proposal.items).toHaveLength(1);
    expect(callModel).toHaveBeenCalledTimes(1);
  });

  it("reports a rejected answer without a fallback", async () => {
    const callModel = vi.fn().mockResolvedValue({ text: "sure! here you go", model: "m" });
    const r = await proposeEntities({ ...base, text: "track stretching every day", callModel });
    expect(r).toMatchObject({ ok: false, reason: "shape" });
  });
});
