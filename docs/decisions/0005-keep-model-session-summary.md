# 0005. Keep the model's session summary in its own table

- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** agent (worker, claude-opus-5-5, issue #65)
- **Confidence:** high
- **Review:** accepted by Jason on 2026-12-16

## Context

When a live session wraps up, `/api/session-summary` returns a structured
`SessionSummary` (topics quoting the person's own words, open threads, where a
topic came up before). It was shown once and lost. Issue #65 asks for it to be
kept and shown on `/sessions/[id]`, labelled as the model's reading, and never
to keep the deterministic stub as if a model wrote it.

`sessions.summary` already exists, but it holds the person's own words (the
wrap-up writes `personTranscript`), and the session page shows it under "What
you said". The route runs in three modes: stub (default, CI), live with no key
(stub, `fellBack`), and live (a model call that is strictly parsed, or the stub
on any error, `fellBack`). The stub carries `model: "stub"`.

## Options considered

1. **A new table `session_summaries` (chosen).** One row per session, keyed by
   `session_id` with `ON DELETE CASCADE`, holding `model`, `created_at` and the
   whole summary as JSON. The person's words and the model's reading are kept
   in different places, so they cannot be confused; a session with no model
   summary simply has no row; it follows the `session_drafts` precedent; and
   the `Session` type the rest of the app reads does not change.
2. A `model_summary_json` column on `sessions` via `addColumn`. Smaller, but a
   migrated column cannot carry the FK, every session read would carry the
   blob, and a nullable column next to `summary` invites mixing them up.
3. Overwrite `sessions.summary` with the model text. Rejected: it destroys the
   person's own words and would show a model's reading under "What you said".
4. Keep it as a Reading (`readings`, `bodyOrigin: "session-summary"`).
   Rejected: that is a person's explicit "save as a reading" action, and doing
   it automatically would fill their library without asking.

## Decision

Add `session_summaries` (`SCHEMA_VERSION` 13 to 14, `CREATE TABLE IF NOT
EXISTS`, so an existing database gains it on open). The summary route keeps a
summary only after a successful, strictly parsed model call, against the
session row id the client sends (`storeId`). The gate is in code twice:
`lib/session-summary-keep.ts` refuses the stub, a fallback, a missing row id
and a read-only copy, and the store's `saveSessionSummary` throws on a stub.
A failed write is reported (`kept: false`, a reason) and never thrown, since
the summary has already been shown. On the way out, `storedSessionSummary`
checks the shape and refuses a stub or unknown version, so the page shows no
model reading rather than a half-understood one. Wrapping the same session up
again replaces the row.

## Consequences

- `/sessions/[id]` shows "The model's reading" only when one was kept; the
  wrap-up card now says "Kept with this session." or "Not kept: reason."
  instead of "Not saved yet."
- Sessions wrapped up before this change have no kept summary. Nothing is
  backfilled: generating one later would be a different reading at a different
  time, not the one shown at wrap-up.
- CI cannot drive the live path (it never calls a model). Unit tests cover the
  gate, the store round trip and the read-back check; e2e covers the wiring
  (`storeId` sent) and that a stub is never kept.
- Revisit if: a person should be able to delete or re-run a kept summary, or
  summaries need to be searchable across sessions (then a column per field may
  beat one JSON blob).
