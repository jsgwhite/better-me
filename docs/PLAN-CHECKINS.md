# Plan — Check-ins / routines

**Status:** plan. Drafted by `claude-opus` (planning). Supersedes the check-ins
sketch in `docs/PLAN-EMPTY-STATE.md §3` (which called this "PR4" and still says
"Schema v3" — that number is stale: the PIEM reading feature took `"3"`, so
routines bump to **`"4"`**). Written against `web/scripts/check-honesty.mjs`
(G8), the two-world Playwright harness (`web/playwright.config.ts`), and the
store layer in `web/src/lib/store/`. Design reference:
`design/goals/YourFlow.dc.html`.

"Check-ins" (renamed from "The Run") are **configurable daily routines the
person designs for themselves** — a short morning one centred on setting an
intention, a longer evening one centred on tracking (QuickLog + the daily PIEM
reading) and a short talk. The whole flow is theirs: which steps, in what order.
This feature replaces the placeholder on `/do` ("designed but not built, so
there is no due time to show you yet") with a real builder and a real runner.

Everything below was written after reading the code, not from the earlier
sketch. Where this plan and the sketch disagree, this plan wins.

---

## 0. Design principles carried in from the codebase

- **No gamification (G8).** No `routine_runs`/`completed_on` table, no adherence
  count, no "n of m done", no streak, no due-time nag. A missed check-in is a
  missed check-in. The *absence* of a completion table is the guarantee, in the
  schema itself — the same stance PIEM and `/flow` already take.
- **Server-component-first.** Pages that read mutable data set
  `export const dynamic = "force-dynamic"` (as `/do` and `/flow` already do).
  Interaction lives in small client islands. Server actions return
  `{ saved, reason? }`, never throw, check `store.writable`, `revalidatePath`.
- **Two worlds stay honest.** The demo world (`:3100`, `BETTER_ME_SEED=demo`)
  seeds the two default routines so the runner/coverage gates have something to
  play. The empty world (`:3101`, `BETTER_ME_SEED=empty`) seeds **nothing** — no
  routine is ever auto-created — and `/do` there shows an honest "you haven't
  built any check-ins yet".
- **Defaults are suggestions, not seed.** The recommended morning/evening
  routines live in one data module and are offered in the builder as one-tap
  "start from this" prefill. They seed rows only in the demo fixtures; an empty
  store stays blank, consistent with the "blank + examples" decision already
  made for habits.
- **Reuse, don't reinvent.** The runner delegates every step to the components
  that already exist and already persist: `QuickLog` (→ `entries`),
  `PiemQuickEntry` (→ `piem_ratings`), `MeditationPlayer`, `SessionTurnLoop`.

---

## 1. Data model

### 1.1 Does a routine "run" persist anything of its own? — **No.**

**Recommendation: there is no run/session/completion record for a routine.** A
"run" is just the person moving through the steps; each step writes through its
own existing path, or writes nothing:

| Step kind | Reuses | Persists to | New storage? |
|-----------|--------|-------------|--------------|
| `intention` | small text island | `step_responses` | **yes** |
| `question` | small text island | `step_responses` | **yes** |
| `lookback` | small text island (shows the day's intention) | `step_responses` | **yes** |
| `measure` | `QuickLog` | `entries` (existing) | no |
| `piem` | `PiemQuickEntry` | `piem_ratings` (existing) | no |
| `sit` | `MeditationPlayer` | nothing (ephemeral, as in `/flow`) | no |
| `talk` | `SessionTurnLoop` | nothing (ephemeral, as in `/flow`) | no |

Why no run table: a `completed_on` / adherence row is *exactly* the score the
app's ethic forbids. Coverage on `/do` is instead **derived** from whether
today already has the relevant `entries` / `piem_ratings` / `step_responses`
rows — a statement of fact, not a tally kept against a schedule.

### 1.2 Is `step_responses` needed? — **Yes, but only for text steps.**

The earlier sketch proposed `step_responses` for all steps; most of that is
redundant because measure/piem delegate to `entries`/`piem_ratings` and sit/talk
are ephemeral. **But the morning intention has no existing home, and it is the
whole point of the morning routine.** The evening `lookback` step must read it
("did the day go where you pointed it?"). That loop cannot exist without a
date-keyed text store. So `step_responses` stays — scoped tightly to the three
free-text kinds (`intention`, `question`, `lookback`). Nothing else touches it.

"The day's intention" is defined as the `step_responses.text` of the (single)
`intention`-kind step for that `observed_on`. The `lookback` step resolves it by
that rule rather than by a foreign key, so splitting or reordering routines never
breaks the link, and there is no dangling reference to maintain.

### 1.3 SQL (append to `SCHEMA_SQL`, `web/src/lib/store/schema.ts`)

snake_case, Postgres-portable, matching the existing tables' conventions.

```sql
-- A configurable check-in: an ordered set of steps the person works through.
-- No cadence/adherence columns by construction — see docs/PLAN-CHECKINS.md.
CREATE TABLE IF NOT EXISTS routines (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  part         TEXT NOT NULL DEFAULT 'other'
                 CHECK (part IN ('morning','evening','other')),
  time_of_day  TEXT,                        -- 'HH:MM', nullable; a plan, never an alarm
  remind       INTEGER NOT NULL DEFAULT 0,  -- ships OFF; no scheduler/notification this phase
  sort         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS routine_steps (
  id          TEXT PRIMARY KEY,
  routine_id  TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN
                ('intention','question','lookback','measure','piem','sit','talk')),
  metric_id   TEXT REFERENCES metrics(id) ON DELETE CASCADE, -- 'measure' only; NULL = "log the rest"
  prompt      TEXT,                          -- wording shown for text/measure/sit/talk steps
  sort        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_steps_by_routine ON routine_steps(routine_id, sort);

-- Free-text answers only (intention / question / lookback). Measure and PIEM
-- steps write to entries / piem_ratings; sit and talk write nothing.
CREATE TABLE IF NOT EXISTS step_responses (
  step_id     TEXT NOT NULL REFERENCES routine_steps(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,
  text        TEXT NOT NULL,
  PRIMARY KEY (step_id, observed_on)
);
CREATE INDEX IF NOT EXISTS step_responses_by_day ON step_responses(observed_on);
```

Then:

```ts
export const SCHEMA_VERSION = "4"; // was "3"; routines add three tables
```

Deferred on purpose (no scheduler exists, so a weekly cadence would fire
nothing honestly): the design's per-step "Sundays only" / weekly cadence and
`days_json`. First cut is daily; `remind` ships as a `0` column for
forward-compat but no notification path is built (new egress the privacy story
forbids). A `cadence` column can be added in a later schema bump without
reshaping anything.

### 1.4 Domain types — new `web/src/lib/routines.ts`

```ts
export type RoutinePart = "morning" | "evening" | "other";
export type StepKind =
  | "intention" | "question" | "lookback"
  | "measure" | "piem" | "sit" | "talk";

export interface Routine {
  id: string;
  name: string;
  part: RoutinePart;
  timeOfDay?: string;   // 'HH:MM', a plan not an alarm
  remind: boolean;
}
export interface RoutineStep {
  id: string;
  routineId: string;
  kind: StepKind;
  metricId?: string | null; // 'measure' only; null = the whole QuickLog
  prompt?: string;
}
export interface StepResponse {
  stepId: string;
  observedOn: string;
  text: string;
}
```

### 1.5 `Snapshot` additions (`web/src/lib/store/types.ts`)

```ts
routines: Routine[];
routineSteps: RoutineStep[];
stepResponses: StepResponse[];
```

Plain arrays, keeping `Snapshot` trivially serialisable (same rule as
`goalAreas`/`metricAreas`). `read()` orders `routines` by `sort`, `routine_steps`
by `(routine_id, sort)`.

### 1.6 `Store` method additions (`types.ts` + both adapters)

```ts
createRoutine(input: Omit<Routine, "id">): Promise<Routine>;
updateRoutine(id: string, patch: Partial<Omit<Routine, "id">>): Promise<void>;
deleteRoutine(id: string): Promise<void>;             // cascades steps + responses
reorderRoutines(orderedIds: string[]): Promise<void>; // rewrites sort

addStep(routineId: string, input: Omit<RoutineStep, "id" | "routineId">): Promise<RoutineStep>;
updateStep(id: string, patch: Partial<Omit<RoutineStep, "id" | "routineId">>): Promise<void>;
deleteStep(id: string): Promise<void>;
reorderSteps(routineId: string, orderedIds: string[]): Promise<void>;

putStepResponse(
  r: StepResponse | { stepId: string; observedOn: string; clear: true },
): Promise<void>;                                     // clear removes it — absent is a real state
```

`SqliteStore` implements these exactly like the metric/goal methods already do:
`newId("r")` / `newId("rs")` prefixes, `nextSort(table)` for append, `BEGIN`/
`COMMIT`/`ROLLBACK` around the multi-row reorders, `ON CONFLICT … DO UPDATE` for
`putStepResponse` (mirroring `putPiem`). `FixtureStore` implements every one as a
read-only no-op (its `writable` is already `false`; the create methods return a
shaped object with an id so callers still type-check), and `fixtureSnapshot()`
returns empty `routines`/`routineSteps`/`stepResponses` arrays — **the demo
routines are seeded separately** (§2.3), not baked into the base snapshot.

---

## 2. Default routines

One source of truth: **`web/src/lib/routine-defaults.ts`**, a pure data module
consumed by (a) the builder's suggestion UI (prefill only) and (b) the demo
seed. Both defaults are chosen to work in a store with **zero metrics**, so a
first-run person can adopt them before building any habits.

### 2.1 Morning — "Point the day somewhere" (~3 min)

1. **`intention`** — prompt *"Set an intention for the day"*, one line of free
   text. **The centrepiece.** (see §2.3 for what it is, concretely)
2. **`sit`** — prompt *"Sit for a few minutes"* → `MeditationPlayer`, default 10
   min, ephemeral.

*Offered but not in the default (needs a matching metric):* a `measure` step for
sleep ("How did you sleep?"), added by the person only if a sleep habit exists.

### 2.2 Evening — "Record how it went" (~5 min)

1. **`measure`** — prompt *"Log the day"*, `metricId: null` → the full
   `QuickLog` over every habit. Delegates to `entries`.
2. **`piem`** — prompt *"Today's quick read"* → `PiemQuickEntry`, the four-area
   1–10 daily reading. Delegates to `piem_ratings`.
3. **`lookback`** — prompt *"Did the day go where you pointed it?"* → shows the
   day's morning intention back and takes a short free-text note. Delegates to
   `step_responses`.
4. **`talk`** — prompt *"Talk it through"* → `SessionTurnLoop`, ephemeral.
   Short/optional.

This is exactly the owner's framing: morning = intention; evening = track
(QuickLog + PIEM) + talk (reflection), with `lookback` closing the intention
loop.

### 2.3 What the "set an intention" step is, concretely

**Free text, one line.** No rating, no scoring, no dropdown. Stored in
`step_responses` keyed by `(step_id, observed_on)`. It is carried to the evening
purely by the `lookback` step, which reads the day's intention text (by the
kind='intention' rule in §1.2) and shows it back with a plain "did the day go
where you pointed it?" plus an optional note (also free text → `step_responses`).
Per the design: "Your intention from the morning is kept for the day so the
evening can ask about it, and is then just another note." After the day it is
inert — surfaced nowhere as a score, and (a later, out-of-scope PR) could list
it in the notes/artefacts timeline as just another entry.

---

## 3. The builder UI

**Location: a dedicated `/do/routines` route.** `/do` stays the "what's here /
run it" surface; building is a distinct editing task and deserves its own page
(and its own entry in the safety-net ROUTES sweep). `/do` links to it.

- **Server shell** (`src/app/do/routines/page.tsx`, `dynamic = "force-dynamic"`)
  reads `routines`, `routineSteps` and passes them to one client island.
- **Client island** `RoutineBuilder` (`src/components/routine-builder.tsx`):
  - lists each routine grouped by `part` (Morning / Evening / Other);
  - **add / remove / rename** routines; **pick the part** via a real
    `<select>` or a radio group (never `aria-pressed` on an anchor);
  - within a routine, **add a step** (kind picker), **remove**, and **reorder**
    with real up/down `<button>`s — the design's `⠿` drag handle may render but
    reorder MUST be operable by keyboard/button, not drag-only (a11y);
  - **defaults as suggestions:** when there are no routines, offer "Start from
    the morning check-in" / "Start from the evening check-in" buttons that
    prefill `createRoutine` + `addStep` calls from `routine-defaults.ts`. This
    *creates rows only when the person taps* — nothing is seeded implicitly.
- **Server actions** `src/app/do/routine-actions.ts`, one `guard()` helper +
  `WriteResult` shape copied from `src/app/goals/actions.ts`: each checks
  `store.writable`, returns `{ saved, reason? }`, never throws, and
  `revalidatePath("/do")` + `revalidatePath("/do/routines")`.

Body copy is `text-neutral-400` on the dark ground (AA), inline prose links
underlined.

---

## 4. The runner UI

**Location: `/do/routines/[id]/run`.** Server shell reads the routine, its
steps, today's `entries` / `piem_ratings` / `stepResponses`, and (for a `talk`
step) the same cross-session analysis `/flow` computes; hands it to one island.

