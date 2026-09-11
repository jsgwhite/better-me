import { describe, expect, it, beforeAll } from "vitest";

/**
 * The routine actions must honour a read-only store: on the fixture fallback
 * (writable === false) every write returns { saved:false } with a plain reason,
 * never a silent success. The writable ({ saved:true }) path is exercised end to
 * end by the routines e2e gate — testing it here as well would fight getStore's
 * global cache for no extra signal.
 */

// Force the read-only fixture store BEFORE the actions (and getStore) load.
process.env.BETTER_ME_STORE = "fixtures";

let actions: typeof import("./routine-actions");

beforeAll(async () => {
  actions = await import("./routine-actions");
});

describe("routine actions on a read-only store", () => {
  it("refuse to write and say why, never a silent success", async () => {
    const results = await Promise.all([
      actions.createRoutine({ name: "R", part: "other", remind: false }),
      actions.addStep("r_x", { kind: "intention", prompt: "p" }),
      actions.deleteRoutine("r_x"),
      actions.reorderRoutines(["a", "b"]),
      actions.saveStepResponse("rs_x", "2026-09-10", "hi"),
      actions.startFromDefault("morning"),
    ]);
    for (const r of results) {
      expect(r.saved).toBe(false);
      expect(r.reason).toBeTruthy();
    }
  });
});
