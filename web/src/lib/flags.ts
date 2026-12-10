/**
 * Feature flags.
 *
 * The repo had no flag mechanism; the session-workflow rebuild
 * (docs/PLAN-SESSION-WORKFLOW.md) ships each phase behind one. Flags are read
 * from the environment on the server only, once, when this module loads:
 * changing one needs a server restart. A flag gates what renders, not what
 * ships: where it is passed to a client component as a prop
 * (LIVE_SESSION_ENABLED as `liveEnabled` to the flow and routine runners,
 * SAMPLE_INPUT_ENABLED to the live session), that component's code is still
 * in the client bundle when the flag is off.
 *
 * Convention: a feature flag is ON unless its env var is exactly `"off"`. New,
 * in-progress features stay reachable in dev and CI by default and can be
 * killed in a deploy without a code change. Exception: test-only scaffolding
 * (SAMPLE_INPUT_ENABLED) is the reverse, OFF unless its env var is exactly
 * `"on"`, so it never reaches a real user by default.
 */

/** The interactive live-session turn loop (`/sessions/live`). Plan phase 1+. */
export const LIVE_SESSION_ENABLED =
  process.env.BETTER_ME_LIVE_SESSION !== "off";

/**
 * TEST-ONLY: the live session's "Sample input (test)" toggle, which drives
 * deterministic canned turns for the e2e gate. Unlike the feature flags above
 * this one is OFF unless its env var is exactly `"on"`, so test scaffolding
 * never reaches a real user by default. playwright.config.ts turns it on.
 */
export const SAMPLE_INPUT_ENABLED = process.env.BETTER_ME_SAMPLE_INPUT === "on";