**Reuse vs `/flow`: reuse the *step components*, build a *separate* runner.**
`/flow` is a fixed three-step machine (track → sit → talk). A routine is
data-driven — N steps of arbitrary kinds — so forcing `/flow` into it now would
be churn for no gain. Instead:

- New island `RoutineRunner` (`src/components/routine-runner.tsx`) **borrows
  `FlowRunner`'s proven machine**: every step stays *mounted* and is hidden with
  `hidden` when inactive (unmounting would close the meditation `AudioContext`,
  drop the `LiveSession` reducer, or discard a just-typed answer — the exact
  reasons documented in `flow-runner.tsx`); steps 2+ code-split with
  `next/dynamic({ ssr:false })` and mounted on first entry; a step header that
  jumps in any direction (`aria-current="step"`, not `aria-pressed`).
- It maps each `RoutineStep.kind` to a component:
  `measure`→`QuickLog` (filtered to `metricId` when set, else all habits),
  `piem`→`PiemQuickEntry`, `sit`→`MeditationPlayer`, `talk`→`SessionTurnLoop`,
  and `intention`/`question`/`lookback`→ a small new `TextStep` island that
  writes through a `saveStepResponse` server action. `lookback` additionally
  receives the day's intention text to show back.
- **Skippable, non-blocking:** every step has Skip / Back, exactly like `/flow`.
  `sit` and `talk` never persist (parity with `/flow`); the writing steps save
  as you go through their own existing actions.
