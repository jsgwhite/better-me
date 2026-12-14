# 0004. One entry point per job

- **Status:** proposed
- **Date:** 2026-12-14
- **Decided by:** agent (worker, qwen3.8-flash, issue #97)
- **Confidence:** medium
- **Review:** pending

## Context

The rail was cut to three practice places plus Goals (`lib/nav.ts`), but the
doors that served the earlier layout stayed open. Four jobs now have two or
three ways in:

| Job | Ways in today |
|---|---|
| Run the fixed track → sit → talk sequence | `/do` (its one button, `app/do/page.tsx:75`) and `/flow` itself by URL |
| See and create goals | `/plans` (the rail's Goals entry: board, habit links, remove) **and** the goal cards on `/goals` (`goals/page.tsx:123-141`, "Start something new" → `/goals/new`) |
| Give the daily PIEM reading | Home's `PiemHomePanel`, `/goals/log` (`goals/log/page.tsx:37,58`), `/flow` step 1 (`flow-runner.tsx:144`), the `piem` step of a routine (`routine-runner.tsx:272`); draft PR #118 (issue #92) adds `/piem` and removes the Home and `/goals/log` write paths |
| Reach log / sit / talk on their own | `/do`'s three piece cards, plus each rail section's own View → start → Analyse step UI |

Facts read from the code on 2026-12-14:

- Nothing in `web/src` links to `/do`. `lib/nav.ts:46-50` still describes it as
  "reached from Home", but `app/page.tsx` has no link to it; the only inbound
  references are tests (`e2e/home.spec.ts:70`, the sweep lists in
  `e2e/safety-privacy.spec.ts` and `e2e/empty-state.spec.ts`).
- The only link to `/flow` is on `/do`.
- `/flow` stores nothing of its own: its `sit` and `talk` steps are ephemeral,
  and step 1 saves only through `QuickLog` and `PiemQuickEntry`. The routine
  runner has every one of those step kinds, writes `step_responses` as well,
  and has its own `Recap`. But no seeded routine gives track → sit → talk:
  the default evening routine in `lib/routine-defaults.ts` is `measure` +
  `piem` + `lookback` + `talk`, with no `sit` step, and the morning one has
  `sit` but no `measure` or `talk`. So `/flow` is a narrower copy of a runner
  that is already built and on the rail, but its exact order exists only if a
  person builds that routine (see B and Consequences).
- `/do` still says "Scheduled check-ins … are designed but not built"
  (`app/do/page.tsx:80-83`), which the routine builder superseded. A page with
  no inbound links is exactly where stale copy survives.
- Every piece card on `/do` has another door: `/goals/log` (from `/goals/analysis`,
  `/goals/[id]`), `/meditate` (from Home, `/meditate/analysis`), `/sessions/live`
  (from `/sessions`, `unfinished-session.tsx`, `chalk-calendar.tsx`).

Confidence is medium overall: high on the data impact (nothing is stored by
the doors being cut), medium on `/do` and `/flow` (cutting them loses a fixed
order, see Consequences), and high on D now that #92 names the PIEM page.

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

1. **Retire (recommend).** It overlaps the routine runner and saves less than
   it. No seeded routine reproduces its order, so this either seeds one first
   (B.2) or accepts that the fixed order is gone unless a person builds it.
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

1. **Keep it only on the PIEM page (`/piem`) and in the routine's `piem` step
   (recommend).** "The PIE page" is the dedicated page Jason asked for in #92 (titled
   "PIE page: a home for the daily reading, with the radar view and a
   toggle"), which draft PR #118 builds at `/piem`. #118 already removes the
   other two write paths: Home's `PiemHomePanel` becomes a read-only summary
   whose button links to `/piem`, and `/goals/log` drops both
   `PiemQuickEntry` mounts for a note linking to `/piem`. What is left for D is
   `/flow` step 1, which goes with B. So D needs no follow-up PR of its own once
   #118 merges.
2. Keep it on `/goals/log` or Home as well (today on main). Rejected: two or
   three extra 1-10 blocks are the duplication this record is about, and #92
   already moves them.

## Decision

Proposed, for Jason to accept or reject; nothing is removed in this PR:

- A: delete `/do`; B: delete `/flow` once `e2e/routines.spec.ts` covers what
  `e2e/flow.spec.ts` pins; C: drop the goals block from `/goals`; D: the daily
  reading is entered on `/piem` and in the routine `piem` step only (done by
  #118 plus B).

## What would be removed or redirected

Follow-up issues, filed only after acceptance. One PR each, in this order.
B waits for #118 to merge (or, if #118 is closed, for D's own PR): B removes
`/flow` step 1, and until #118 lands the reading is still entered on Home and
`/goals/log` as well, so B first would leave the extra doors in place.

| Part | Files / routes |
|---|---|
| A | delete `web/src/app/do/page.tsx`; route `/do` gone. Drop the now-stale `revalidatePath("/do")` in `web/src/app/goals/actions.ts:34` and `web/src/app/piem-actions.ts:26`. Update the "not in the rail" comment in `web/src/lib/nav.ts:46-50` and the "Coverage on /do" comment in `web/src/lib/store/schema.ts:288` (no schema change, comment only). No redirect unless Jason wants `/do` → `/`. |
| B | delete `web/src/app/flow/page.tsx` and `web/src/components/flow-runner.tsx`; routes `/flow`, `/flow?fast=1` gone. Shared pieces stay: `QuickLog`, `MeditationPlayer`, `SessionTurnLoop`, `PiemQuickEntry`. Also fix the `/flow` text B leaves behind: the user-facing blurb at `web/src/lib/settings-schema.ts:68` ("… and step 3 of the full flow", which becomes the routine `talk` step) and the comments at `web/src/lib/routines.ts:22-23`, `web/src/app/goals/routines/[id]/run/page.tsx:6,60` and `web/src/app/page.tsx:5`. |
| C | delete `GoalCard` (`web/src/app/goals/page.tsx:202-287`) and the `ManageHabits` goal props passed at `:123-141`; in `web/src/components/manage-habits.tsx` drop the `goalCount` / `goalsSlot` / `newGoalHref` props **and the block they feed**: the "Goals" heading, "+ Start something new", "No goals yet.", the two-area note and the `· N goals` part of the count line (`:25-38`, `:92-113`). `/plans` is unchanged; its board already adds goals and short-term goals itself. `/goals/new` stays for now, but after C nothing in the rail links to it: its only ways in are the insight-capture links inside a session (`insight-capture.tsx:73,336`, `insight-capture-for.tsx:47`). Folding it into the `/plans` board is a separate question, to be filed as its own `agent:proposed` issue. |
| D | nothing beyond #118 and B: #118 removes the `/goals/log` mounts and Home's write toggle; `flow-runner.tsx:144` goes with B. `PiemQuickEntry` stays, mounted by `/piem` and `routine-runner.tsx:272`. If #118 is closed instead, D becomes its own PR that does those two removals. |
| Docs | in the same PRs, mark as superseded by this record: `docs/UI-HOME.md` §3 (specifies `/flow`), `docs/PLAN-ROUTINES-UI.md:53-61` ("Leave `/do` and `/flow` exactly as they are"), `docs/PLAN-CHECKINS.md:258-293` (plans `/do/routines` routes and reuse against `/flow`; routines were built under `/goals` instead). Update the Home row of the route table at `docs/STATUS.md:19`. |

## Data impact

None expected.

- No schema change, so `SCHEMA_VERSION` stays 13 (this record does not touch
  `web/src/lib/store/schema.ts`).
- `/do` and `/flow` write nothing of their own; goal rows, `piem_ratings`,
  `piem_logs`, `entries` and `step_responses` are all written by surfaces that
  remain (`/plans`, `/goals/new`, `/piem`, `/goals/log`'s QuickLog, the
  routine runner). Rows created through `/flow` are ordinary `entries` /
  `piem_*` rows and stay valid.
- Nothing stores a route, so no row is orphaned. The goal detail page
  (`/goals/[id]`) keeps its other inbound links after C:
  `thread-list.tsx:47`, `raised-during-session.tsx:40`,
  `meditate/analysis/page.tsx:150`, and the redirect after a create in
  `new-goal-form.tsx`. `/plans` does not link to goal detail pages, so after C
  the rail offers no click path to `/goals/[id]`; that is worth an
  `agent:proposed` issue (link board rows to their detail page) but does not
  block C.

## Tests to update

Coverage moves; no test is deleted without an equivalent on the surviving surface.

- `e2e/home.spec.ts` — HP6 (`/do` reachable, flow one click away) is retired with
  the page; HP5's comment mentions `/do`.
- `e2e/flow.spec.ts` (9 tests) — goes with B, but first port to
  `e2e/routines.spec.ts`, over a `measure` + `piem` + `sit` + `talk` routine
  created in the test: skip (FL3, FL5), jumping between steps and
  back-navigation keeping the conversation (FL4), "the recap scores nothing /
  contains no praise" (FL5), nothing written to `localStorage` or
  `sessionStorage` on the run page (FL7, a privacy gate), and no critical or
  serious axe violations on the run page (FL8; today `routines.spec.ts` R2 scans
  only the builder). Also port FL6 (the talk step's goal field, `#session-goal`
  from `session-opening.tsx`, keeps spaces while typing; a regression check)
  and FL9 (the `piem` step opens with one 1-10 input per area; four in the
  demo). FL1 (a three-step header) and FL2 (Next goes to the meditation step)
  check the fixed three-step shape itself, which B removes on purpose, so they
  are dropped rather than ported. Do this in the same PR that deletes `/flow`,
  never before.
- `e2e/safety-privacy.spec.ts` — drop `/flow` and `/do` from `ROUTES` (G-S1,
  G-S2, G-P2, G-P3 then stop covering routes that do not exist), and add the
  routine run page `/goals/routines/[id]/run` to the sweep. The demo seed has
  two routines (`fixtureSnapshot()` in `lib/store/fixture-store.ts:26-31`
  materialises the defaults), so the sweep can use one of their ids rather than
  create a routine first.
- `e2e/empty-state.spec.ts` — drop `/do` from `SCREENS` and from ES5's loop; ES1
  still sweeps every remaining route.
- `e2e/goals.spec.ts` — G1b ("habits and goals share one 'tracking' section"),
  G1d (opens a goal's detail by clicking "Move most days" on `/goals`), P5 (a
  two-area goal shows both icons on `/goals`) and P6 (a created goal shows back
  on `/goals`) need re-pointing. `/plans` shows no area icons, so P5's claim
  moves to the goal detail page (`goals/[id]/page.tsx:58` renders one
  `AreaIcon` per area); G1d opens the detail page by URL; G1b asserts habits
  only. G9 is unaffected: it measures `/goals/log`, and the goal cards are
  server-rendered, so they add nothing to the client bundle.
- `e2e/insights.spec.ts:62-63` — raises an issue to a goal, then expects a link
  to it on `/goals`. That link comes from the goal cards C removes, and `/plans`
  does not link to goal detail pages, so re-point the check to the goal's
  detail page (open it by URL, or by the "Raised" confirmation's link if it has
  one) and assert the title there.
- `e2e/piem.spec.ts` and `e2e/home-piem-and-habits.spec.ts` — #118 already
  re-points them (`piem.spec.ts`'s `ROUTE` becomes `/piem`; the Home spec
  checks the link instead of the toggle). Nothing more for D.
- Unit tests: nothing in `src/**/*.test.ts` references `/do`, `/flow` or
  `goalCount`, so `npx vitest run src/` is unaffected.

## Consequences

- Two routes (`/do`, `/flow`) and one goal list go. After that, each job has one
  way in from the rail, and a second inside a routine where the routine has that
  step: goals on `/plans`, the reading on `/piem` (plus the `piem` step), and
  the track → sit → talk sequence as a routine. There are two fewer pages to keep
  honest, accessible and tested.
- The fixed three-step flow stops existing as a fixed thing: what a person runs
  is a routine they can edit, so anyone who liked the guaranteed
  track → sit → talk order must build or adopt that routine. The demo seed's
  defaults (`lib/routine-defaults.ts`) are close but not identical — the evening
  one has no `sit` step. If Jason wants the exact order preserved, that is
  option B.2 and a second record.
- Removing the reading from `/goals/log` and Home (#118) means the Track step no
  longer offers a one-line gut read next to the numbers. That is the point (one
  door per job), but it is the change most likely to annoy a habit-driven user;
  watch for it.
- Revisit if: a routine ever cannot express an ephemeral sit-then-talk order
  (B); the helper or first-run needs a goal surface other than `/plans` (C); or
  #118 does not merge, or a later change puts a second entry form back outside
  `/piem` and the routine step (D).
