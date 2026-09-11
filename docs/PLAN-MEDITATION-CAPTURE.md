# PLAN — meditation capture: issues, habits, and a usefulness read

An implementation plan (not code) for the owner's ask: let a meditation be
**paused to capture** something, distinguish an **issue** from a **habit**, feed
the meditation list/analysis with what was captured during a sit, and close a
sit with a **usefulness read**. Reconciles each decision with what is already
built rather than duplicating it.

Ground truth read from the code on `master`:

- `insights` table exists (`store/schema.ts`, `SCHEMA_VERSION = "6"`), with
  `source ∈ meditation|session|routine|self` and a nullable `session_id`.
  `InsightCaptureFor source="meditation"` is already mounted at the player's
  **paused** phase (`meditation-player.tsx` ~line 613); `saveInsight`
  (`insight-actions.ts`) writes it, stamping `created_at`/`observed_on` server
  side. e2e `insights.spec.ts` (IN1/IN2) already drives it under `?fast=1`.
- `goals` = `{statement, metric_id (nullable), target_date?, note?}` + `goal_areas`
  + `tasks`. `createGoal`, `createGoalWithMeasure`, `createHabit` all exist in
  `app/goals/actions.ts`, return `{saved,reason?,id?}`, guard `store.writable`,
  `revalidatePath`. An **unmeasured goal is already exactly "a free-floating
  issue"**; setting `metricId` is "attaching a habit".
- `metrics` (habits) with `createHabit`; a metric needs `value_kind`,
  `evaluation`, and usually `unit`/`target`/band — i.e. more than one field.
- Meditation player saves **nothing** by design; `meditate/analysis` and
  `meditate/landing` say so plainly and only report the `m_meds` yes/no.
- The app's 1–10 self-report control is `PiemQuickEntry`: **number inputs, not a
  slider** — a slider's thumb would assert a value the person never gave. No
  verdict colour, true empty state, skippable, unrecorded ≠ zero.

---

## §1 — "Issue" reuses `goals`. No new table. **Confirmed.**

An issue *is* a goal: a statement, optionally a note, optionally measured.
Attaching a habit = giving it a `metric_id`. Adding a new `issues` table would
duplicate `goals` and force a second reconciliation everywhere goals are read.

**Terminology decision — "issue" is an entry verb, not a second noun.**

- The persistent vocabulary stays **goals** and **habits (metrics)**. We do
  **not** introduce a parallel "issues" list, tab, or badge. The `/goals`
  surface already reads honestly: a goal with no measure shows as "not measured"
  today, which is precisely "a free-floating note to resolve or reduce".
- At the point of capture the language is a verb: **"Raise an issue"** creates a
  goal with `metricId = null`; **"Start a habit"** creates a metric (and may be
  linked to a goal later). This keeps one taxonomy while honouring the owner's
  distinction at the moment it matters — entry.
- Copy rule: never call an unmeasured goal a "failure" or an "open problem to
  close" in a loss-framed way (G8). It is "something you are keeping an eye on,
  not yet measured".

This means **PR-3 writes no schema for issues** — it only wires capture UI to
the existing `createGoal` / `createHabit` actions plus a provenance breadcrumb
(§3).

---

## §2 — The pause capture: three honest choices, minimal inline form

At the **paused** phase (and the same chooser at the existing `self` and
`session` mounts), the person picks one of three, defaulting to the cheapest:

1. **Keep a note** — the existing `InsightCapture` textarea. Unchanged; this is
   the default and stays one keystroke away.
2. **Raise an issue** — a single statement field → `createGoal({statement,
   metricId:null, note:null})`. One field, inline, because a goal needs nothing
   more than a statement to exist honestly. After save, offer a copy-only link
   **"Add a measure"** → `/goals/[id]` (edit) so measuring is a deliberate later
   act, not forced at the pause.
