# PLAN — the PIEM metric (a self-recorded daily reading + correlation analysis)

Status: proposal. No feature code written. This plan is grounded in a read of
the actual files, not a guess at their shape. Key sources consulted:
`src/lib/store/{schema,types,sqlite-store,fixture-store,index}.ts`,
`src/lib/{measurements,piem,piem-summary,analysis,starter-habits,piem-seed}.ts`,
`src/components/{quick-log,flow-runner,new-habit-form}.tsx`,
`src/app/{do,goals/log,artefacts,readings}/…`, `src/app/{log-actions,goals/actions}.ts`,
`scripts/check-honesty.mjs`, and the `e2e/*.spec.ts` gates.

---

## 1. What the user asked for (restated, so the plan is checkable against it)

- A **new first-class metric**: the person records, once per day, **four values
  — one per area (P·I·E·M), each 1–10**. This is its own tracked series over
  time, distinct from the existing PIEM *frame* (the `areas` table) and from
  ordinary habit metrics.
- **Entry UX**: a compact **single-line control with four nested inputs** (one
  per area, 1–10), shown as a **standard, semi-mandatory data point at the start
  of every data-recording session** — i.e. at the top of the day logger
  (`/goals/log`) and of flow step 1. It must feel like a quick gut read, **not**
  invite deliberation. **Skippable, present by default.**
- **The point — analysis**: find which *other* habits/metrics/medications best
  **correlate** with the recorded PIEM values over time. PIEM is the **dependent**
  variable; every other habit/metric/medication is an **independent** variable.
  Obvious expected hits: sleep, reduced sugar.

## 2. Hard constraints this plan is built around

1. **Radical honesty / no gamification.** `scripts/check-honesty.mjs` (G8) bans,
   as whole words in `src/**`: *streak, badge, XP, level up, don't break, you
   lost, keep it up, well done, fail(ed/ure), reward, points earned*. (Negations
   like "not a failure" and comment lines are exempted.) All PIEM copy is written
   to pass G8 without relying on the negation escape hatch.
2. **Never blend the four into one hidden number.** `src/lib/piem.ts` already
   states the areas are "a FRAME, not a score … never blended into one number".
   The daily reading keeps the four separate structurally and on screen. An
   optional derived average is explicitly **out of scope for these PRs**; if ever
   added it must be labelled "derived" and never persisted, never a gauge, never
   a percentage.
3. **No gauge/metric as a percentage.** A number the person recorded (1–10) may
   be shown as itself. A rank coefficient (−1…1) may be shown as itself. Nothing
   is rendered as `%`. (The empty-state gate ES4 asserts no `\d+%` on analysis.)
4. **Honest correlation for small samples.** State `n` on every claim, guard with
   a minimum-days floor, never present a coefficient the data can't support,
   never imply causation. Prefer a transparent, explainable method over a black
   box. Reuse the discipline already in `piem-summary.ts` (`MIN_DAYS = 5`) and
   `analysis.ts` (`TREND_MIN_N`, `SPLIT_MIN_N`, "difference, not a cause").
5. **"PIEM metric" is the name.** The app never *scores the person*; the person
   *records a metric*. Copy always says "you recorded" / "your read of the day",
   never "your score". The Readings screen's "this app has no scores" line stays
   true and is left as-is (see §9).

---

## 3. Data-model decision — RECOMMENDED: a dedicated, area-keyed `piem_ratings` table

Two options were weighed.

### Option (a): four auto-provisioned "metrics" (kind=`rating`) linked 1:1 to areas, reusing `entries`
- **For:** correlation becomes uniform — PIEM is just four more `entries`
  series; `readMeasure`/`analyse` already understand `entries`.