- **Honest recap:** reuse `FlowRunner`'s `Recap` shape — a plain list of each
  step and whether it was done or skipped, and no scoring. `FlowRunner`'s recap
  copy is already vetted by the flow gate (FL5), so mirror it. No "well done",
  no percentage, no "come back".

`/flow` is left untouched. (A future PR could re-express `/flow` as a built-in
routine; explicitly out of scope here.)

---

## 5. How `/do` changes

Replace the paragraph that currently reads *"Scheduled check-ins … are designed
but not built, so there is no due time to show you yet."* with a real
**"Your check-ins"** section:

- Lists the person's routines (Morning / Evening / Other), each with a plain
  **coverage line for today** and a **Start** link to the runner.
- **"Due" means "not covered today", stated as fact, never as a nag.** The app
  has no scheduler/notifications, so there is no real due-time to show — and
  inventing one would be dishonest. Coverage is derived, per routine, from
  today's rows:
  - morning: *"intention set today"* / *"no intention set today"* (from
    `step_responses` for an `intention` step, `observed_on = today()`);
  - evening: *"today is logged"* / *"nothing logged today"* (from `entries`),
    and *"reading recorded"* / *"reading not recorded"* (from `piem_ratings`).
  - No `time_of_day` is rendered as a deadline; if shown at all it reads as
    "you planned this for ~21:30", never "overdue".
