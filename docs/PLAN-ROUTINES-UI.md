# Plan — Routines (Habits/Home surfacing)

**Status:** plan. Drafted by `claude-opus` (planning), read against the live code
on 2026-09-10. This plan is for handing to cheaper models PR-by-PR.

It **reuses the data-model / runner / builder / honesty thinking** of
`docs/PLAN-CHECKINS.md` but **overrides its route placement**. PLAN-CHECKINS put
everything under `/do/routines`; the nav has since changed (`/do` is no longer in
the rail — see `web/src/lib/nav.ts`), and the owner now wants routines surfaced
from the **Habits** screen (`/goals`) and **Home** (`/`). Where the two plans
disagree on placement, this one wins; where PLAN-CHECKINS reasons about schema,
coverage rules, step kinds and defaults, that reasoning still holds.

## What already exists (verified in code)

- `web/src/lib/routines.ts` — domain types (`Routine`, `RoutineStep`,
  `StepResponse`, `StepKind`, `RoutinePart`, `TEXT_STEP_KINDS`, `isTextStep`).
  Matches the schema. **Done — do not rewrite.**
- `web/src/lib/routine-defaults.ts` — `DEFAULT_ROUTINES` (morning "Point the day
  somewhere", evening "Record how it went"). **Done.**
- `web/src/lib/store/schema.ts` — the `routines`, `routine_steps`,
  `step_responses` tables exist; `SCHEMA_VERSION = "7"`. **Done — the schema is
  already shipped.** (Note: the number is "7", not the "4" PLAN-CHECKINS wrote —
  other features took the intervening bumps.)

## What is missing (the work)

- **Store methods** for the three tables in `types.ts` (Store + Snapshot),
  `sqlite-store.ts` (real impls + `read()` + `seed()`), `fixture-store.ts`
  (no-op stubs + `fixtureSnapshot()` arrays). Currently **zero** references to
  `routines`/`createRoutine`/`putStepResponse` anywhere in the store layer.
- **Demo seed** of the two defaults.
- **Server actions.**
- **Reusable note-capture** component + collapsible on Home.
- **manage-habits** merge of "What's tracked" + "All goals".
- **Habits Routines tab** + routines strip below the face paragraph.
- **Routines sub-page** (builder + runner).
- **Home routines card.**

---

## Route decision — `/goals/routines` (NOT `/do`)

**Build the routines surface under `/goals/routines`, with the runner at
`/goals/routines/[id]/run`.** Rationale:

- The owner reaches routines from **Habits** and **Home**. `/goals` *is* Habits,
  and it already owns "what you track". Its sub-pages already follow a
  `/goals/*` convention wired through `StepTabs`: `/goals/log`,
  `/goals/analysis`, `/goals/new`. A `Routines` tab maps cleanly to
  `/goals/routines`, and `isCurrent()` in `nav.ts` already lights `Habits` for
  any `/goals/...` child.
- `/do` is a **legacy full-flow launcher deliberately removed from the rail**
  (`nav.ts` header comment lists `/do` as "not in the rail"). `e2e/home.spec.ts`
  HP6 and `e2e/safety-privacy.spec.ts` still pin `/do` + `/flow` as a working
  launcher for the fixed track→sit→talk flow. Reusing `/do` for the data-driven
  routine builder would (a) resurrect a demoted route and (b) conflate "run the
  fixed flow" with "manage arbitrary routines". Leave `/do` and `/flow` exactly
  as they are.

Net: `/do` and `/flow` untouched; all new routine UI lives under `/goals`.

---

## Honesty constraints carried in (from PLAN-CHECKINS §0/§5 + `check-honesty.mjs`)

- **No completion/adherence table** (already true in the schema — keep it that
  way). No "n of m", no streak, no due-time nag, no percentage.
- **Coverage is DERIVED** from today's real rows (`entries`, `piem_ratings`,
  `step_responses`) and stated as fact. "Due next" = "not covered today", never
  a deadline. `time_of_day` is a plan ("you planned this for ~21:30"), never
  "overdue".
- **Defaults are prefill, not seed.** Demo world (`BETTER_ME_SEED=demo`) seeds
  the two defaults; empty world seeds **nothing**. Because the demo seed source
  is `fixtureSnapshot()` (see `store/index.ts`), materialising the defaults into
  `fixtureSnapshot()` is exactly what makes the demo world seed them and the
  empty world stay blank — no separate seed path needed.