- **Against (decisive):**
  - **Breaks the empty world.** `getStore()` deliberately starts a fresh DB
    *genuinely blank* (`BETTER_ME_SEED` unset → no seed). Auto-provisioning four
    metrics means the DB is never empty; `e2e/empty-state.spec.ts` (ES1, ES3 "No
    habits to log yet", ES5 "no fabricated zero") and the first-run "blank +
    examples" philosophy would all break.
  - **Pollutes existing surfaces.** Those four metrics would appear in the
    `QuickLog` list, in `readAreas` verdicts, and in `analyse`'s trend/flat
    findings — PIEM would masquerade as an ordinary habit, which is exactly the
    "first-class, distinct" requirement inverted.
  - **Scale mismatch.** The existing `rating` control is **0–10** (an 11-chip
    row in `quick-log.tsx`); PIEM is **1–10**. Reusing it muddies both.

### Option (b): a dedicated `piem_ratings` table — RECOMMENDED
A long/narrow table, **one row per area per day**:

```sql
CREATE TABLE IF NOT EXISTS piem_ratings (
  observed_on TEXT NOT NULL,
  area_id     TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  value       INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
  PRIMARY KEY (observed_on, area_id)
);
CREATE INDEX IF NOT EXISTS piem_by_day ON piem_ratings(observed_on);
```

**Why this shape:**
- **Keeps the four separate by construction** — no composite column, no blended
  number. Honours `piem.ts`'s "nothing downstream may assume there are exactly
  four, or that their ids are P/I/E/M": the table is keyed by whatever `areas`
  the person actually has (renamed, custom, or the default four).
- **First-class and non-polluting.** It does not touch `metrics`/`entries`, so
  the habit logger, area verdicts, and existing trend analysis are unchanged.
- **Empty world stays truly empty.** No rows until the person records; absence is
  honest ("nothing recorded yet"), never a fabricated zero. A day with no PIEM
  row is *unrecorded*, which the correlation math treats as **absent, not 0**.
- **Ties the reading to the person's own areas** — the entry control renders one
  input per existing area (usually four), so "semi-mandatory four inputs" and
  "custom/none areas" are the same code path. Edge case: if `areas` is empty
  (person chose "none" in first-run), the control shows an honest "no areas set
  up yet" line linking to `/first-run`, and records nothing.

**Correlation ergonomics under (b):** both sides reduce to *a series keyed by
date*. PIEM gives `Map<observed_on, value>` per area; every habit gives
`Map<observed_on, value>` from `entries`. The pure correlation functions take
plain aligned numbers, so two sources cost nothing — the math is source-agnostic.

**Cost:** `SCHEMA_VERSION` bump `"2"` → `"3"`; one new `Snapshot` field; two new
`Store` methods; a FixtureStore no-op. All small and mechanical.

---

## 4. Store + schema changes (PR1)

- **`schema.ts`**: add the `piem_ratings` table above; bump `SCHEMA_VERSION` to
  `"3"`. (`CREATE TABLE IF NOT EXISTS` keeps the migration idempotent, matching
  the file's existing style; the version bump is what triggers a dev reseed.)
- **`store/types.ts`**:
  - `Snapshot` gains `piemRatings: { observedOn: string; areaId: string; value: number }[]`.
  - `Store` gains:
    ```ts
    /** Record (or clear) one area's 1–10 reading on one day. clear removes it —
     *  "not recorded" is a real state, distinct from a low number. */
    putPiem(
      r:
        | { observedOn: string; areaId: string; value: number }
        | { observedOn: string; areaId: string; clear: true },
    ): Promise<void>;
    ```
    Per-area (not per-day-batch) to mirror `putEntry`'s upsert-one shape and let
    the island persist each input independently and optimistically.
- **`sqlite-store.ts`**: read `piem_ratings` into `Snapshot.piemRatings`; add the
  seed clause into `seed()` (so `--seed=demo` can carry sample PIEM data later);
  implement `putPiem` with the same `INSERT … ON CONFLICT(observed_on, area_id)
  DO UPDATE` / `DELETE` pattern as `putEntry`.
- **`fixture-store.ts`**: `read()` includes `piemRatings: []` (via
  `fixtureSnapshot()`); `putPiem` is an `async` no-op, consistent with the other
  read-only writes (`writable` stays `false`, and the UI honours it).

**PR1 gates (unit, `src/lib/store/store.test.ts`):**
- `putPiem` upsert then re-`read()` returns the row; a second `putPiem` for the
  same (day, area) replaces rather than duplicates (PK enforced).
- `putPiem({…, clear:true})` removes the row; `read()` no longer lists it.
- `CHECK (value BETWEEN 1 AND 10)` rejects 0 and 11.
- `FixtureStore.putPiem` is a no-op and `read().piemRatings` is `[]`.

**Honesty risk:** low. **Haiku-suitability:** borderline — mechanical, but the
schema/version bump and the CHECK constraint want a careful eye; treat as
care-needed.

---

## 5. The entry control (PR3) — `PiemQuickEntry` client island

**Component shape.** A small client island (`src/components/piem-quick-entry.tsx`)
rendered as **one `<fieldset>`** with a `<legend>` such as *"Today's quick read —
1 to 10, first instinct"*. Inside, a single flex row of one **nested group per
area**. Each group is an area label + a compact **`<input type="number" min={1}
max={10} step={1} inputMode="numeric">`**, tinted with the area's `colour`.

**Why number inputs, not chips or a slider:**
- A **slider is rejected** for the same reason `quick-log.tsx` rejects it for
  ratings: a slider must render a thumb *somewhere*, asserting a value the person
  never gave. A number input has a **true empty state** (placeholder `–`).
- A 0–10 **chip row × four areas = 40 controls on one line** — impossible on a
  single line and it invites deliberation. Four number inputs read as one quick
  line: type a digit, `Tab`, next area. This matches "quick gut feeling, no
  overthinking".

**A11y:**
- Real form controls only. Each input carries `aria-label={`${area.name}, 1 to
  10`}` (or a visible `<label htmlFor>`); the group is a `<fieldset>`/`<legend>`.
- Keyboard: `Tab` moves across the four; native `ArrowUp/Down` increments within
  1–10. No custom key handling needed.
- **No `aria-pressed`** here — that attribute is for the toggle/chip pattern (and
  is invalid on `<a>`); these are inputs, so it does not apply.
- The recorded digit is shown plainly. **No verdict colour, no ✓/over, no
  face** — grading the number would imply a score.

**"Semi-mandatory but skippable" reads as:** the control is the first thing on
the form, present by default, the first area optionally auto-focused. A quiet
inline **"Skip today's read"** button records nothing and collapses the control
to a one-line "skipped for today — you can still add it" note. Nothing blocks the
rest of the form. No nagging, no loss framing (G8-safe).

**Empty / partial states:** an untouched area shows placeholder `–`, never `0`.
*(Changed by `docs/decisions/0002-piem-shows-5-by-default.md`: on a day with no
saved reading each area now shows a muted, labelled suggestion of 5, written
only on Save; an emptied box shows `–` and is not written.)*
Recording three of four is fine and honest — the fourth stays absent. If `areas`
is empty, render "No areas set up yet" + a link to `/first-run`; record nothing.

**Write path (`src/app/piem-actions.ts`, `"use server"`):**
```ts
export interface SaveResult { saved: boolean; reason?: string }
export async function savePiem(
  r: { observedOn: string; areaId: string; value: number },
): Promise<SaveResult>;         // guards store.writable, try/catch, never throws
export async function clearPiem(
  observedOn: string, areaId: string,
): Promise<SaveResult>;
```
Exactly the shape of `log-actions.ts`: check `store.writable` first (read-only
copy → `{saved:false, reason:"this copy is running read-only"}`), call
`putPiem`, `revalidatePath("/goals")`, `"/goals/log"`, `"/do"`, `"/artefacts"`,
`"/goals/analysis"`. The island updates optimistically on change (typing must not
wait on disk) and, on a failed save, keeps what was typed with a calm inline note
— mirroring `QuickLog`'s `saveProblem` behaviour, never rolling a value back.

**Mount point.** Rendered at the **top of `/goals/log`** (above `<QuickLog>`),
inside the existing server component which already has `areas` available via
`getStore().read()`. (Note: `/goals/log` currently only destructures `metrics,
entries`; PR3 adds `areas` + `piemRatings` to that read.)

**PR3 gates (`e2e/piem.spec.ts`, seeded server):**
- P1: `/goals/log` shows a `PIEM`/"quick read" fieldset with **four labelled
  1–10 number inputs on one visual row**.
- P2: entering values then reloading shows them persisted (proves `savePiem` →
  `piem_ratings`).
- P3: an untouched area shows a placeholder, and the page body contains **no
  bare `0`** styled as a value for it (guards fabricated-zero). *(Now: a day
  with a saved round shows its saved values and blanks, never the suggested 5;
  see decision 0002.)*
- P4: "Skip today's read" records nothing and the four inputs stay empty after
  reload.
- P5: `AxeBuilder` scan (`wcag2a`,`wcag2aa`) — no critical/serious violations.
- P6: rendered body contains none of the G8 banned words (belt-and-braces beside
  the source-level G8 gate).

**Honesty risk:** medium (copy + no verdict colouring). **Haiku-suitability:**
care-needed.

---

## 6. Mounting in the flow (PR4)

Render the same `<PiemQuickEntry>` at the **very top of flow step 1** in
`src/components/flow-runner.tsx` (above the existing `<QuickLog>` block), so the
reading is the first thing captured in the full flow, per "start of every
data-recording session".

Note a pre-existing wrinkle to respect: step 1's copy says *"Nothing here is
saved yet"*, yet `<QuickLog>` already calls `saveEntry` and does persist. That
copy is stale relative to the current store. **PR4 does not fix that line**
(out of scope), but PIEM must behave consistently with QuickLog — i.e. it *does*
persist through `savePiem`. If desired, a one-line copy correction can ride
along, but it is optional and flagged, not required.

**PR4 gate:** extend `e2e/flow.spec.ts` — flow step 1 renders the PIEM fieldset
with four 1–10 inputs.

**Honesty risk:** low. **Haiku-suitability:** yes — pure composition + one
assertion.

---

## 7. Medications as independent variables (PR6)

Medications need no schema work: they enter the **same `metrics`/`entries`**
pipeline as any habit, so the correlation engine treats them uniformly as
independent variables. The only gap is that no medication *example* exists today
(`m_meds` in the fixtures is "Meditated", a bool — not medication).

Add medication examples to `src/lib/starter-habits.ts` (these seed **nothing** —
they are tap-to-prefill suggestions in `new-habit-form.tsx`):
```ts
{ name: "Medication (as prescribed)", valueKind: "bool",  evaluation: "none", areaIds: [] },
{ name: "Sugar",                       valueKind: "quantity", evaluation: "at_most", target: 1, unit: "servings", areaIds: ["physical"] },
```
- Medication as **`bool` / `none`** ("just record it") — taking a prescribed dose
  is not pass/fail, so no target. (A dose-tracking variant would be `count`/
  `quantity`; note it, default to bool.)
- "Sugar" is added deliberately because it is one of the user's expected obvious
  correlation hits and there is currently no sugar metric to correlate against.

**PR6 gate (unit):** `starter-habits.test.ts` asserts a medication example of
`valueKind:"bool"`/`evaluation:"none"` and a sugar example exist. `check:honesty`
runs over the change.

**Honesty risk:** low. **Haiku-suitability:** yes — data file + one test.

---

## 8. Correlation: pure module + analysis surface

### 8a. Recommended method (given typically small n)

Two transparent, explainable methods — **no black box, no p-values** (p-values
mislead at n≈15–30 and invite "significance" theatre). Instead the number is
always auditable via a shown table.

1. **Contrast split** (headline, for **binary / target-met** predictors — the
   most robust thing you can say with few days): *"on the 12 days you recorded
   `Meditated`, Emotional averaged 7.1; on the other 9 days, 5.8."* This is the
   method `analysis.ts` already uses for co-occurrence, extended to a PIEM area
   as the dependent value. Each side must clear `SPLIT_MIN_N` (5) or it is not
   claimed. Robust, needs no distributional assumptions, trivially explained.

2. **Spearman rank correlation ρ** (for **numeric** predictors — sleep hours,
   sugar servings, screen time): reported as ρ with n over the overlapping days.
   **Spearman, not Pearson**, because self-tracked series are small, non-normal,
   and outlier-prone; rank correlation captures a monotonic "moves together"
   relationship without being dragged by one odd day, and it is honest about
   only claiming *order*, not a linear law. Guarded by `MIN_PAIRS` overlapping
   recorded days; below that it is reported as "not enough overlap yet", never as
   a coefficient.

Both always carry **n**. Neither uses causal language. "Unrecorded ≠ zero" is
enforced structurally: a day missing from either `Map` is simply not a pair.

### 8b. Pure functions to add — `src/lib/correlation.ts` (PR2)

```ts
/** Overlapping recorded days needed before any coefficient is shown. */
export const MIN_PAIRS = 10;
/** Reuse analysis.ts's split floor: each side of a contrast needs this many. */
export const SPLIT_MIN_N = 5;

export interface Paired { on: string; x: number; y: number }
/** Inner join two date→value maps; unrecorded days on either side drop out. */
export function pairOn(
  dep: Map<string, number>, indep: Map<string, number>,
): Paired[];

/** Spearman's ρ with tie-averaged ranks. Returns null below MIN_PAIRS. */
export function spearman(pairs: Paired[]): number | null;

export type Assoc =
  | { kind: "too-little"; n: number; need: number }
  | { kind: "rank";     rho: number; n: number }
  | { kind: "contrast";
      withMean: number;  withN: number;
      withoutMean: number; withoutN: number;
      delta: number; n: number };

/** Split a dependent series by a predicate over predictor days (binary/at-least). */
export function contrast(
  depByDay: Map<string, number>, predicateTrueDays: Set<string>,
): Assoc;   // "too-little" if either side < SPLIT_MIN_N

export interface AreaCorrelation {
  areaId: string; areaName: string;
  n: number;                       // recorded PIEM days for this area
  associations: {
    metricId: string; metricName: string; assoc: Assoc;
  }[];                             // strongest |effect| first; too-little last
}

export interface CorrelateInput {
  areas: Area[];
  metrics: Metric[];
  entries: Entry[];
  piemRatings: { observedOn: string; areaId: string; value: number }[];
}
/** The whole surface: for each area (dependent), each metric (independent). */
export function correlatePiem(input: CorrelateInput): AreaCorrelation[];

/** Honest one-liner for an Assoc — carries n, no causation. Copy lives here,
 *  not in JSX, so the honesty rules are testable. */
export function describeAssoc(a: Assoc, areaName: string, metricName: string): string;
```

**Honesty guards baked into the module (each with a test):**
- No coefficient below `MIN_PAIRS`; no contrast side below `SPLIT_MIN_N` — those
  become `too-little`, which is *reported*, not silently dropped.
- Every returned `Assoc` variant carries `n`; there is no code path that yields a
  finding without one (mirrors `analysis.ts`'s `Finding.n`).
- `describeAssoc` never emits "cause/because/makes/improves"; it says "moves
  together with" / "differs on days you recorded", and states both group sizes.
- A missing day is absent from the pairing — asserted by a test feeding gaps.

**PR2 gates (unit, `src/lib/correlation.test.ts`):**
- `spearman` on a known monotonic set returns ρ≈1; on a known anti-monotonic set
  ≈ −1; on `< MIN_PAIRS` returns `null`.
- `contrast` computes the two means/Ns; `< SPLIT_MIN_N` on a side → `too-little`.
- `pairOn` drops days recorded on only one side (unrecorded ≠ zero).
- `describeAssoc` output contains `n = …` and none of: "cause", "because",
  "improves"; and passes the G8 word list.

**Honesty risk:** medium (the math must not fabricate). **Haiku-suitability:**
care-needed.

### 8c. The analysis surface (PR5) — a dedicated route `/goals/analysis`

**Where it lives.** A **new server route** `src/app/goals/analysis/page.tsx`
(`export const dynamic = "force-dynamic"`), titled e.g. *"What moves with your
read of the day"*, with a rail link. **Not** folded into `/artefacts?view=
analysis`, because that page short-circuits to "Nothing captured yet" when there
are **no sessions** (`timeline.events.length === 0`) — which would wrongly hide
PIEM correlations, since PIEM needs no sessions at all. A dedicated route owns
its own empty state. (`/goals` is already "where you LOOK at the four areas", so
`/goals/analysis` is the natural sibling of `/goals/log`.)

**What it shows** — all numbers come from `correlation.ts`; the component chooses
no thresholds and computes no averages (same rule as `AnalysisView` in
`artefacts/page.tsx`):
- **Per area** (the dependent variable): a heading + its `n` (recorded PIEM days).
  If `n < MIN_DAYS` → an honest "not enough recorded yet (n = …)" and nothing is
  claimed for it.
- **Per independent habit/med**: one line via `describeAssoc` —
  - numeric + overlap ≥ `MIN_PAIRS` → *"moves together with Sleep: ρ = 0.42 over
    18 shared days"*;
  - binary/target-met → *"on the 12 days you recorded Meditated, Emotional
    averaged 7.1; on the other 9, 5.8"*;
  - below the floor → grouped under "not enough overlap yet", listed, never a
    number.
- A **"Show the numbers"** `<details>` with the **paired table** (date · area
  value · habit value) — matches the existing A4 pattern ("numbers available as a
  table") and makes every claim auditable.
- A **"What this cannot tell you"** block (reusing the `limitsParagraph` shape):
  correlation is not cause; a day you did not record is **absent, not a zero**;
  small-n caveat; the minimum-days guard; and the reminder that a month is not
  long enough to be sure.

**Empty world.** With a blank DB, `correlatePiem` returns areas (if any) each
with `n = 0`, or nothing if areas are also empty. The page renders "Nothing
recorded yet — this fills in as you record your daily read", **no zeros, no `%`**.
Add `/goals/analysis` to the `SCREENS` array in `e2e/empty-state.spec.ts` so ES1
(renders with an `<h1>`), ES2 (safety net present), ES4-style (n = 0, no `%`),
and ES5 (no fabricated `0 of N`) all cover it. The safety net (`data-testid=
"crisis-link"` + `safety-disclaimer`) comes from `rail.tsx`, so a new route
inherits it — verify it is present, don't re-add it.

**PR5 gates (`e2e/piem-analysis.spec.ts` + empty-state additions):**
- PA1: route returns 200 and `<h1>` renders.
- PA2: rail links to it and marks `aria-current="page"` (mirrors A2).
- PA3 (seeded): at least one association line states `n` / "shared days" and a
  real value; a binary predictor shows the two group means with both Ns.
- PA4: "Show the numbers" reveals a table with > 2 rows (mirrors A4).
- PA5: "What this cannot tell you" block is present and mentions that a day not
  recorded is not a zero.
- PA6 (empty world): body contains "nothing recorded yet", `n = 0`, and matches
  neither `\b\d+%` nor `\b0 of \d+\b`.
- PA7: `AxeBuilder` clean; PA8: body carries no G8 banned word.

**Honesty risk:** high — this is the feature's whole point; causation language,
`n`, thresholds, and empty-state all live here. **Haiku-suitability:**
care-needed.

---

## 9. Copy reconciliation (Readings "no scores")

`/readings` says the app "has no scores and nothing to keep unbroken", and `/do`
says it "keeps no score of how often you turn up." **Both stay true**: PIEM is a
number the *person records about their own day*, not a grade the *app assigns to
the person*. No change is required to pass G8 (the word "score" is not banned).
The rule for all new PIEM copy: say "your read of the day" / "you recorded",
never "your score" / "your PIEM score". If any ambiguity is felt on the analysis
page, add one clarifying line ("these are the numbers you recorded, read against
your habits") rather than editing the Readings copy. Do **not** introduce any G8
word; do not lean on the negation exemption for user-facing strings.

---

## 10. PR breakdown (each independently gated)

| PR | Scope | Files | Migration | New gates | Honesty risk | Haiku? |
|----|-------|-------|-----------|-----------|--------------|--------|
| **PR1** | Schema + store plumbing | `store/schema.ts`, `store/types.ts`, `store/sqlite-store.ts`, `store/fixture-store.ts`, `lib/fixtures.ts`(snapshot) | **yes**: `piem_ratings`, `SCHEMA_VERSION "2"→"3"` | `store.test.ts`: putPiem upsert/clear/CHECK, fixture no-op | low | borderline (care) |
| **PR2** | Correlation math | **new** `lib/correlation.ts`, `lib/correlation.test.ts` | no | spearman/contrast/pairOn/describeAssoc guards | medium | care |
| **PR3** | Entry control + write path + mount on logger | **new** `components/piem-quick-entry.tsx`, **new** `app/piem-actions.ts`, `app/goals/log/page.tsx` | no | `piem.spec.ts` P1–P6 (render, persist, empty≠0, skip, a11y, G8) | medium | care |
| **PR4** | Mount in the flow | `components/flow-runner.tsx` | no | `flow.spec.ts`: step-1 PIEM control | low | **yes** |
| **PR5** | Analysis route + empty state + rail | **new** `app/goals/analysis/page.tsx`, `lib/nav.ts`(rail), `e2e/empty-state.spec.ts`(add screen) | no | `piem-analysis.spec.ts` PA1–PA8 | high | care |
| **PR6** | Medication + sugar examples | `lib/starter-habits.ts`, `starter-habits.test.ts` | no | unit: examples exist; `check:honesty` | low | **yes** |

**Dependency order:** PR1 → PR2 → PR3 → (PR4 ∥ PR5) ; PR6 anytime. PR5 needs PR1
(data) and PR2 (math). PR3/PR4 need PR1. Each PR must pass the full `npm run gates`
(`tsc --noEmit && node scripts/check-honesty.mjs && vitest run src/ && playwright test`) before
the next, so every gate above is one machine-checkable claim in the existing
`e2e/*.spec.ts` / `*.test.ts` style.

**Haiku sub-agent suitability:** PR4 and PR6 are basic composition / data-file
edits with a single assertion each — safe to delegate. PR1 is mechanical but the
schema version bump and the `CHECK` constraint want review, so treat as
care-needed. PR2, PR3, PR5 carry the honesty-sensitive logic and copy and should
not be delegated blindly.

---

## 11. Empty-state summary (the honesty backstop)

With an empty DB: `piem_ratings` has no rows, so `correlatePiem` yields either
areas at `n = 0` or nothing at all. `/goals/log` shows the PIEM control (four
empty inputs, placeholder `–`) *or*, if areas are empty, "no areas set up yet".
`/goals/analysis` shows "nothing recorded yet", never a zero, never a `%`, never a
coefficient. The safety net (`crisis-link`, `safety-disclaimer`) is inherited
from `rail.tsx`. All of this is asserted by extending `e2e/empty-state.spec.ts`
rather than trusting it by eye.