- **No "0 of N", no red/overdue, no streak, no count of how many days you ran
  it.** A day with nothing is a plain sentence, never a zero styled as a
  shortfall (the empty-state gate ES5 already forbids `\b0 of \d+\b`).
- If there are no routines: *"You haven't built any check-ins yet."* + a
  **"Build one"** link to `/do/routines`.

The existing "or just one piece" cards and "where each area stands" readings
stay as-is.

---

## 6. Empty-state + first-run

- **Empty world seeds no routines.** `/do` shows "You haven't built any check-ins
  yet" + "Build one"; `/do/routines` shows the two defaults as prefill
  suggestions only. Nothing is written until the person taps and saves. This
  keeps the `:3101` world honestly empty.
- **Demo world seeds the two defaults** (§2.3 morning + evening) so the runner
  and coverage gates on `:3100` have real routines to exercise — the same
  pattern by which the demo seeds metrics and sessions the empty world lacks.
- **First-run:** optionally add a single "Set up your check-ins" pointer on
  `/first-run` linking to `/do/routines` (seeds nothing). Low priority; can be a
  trailing PR or dropped.
- A fresh/first-run store therefore shows an honest empty state, never a
  fabricated schedule or a pre-made routine the person didn't create.

---

## 7. PR breakdown (dependency order, each independently gated)

Each gate is one machine-checkable claim, in the existing e2e/unit style.

