# Better-me — Routines Phase 2 plan

A PR-by-PR plan for the owner's five-feature review batch. Read before coding:
this plan was written against the committed `feature/routines` code (SCHEMA_VERSION
"7") and cites the exact files each PR touches.

Conventions carried from the codebase (every PR obeys these):

- **Server-component-first.** Pages that read mutable data keep `export const dynamic = "force-dynamic"`.
- **Actions return `{ saved, reason? }` (or `WriteResult` with `id`), never throw**,
  check `store.writable`, then `revalidatePath`. See `web/src/app/goals/actions.ts`.
- **`FixtureStore` implements every new store method as a read-only no-op**
  (`web/src/lib/store/fixture-store.ts`); new `Snapshot` arrays default to `[]`
  everywhere they are constructed (fixture snapshot, `seed()` uses `data.x ?? []`).
- **Schema changes are additive + data-preserving** — mirror the `migrate()`
  ADD-COLUMN / `CREATE TABLE IF NOT EXISTS` pattern in `sqlite-store.ts`
  (`web/src/lib/store/schema.ts` + `migrate()` around line 56). Bump `SCHEMA_VERSION`.
- **Honesty gate G8** (`web/scripts/check-honesty.mjs`): no streaks/badges/scores;
  unrecorded ≠ zero; positions, not percentages; **never fabricate a time an event
  does not have**. "5 of 7 data points logged" is an allowed factual count, not a grade.
- **a11y AA on dark**: icon-only buttons need `aria-label`; `aria-current` (not
  `aria-pressed`) on links/tabs; toggle-chips keep `aria-pressed` as they do today.
- **Two worlds**: demo (:3100) seeds, empty (:3101) seeds nothing. Keep new e2e
  minimal — one sharp gate per claim.
- Test entry points: `npm run test:unit` (vitest `src/**.test.ts`),
  `npm run test:e2e` (playwright `web/e2e/*.spec.ts`), `npm run check:honesty`,
  `npm run gates` (tsc + honesty + unit + e2e).

---

## Load-bearing schema decisions (read first)

### D1 — PIEM multi-log: new append-only `piem_logs`, `piem_ratings` stays the derived day-view

Today `piem_ratings` is uniquely keyed `(observed_on, area_id)` — one value per area
per day, upserted by `putPiem`. Correlation (`correlation.ts` → `depByArea`) and the
area read (`piem-summary.ts`) both consume exactly that one-value-per-day shape, and
the honesty guarantee (a missing day is *absent*, never zero) is structural in that
table.

**Decision:** add a second table that *keeps every save*, and leave `piem_ratings`
as the single-value-per-day view analysis reads:

```sql
CREATE TABLE IF NOT EXISTS piem_logs (
  id          TEXT PRIMARY KEY,
  area_id     TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  value       INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
  logged_at   TEXT NOT NULL   -- real timestamp of the save
);
CREATE INDEX IF NOT EXISTS piem_logs_by_day ON piem_logs(observed_on);
```

- Every Save inserts one `piem_logs` row **per area the person filled** (a timestamped
  observation, never overwritten). This mirrors `entry_logs` exactly — the additive,
  never-averaged log table that already exists.
  - Update (2026-12-12): the "never overwritten" part no longer holds for PIEM rounds.
    `docs/decisions/0003-piem-edit-round-in-place.md` (accepted by Jason) makes Edit
    correct a saved round in place, keeping its `logged_at`, with no audit trail. Saving
    a new round still appends, and `entry_logs` keeps this rule unchanged. The code still
    behaves as described above until that decision is implemented.
- On the same Save, `piem_ratings` is upserted to the **latest** reading for that
  `(day, area)`. Rationale: correlation needs one representative value per area per day;
  "latest" is the most defensible single value (it's the person's most recent read that
  day) and preserves the existing one-value-per-day contract. **We do not average** —
  averaging would blend and assert a number never given. Unrecorded stays unrecorded:
  no log ⇒ no rating row ⇒ the day drops out of the inner join, unchanged.
- **No backfill of `piem_logs` from existing `piem_ratings`.** Old day-readings have
  no real save-time; inventing one would break "never fabricate a time". They keep
  showing as an untimed day-reading (see D3). Correlation/summary behaviour is therefore
  **unchanged**: they still read `piem_ratings` only.

### D2 — Goal ↔ metrics many-to-many: new `goal_metrics` join, `goals.metric_id` kept

`Goal` has a single `metricId` (`measurements.ts`; `goals.metric_id` FK). The correlation
and goal-detail sparkline still want a single "primary" measure.

