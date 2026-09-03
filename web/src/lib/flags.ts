/**
 * Feature flags.
 *
 * The repo had no flag mechanism; the session-workflow rebuild
 * (docs/PLAN-SESSION-WORKFLOW.md) ships each phase behind one. Flags are read
 * from the environment at build/request time — server-only, so a disabled
 * feature ships no client code for itself.
 *
 * Convention: a flag is ON unless its env var is exactly `"off"`. New,
 * in-progress features stay reachable in dev and CI by default and can be
 * killed in a deploy without a code change.
 */

/** The interactive live-session turn loop (`/sessions/live`). Plan phase 1+. */
export const LIVE_SESSION_ENABLED =
  process.env.BETTER_ME_LIVE_SESSION !== "off";
