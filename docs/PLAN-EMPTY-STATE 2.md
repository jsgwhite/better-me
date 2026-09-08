# Plan — Empty state, the write path, and check-ins

**Status:** plan. Drafted by `claude-opus` (planning), owner-reviewed. Sequences
the next multi-PR phase. Companion to `docs/UI-HOME.md`, `design/goals/*`, and the
store layer in `web/src/lib/store/`. Written against `check-honesty.mjs` (G8) and
the safety/privacy gates at the *concept* level: no completion %, no "n of m
routines done" score, no adherence counter, no praise on a done screen.

The phase turns the SQLite store from read-mostly into the app's real backbone,
lets a fresh tester start genuinely blank, and finishes the first-run screens and
the check-ins model drawn in `design/goals/`.

**Two owner decisions baked in:**
- **A blank database lands on a guided first-run** (`/first-run`), not a bare Home.
- **Starter habits are "blank + examples"** — you start with nothing, and the
  suggestions appear only as greyed placeholders in the new-habit form, so every
  habit is genuinely yours. (Simplifies PR5 from a one-tap shortlist to form hints.)

---

## 1. The sequence (5 PRs, each ships green gates)

| PR | Title | Nature | Ships |
|----|-------|--------|-------|
| 1 | Write path for metrics / goals / areas / tasks | judgement | `Store` create/update/delete + `setGoalAreas`/`setMetricAreas`, SqliteStore impls, FixtureStore no-ops, server actions, unit tests. No new routes, no schema change (tables already exist). |
| 2 | Empty-by-default seed + a real `today()` | mixed (TODAY swap is mechanical) | `BETTER_ME_SEED` gating, blank DB redirects to `/first-run`, second Playwright webServer+project for the empty world, `lib/today.ts`, honest empty states on Home / Do / Goals / Calendar / Analysis. |
| 3 | First-run screens | judgement (copy) | `/first-run` (FirstRun + CategoryPrompt), `NewGoal` form with example placeholders, `SessionsSetup`, `InsightToGoal`, wired to PR1 actions. New routes join the ROUTES sweep. |
| 4 | Check-ins (routines) model + Your Flow builder | judgement | Schema v3 (`routines`, `routine_steps`, `step_responses`), Store routine methods, `/do` builder + runner, replaces the "designed but not built" copy. |
| 5 | Starter-habit example hints | mostly mechanical (Haiku) | `lib/starter-habits.ts` data module surfaced as placeholders/hints in the new-habit form, reusing PR1's `createMetric`. |

Ordering: the write path (PR1) lands before any screen that creates data. Empty
seed (PR2) lands before first-run so there is a blank state to fill. Routines
(PR4) reuse PR1's write pattern. **Haiku-suitable:** PR5, the FixtureStore no-op
stubs in PR1, and the `TODAY`→`today()` import swap in PR2. **Judgement:** the
`Store` interface (PR1), all first-run copy (PR3), the routines model (PR4).

---

## 2. The empty-vs-demo seed decision

**Add `BETTER_ME_SEED` = `empty` (default) | `demo`.**