- **Server actions** return `{ saved, reason? }`, never throw, check
  `store.writable`, `revalidatePath`. Pages reading mutable data set
  `export const dynamic = "force-dynamic"`.
- **a11y:** `aria-current` on tabs/links (not `aria-pressed`); reorder is real
  up/down `<button>`s, not drag-only; real form controls.

---

## PR breakdown (dependency-ordered)

Order: **A → B → {C, D} → E → F → G → H.** B needs A. D (manage-habits merge) is
independent of the routine store but shares the Habits page with E, so land D
before E to avoid a merge conflict on `goals/page.tsx`. E/H need A+B; F needs
A+B; G needs A+B+F. C (note-capture) is independent and can land any time after
the repo is green; it is a dependency of H's collapsed "Worth an eye".

Each PR lists **files → change → gates → honesty risk → model tag**.

---

### PR-A — Store methods + Snapshot + demo seed  *(model: Strong for schema wiring; Haiku for the fixture stubs)*

**Files:**
- `web/src/lib/store/types.ts` — add to `Snapshot`: `routines: Routine[];
  routineSteps: RoutineStep[]; stepResponses: StepResponse[];`. Add to `Store`
  the methods below (copy the doc-comment style of the metric/goal block). Import
  the types from `@/lib/routines`.
- `web/src/lib/store/sqlite-store.ts` — implement the methods; extend `read()`
  (order `routines` by `sort`, `routine_steps` by `(routine_id, sort)`,
  `step_responses` by `observed_on`); extend `seed()` with three `put(...)`
  blocks (mirror the `piem_ratings`/`goal_areas` blocks). Reuse `newId("r")` /
  `newId("rs")`, `nextSort(table)`, `BEGIN`/`COMMIT`/`ROLLBACK` for reorders,
  `ON CONFLICT ... DO UPDATE` for `putStepResponse` (mirror `putEntry`/`putPiem`).
- `web/src/lib/store/fixture-store.ts` — add empty (or default-materialised, see
  below) arrays to `fixtureSnapshot()`; add read-only no-op stubs for every new
  method (create-methods return a shaped object with `newId`, mirroring
  `createMetric`).
- **Demo seed:** add a `DEFAULT_ROUTINE_ROWS` materialiser (ids via `newId`) —
  put it in `routine-defaults.ts` as a pure helper `materialiseDefaults()` that
  turns `DEFAULT_ROUTINES` into `{routines, routineSteps}` rows — and include its
  output in `fixtureSnapshot()`. This is what seeds the demo world and shows on
  the Vercel fixture fallback; the empty SQLite world (no seed) stays blank.

**Store methods (exact signatures):**
```ts
createRoutine(input: Omit<Routine, "id">): Promise<Routine>;
updateRoutine(id: string, patch: Partial<Omit<Routine, "id">>): Promise<void>;
deleteRoutine(id: string): Promise<void>;             // cascades steps + responses (FK ON DELETE CASCADE already in schema)
reorderRoutines(orderedIds: string[]): Promise<void>;
addStep(routineId: string, input: Omit<RoutineStep, "id" | "routineId">): Promise<RoutineStep>;
updateStep(id: string, patch: Partial<Omit<RoutineStep, "id" | "routineId">>): Promise<void>;
deleteStep(id: string): Promise<void>;
reorderSteps(routineId: string, orderedIds: string[]): Promise<void>;
putStepResponse(r: StepResponse | { stepId: string; observedOn: string; clear: true }): Promise<void>;
```

**Gates (unit, in `web/src/lib/store/store.test.ts` — add, do not remove existing):**
1. `createRoutine` + `addStep` round-trip through `read()` (name, part, step
   kinds/order preserved).
2. `deleteRoutine` cascades: its `routine_steps` and their `step_responses` are
   gone from `read()`.
3. `putStepResponse` upserts, and the `{clear:true}` form removes the row
   (absent is a real state).
4. `fixtureSnapshot().routines.length === 2` and each seeded routine's steps
   match `DEFAULT_ROUTINES` (the demo-seed claim).

**Honesty risk:** none in schema (no `completed_on`/adherence column — reviewer
confirms the schema is unchanged). Risk is only that a stub silently "succeeds"
on the read-only store — mitigated by `writable=false` gating in PR-B.

**Model tag:** the `read()`/`seed()`/reorder SQL and the materialiser are
**judgement** (get the transaction + ordering right). The `fixture-store.ts`
no-op stubs and the `types.ts` signature block are **Haiku-suitable** boilerplate.

