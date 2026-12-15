# 0003. Edit a saved PIEM round in place

- **Status:** accepted
- **Date:** 2026-12-11
- **Decided by:** agent (worker, Claude Opus 5.5, issue #85), at Jason's request
- **Confidence:** high on the rule, medium on "no audit trail"
- **Review:** accepted by Jason on 2026-12-12

## Context

The PIEM reading (one 1-10 value per area) is stored twice:

- `piem_logs` keeps every save as timestamped rows. A "round" is every row
  sharing one `(observed_on, logged_at)` pair: `savePiemReading` stamps all
  areas of one Save with the same `loggedAt`, and `deletePiemLogRound` already
  uses that pair as the round's key.
- `piem_ratings` is the one-value-per-area-per-day view that analysis reads
  (`correlation.ts`, `piem-summary.ts`). It holds the latest reading for the
  day.

`docs/PLAN-ROUTINES-PHASE2.md` D1 made `piem_logs` append-only: "a timestamped
observation, never overwritten", and the comment above `piem_logs` in
`web/src/lib/store/schema.ts` says the same. As a result, Edit today saves a
new round with a new timestamp, so a typo stays in the history and the
corrected value appears as a second reading.

Jason has explicitly overridden the append-only rule for PIEM rounds: an
accidentally wrong value must be fixable. The reasoning is that a mistyped
value is not an observation the person made, so keeping it is not honesty, it
is keeping an error. A wrong value that stays in history also stays in
`piem_ratings` whenever it is the day's latest round, and so in the analysis.

## Options considered

1. **Keep append-only; Edit saves a new round (today).** Rejected by Jason:
   the wrong value is never removed and a second, invented-looking timestamp
   is added.
2. **Edit in place, keep an audit trail** (a `piem_log_edits` table or a
   `previous_value` column). Rejected for now: it is a schema change, it adds a
   history nobody has asked to see, and it keeps the very value the person
   wanted gone. It can be added later without undoing this rule.
3. **Edit in place, no audit trail.** Chosen. The round keeps its identity and
   its time; only the values the person corrected change.
4. **Delete the round and save a new one.** Rejected: same effect as option 1
   on the timestamp, and a failure between the two writes loses the reading.

## Decision

Edit corrects a saved round in place:

- Edit updates the `value` of that round's existing `piem_logs` rows,
  identified by `(observed_on, logged_at)` and `area_id`. The original
  `logged_at` is kept: the round still records when the person actually read
  themselves. No new round is created.
- An area left empty in the original round and filled during the edit is
  inserted with the round's original `logged_at`. An area cleared during the
  edit has its row deleted. A round with no areas left is deleted, as
  `deletePiemLogRound` does today.
- For each area the edit touched, `piem_ratings` for that day is recomputed
  as the latest `piem_logs` value by `logged_at`, exactly as
  `deletePiemLogRound` already does. It is not blindly upserted with the
  edited value: editing an earlier round of the day must not replace a later
  round's reading in the day-view. If no log is left for that area and day,
  the `piem_ratings` row is deleted, so the day stays unrecorded, never zero.
- All writes for one edit run in one transaction.
- No audit trail is kept. The previous value is overwritten.
- Saving a new round (the Save button on today's boxes) is unchanged and still
  appends.
- No schema change: `piem_logs` and `piem_ratings` already have the columns
  this needs, so `SCHEMA_VERSION` does not move.

This supersedes, for PIEM only:

- the "never overwritten" wording in `docs/PLAN-ROUTINES-PHASE2.md` D1, and
- the comment above `piem_logs` (and the `piem_ratings` note) in
  `web/src/lib/store/schema.ts` around line 135, plus the matching comments
  in `web/src/components/piem-quick-entry.tsx` and `web/src/app/piem-actions.ts`.

Those comments are updated when the edit is implemented, not in this record's
PR. `entry_logs` (habit rounds) keeps its append-only rule; this record says
nothing about it.

## Consequences

- Analysis changes after an edit. Correlation and the area summary read
  `piem_ratings`, so correcting the day's latest round changes the numbers
  they show. That is the intent: the analysis should reflect the corrected
  value, not the typo.
- Editing an earlier round of a day changes only the history, not the
  day-view, because the later round is still the latest.
- The history no longer proves what was first typed. If Jason later wants to
  see corrections, add an additive edits table (option 2) in a new record.
- The implementation needs a store method alongside `deletePiemLogRound`
  (for example `updatePiemLogRound(observedOn, loggedAt, readings)`) with unit
  tests for: an in-place value change keeps `logged_at`; editing an earlier
  round leaves the day-view on the later round; clearing the last area
  removes the `piem_ratings` row.
- Revisit if PIEM rounds ever sync between devices, where an in-place edit
  would need conflict handling that an append does not.