**Decision:** add a join table, keep `metric_id` as the primary measure, backfill so the
join is the full truth:

```sql
CREATE TABLE IF NOT EXISTS goal_metrics (
  goal_id   TEXT NOT NULL REFERENCES goals(id)    ON DELETE CASCADE,
  metric_id TEXT NOT NULL REFERENCES metrics(id)  ON DELETE CASCADE,
  PRIMARY KEY (goal_id, metric_id)
);
```

- `migrate()` creates the table and backfills `INSERT OR IGNORE INTO goal_metrics
  SELECT id, metric_id FROM goals WHERE metric_id IS NOT NULL` — additive, idempotent,
  data-preserving.
- `goals.metric_id` stays and continues to mean "the primary measure" (goal-detail
  sparkline, existing correlation). Associating extra measures adds `goal_metrics` rows
  and never clears `metric_id`. If a goal had no primary measure and the person adds
  one, set `metric_id` to the first associated metric for continuity.
- New store method `setGoalMetrics(goalId, metricIds)` replaces the whole set (same shape
  as the existing `setGoalAreas` / `setMetricAreas`).

### D3 — Timeline day breakdown: no new timestamp columns; show real times only

Audit of what genuinely has a time-of-day today:

| Event source        | column                | has a real time? |
|---------------------|-----------------------|------------------|
| artefacts           | `created_at`          | **yes**          |
| transcripts         | `captured_at`         | **yes**          |
| insights            | `created_at`          | **yes**          |
| sits                | `created_at`          | **yes**          |
| entry_logs          | `logged_at`           | **yes**          |
| **piem_logs (D1)**  | `logged_at`           | **yes** (new saves) |
| entries (day value) | `observed_on` (date)  | no               |
| piem_ratings        | `observed_on` (date)  | no               |
| step_responses      | `observed_on` (date)  | no               |
| sessions            | `date` (date)         | no               |
| routines            | `time_of_day` (plan)  | **planned only** |

**Decision:** do **not** add `logged_at` to `entries` / `piem_ratings` / `step_responses`
/ `sessions`. The owner is explicit: an honest "logged today, time not recorded" beats a
fabricated 10.15am. The day view therefore has three bands:

1. **Timed events** — the six sources above that carry a real timestamp — listed in time
   order with a formatted time (e.g. "11.00am Logged PIEM", "12.30pm Added a reading").
2. **Recorded today, time not recorded** — the day's `entries` log ("Logged 5 of 7
   metrics"), the day PIEM reading, step responses, a session — grouped with no time.
3. **Routines** — derived from `routine-coverage.ts` (never a run record). Each routine
   shows a factual coverage count ("Morning routine — 5 of 7 data points logged") and, if
   its `time_of_day` is set, the **planned** time labelled as a plan ("planned 10.15am"),
   never as a recorded time. A routine not covered today shows "not yet done" with a
   **Start** link to `/goals/routines/{id}/run`.

This keeps all new time-of-day data honest: it comes only from tables that store a real
timestamp, plus new PIEM saves (D1) which do.

---

## PR sequence (dependency-ordered; each independently shippable + green)

### PR-1 — PIEM multi-log: schema + store  ·  model: **strong** (load-bearing schema)

**Depends on:** nothing.

Files:
- `web/src/lib/store/schema.ts` — add `piem_logs` table (D1); bump `SCHEMA_VERSION` "7"→"8".
- `web/src/lib/store/sqlite-store.ts` — `migrate()` is a no-op for a brand-new table
  (CREATE IF NOT EXISTS in SCHEMA_SQL covers it), but confirm an old dev DB gets it (add a
  guarded `this.db.exec("CREATE TABLE IF NOT EXISTS piem_logs …")` in `migrate()` so an
  existing file is upgraded without a reseed); read `piem_logs` into the snapshot
  (`ORDER BY logged_at`); implement `addPiemLog`; seed wiring in `seed()` (`data.piemLogs ?? []`).
- `web/src/lib/store/types.ts` — add `PiemLog` interface (`id, areaId, observedOn, value, loggedAt`);
  add `piemLogs: PiemLog[]` to `Snapshot`; add `addPiemLog(e: Omit<PiemLog,"id">): Promise<PiemLog>` to `Store`.
- `web/src/lib/store/fixture-store.ts` — `piemLogs: []` in the fixture snapshot; `async addPiemLog` no-op returning a synthetic row (mirror `addEntryLog`).
- `web/src/lib/fixtures.ts` — export an (empty or small) `piemLogs` seed array so the demo snapshot includes it.