---

### PR-B — Server actions  *(model: Haiku, with a human check on revalidate targets)*

**Files:** new `web/src/app/goals/routine-actions.ts` — copy `guard()` /
`WriteResult` / `refresh()` verbatim from `web/src/app/goals/actions.ts`.
Actions: `createRoutine`, `updateRoutine`, `deleteRoutine`, `reorderRoutines`,
`addStep`, `updateStep`, `deleteStep`, `reorderSteps`, `saveStepResponse`
(wraps `putStepResponse`), and a `startFromDefault(part)` convenience that
creates a routine + its steps from `DEFAULT_ROUTINES` in one call.

`refresh()` here must `revalidatePath` `/goals`, `/goals/routines`, `/` (Home
card), and the runner path `/goals/routines/[id]/run` (use the layout path or
call `revalidatePath("/goals/routines", "layout")`).

**Gate (unit):** each action returns `{ saved:false, reason }` on a non-writable
store (fixtures) and `{ saved:true }` on the SQLite store. One parametrised test
covers all of them.

**Honesty risk:** low. Care: `startFromDefault` must write rows **only when
called** (a tap), never at module load — it is a function, not a seed.

**Model tag:** **Haiku** (pattern copy). Human eyes on the revalidate set only.

---

### PR-C — Reusable note-capture component + Collapsible primitive  *(model: Strong — API design + a11y)*

The add-note capture will be reused in many places (Home, the routine runner's
text steps' sibling, Habits). Extract a thin, documented wrapper and a
collapsible primitive. `InsightCapture` / `InsightCaptureFor` already exist and
already own the Note/Issue/Habit chooser and the pure `nextCaptureState`
transition — **do not fork that logic**; wrap it.

**Files:**
- new `web/src/components/collapsible.tsx` — a `<Collapsible>` primitive built on
  native `<details>/<summary>` (keyboard-operable for free, no `aria-expanded`
  bookkeeping). Props:
  ```ts
  { summary: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode; className?: string; }
  ```
  Summary is a real `<summary>` styled as the section head (`text-[11px]
  uppercase tracking-widest`), so it is a real disclosure control.
- new `web/src/components/add-note.tsx` — the common reusable "add a note/idea"
  component. API:
  ```ts
  export function AddNote({
    source,                    // InsightSource: "self" | "meditation" | "session" | "routine"
    sessionId?: string | null, // forwarded to saveInsight for session notes
    collapsible?: boolean,     // wrap in <Collapsible> (default false)
    summary?: React.ReactNode, // the disclosure label when collapsible (default "Worth an eye")
    defaultOpen?: boolean,     // default false
    onDone?: () => void,       // forwarded (runner uses it to advance)
  }): JSX.Element
  ```
  Implementation: renders `<InsightCaptureFor source sessionId onDone />`; when
  `collapsible`, wraps it in `<Collapsible>`. This is pure composition — no new
  persistence, no new state machine.

**Gates (unit/e2e, one sharp each):**
1. Unit: `AddNote` with `collapsible` renders a `<summary>` and hides the
   textarea until opened (query `details:not([open])`).
2. Reuse the existing insight persistence e2e (`e2e/insights.spec.ts`) — it must
   still pass unchanged after Home swaps to `AddNote` in PR-H (no new test).

**Honesty risk:** none — same capture, same wording.

**Model tag:** **Strong** (the API shape is the load-bearing decision; get it
right so H and G can both consume it).

---

### PR-D — manage-habits: merge "What's tracked" + "All goals" into one section  *(model: Strong — layout + copy judgement)*

The two lists are conceptually the same thing. Merge into one section inside
`ManageHabits`.

**Files:**
- `web/src/components/manage-habits.tsx` — accept `goals`, `tasks`, `entries`
  (or a prepared view-model) as new props; render one section that lists tracked
  habits AND goals together (habits with their `KIND_LABEL`/areas, goals with
  their `GoalCard`). Keep the single "Add a habit" affordance and the existing
  remove flow. Rename the heading from "What's tracked" to a single heading
  (e.g. "What you're tracking").
- `web/src/app/goals/page.tsx` — delete the separate "All goals" block
  (lines ~125–153) and the standalone `<ManageHabits>` call's neighbourhood;
  pass the goal/task data into the merged `ManageHabits`. Move `GoalCard` into
  `manage-habits.tsx` (or import it) so the one section owns both.

**Gates (e2e, extend `e2e/goals.spec.ts` — one assertion):** the Habits page
shows exactly **one** "tracked" section heading and both a known habit name and
a known goal statement appear under it (demo world). No second "All goals"
heading.

**Honesty risk:** the existing `{done} of {mine.length} steps done` line for a
goal's tasks is allowed (it is a task list, not a score — already shipped and
gate-clean); preserve its wording verbatim, do not turn it into a percentage.

