# PLAN — design pass on Goals / PIEM / Insights / Calendar

Adapts the remaining `design/goals/*.dc.html` artboards to the post-nav-refactor
(#28/#29) three-place step UI. This is a plan, not code. It reconciles each owner
ask with what is **already built** and sequences the work around open PR **#30**.

## Ground truth read from the code (not guessed)

- **Nav** (`web/src/lib/nav.ts`): rail is Home, Habits (`/goals`), Mindfulness
  (`/meditate/landing`), Self talk (`/sessions/landing`) + Calendar (`/artefacts`)
  + Readings + Settings. Each step-UI place is View → one Start button → Analyse
  via `<StepTabs>`.
- **Goals** (`web/src/app/goals/page.tsx`): area cards with drawn `Face`/`Gauge`
  already built. A **single-area detail** ("what was selected", `AreaDetail`,
  ~lines 131–168 + 278–344) is rendered inline here today. "Start something new"
  is a **dead placeholder** — copy says goal creation "arrives with the next
  phase", yet `Store` already exposes `createGoal/updateGoal/createMetric/
  setGoalAreas/setMetricAreas/createTask` (`store/types.ts`). So the store is
  ready; only the UI is missing.
- **Analysis** (`web/src/app/goals/analysis/page.tsx` + `lib/correlation.ts`):
  the "what moves with your read" correlation stack is fully built (Spearman +
  contrast, `MIN_PAIRS`, honest copy, "show the numbers" table). It has **no**
  per-area measure-detail subsection yet.
- **Calendar** (`web/src/app/artefacts/page.tsx` + `components/chalk-calendar.tsx`):
  clicking a day already opens a `DayPanel` beneath the grid showing sessions,
  artefacts, transcripts, and logged metrics with sparklines. What it does
  **not** show is the day's **PIEM reading**. Page heading still says
  "Artefacts"; the rail calls it "Calendar".
- **InsightCapture** (`components/insight-capture.tsx` + test): the island and
  its pure `nextCaptureState`/`captureText` validator exist and are unit-tested,
  but **nothing mounts it** and its `SavedNote` links to `/goals/add`, which does
  not exist. There is **no `insights` table and no store method** — `capture.ts`
  is only the validator; `insight-rating.ts` is an unrelated concept (how much an
  analysis point "lands"). Persistence must be added.
- **Schema** (`store/schema.ts`): `SCHEMA_VERSION = "4"` on this branch.

## Coordination with open PR #30 (assume it merges first)

#30 (`feature/home-piem-and-manage-habits`, verified via `git show`) bumps
`SCHEMA_VERSION` **4 → "5"** for a new `entry_logs` table and adds
`PiemHomePanel`, `ManageHabits`. Its changed files that we also touch:

| File | #30 change | Our overlap | Conflict-minimising move |
|---|---|---|---|
| `store/schema.ts` | version → "5", `entry_logs` table | we add `insights` table | **We go to "6"**, appending our `CREATE TABLE` after #30's block. Rebase after #30; the version constant is the only true collision — resolve to "6". |
| `store/types.ts` | `EntryLog` type + methods | we add `Insight` type + `createInsight/listInsights` | Append our members at the end of the interface; both are additive, low-risk. |
| `store/sqlite-store.ts`, `fixture-store.ts`, `store.test.ts` | entry_logs impl | insights impl | Additive methods; place ours after theirs. |
| `app/goals/page.tsx` | imports+renders `<ManageHabits>` | PR-2 **removes** the inline `AreaDetail` block; PR-3 activates "Start something new" | #30 inserts near the top/`ManageHabits`; our edits are the mid-page "what was selected" section and the placeholder paragraph — **different regions**, so a rebase should apply cleanly. Do PR-2/PR-3 *after* #30 lands. |
| `app/page.tsx` | `PiemHomePanel` | none planned | no overlap |

**Rule: land #30 first, then rebase this work onto it.** Only `SCHEMA_VERSION`
needs a hand-resolved merge (→ "6").

---

## PR breakdown (dependency order; each independently gated)

### PR-1 — Calendar day overview (design: CalendarV2, kept simple) · task 4
**No #30 overlap — can ship in parallel with #30.**
- Add the day's **PIEM reading** to `DayPanel` in `chalk-calendar.tsx`: pass
  `piemRatings` down from `artefacts/page.tsx` (already in the snapshot) and, for
  the selected day, render the four 1–10 values (drawn as the existing area
  read, faces per area) or "No reading recorded" — **unrecorded ≠ 0**, no
  fabricated value. This is the "plain overview of what was logged that day"
  the owner asked for; entries/sessions are already present.
- Rename the page H1 "Artefacts" → **"Calendar"** to match the rail; keep the
  existing view toggle. Update `describeDay` accessible name to mention a reading
  when present.
- **Explicitly defer** the fancier CalendarV2 (per-measure hover modal, the
  Physical/Intellectual/… icon filter row, "worse↔better than usual" per-mark
  colour). Note in the page comment that these are deferred by design.
- **Model:** Opus (honesty framing of the reading render). Small.

### PR-2 — Fold area detail into the Analysis stack (design: CategoryDrill) · task 3
**After #30.**
- **Remove** the inline single-area detail from `goals/page.tsx` (the "what was
  selected" `<section>` and the `AreaDetail` component). The area cards stay and
  remain shareable-URL toggles, but selecting no longer expands detail *here*.
- In `goals/analysis/page.tsx`, add an **"Each area over N days"** stack as a
  sibling above the existing "what moves with your read" correlation section.
  Each area is a selectable/expandable subsection (plain `?area=` query param, or
  `<details>` — server-first, no new client island) showing that area's per-
  measure gauges + `n` + halves comparison (the CategoryDrill content, reusing
  `readAreas`/`AreaReading` from `piem-summary.ts` and `Gauge`/`Face` from
  `piem.tsx`). No blended score; gauges are positions, not percentages.
- Redirect/adjust: `goals.spec.ts` "P2 selecting an area … opens its detail"
  must be **retargeted** to `/goals/analysis` (edit, not new test).
- **Model:** Opus (restructure + honesty copy).

### PR-3 — New goal + goal detail (design: NewGoal, GoalDetail) · task 1
**After #30 and PR-2 (both touch `goals/page.tsx`).**
- `/goals/new` (NewGoal artboard): statement, multi-area chips (may be none),
  "how will you know" → number / yes-no / steps-only, optional measure with
  unit + aim (at-least / at-most / band) + target. Server action calling the
  existing `createGoal` + `createMetric` + `setGoalAreas`/`setMetricAreas`.
  Action returns `{saved, reason?}`, never throws, checks `store.writable`,
  `revalidatePath`. Client island only for the branching form.
- `/goals/[id]` (GoalDetail artboard): statement, measure summary, coverage
  ("29 of last 30 days logged", never a %), sparkline (reuse `Sparkline`),
  steps list, "raised in sessions" (reuse topic linkage), Log today / Edit /
  Close-goal actions (Edit/Close via existing `updateGoal`/`deleteGoal`).
- Activate the dead "Start something new" block on `goals/page.tsx` to link to
  `/goals/new`; make `GoalCard` statements link to `/goals/[id]`.
- **Sweep folded in:** fix `insight-capture.tsx` `SavedNote` link `/goals/add`
  → `/goals/new` (prefilled) once the route exists.
- **Model:** Opus (form semantics, honesty of "not measured is a real option").
  Largest PR — consider splitting new vs detail if it grows.

### PR-4 — Insight capture, persisted + mounted everywhere (design: InsightToGoal) · task 2
**After #30 (schema version).**
- **Schema:** add `insights` table following the `piem_ratings`/`entries`
  pattern:
  ```sql
  CREATE TABLE IF NOT EXISTS insights (
    id          TEXT PRIMARY KEY,
    text        TEXT NOT NULL,
    source      TEXT NOT NULL CHECK (source IN ('meditation','session','routine','self')),
    session_id  TEXT REFERENCES sessions(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    observed_on TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS insights_by_day ON insights(observed_on);
  ```
  Bump `SCHEMA_VERSION` **"5" → "6"** (coordinated with #30's "5").
- **Store:** add `Insight` type + `createInsight(input)` and read `insights`
  into `Snapshot`; `FixtureStore.createInsight` is a no-op (read-only, as with
  the other writes).
- **Mount the existing `InsightCapture` island** across the surfaces the owner
  named, each writing via a server action (`{saved,reason?}`, `store.writable`,
  `revalidatePath`):
  1. **Meditation player pause** — render on the `paused` phase in
     `meditation-player.tsx` ("anything worth keeping while you were sitting?").
  2. **Self-talk loop** — a capture affordance in `session-turn-loop.tsx` /
     the wrap step (source `session`, carrying `sessionId`), matching the
     InsightToGoal artboard's "after the session" question.
  3. **A global affordance** — a small "note something worth watching" entry on
     Home and/or the Calendar day panel (source `self`), so it is reachable on
     the person's own volition.
- Surface saved insights read-only in the Calendar `DayPanel` (this is the
  "Meaning column" the artboards describe) and offer "Add it as something to
  track" → `/goals/new` (needs PR-3; if PR-3 not yet merged, link is copy-only).
- **Explicitly defer:** the full InsightToGoal *inline conversion* flow
  (turn-into-trackable form with area chips inside the session) and the
  PiemAnalysis "mark useful / not useful, settles back" insight-marking UI —
  both need more surface + persistence than a first pass warrants. Flag as
  follow-ups, not built here.
- **Model:** Opus for the wiring/server-action honesty; **Haiku** for the
  mechanical schema/type/fixture additions and the one persistence test.

---

## Design items: built vs designed-but-not-built (summary)

| Artboard | State | Where it lands |
|---|---|---|
| Area cards, faces, gauges (Main) | **built** | — |
| PiemAnalysis "what moves" correlation | **built** | — |
| Calendar day panel (sessions/artefacts/logs) | **built** | PR-1 adds reading |
| CategoryDrill (single-area detail) | built inline on /goals | **PR-2** moves to analysis |
| NewGoal | not built (store ready) | **PR-3** |
| GoalDetail | not built | **PR-3** |
| InsightCapture island | built, **unwired** | **PR-4** wires + persists |
| InsightToGoal inline conversion | not built | **deferred** (flagged) |
| PiemAnalysis useful/not-useful marking | not built | **deferred** (flagged) |
| CalendarV2 hover-modal / icon filter / per-mark colour | not built | **deferred** (task 4 says keep simple) |
| CompositeScore | **REJECTED — do not build** | — |

## Honesty / a11y constraints carried through every PR
No G8 words; unrecorded ≠ zero everywhere (readings, insights, coverage); a
gauge is a position 0–100, never `%`; a face is drawn (none for unknown);
`aria-current` on `<a>`, underlined inline prose links, body text
`text-neutral-400`+; server-component-first, client islands only for
interaction; actions return `{saved,reason?}` and check `store.writable`;
pages reading mutable data keep `dynamic = "force-dynamic"`; empty world
(`:3101`) stays honestly empty.

## Tests — new (minimum, one machine-checkable claim each)
- **PR-1:** one spec — the selected day panel shows the recorded reading, and a
  day with no reading says so (not "0"). Reuse the existing artefacts axe scan;
  **no new a11y scan.**
- **PR-2:** one spec — `/goals/analysis` renders a per-area measure subsection
  with its `n` and no `%`. Retarget existing `goals.spec.ts` P2 rather than add.
  Reuse `piem-analysis` axe scan.
- **PR-3:** one spec — creating a goal (with a measure) persists and appears on
  `/goals` and its `/goals/[id]`. Reuse `empty-state` ES6 persistence pattern;
  no new axe scan per screen (the empty-world ES1 render + one demo-world load
  covers structure).
- **PR-4:** one spec — an insight saved from the meditation pause persists and
  shows on the calendar day; skip records nothing. `nextCaptureState` is already
  unit-tested — **do not** re-test the transition through the DOM.

## Tests to remove (conservative — clearly low value only)
- `goals.spec.ts` **"G1 route renders"** — pure smoke; the page is already
  loaded and asserted by G3/G4/G7b, and rendered empty by ES1. Tautological.
- `meditation.spec.ts` **"M2 the rail links to it and marks it current"** —
  rail structure + current-state is now owned authoritatively by
  `nav-reduce.spec.ts`; this duplicates it per-page.
- `analysis.spec.ts` **"A2 the rail reaches it via the Self talk landing"** —
  same reason; `nav-reduce.spec.ts` covers step-UI reachability.
- `piem-analysis.spec.ts` **"PA1 the route renders with its heading"** —
  redundant with PA2, which loads the same page and asserts richer content.

(Kept deliberately: the per-page "renders with heading" smoke tests for
live-session/home/artefacts — they load heavy client loops or query-param views
that ES1's empty render does not exercise.)

## Test-run discipline
While iterating, run only the targeted spec (`playwright test e2e/<file>.spec.ts`)
plus `vitest run src/<changed>`. Run the full gate (`npm run gates` — tsc +
honesty + vitest + all Playwright) **once per PR before opening it**, not per
commit.

## Suggested order & why
PR-1 first (no #30 overlap, ships anytime). Then, after #30 merges: PR-2
(clears the inline detail out of `goals/page.tsx`), PR-3 (builds on the now-
slimmer goals page), PR-4 (schema "6" after #30's "5"; can run parallel to
PR-3 except for the shared `SavedNote`→`/goals/new` link).