Gates:
- `web/src/lib/store/store.test.ts`: round-trip — `addPiemLog` then `read()` returns the row; two logs same day/area both survive.
- `npm run check:honesty` + `tsc --noEmit` clean.

Honesty risks: none new — table is append-only and never averaged (Edit-in-place is now
allowed for PIEM rounds by `docs/decisions/0003-piem-edit-round-in-place.md`, accepted;
it overwrites a mistyped value rather than inventing a second reading). Guard the CHECK
constraint (1–10) so an out-of-range save is rejected, not clamped.

---

### PR-2 — PIEM: explicit Save + multi-log per day  ·  model: **strong** (honesty math), UI wiring Haiku

**Depends on:** PR-1.

Files:
- `web/src/app/piem-actions.ts` — add `savePiemReading(observedOn, readings: {areaId, value}[])`:
  for each reading insert a `piem_logs` row via `store.addPiemLog` **and** upsert
  `piem_ratings` to that latest value via existing `store.putPiem`; keep `clearPiem`
  (clears the day-rating; does not delete history). Returns `SaveResult`. Reuse the
  existing `writable` guard + `refresh()` (add `revalidatePath("/artefacts")` already present).
- `web/src/components/piem-quick-entry.tsx` — replace per-keystroke autosave with buffered
  state + an explicit **Save** button. Typing only updates local state; Save calls
  `savePiemReading` with every filled area. Keep the true-empty placeholder "–", "Skip
  today's read", and the calm refused-save message. Show a small "saved HH:MM" confirmation
  (real time from the action's returned/created row, or `today` client clock) — worded as a
  record, not praise.

Gates:
- `web/e2e/piem.spec.ts` (extend): fill two areas, Save, assert the values persist on reload
  AND that saving again produces a second history entry (assert via `/artefacts` day view once
  PR-8 lands, or via a store-level unit test now).
- `web/src/lib/correlation.test.ts` (extend): two same-day logs for one area feed correlation
  as **one** (latest) value — n unchanged, not doubled; an area with no log is still absent.
- `npm run check:honesty` clean (no "saved!"/"well done" style copy).

Honesty risks: the Save confirmation must not become a reward ("Great!"); keep it factual.
The "latest wins" rule for `piem_ratings` must be covered by the correlation test so a future
change to averaging is caught.

---

### PR-3 — Goal ↔ metrics: join table + store  ·  model: **strong** (load-bearing schema)

**Depends on:** nothing (independent of PIEM).

Files:
- `web/src/lib/store/schema.ts` — add `goal_metrics` (D2). Bump `SCHEMA_VERSION` (coordinate:
  if shipped after PR-1, it is already "8"; otherwise "7"→"8". Land the schema bump once and
  have the later PR reuse it — note in the PR description which version it targets).
- `web/src/lib/store/sqlite-store.ts` — `migrate()`: `CREATE TABLE IF NOT EXISTS goal_metrics …`
  then backfill `INSERT OR IGNORE INTO goal_metrics SELECT id, metric_id FROM goals WHERE
  metric_id IS NOT NULL`; read `goal_metrics` into the snapshot; implement `setGoalMetrics`
  (delete-then-insert in a txn, same shape as `setMetricAreas`); seed wiring.
- `web/src/lib/store/types.ts` — add `goalMetrics: { goalId: string; metricId: string }[]` to
  `Snapshot`; add `setGoalMetrics(goalId: string, metricIds: string[]): Promise<void>` to `Store`.
- `web/src/lib/store/fixture-store.ts` — `goalMetrics: []`; `async setGoalMetrics` no-op.
- `web/src/lib/fixtures.ts` — `goalMetrics` seed array (may be empty; backfill covers demo goals).

Gates:
- `web/src/lib/store/store.test.ts`: `setGoalMetrics` replaces the set; backfill produces a
  `goal_metrics` row for a seeded goal that had `metric_id`.
- `tsc --noEmit` + `npm run check:honesty` clean.

Honesty risks: none — additive. Verify `metric_id` is never nulled by association.

---

### PR-4 — Goal create + edit form, associate multiple metrics  ·  model: **medium** (form logic + judgement)

**Depends on:** PR-3.

Files:
- `web/src/components/new-goal-form.tsx` — accept optional `goal?: Goal`,
  `initialAreaIds?: AreaId[]`, `initialMetricIds?: string[]`, `allMetrics: Metric[]`. When a
  goal is passed, prefill every field, switch the button to "Save changes", and call an
  edit action instead of create. Add a final **"Associate measures"** section: a multi-select
  (checkbox chips) over existing `allMetrics` plus the existing "create a new measure" branch;
  the chosen set is the goal's `goal_metrics`.
- `web/src/app/goals/actions.ts` — extend `createGoalWithMeasure` (and add an
  `editGoalWithMeasures`) to also call `setGoalMetrics` with the chosen ids (+ the created
  measure's id). `updateGoal` already exists; add a variant that takes `metricIds`. Keep
  primary `metric_id` = first associated metric when none set.
- `web/src/app/goals/[id]/edit/page.tsx` — **new** server shell (`dynamic = "force-dynamic"`),
  reads goal + areas + metrics + current `goalMetrics`/`goalAreas`, renders `NewGoalForm` in
  edit mode. Mirror `web/src/app/goals/new/page.tsx`.
- `web/src/app/goals/[id]/page.tsx` — add an "Edit" link to `/goals/{id}/edit`.

Gates:
- `web/e2e/goals.spec.ts` (extend): edit a seeded goal's statement via the create UI, reload,
  assert the new statement; associate a second existing metric and assert it appears on the
  goal detail.
- `tsc --noEmit` clean.

Honesty risks: keep "not measured" a first-class choice — associating metrics must remain
optional; a goal with zero measures is still valid and must not be nagged.

---

### PR-5 — Goal detail: standard Add-habits UI  ·  model: **Haiku** (wiring existing components)

**Depends on:** PR-3 (and reads `goalMetrics`).

Files:
- `web/src/app/goals/[id]/page.tsx` — replace the bare "Not measured — … Close this goal"
  block: render **all** associated measures (from `goalMetrics`, not just `goal.metricId`)
  each with the existing coverage line + `Sparkline`; below them embed the standard add-UI —
  reuse `NewHabitForm` (or a thin `ManageHabits`-style island) that, on create, associates
  the new metric with this goal (call `createHabit` then `setGoalMetrics`, or a small
  `addMeasureToGoal(goalId, input, areaIds)` action). Also offer "associate an existing
  measure" (checkbox list → `setGoalMetrics`).
- `web/src/app/goals/actions.ts` — add `addMeasureToGoal` / reuse `setGoalMetrics`.

Gates:
- `web/e2e/goals.spec.ts` (extend): on a goal detail, add a habit via the embedded form,
  assert it appears as an associated measure after reload.
- `tsc --noEmit` clean.

Honesty risks: the empty state must still say measuring is optional ("tracked with steps
and notes … a deliberate choice, not a gap") rather than pushing a measure.

---

### PR-6 — Areas: per-area controls on "Your areas"  ·  model: **medium** (UX judgement + a11y)

**Depends on:** nothing (uses existing `setMetricAreas`).

Decision on "delete" (least-surprising, data-preserving): the per-area **×** control
**unlinks** a measure from *this* area (`setMetricAreas(metricId, currentAreas − thisArea)`),
it does **not** delete the metric (that lives on Habits) and does **not** delete the area.
"Shift category" moves a measure between areas (`setMetricAreas` replacing this area with the
chosen one). No new store method — `setMetricAreas` already exists.

Files:
- `web/src/app/goals/analysis/page.tsx` — the `AreaDetail` card is currently server-rendered.
  Extract a small **client** sub-component `AreaMeasureControls` (new file
  `web/src/components/area-measure-controls.tsx`) rendered per measure inside the card:
  - an **Add** icon-button on the card header, `aria-label="Add a measure to {area.name}"`,
    revealing `NewHabitForm` prefilled with that area (reuse the component; pass a default area).
  - per measure: an unlink **×** icon-button, `aria-label="Remove {metric.name} from {area.name}"`;
    a "move to" `<select>`, `aria-label="Move {metric.name} to another area"`, listing the other areas.
- `web/src/app/goals/actions.ts` — add thin wrappers if helpful (`unlinkMetricFromArea`,
  `moveMetricToArea`) that compute the new area set and call `setMetricAreas`; both return `WriteResult`.

Gates:
- `web/e2e/analysis.spec.ts` (extend): unlink a measure from an area and assert it no longer
  appears under that area after reload; assert every icon-button has an accessible name
  (query by role+name).
- `npm run check:honesty` clean.

Honesty risks: unlink must never be presented as "removing your data"; copy = "remove from
this area". Keep the gauge a position, not a percentage (unchanged).

---

### PR-7 — Day timeline: pure module  ·  model: **strong** (honesty about time)

**Depends on:** PR-1 (piem_logs) and PR-3 only if you want goal context; otherwise standalone.

Files:
- `web/src/lib/day-timeline.ts` — **new** pure module (no React, no `Date.now()`). Export
  `buildDayBreakdown({ on, sessions, artefacts, transcripts, insights, sits, entries,
  entryLogs, piemRatings, piemLogs, stepResponses, metrics, areas, routines, routineSteps,
  today })` returning three ordered lists per D3:
  - `timed: { at: string; label: string; kind; href? }[]` (sorted by `at`) — from artefacts
    `createdAt`, transcripts `capturedAt`, insights `createdAt`, sits `createdAt`, entry_logs
    `loggedAt`, piem_logs `loggedAt`.
  - `untimed: { label: string; kind; href? }[]` — the day's `entries` log ("Logged N of M
    metrics"), the day PIEM reading, step responses, sessions.
  - `routines: { routineId; name; plannedTime?: string; coveredCount; contributingCount;
    covered: boolean; runHref }[]` — computed via a new small helper reusing
    `routine-coverage.ts` (`stepCoveredToday` logic) to count contributing steps done.
    `plannedTime` is `routine.timeOfDay` labelled as a plan by the UI.
  - Add a time formatter helper (reuse `formatTimestamp`? no — that is duration; add
    `timeOfDay(iso)` → "11.00am" via `toLocaleTimeString('en-GB')`).
- `web/src/lib/routine-coverage.ts` — add `coverageCount(routine, steps, ctx): { done, total }`
  (contributing steps done vs total) so the calendar and the pure module share one source.

Gates:
- `web/src/lib/day-timeline.test.ts` (**new**): a day with an artefact + a piem_log yields two
  `timed` rows in time order; a day with only date-only rows yields `untimed` rows and **no**
  fabricated `at`; a routine with 5/7 contributing steps done reports `coveredCount 5, total 7,
  covered false`; a planned-time routine surfaces `plannedTime` unchanged.
- `npm run check:honesty` clean (assert no code path invents a time for a date-only row).

Honesty risks: THE load-bearing one — never assign `at` to a date-only source; the test above
is the gate. "5 of 7 … logged" is a count, never styled as a shortfall.

---

### PR-8 — Calendar DayPanel: timed breakdown + start-a-routine  ·  model: **medium** (UI), some Haiku

**Depends on:** PR-7 (and PR-1/PR-2 for real PIEM times to appear).

Files:
- `web/src/app/artefacts/page.tsx` — pass the extra snapshot slices (`insights`, `sits`,
  `entryLogs`, `piemRatings`, `piemLogs`, `stepResponses`, `areas`, `routines`, `routineSteps`)
  down to `ChalkCalendar` so the panel can build the day breakdown. `today` already available.
- `web/src/components/chalk-calendar.tsx` — replace `DayPanel` internals: call
  `buildDayBreakdown` for the selected day and render the three bands (timed with times,
  untimed under a "time not recorded" subhead, routines with planned-time label + coverage
  count + a **Start** link for uncovered routines → `/goals/routines/{id}/run`). Keep the panel
  below the grid, `aria-live="polite"`. The month grid / cell marks stay unchanged (still not a
  heatmap). Note: the "graph/sparkline area was already removed" — do not reintroduce it.

Gates:
- `web/e2e/artefacts.spec.ts` (extend): on the demo world, select a day that has a PIEM save
  (from PR-2 seed or created in-test) and assert a timed row with a time string; select a day
  whose routine is uncovered and assert a "Start" link points at `/goals/routines/…/run`;
  assert a date-only log row renders under "time not recorded".
- `npm run check:honesty` clean; `tsc --noEmit` clean.

Honesty risks: the routine row must read as a fact + a plan, never "overdue" or a nag; a
planned time must be visibly labelled a plan, not a recorded time.

---

## Model-routing summary

| PR  | Feature                          | Model tag |
|-----|----------------------------------|-----------|
| 1   | PIEM multi-log schema + store    | **strong** (schema is load-bearing) |
| 2   | PIEM Save button + multi-log     | **strong** (correlation honesty) + Haiku wiring |
| 3   | goal_metrics schema + store      | **strong** (schema + backfill) |
| 4   | Goal create/edit + associate     | **medium** |
| 5   | Goal detail add-habits UI        | **Haiku** (compose existing components) |
| 6   | Area per-card controls           | **medium** (UX + a11y judgement) |
| 7   | Day-timeline pure module         | **strong** (never-fabricate-a-time) |
| 8   | Calendar DayPanel UI + start     | **medium** / Haiku |

Suggested shipping order: 1 → 2, then 3 → 4 → 5, then 6 (any time), then 7 → 8. Each PR
leaves `npm run gates` green on its own.