`getStore()` currently seeds `fixtureSnapshot()` unconditionally when `isEmpty()`.
Change to:
- `BETTER_ME_SEED === "demo"` → seed from fixtures on first run (today's behaviour).
- otherwise (default) → leave the database blank. No metrics, **no areas** — the
  four PIEM areas are a first-run choice ("Use these four / Name my own / No
  categories"), not pre-seeded rows. `DEFAULT_AREAS` stays a constant the choice
  writes from.

**Blank lands on first-run.** A layout-level (or middleware) check: when the store
is empty and writable, redirect the app's entry to `/first-run`. Demo mode and the
gates never see it because they are seeded.

**How the fixture gates stay green.** In `playwright.config.ts`, add
`BETTER_ME_SEED: "demo"` to the webServer `env` beside `BETTER_ME_DB_PATH`. Every
current spec runs against the demo-seeded throwaway DB exactly as before. Add a
**second webServer + Playwright project** for the empty world:
`env: { BETTER_ME_DB_PATH: ".data/e2e-empty.db", BETTER_ME_SEED: "empty" }` on port
3101, `rm -f` the empty db in its command, a project whose `testMatch` is a new
`e2e/empty-state.spec.ts` at `baseURL` 3101. The two worlds never share a DB.

### The `today()` problem (found in code)

`TODAY = "2026-09-01"` is a constant in `web/src/lib/fixtures.ts`, imported by six
pages. A blank tester on real dates would see the calendar open on the wrong month
and "nothing logged today" key off Sept 2026.

Add `web/src/lib/today.ts` exporting `today()`:
- demo mode → return the fixture `TODAY` (every gate stays deterministic).
- otherwise → `new Date().toISOString().slice(0, 10)`.

Swap the six `import { TODAY }` sites to `import { today }`. Mechanical half of PR2.

### Empty-state copy per screen (no scores, no zero-as-data)

- **Home `/`** — "Nothing tracked yet." + a link into first-run. No "0 of 30", no
  empty faces implying a bad score.
- **Do the work `/do`** — "You haven't set up any check-ins yet." + "Build one".
  Pieces read "Nothing logged yet" / "You haven't sat yet" / "No sessions yet".
- **Goals `/goals`** — "Nothing tracked yet." + first-run entry + new-habit form.
- **Calendar** — an empty month, "Nothing recorded this month." No zero-filled or
  future cells (that would be a heatmap the gates forbid).
- **Analysis** (three of them) — honest `n = 0`: "Not enough logged yet to say
  anything." Every chart still states its n; n = 0 is a valid visible answer.

---

## 3. The check-ins (routines) data model — schema v3

From `design/goals/YourFlow.dc.html`: an ordered set of steps (usually a short
morning check-in, a longer evening one), each step a question, measure, sit or
talk, each with its own cadence, reminders OFF by default ("a time here is a plan,
not an alarm"), nothing scored against the schedule. snake_case, Postgres-portable.

```sql
CREATE TABLE IF NOT EXISTS routines (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  cadence      TEXT NOT NULL,               -- 'daily' | 'weekly' | 'custom'
  days_json    TEXT NOT NULL DEFAULT '[]',  -- weekday numbers
  time_of_day  TEXT,                        -- 'HH:MM', nullable; a plan not an alarm
  remind       INTEGER NOT NULL DEFAULT 0,  -- reminders ship OFF
  sort         INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS routine_steps (
  id          TEXT PRIMARY KEY,
  routine_id  TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('measure','question','sit','talk')),
  metric_id   TEXT REFERENCES metrics(id) ON DELETE CASCADE,
  prompt      TEXT,
  cadence     TEXT NOT NULL DEFAULT 'every', -- 'every' | 'weekly'
  looks_back  INTEGER NOT NULL DEFAULT 0,
  sort        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_steps_by_routine ON routine_steps(routine_id, sort);
CREATE TABLE IF NOT EXISTS step_responses (
  step_id     TEXT NOT NULL REFERENCES routine_steps(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  text        TEXT NOT NULL,
  PRIMARY KEY (step_id, observed_on)
);
```

Bump `SCHEMA_VERSION` to `"3"`. No `completed_on`, no adherence count — that
absence is the G8 guarantee in the schema itself.

---

## 4. The write API — additions to `Store`

Reads return domain types; writes are `Promise`s; FixtureStore implements every
method as a no-op (its `writable` is already `false`; the UI checks that first).
Ids come from a `newId(prefix)` helper (`prefix + crypto.randomUUID().slice(0,8)`).

metrics: `createMetric`, `updateMetric`, `deleteMetric` (CASCADE clears
entries/links), `setMetricAreas`.
goals: `createGoal`, `updateGoal`, `deleteGoal`, `setGoalAreas`.
areas: `setAreas` (FirstRun's three choices), `renameArea`.
tasks: `createTask`, `updateTask`, `deleteTask`.
routines (PR4): `createRoutine`/`updateRoutine`/`deleteRoutine`/`reorderRoutines`,
`addStep`/`updateStep`/`deleteStep`/`reorderSteps`, `putStepResponse`.

`Snapshot` gains `routines` / `routineSteps` (plain arrays). New `Routine` /
`RoutineStep` types in `web/src/lib/routines.ts`. Server actions wrap these
following `log-actions.ts`: return `{ saved, reason? }`, never throw, check
`store.writable`, `revalidatePath`. Files: `web/src/app/goals/actions.ts`,
`web/src/app/do/routine-actions.ts`.

Also: **`Task.goalId` widened to `string | null`** (schema+reader already allow it).

---

## 5. Starter habits (`lib/starter-habits.ts`) — as form examples

Pure data list, surfaced as greyed placeholders / a "for example…" row in the
new-habit form. Adopting one prefills the form (name, kind, target, unit, areas);
nothing is seeded and every habit stays the person's own.

| Habit | valueKind | evaluation | target | unit | areas |
|-------|-----------|-----------|--------|------|-------|
| Sleep | quantity | within_band | 7–9 | hours | Physical |
| Move / exercise | duration | at_least | 30 | min | Physical |
| Coffee | count | at_most | 3 | cups | Physical |
| Meditated | bool | at_least | 1 | — | Emotional |
| Deep work | quantity | at_least | 4 | hours | Intellectual |
| Read (not work) | duration | at_least | 20 | min | Intellectual, Emotional |
| Evening screen time | quantity | at_most | 2 | hours | Intellectual, Emotional |
| Mood | rating | none | — | — | Emotional |
| One good thing | bool | none | — | — | Meaning |

The last gives Meaning an honest, non-numeric first entry.

---

## 6. Open questions, resolved

1. Areas on empty start — **not seeded**; FirstRun makes it a choice.
2. `today()` in demo — **returns fixture `TODAY`** so gates stay deterministic.
3. Empty coverage — **a second webServer + project**, fully isolated DBs.
4. Intention storage — **`step_responses`** keyed by `(step_id, observed_on)`; the
   evening `looks_back` step reads the morning row for the same date.
5. `Task.goalId` — **widen to `string | null`** when task writes land.
6. Reminders — **`remind` column ships, no scheduler/notification this phase** (a
   notification path is new egress the privacy story forbids).

---

## 7. How the fixture-dependent gates stay green

- Demo seed preserved verbatim; only its trigger changes to `BETTER_ME_SEED ===
  "demo"`, set in the e2e webServer env. No fixture numbers change.
- `today()` returns the fixture date under demo, so date-keyed assertions are
  unchanged.
- New routes join the ROUTES array in `safety-privacy.spec.ts`.
- The empty world is tested on its own port/DB, isolated from the seeded gates.
- All new copy is G8-safe at the concept level; the routines schema omits any
  completion/adherence column by construction.