**Model tag:** **Strong** (merging two data shapes into one honest section is
judgement; the copy matters).

---

### PR-E — Habits: Routines tab + routines strip below the face paragraph  *(model: Strong — a11y + copy)*

**Files:**
- `web/src/components/step-tabs.tsx` — add an optional 4th tab. Extend `StepTabs`
  with an optional `routinesHref?: string` (+ `routinesOn?: boolean`); render a
  `<StepTab>` labelled "Routines" after "Analyse" when provided. Keep
  `aria-current`, not `aria-pressed`.
- `web/src/app/goals/page.tsx` — pass `routinesHref="/goals/routines"`; read
  `routines`, `routineSteps`, `entries`, `piemRatings`, `stepResponses` from the
  store; **directly below** the "The face is an impression…" paragraph render a
  new `RoutinesStrip`.
- new `web/src/components/routines-strip.tsx` (server or small client) — lists
  set-up routines (Morning/Evening/Other), marks the **next to run** (the first
  routine not covered today, by the derived-coverage rule), each with a Start
  link to `/goals/routines/[id]/run`, plus an **"Add routine"** button/link to
  `/goals/routines`. Coverage helper lives in a new pure
  `web/src/lib/routine-coverage.ts` (see PR-F/H — shared).

**Gates (e2e, extend `e2e/goals.spec.ts`):**
1. Demo world: a "Routines" tab is present with `aria-current` semantics and
   `href="/goals/routines"`; the strip lists the two seeded routines and an "Add
   routine" link.
2. No `\b0 of \d+\b` and no G8 banned word in the strip (reuse the empty-state
   ES5-style assertion).

**Honesty risk:** "next to run" must be phrased as fact ("not covered today"),
never a nag; no due-time styled as overdue; no count of days-run.

**Model tag:** **Strong** (a11y of the new tab + coverage phrasing).

---

### PR-F — Routines sub-page: the builder  *(model: Strong — a11y + copy)*