3. **Start a habit** — a metric needs `value_kind` + `evaluation` (+ unit/target),
   which is more than one field and more than a paused sit should host. So this
   is a **short inline stub** (name + the yes/no-vs-number choice → `createHabit`
   with sensible defaults) **or a link out** to the measure path of `/goals/new`.
   **Recommendation: link out.** Rationale: the honest-measure form already
   exists (`NewGoalForm`), a half-built metric is worse than a deliberate one,
   and "attach a habit to an issue" is the owner's *hoped-for* path — which
   route (2) → "Add a measure" already serves better than a bare metric.

**UX shape:** a small segmented chooser above the capture body — three
`aria-pressed` chips ("Note" / "Issue" / "Habit"), Note selected by default,
each swapping the body below. Keep it inside the existing bordered `<section>`;
do not add a second panel. `InsightCapture` grows a `mode` prop rather than
being forked. The pure `nextCaptureState` transition is untouched (Note mode);
Issue mode gets its own tiny validator reusing `captureText` for the trim rule.

**"At any time" / "in talk":** these surfaces already exist — Home
(`source="self"`) and the session wrap (`source="session"`). The chooser is the
*same island*, so mounting it in those places (already mounted for notes) gives
issue/habit capture there for free. **No new global surface is built.** The
session wrap is "in talk"; Home is "on the person's own volition".

---

## §3 — Provenance: two nullable link columns on `insights`. Least schema.

The owner wants the meditation analysis to show **when** something was attached
during a sit and, **if a habit was linked, its data**. The minimal mechanism:

- **Always write an `insights` row as the breadcrumb** whenever a capture happens
  at a sit — note, issue, or habit. The row already carries `source`,
  `observed_on`, `created_at`. Add two nullable links so the breadcrumb can point
  at what it created:

  ```sql
  ALTER-equivalent (idempotent CREATE): insights gains
    goal_id   TEXT REFERENCES goals(id)   ON DELETE SET NULL,
    metric_id TEXT REFERENCES metrics(id) ON DELETE SET NULL
  ```

  (Written into the single `CREATE TABLE IF NOT EXISTS insights` in `schema.ts`;
  since dev reseeds on `SCHEMA_VERSION` bump, no live migration is needed.)

- On "Raise an issue": `createGoal` → then `createInsight({text: statement,
  source:'meditation', goalId, metricId:null})`. On "Start a habit" (if built
  inline): same with `metricId`. On a plain note: both links null, as today.