### PR-A — Data model + store methods  *(judgement; some Haiku)*
- **Files:** `schema.ts` (v4 + 3 tables), `types.ts` (Snapshot + Store
  signatures), new `lib/routines.ts` (types), new `lib/routine-defaults.ts`,
  `sqlite-store.ts` (impls + `read()` + `seed()` for the new tables),
  `fixture-store.ts` (no-op stubs + empty arrays in `fixtureSnapshot()`),
  demo seed of the two defaults (in the demo-seed path / fixtures).
- **Gates (unit):** (1) `createRoutine` + `addStep` round-trip through `read()`;
  (2) `deleteRoutine` cascades its steps and their `step_responses`;
  (3) `reorderSteps` changes `read()` order; (4) `putStepResponse` upsert +
  `clear` removes; (5) `SCHEMA_VERSION === "4"`.
- **Honesty risk:** none in schema, provided no `completed_on`/adherence column
  is added. Reviewer must confirm that absence.
- **Haiku-suitable:** the `FixtureStore` no-op stubs and the `lib/routines.ts`
  type boilerplate. **Judgement:** schema shape, the "no run table" decision,
  `read()`/`seed()` wiring.

### PR-B — Server actions  *(mostly mechanical; Haiku with care)*
- **Files:** `src/app/do/routine-actions.ts` (create/update/delete/reorder
  routine + step, `saveStepResponse`), copying `goals/actions.ts`' `guard()` /
  `WriteResult`.
- **Gate (unit):** each action returns `{ saved:false, reason }` on a
  non-writable store and `{ saved:true }` on the SQLite store.
- **Honesty risk:** low. Care: the `revalidatePath` set (`/do`, `/do/routines`,
  and the runner path).
- **Haiku-suitable:** yes (pattern copy), with a human check on the revalidate
  targets.

### PR-C — Builder UI  *(judgement — copy + a11y)*
- **Files:** `src/app/do/routines/page.tsx`, `src/components/routine-builder.tsx`;
  add `/do/routines` to the `ROUTES` array in `e2e/safety-privacy.spec.ts`.
- **Gates (e2e):** (1) a routine built in the builder persists and its steps
  appear on reload / on `/do` (mirrors `empty-state` ES6's write-and-verify
  shape); (2) Axe: no critical/serious a11y violations on `/do/routines`.
- **Honesty risk:** reorder must be real buttons (not drag-only); no
  `aria-pressed` on links (use `aria-current`); suggestions must be prefill, not
  auto-seed (verify the empty world still starts with zero routines).

### PR-D — Runner UI  *(judgement)*
- **Files:** `src/app/do/routines/[id]/run/page.tsx`,
  `src/components/routine-runner.tsx`, small `src/components/text-step.tsx`.
- **Gates (e2e, demo):** (1) the runner renders at step 1 with a step header
  for the routine's steps; (2) every step is skippable and reaches a recap;
  (3) the recap scores nothing (mirror FL5's banned-word assertion);
  (4) a `measure` step actually writes an `entry` (persistence, like the store
  persistence gate).
- **Honesty risk:** recap wording (reuse `FlowRunner`'s vetted copy); `sit`/
  `talk` stay ephemeral; no scoring anywhere.

### PR-E — `/do` rewrite  *(judgement — copy)*
- **Files:** `src/app/do/page.tsx` (replace the "designed but not built"
  paragraph with the "Your check-ins" section + derived coverage); extend
  `e2e/empty-state.spec.ts`.
- **Gates:** (demo) `/do` lists the seeded routines with a Start link and shows
  no `\b0 of \d+\b` and no G8 word; (empty) `/do` says "haven't built any
  check-ins yet" and links to `/do/routines`.
- **Honesty risk:** coverage phrasing must be state, not a nag; no fabricated
  due-time; G8 words.

### PR-F *(optional, Haiku)* — first-run pointer to the builder
- **File:** `/first-run` gains a "Set up your check-ins" link (seeds nothing).
- **Gate:** the link is present on `/first-run` and the empty world still has
  zero routines after visiting it.

**Order:** A → B → C → D → E (→ F). B needs A; C needs B; D needs C (and A/B);
E reads coverage from A but is cleanest after C/D so its links resolve.

**Haiku-suitable:** PR-B, the fixture stubs + types in PR-A, PR-F.
**Needs care (judgement):** PR-A schema/`read()`/`seed()`, and all copy + a11y +
honesty in PR-C/D/E.