**Files:**
- new `web/src/app/goals/routines/page.tsx` (`dynamic = "force-dynamic"`) — reads
  `routines`, `routineSteps`, `metrics` (for `measure` step's metric picker) and
  passes to one client island; `StepBackLink` back to `/goals`.
- new `web/src/components/routine-builder.tsx` (client island) — groups routines
  by `part`; **add/remove/rename** routines; part chosen via real `<select>` or
  radio group; within a routine **add step** (kind picker), **remove**, and
  **reorder** with real up/down `<button>`s (drag handle may render but must not
  be the only path); "Start from the morning/evening check-in" prefill buttons
  calling `startFromDefault` — **rows created only on tap**.
- new pure `web/src/lib/routine-coverage.ts` — `coversToday(routine, steps,
  {entries, piemRatings, stepResponses, today})` and `nextToRun(routines, ...)`.
  Shared by PR-E strip, PR-F, and PR-H card. Unit-tested.
- `web/e2e/safety-privacy.spec.ts` — add `/goals/routines` to `ROUTES`.

**Gates (e2e, new minimal `web/e2e/routines.spec.ts` — 2 tests):**
1. A routine built in the builder persists: after `router.refresh()`/reload its
   name + steps are still shown (write-and-verify, demo or empty-writable world).
2. Axe: no critical/serious a11y violations on `/goals/routines`.

Plus one **unit** gate on `routine-coverage.ts`: a routine with today's rows
reads "covered", without reads "not covered".

**Honesty risk:** reorder must be button-operable; part picker not
`aria-pressed`-on-anchor; prefill must not auto-seed (the empty world still
starts with zero routines — assert in an existing empty-state test or the new
spec).

**Model tag:** **Strong.**

---

### PR-G — The runner  *(model: Strong)*

**Files:**
- new `web/src/app/goals/routines/[id]/run/page.tsx` (`dynamic = "force-dynamic"`)
  — reads the routine, its steps, today's `entries`/`piemRatings`/`stepResponses`,
  and (for a `talk` step) the same cross-session analysis `/flow` builds; hands
  to one island; `StepBackLink` to `/goals/routines`.
- new `web/src/components/routine-runner.tsx` — **borrow `FlowRunner`'s
  keep-mounted-and-hide machine** (`hidden` on inactive steps; `next/dynamic({
  ssr:false })` for `MeditationPlayer`/`SessionTurnLoop`; header jumps with
  `aria-current="step"`). Map `RoutineStep.kind` → component: `measure`→`QuickLog`
  (filtered to `metricId` when set, else all habits), `piem`→`PiemQuickEntry`,
  `sit`→`MeditationPlayer`, `talk`→`SessionTurnLoop`,
  `intention`/`question`/`lookback`→ new small `web/src/components/text-step.tsx`
  writing via `saveStepResponse`. `lookback` additionally receives the day's
  intention text (resolved by the kind='intention' + today rule, PLAN-CHECKINS
  §1.2) and shows it back. Every step has Skip/Back; `sit`/`talk` persist
  nothing (parity with `/flow`). Recap: reuse `FlowRunner`'s vetted `Recap`
  shape — a plain done/skipped list, no scoring, no "well done".
- Optionally mount `<AddNote source="routine" collapsible />` (PR-C) at the recap
  for "anything worth keeping from this routine".

**Gates (e2e, extend `web/e2e/routines.spec.ts` — 2 tests, demo world):**
1. The runner renders at step 1 with a step header for the routine's steps, and
   every step is skippable to a recap.
2. A `measure` step actually writes an `entry` (persistence), AND the recap
   contains no G8 banned word and no `\b\d+\s*/\s*\d+\b` fraction (mirror
   `flow.spec.ts` FL5).

**Honesty risk:** recap wording (reuse FlowRunner copy); `sit`/`talk` stay
ephemeral; no scoring anywhere.

**Model tag:** **Strong** (mounting machine + honest recap).

---

### PR-H — Home: replace "THE FULL FLOW" card with a routines card + collapse "Worth an eye"  *(model: Strong — copy + honesty)*

**Files:**
- `web/src/app/page.tsx` —
  - Replace the "The full flow" `<section>` (lines ~128–150) with a **Routines
    card**: reads `routines`/`routineSteps` + today's rows, shows the
    **next-to-run** routine (derived coverage, `routine-coverage.ts`) with a
    "Run" link to `/goals/routines/[id]/run`, plus "Edit" / "Add routine" links
    to `/goals/routines`. "Due next" phrased as "not covered today", never a
    deadline. If no routines: an honest "You haven't built any routines yet" +
    link to `/goals/routines`.
  - Swap the "Worth an eye" `<section>` to render `<AddNote source="self"
    collapsible summary="Worth an eye" />` (PR-C). Keep the recent-insights list
    below it (may stay outside the collapsible, or inside — owner's call; keep
    the list visible by default so kept notes aren't hidden).
- `web/e2e/home.spec.ts` — **update HP5**: it currently asserts "Start the full
  flow" links to `/flow` on Home. After this PR Home no longer offers the full
  flow (that CTA lives on `/do`, which HP6 still covers). Change HP5 to assert
  the new Routines "Run"/"Add routine" link resolves to `/goals/routines...`.
  Do NOT touch HP6 (it tests `/do`, which is unchanged).

**Gates:**
1. (demo) Home shows a Routines card with a Run link to `/goals/routines/...`
   and no `\b0 of \d+\b`, no G8 word (extend HP7's word list check).
2. (updated HP5) the Home routines CTA links under `/goals/routines`.
3. "Worth an eye" is inside a `<details>` (collapsed by default) — one query
   assertion.

**Honesty risk:** highest-copy PR. "Next to run" is a fact, not a nag; no
fabricated due-time; G8 words; the empty-routines sentence must not imply a
missed obligation.

**Model tag:** **Strong.**

---

## Summary of model routing

| PR | Work | Model |
|----|------|-------|
| A | store methods + seed | **Strong** (SQL/read/seed/materialiser); Haiku for fixture stubs + type signatures |
| B | server actions | **Haiku** (pattern copy) + human check on revalidate set |
| C | AddNote + Collapsible | **Strong** (API design) |
| D | manage-habits merge | **Strong** |
| E | Habits Routines tab + strip | **Strong** |
| F | Routines builder page | **Strong** |
| G | Routine runner | **Strong** |
| H | Home routines card + collapse | **Strong** |

Keep new tests minimal: ~4 unit + ~6 e2e assertions total, one sharp gate per
claim. Remove no existing test except the necessary HP5 edit in PR-H.