Why not a separate `provenance` table or a `sit_id`: there is no `sit` identity
to point at during the pause (the sit isn't persisted until `done`, §4), and
`observed_on` + `source='meditation'` already co-locates a day's captures with
that day's sit. Two nullable columns are strictly less schema than a join table
and let the analysis do one read.

**Analysis read:** `insights.filter(source==='meditation')`, grouped by
`observed_on`; for any with `metricId`, pull that metric's entries to show its
data. `text` is the note/issue statement; `goalId` links to `/goals/[id]`.

---

## §4 — The usefulness read at `done`: a new `sits` table, discrete 1–10

Sits currently persist nothing. The owner's fallback ("if analysis has little
else, capture a graphical 1–10 usefulness at the end") is the one new
first-class record. Design, honest by construction:

**Schema (bumps to "7", with §3's columns, one migration):**

```sql
CREATE TABLE IF NOT EXISTS sits (
  id          TEXT PRIMARY KEY,
  observed_on TEXT NOT NULL,
  useful      INTEGER NOT NULL CHECK (useful BETWEEN 1 AND 10),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sits_by_day ON sits(observed_on);
```

- `useful` is **NOT NULL** because the row's whole reason to exist is the read;
  a sit where the person **skips** the read simply writes **no row**. Unrecorded
  ≠ zero, and a missing sit row is absence, not a low number — the analysis must
  never count skipped sits as "0/10".
- **Many rows per day allowed** (no day PK): a person may sit twice. Each read is
  its own timestamped position, never averaged into a day "score".
- Deliberately minimal: **no length, no voice, no before/after mood** stored.
  Those remain the honest gaps the analysis already names — recording them is a
  separate, costed decision, out of scope here.

**Control — discrete 1–10, drawn, no default selection.** Consistent with
`PiemQuickEntry`'s stance: a slider asserts a value via its thumb; we refuse
that for an unset read. Use a **row of ten labelled buttons** (like the mood
chips), `aria-pressed` on the chosen one, nothing pressed until the person
chooses, plus a **"Skip"** that records nothing. Heading is a plain question:
*"How useful did this sit feel?"* — a self-report **position**, never rendered
as a percentage or graded with a verdict colour, and the copy says so ("your
own read, not a mark").

**Persistence:** `Store.createSit(input: Omit<Sit,"id">)` mirroring
`createInsight`; `saveSit(useful:number)` server action mirroring `savePiem`
(guard `writable`, stamp `observed_on`/`created_at` server side, return
`{saved,reason?}`, `revalidatePath('/meditate/landing','/meditate/analysis')`).
`FixtureStore.createSit` is a shaped no-op.

**Placement & harness:** rendered on the player's `done` phase. `done` is
reachable under `?fast=1` today (Begin → the compressed clock reaches the end,
or Stop → done), with **no microphone**, so the read is reachable in the e2e
harness. The read sits above the existing "Again / Change settings" buttons.

---

## §5 — Meditation analysis, from real data

`meditate/analysis` (and the shorter `meditate/landing` summary) gain two
real sections and keep an honest gap section:

1. **Usefulness recorded** — from `sits`. Show `n = <count>` reads, and the
   spread of positions (e.g. a small distribution or the sequence of drawn
   positions over time). **No mean presented as a grade**, no %, no verdict
   colour. If `n` is below a small floor, say "too few to show a pattern yet"
   rather than draw one. Honest empty state when `n = 0`: "No usefulness read
   recorded yet."
2. **Raised during a sit** — from `insights` where `source='meditation'`,
   newest first: the note/issue text, the day it was attached, a link to the
   goal (`goalId`) when present, and, when `metricId` is set, that habit's
   recent data (reuse `Sparkline`/`readMeasure`). Empty state: "Nothing raised
   during a sit yet."
3. **What this still cannot tell you** — keep, but **narrow** it: the player now
   saves the usefulness read and any captures, so drop those from the gap list.
   Length actually sat, voice/sound preference, and before/after mood remain
   honest gaps and stay listed, still framed as a real cost, not an oversight.

No blended score across the two sections; they are reported side by side with
their own `n`.

---

## PR breakdown (dependency order, each independently gated)

### PR-1 — schema + store + types (foundation) · bumps SCHEMA_VERSION "6" → "7"
Files: `store/schema.ts` (add `sits` table + its index; add `goal_id`/`metric_id`
to the `insights` `CREATE`; **bump `SCHEMA_VERSION` to `"7"`** — the one
load-bearing constant), `store/types.ts` (`Sit` type; `Insight` gains optional
`goalId`/`metricId`; `Snapshot.sits`; `createSit` on `Store`),
`store/sqlite-store.ts` (`createSit`, read `sits` into snapshot, select the two
new insight columns, write them in `createInsight`),
`store/fixture-store.ts` (`sits: []`, `createSit` shaped no-op, insight links),
`store/store.test.ts` (one persistence claim: a sit round-trips; an insight with
a `goalId` round-trips).
Gates: `store.test.ts`, typecheck, `check-honesty`.
Model: **Haiku** — mechanical schema/type/fixture + the one persistence test,
following the `entry_logs`/`insights` precedent exactly.

### PR-2 — usefulness read at `done` (§4) · depends on PR-1
Files: new `components/meditation-useful.tsx` (client island: ten drawn
buttons + Skip, no default, `{saved,reason?}` handling), new `app/sit-actions.ts`
(`saveSit`), mount in `meditation-player.tsx` `done` phase,
`meditate/analysis/page.tsx` + `meditate/landing/page.tsx` add the "Usefulness
recorded" section (may be split to PR-4 if kept lean).
Gates: extend `meditation.spec.ts` **or** `insights.spec.ts` with **one** spec —
under `?fast=1`, reach `done`, record a read, assert it shows on
`/meditate/analysis`; **and** a skip records nothing (reuse the IN2 shape).
Reuse the existing meditation axe scan (M8) — **no new a11y scan**. Retarget
M7 ("a sit writes nothing") which is now false: it becomes "a sit writes nothing
unless you record a usefulness read".
Model: **Opus** — honesty framing of the read (position not grade) and the
no-default control; the action itself is mechanical.

### PR-3 — issue / habit capture at the pause (§1–§3) · depends on PR-1
Files: `components/insight-capture.tsx` (add the three-way `mode` chooser + an
Issue single-field body; keep `nextCaptureState` for Note mode intact),
`components/insight-capture-for.tsx` (pass through the new actions),
new/extended actions to `createGoal` + write the linked `insights` breadcrumb
(reuse `app/goals/actions.ts`; add a thin `raiseIssue` wrapper in
`insight-actions.ts` that creates the goal then the linked insight in one
result). Habit path links out to `/goals/new` measure path (no inline metric).
Gates: **one** spec — an issue raised at the pause creates an unmeasured goal
that appears on `/goals` and leaves a `source='meditation'` insight linked to it.
`nextCaptureState` stays unit-tested; **do not** re-drive it through the DOM.
Reuse existing axe scans.
Model: **Opus** — the taxonomy honesty ("issue" as verb, not a second noun) and
the copy are the whole risk; the wiring reuses existing actions.

### PR-4 — meditation analysis from real data (§5) · depends on PR-1 (nicer after 2+3)
Files: `meditate/analysis/page.tsx` (both real sections + narrowed gap section),
`meditate/landing/page.tsx` (short usefulness summary). Server-component-first;
`dynamic = "force-dynamic"` already set.
Gates: **one** spec — with a recorded sit and a meditation insight in the demo
world, `/meditate/analysis` shows both with their `n`, no `%`; the **empty world
(:3101) stays honestly empty** (reuse the empty-state pattern, no fabricated
zeros). Reuse the `piem-analysis`/existing axe scan.
Model: **Opus** — honest rendering of positions and the empty state.

**Order:** PR-1 → then PR-2, PR-3 in parallel → PR-4. Only PR-1 touches
`SCHEMA_VERSION`; nothing else bumps it.

---

## Honesty / a11y notes carried through every PR

- **G8:** no streaks/badges/XP/reward/"well done"/"keep it up"/"fail". A skipped
  usefulness read or an unmeasured issue is **data, not failure**
  (`check-honesty.mjs` runs in CI).
- **No blended scores.** The four PIEM areas, the usefulness reads, and habit
  data are never summed into one number. Usefulness is a **position 1–10**, a
  self-report, never a %, never verdict-coloured.
- **Unrecorded ≠ zero.** A skipped read writes no `sits` row; the analysis must
  not read a missing sit as 0/10. A skipped/absent capture leaves nothing.
- **a11y AA on dark:** the ten usefulness buttons use `aria-pressed` (they are
  `<button>`s, not `<a>`); inline prose links stay underlined and
  `text-amber-500`+/`text-neutral-400`+; nothing relies on colour alone.
- **Server-component-first;** client islands only for the pause chooser and the
  usefulness control. Actions return `{saved,reason?}`, check `store.writable`,
  `revalidatePath`. Pages reading `sits`/`insights` keep `dynamic="force-dynamic"`.
- **Harness:** every new capture is reachable under `?fast=1` with no microphone;
  the empty world stays empty.

---

## Remaining suggestions (regenerated roadmap)

The owner referred to a "next suggestions doc" that is **not committed** anywhere
in the repo or history. Reconstructed from the deferred items in
`git show feature/design-pass:docs/PLAN-DESIGN-PASS.md`,
`docs/PROPOSAL-ANALYSIS.md`, the artboards in `design/goals/*.dc.html`
(`InsightToGoal`, `PiemAnalysis`, `CalendarV2`), and this meditation work —
prioritised so the owner can pick the next phase:

**Near-term (small, high-value, store already ready)**

1. **InsightToGoal inline conversion** *(deferred in PLAN-DESIGN-PASS PR-4)* — turn
   a kept note into a trackable goal/habit **in place** (area chips + measure),
   rather than only linking out. This is the natural completion of §2/§3 here:
   the "Raise an issue" verb becomes "promote this note". Artboard exists
   (`InsightToGoal.dc.html`, "Anything worth keeping an eye on?").
2. **Calendar day panel shows captures + PIEM reading** *(PLAN-DESIGN-PASS PR-1,
   partly the "Meaning column")* — surface the day's `insights` (now including
   issues/habits raised) and the four 1–10 readings read-only in `DayPanel`,
   "No reading recorded" when absent. Rename the `/artefacts` H1 to **Calendar**
   to match the rail.
3. **PiemAnalysis "mark useful / not useful"** *(deferred; `PiemAnalysis.dc.html`)*
   — let the person mark an analysis finding as useful or not, which settles it
   back rather than scoring it. Pairs conceptually with the sit-usefulness read
   built here.

**Medium-term (more surface / persistence)**

4. **CalendarV2 richness** *(deferred, "keep simple" for now)* — per-measure hover
   modal, the Physical/Intellectual/Emotional/… icon filter row, and
   "worse↔better than usual" per-mark colour. Explicitly kept simple so far.
5. **Optional model prose/follow-ups on `/artefacts?view=analysis`**
   *(PROPOSAL-ANALYSIS §2)* — the two `analysis.prose` / `analysis.followups`
   toggles exist on `/settings` and ship **off**; the model would write only the
   connective prose over already-computed findings (every number checked back).
   The deterministic screen is the default and stays fully useful without it.

**Explicitly not to build**

6. **CompositeScore** — marked **REJECTED** in the design pass; a single blended
   number violates the no-blended-score rule. Do not build.

---

## Summary

**Data model.** An *issue* reuses `goals` (unmeasured goal); "issue" is an entry
**verb**, not a second noun — the app keeps one goals/habits taxonomy. Attaching
a habit = giving the goal a `metric_id`. Provenance is the **least-schema**
option: two nullable columns (`goal_id`, `metric_id`) on the existing `insights`
table, and every sit-time capture writes an `insights` breadcrumb
(`source='meditation'`, `observed_on`) that can point at what it created. The one
genuinely new record is a `sits` table `{id, observed_on, useful 1–10 NOT NULL,
created_at}` for the end-of-sit usefulness read — a skipped read writes no row
(unrecorded ≠ zero), the control is discrete 1–10 buttons (no slider, no
default), and it is a self-report **position**, never a %. `SCHEMA_VERSION` bumps
**"6" → "7"** once, in PR-1.

**PR breakdown.** PR-1 schema/store/types (**Haiku**, one persistence test);
then in parallel PR-2 usefulness read at `done` (**Opus**, reachable under
`?fast=1`) and PR-3 issue/habit chooser at the pause reusing `createGoal`/
`createHabit` (**Opus**, taxonomy honesty); then PR-4 rewrites
`meditate/analysis` to show usefulness `n` + captures-during-sits and narrows the
honest gap section (**Opus**). Each is independently gated with one new spec,
reusing existing axe scans; M7 ("a sit writes nothing") is retargeted.

**Top remaining-suggestion items.** (1) InsightToGoal **inline conversion** of a
note into a trackable goal/habit; (2) **Calendar day panel** surfacing captures
+ the PIEM reading, and the `/artefacts` → **Calendar** rename; (3) PiemAnalysis
**useful / not-useful** marking on findings; (4) CalendarV2 richness (kept simple
for now); (5) the optional **model prose** layer behind the existing off-by-default
analysis toggles. CompositeScore stays **rejected**.
