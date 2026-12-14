# 0004. One entry point per job

- **Status:** proposed
- **Date:** 2026-12-14
- **Decided by:** agent (worker, qwen3.8-flash, issue #97)
- **Confidence:** medium on `/do`, high on the data impact, low on which page "the PIE page" means
- **Review:** pending

## Context

The rail was cut to three practice places plus Goals (`lib/nav.ts`), but the
doors that served the earlier layout stayed open. Four jobs now have two or
three ways in:

| Job | Ways in today |
|---|---|
| Run the fixed track → sit → talk sequence | `/do` (its one button, `app/do/page.tsx:75`) and `/flow` itself by URL |
| See and create goals | `/plans` (the rail's Goals entry: board, habit links, remove) **and** the goal cards on `/goals` (`goals/page.tsx:129-141`, "Start something new" → `/goals/new`) |
| Give the daily PIEM reading | Home's `PiemHomePanel`, `/goals/log` (`goals/log/page.tsx:37,58`), `/flow` step 1 (`flow-runner.tsx:144`), the `piem` step of a routine (`routine-runner.tsx:272`) |
| Reach log / sit / talk on their own | `/do`'s three piece cards, plus each rail section's own View → start → Analyse step UI |

Facts read from the code on 2026-12-14:

- Nothing in `web/src` links to `/do`. `lib/nav.ts:46-50` still describes it as
  "reached from Home", but `app/page.tsx` has no link to it; the only inbound
  references are tests (`e2e/home.spec.ts:70`, the sweep lists in
  `e2e/safety-privacy.spec.ts` and `e2e/empty-state.spec.ts`).
- The only link to `/flow` is on `/do`.
- `/flow` stores nothing of its own: its `sit` and `talk` steps are ephemeral,
  and step 1 saves only through `QuickLog` and `PiemQuickEntry`. A routine's
  `measure` + `piem` + `lookback` + `talk` steps — the default evening routine
  in `lib/routine-defaults.ts` — do all of that and additionally write
  `step_responses`. The routine runner also has its own `Recap`. So `/flow` is
  a narrower copy of a thing that is already built and is reachable from the
  rail.
- `/do` still says "Scheduled check-ins … are designed but not built"
  (`app/do/page.tsx:80-83`), which the routine builder superseded. A page with
  no inbound links is exactly where stale copy survives.
- Every piece card on `/do` has another door: `/goals/log` (from `/goals/analysis`,
  `/goals/[id]`), `/meditate` (from Home, `/meditate/analysis`), `/sessions/live`
  (from `/sessions`, `unfinished-session.tsx`, `chalk-calendar.tsx`).

Duplicated doors cost two things: someone who can give the day's reading in four
places cannot tell which one the app reads back, and every surface has to be
kept honest and a11y-clean and tested forever.

## Options considered

**A. `/do` — retire it.**

1. **Retire (recommend).** No inbound links, and its content is Home (the area
   readings), `/goals/log` / `/meditate` / `/sessions/live` (the three pieces)
   and the routine runner (the whole sequence) — all already in the rail.
2. Keep it as the "acting" page. Rejected: it is off the rail, unreferenced, and
   its copy is stale; keeping it means keeping a third way to start the flow.
3. Redirect `/do` → `/`. Cheap insurance for a hand-typed URL. Worth it only if
   Jason has ever sent someone that link; nothing in the app produces it.

**B. `/flow` — retire it, after the runner inherits its gates.**

1. **Retire (recommend).** It overlaps the default evening routine and saves
   less than it.
2. Re-express the fixed sequence as a built-in, un-deletable routine seeded for
   everyone (the shape `docs/PLAN-ROUTINES-UI.md` §"Reuse vs `/flow`" left
   open). For later: it keeps one runner and gives the flow a row in the routine
   list, but needs seeding and coverage decisions this record does not make.
3. Keep both. Rejected: two step machines to keep equal is the cost the issue is
   about.

**C. Goals — `/plans` only.**

1. **Drop the goal cards from `/goals` (recommend).** The rail's Goals entry is
   `/plans`; `/plans` already creates, links and removes goals. `/goals` is the
   Habits landing and should show habits.
2. Keep both lists. Rejected: two goal lists drift, and only one of them is on
   the rail.
3. Leave a count and one "Goals are on the Goals page" link on `/goals`.
   Acceptable fallback if Jason wants a signpost; it is not a second editor.

**D. The daily reading — two places, not four.**

1. **Keep it only on the PIEM entry page and in the routine's `piem` step
   (recommend).** Reading "the PIE page" as Home's PIEM panel
   (`components/piem-home-panel.tsx`): Home is where the app states what it
   knows, and the panel is the one surface that reads and writes in the same
   place. Dropping `/goals/log`'s fieldset is the only code change, since
   `/flow`'s goes with B.
2. Keep it on `/goals/log` as well (today). Rejected: the Track step's job is
   habit entries; a second 1-10 block there is the duplication this record is
   about.
3. Build a dedicated `/piem` route. Rejected for now: a fourth place to type,
   and the Home panel already does the job.

**If Jason meant `/goals/log` by "the PIE page", D is symmetric:** drop the
Home panel's write toggle instead and keep `/goals/log` plus the routine step.
The rest of this record is unaffected.

## Decision

Proposed, for Jason to accept or reject; nothing is removed in this PR:

- A: delete `/do`; B: delete `/flow` once `e2e/routines.spec.ts` covers what
  `e2e/flow.spec.ts` pins; C: drop the goal cards from `/goals`; D: the daily
  reading is entered on Home's PIEM panel and in the routine `piem` step only.

## What would be removed or redirected

Follow-up issues, filed only after acceptance. One PR each, in this order.

| Part | Files / routes |
|---|---|
| A | delete `web/src/app/do/page.tsx`; route `/do` gone. Drop the now-stale `revalidatePath("/do")` in `web/src/app/goals/actions.ts:34` and `web/src/app/piem-actions.ts:26`. Update the "not in the rail" comment in `web/src/lib/nav.ts:46-50`. No redirect unless Jason wants `/do` → `/`. |
| B | delete `web/src/app/flow/page.tsx` and `web/src/components/flow-runner.tsx`; routes `/flow`, `/flow?fast=1` gone. Shared pieces stay: `QuickLog`, `MeditationPlayer`, `SessionTurnLoop`, `PiemQuickEntry`. `docs/UI-HOME.md` §3 (which specifies `/flow`) is superseded by this record. |
| C | delete `GoalCard` (`web/src/app/goals/page.tsx:202-287`) and the `goalsSlot` call there (`:123-141`); drop the `goalCount` / `goalsSlot` / `newGoalHref` props from `web/src/components/manage-habits.tsx`. `/plans` is unchanged. `/goals/new` stays for now — it is linked from `insight-capture.tsx:73,336`, `insight-capture-for.tsx:47` and `new-goal-form.tsx`; folding it into the `/plans` board is a separate question and should be filed as its own `agent:proposed` issue. |
| D | remove the two `<PiemQuickEntry>` mounts in `web/src/app/goals/log/page.tsx:37,58` (and the now-unused `piemRatings` / `piemLogs` reads there). `flow-runner.tsx:144` goes with B. `PiemQuickEntry` itself stays: it is still mounted by `piem-home-panel.tsx:39` and `routine-runner.tsx:272`. |

## Data impact

None expected.

- No schema change, so `SCHEMA_VERSION` stays 13 (this record does not touch
  `web/src/lib/store/schema.ts`).
- `/do` and `/flow` write nothing of their own; goal rows, `piem_ratings`,
  `piem_logs`, `entries` and `step_responses` are all written by surfaces that
  remain (`/plans`, `/goals/new`, Home's PIEM panel, `/goals/log`'s QuickLog, the
  routine runner). Rows created through `/flow` are ordinary `entries` /
  `piem_*` rows and stay valid.
- Nothing stores a route, so no row is orphaned. The goal detail page
  (`/goals/[id]`) keeps its other inbound links after C:
  `thread-list.tsx:47`, `raised-during-session.tsx:40`,
  `meditate/analysis/page.tsx:150`, and `new-goal-form.tsx` after a create.

## Tests to update

Coverage moves; no test is deleted without an equivalent on the surviving surface.

- `e2e/home.spec.ts` — HP6 (`/do` reachable, flow one click away) is retired with
  the page; HP5's comment mentions `/do`.
- `e2e/flow.spec.ts` (9 tests) — goes with B, but first port to
  `e2e/routines.spec.ts`: skip, back-navigation keeping the conversation, and
  "the recap contains no praise" over a `measure` + `piem` + `sit` + `talk`
  routine. Do this in the same PR that deletes `/flow`, never before.
- `e2e/safety-privacy.spec.ts` — drop `/flow` and `/do` from `ROUTES` (G-S1,
  G-S2, G-P2, G-P3 then stop covering routes that do not exist).
- `e2e/empty-state.spec.ts` — drop `/do` from `SCREENS` and from ES5's loop; ES1
  still sweeps every remaining route.
- `e2e/goals.spec.ts` — G1b ("habits and goals share one 'tracking' section"),
  P5 (a two-area goal shows both icons on `/goals`) and P6 (a created goal shows
  back on `/goals`) need re-pointing: the two-area-icon claim moves to `/plans`
  or the goal detail page, and G1b asserts habits only. G9's client-JS byte
  budget for `/goals` is a measured baseline and will move when the cards go.
- `e2e/piem.spec.ts` (6 tests) — its `ROUTE` is `/goals/log`. Move it to a
  surface that still hosts the control (the routine runner's `piem` step is the
  closest match; Home's panel is a toggle, not a page).
- `e2e/home-piem-and-habits.spec.ts` — asserts the panel's read/write toggle on
  Home; unaffected unless D lands on the other reading.
- Unit tests: nothing in `src/**/*.test.ts` references `/do`, `/flow` or
  `goalCount`, so `npx vitest run src/` is unaffected.

## Consequences

- Nine routes in the rail's world become two ways in for each job, and the
  honest-copy burden shrinks by two pages and one goal list.
- The fixed three-step flow stops existing as a fixed thing: what a person runs
  is a routine they can edit, so anyone who liked the guaranteed
  track → sit → talk order must build or adopt that routine. The demo seed's
  defaults (`lib/routine-defaults.ts`) are close but not identical — the evening
  one has no `sit` step. If Jason wants the exact order preserved, that is
  option B.2 and a second record.
- Removing the reading from `/goals/log` means the Track step no longer offers a
  one-line gut read next to the numbers. That is the point (one door per job),
  but it is the change most likely to annoy a habit-driven user; watch for it.
- Revisit if: a routine ever cannot express an ephemeral sit-then-talk order
  (B); the helper or first-run needs a goal surface other than `/plans` (C); or
  the daily reading turns into a multi-part instrument that no longer fits on
  Home's panel (D).
