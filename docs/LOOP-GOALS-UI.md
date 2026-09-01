# Loop-Driven Development: the Goals & Tasks screen

*How to build a UI feature as a goal loop, so the exercise teaches the loop
discipline and not just React.*

Companion to `docs/GOAL-LOOPS.md` (the concept) and
`loops/retrieval_loop.py` (the first worked example).

---

## Why this feature is the right one to loop on

The retrieval loop had a natural judge: recall@5 and faithfulness are numbers
that fall out of an eval set. **A UI has no such obvious number**, which is
exactly why it is the more instructive second exercise.

The temptation is to give up and say "it looks fine". That is the same failure
as "the app understands Jungian technique" — an opinion masquerading as a
completion criterion. The work is to *invent* the machine-checkable signal.

That skill — turning a vague product goal into something a loop can terminate
on — is the actual transferable lesson, and it is what the ThroughLine-class
job ad means by "instrument and evaluate".

---

## Stating the goal

**Vague version (unusable):**

> ❌ "Build a nice Goals & Tasks screen."

**Machine-checkable version — X for this loop:**

| # | Gate | Target | How it is checked | Type |
|---|---|---|---|---|
| G1 | Route exists and renders | `/goals` returns 200, contains a `<h1>` | Playwright | binary |
| G2 | Nav wiring correct | Clicking "Goals & tasks" lands on `/goals`; item marked `aria-current` | Playwright | binary |
| G3 | Every measurement type has a control | All 7 types render their own input | Component test | binary |
| G4 | Logging is fast | Log 5 metrics in **≤ 6 interactions**, ≤ 15s | Playwright, counted | numeric |
| G5 | Backfill works | Can log yesterday without touching today | Playwright | binary |
| G6 | Type-safe | `tsc --noEmit` clean, zero `any` | tsc + eslint | binary |
| G7 | Accessible | Zero axe-core critical violations, full keyboard path | axe + Playwright | numeric |
| G8 | Honest by construction | No streak-loss language, no badges, no guilt empty state | Custom lint rule | binary |
| G9 | Bundle discipline | `/goals` client JS ≤ 40KB gzipped | Next build output | numeric |

**X = all binary gates pass AND all numeric gates meet target.**

Three of these deserve comment:

- **G4 counts interactions, not opinions.** "Fast logging" becomes an integer
  a test can assert. This is the whole trick — find the countable proxy.
- **G8 is a lint rule, not a code review.** The no-gamification constraint from
  the research is enforced by a grep for `/streak|badge|don't break|you lost/i`
  in JSX text. A promise you can't test is a promise you'll break.
- **G9 exists because Server Components make it winnable.** It forces the
  question "does this really need `"use client"`?" on every component.

---

## The ladder

One change per iteration, cheapest first, so any movement is attributable.

| # | Rung | Targets | Why here |
|---|---|---|---|
| 0 | Static route + hardcoded list | G1 | Prove the wiring before the data model |
| 1 | Nav item + active state | G2 | Smallest real Next.js lesson |
| 2 | Types + fixture data | G3, G6 | Model before UI; the type system is the spec |
| 3 | One control per measurement type | G3 | The actual design work |
| 4 | Quick-log row | G4 | The friction point — the only screen used daily |
| 5 | Backfill / date scrubber | G5 | Missed days are the norm, not the exception |
| 6 | Trend views | — | Sparkline, calendar, target line |
| 7 | Keyboard + a11y pass | G7 | |
| 8 | Server/client split audit | G9 | Push `"use client"` to the leaves |

**Doors:** success (all gates), budget (10 iterations), plateau (3 rounds no
gate movement). Same three doors as the retrieval loop — budget resumable,
plateau and success terminal.

---

## The harness

The loop is only as good as its judge, so the judge gets built at rung 0,
before the feature.

```
loops/
├── retrieval_loop.py          # exercise 1 — done
├── ui_loop.py                 # exercise 2 — drives the gates below
└── state/                     # checkpoints (gitignored)

web/
├── e2e/goals.spec.ts          # G1 G2 G4 G5 G7 — Playwright
├── src/**/__tests__/          # G3 — component tests
└── scripts/check-honesty.ts   # G8 — the no-gamification lint
```

`ui_loop.py` runs the gates, writes the scoreboard to
`loops/state/ui_loop.json`, and prints the same table shape as the retrieval
loop:

```
it  change                        gates  G4 taps  bundle   gap
────────────────────────────────────────────────────────────────
 0  static route                    1/9        —       —   8.000
 1  nav + active state              2/9        —       —   7.000
 2  types + fixtures                4/9        —    12KB   5.000
 3  seven controls                  5/9       11    28KB   4.000
 4  quick-log row                   6/9        5    31KB   3.000   ← G4 met
```

**The interaction count is the interesting column.** It starts at 11 taps for
five metrics and has to reach 6. That number is the design brief.

---

## Data model — generic enough for "anything"

You asked for EEG hours, gym time, coffee. The insight is that these are not
three features, they are **one table plus a type tag**.

```ts
type MeasurementKind =
  | "binary"      // did it / didn't        → checkbox     (meditated?)
  | "count"       // how many               → stepper      (coffees: 3)
  | "quantity"    // amount toward a target → numeric      (gym: 45 min)
  | "limit"       // stay UNDER a ceiling   → numeric+bar  (screen time < 2h)
  | "band"        // keep WITHIN a range    → numeric+band (sleep 7–9h)
  | "rating"      // subjective 1–10        → slider       (mood: 6)
  | "duration";   // elapsed time           → timer        (deep work: 1h20)
```

```sql
create table metrics (            -- the DEFINITION ("coffee, in cups")
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  kind text not null,             -- MeasurementKind
  unit text,                      -- 'cups' | 'minutes' | 'hours'
  target numeric,                 -- for quantity/limit
  band_low numeric, band_high numeric,
  cadence text default 'daily',   -- daily | weekly | adhoc
  archived_at timestamptz
);

create table entries (            -- the OBSERVATION ("3 cups, Tuesday")
  id uuid primary key,
  metric_id uuid not null references metrics on delete cascade,
  user_id uuid not null,
  observed_on date not null,      -- DATE, not timestamp — backfill needs it
  value numeric not null,         -- binary stores 0/1
  note text,
  created_at timestamptz default now(),
  unique (metric_id, observed_on) -- one value per metric per day
);
```

Two design decisions worth defending:

- **`observed_on` is a `date`, not a timestamp.** Logging yesterday's gym
  session at 9am today must record *yesterday*. Using `created_at` for this is
  the single most common bug in trackers.
- **The unique constraint makes re-logging an upsert, not a duplicate.**
  Changing your mind is normal; a tracker that accumulates corrections as
  separate rows lies in its own charts.

Goals and tasks then compose on top:

```sql
goals   -- a statement + optional linked metric + target date
tasks   -- belongs to a goal, estimate_minutes, actual_minutes, due_on, done_at
```

`tasks.estimate_minutes` vs `actual_minutes` is deliberately kept as raw data
with no scoring attached. It exists so you can eventually *notice* that you
underestimate by 2×, not so the app can tell you off.

---

## What "creative measurement" means here

The genuinely interesting question you raised — *how do you measure a goal?* —
has a specific answer for this project: **a goal is measured by a metric it
points at, or it is not measured at all, and both are legitimate.**

| Goal | Measured how | Kind |
|---|---|---|
| "Sleep better" | hours in bed, 7–9h band | `band` |
| "Less doomscrolling" | screen time under 2h | `limit` |
| "Move more" | gym minutes toward 150/week | `quantity` |
| "Notice when I catastrophise" | count of thought records logged | `count` |
| "Feel less flat" | daily 1–10 rating, watch the rolling average | `rating` |
| "Make peace with my father" | **unmeasured, on purpose** | — |

That last row matters for this app specifically. A tracker that *requires* a
number for every goal quietly tells the user that unmeasurable things don't
count — which is precisely wrong in a reflection tool. So `goals.metric_id` is
nullable, and an unmeasured goal renders with check-ins and notes instead of a
chart. **The absence is a feature, and G8 protects it.**

---

## The honest visualisation rule

From the landscape research: engagement mechanics are the documented cause of
the worst outcomes in this sector. So:

| Use | Avoid |
|---|---|
| Sparkline, small multiples | Streak counter as a score to protect |
| Calendar heatmap (a record) | "Don't break the chain!" |
| Target line on a chart | Badges, levels, points |
| Rolling average | Variable rewards |
| "12 of the last 30 days" | "You lost your 14-day streak" |

Same data, different framing: a heatmap showing gaps is information; a counter
that resets to zero is a punishment. G8 enforces the difference in CI.

---

## How to run this loop

1. **Write the harness first** (rung 0). If the gates don't exist, there is no
   loop — just coding with extra ceremony.
2. **One rung per iteration.** Two changes at once and you can't attribute the
   result.
3. **Record regressions.** If bundle size jumps when you add the timer, that
   goes in the log. The retrieval loop's `widen top_k` regression was the most
   informative single line in that run.
4. **Let the plateau door fire.** If G4 sticks at 8 taps for three iterations,
   stop and question the target rather than grinding.
5. **Write the build log as you go.** In `docs/GOAL-LOOPS.md` the two bugs I
   hit were worth more than the working code.

---

## Build log — what actually broke

### The gates were the buggy part, not the feature

Five real defects, four of them in the *judges*. That ratio is the lesson.

**1. `tsc --noEmit` is not a build.** The gate script reported green while the
dev server threw `Export KIND_META doesn't exist in target module`. Renaming
exports left stale imports; typecheck passed, the bundler could not resolve
them. Fixed: `gates` now runs a real `next build`.

**2. The honesty lint scanned rendered dev-server HTML** and flagged `xp`
inside Next's own `segment-explorer-node.js`. *The gate was judging the
framework.* Fixed: scan source, word boundaries only.

**3. The honesty lint flagged the project's own principle** — "Gaps are
information, not failure" — a sentence that *refuses* the framing the gate
exists to prevent. A gate that makes you delete your own principle is
measuring the wrong thing. Fixed: negations allowed. A gate that cries wolf
gets switched off, and then you have no gate.

**4. A real bug the harness found: light mode was unreadable.** The
create-next-app boilerplate set `body { color: var(--foreground) }` with a
`prefers-color-scheme` pair. Every component was written against a dark
surface, so a light-mode user got **contrast 1.1** — invisible text. Invisible
to me too, because my browser is dark. Playwright defaults to light and caught
it on the first run. The app is now explicitly `color-scheme: dark`.

**5. G9's budget was fiction.** "≤ 40KB gzipped" was invented before anything
could measure it, and was wrong twice: it named gzipped bytes while nothing
measured compression, and 40KB is below the React+Next runtime floor for any
interactive route. Measured reality: **459.2 KB uncompressed on the wire**.
The budget is now 500KB — set just above measurement so it catches
*regression*, which is the job it can actually do.

### Mutation testing — the step that proved the rest

A passing suite proves nothing until you check it can fail. Deliberately
reintroducing the slider bug produced **NOT CAUGHT**, twice.

The first cause was real: the assertion was scoped so a decoy element let it
pass. Broadened to app-wide.

The second was subtler and worse — **my sabotage was invalid JSX**, so
`next build` failed and Playwright served a **stale bundle**. The "10 passed"
was testing the old code. The mutation test itself was broken.

Fix: assert the sabotaged build compiles (`exit 0`) *before* trusting what the
suite says about it. With valid JSX the gate caught it immediately.

> A green suite that was never shown to fail is decoration. And a mutation
> test that does not verify its own mutation compiled is measuring nothing at
> all.

### Postscript: the same bug, in the monitoring

The dev server was launched watching for the literal string `"Error"`. Dev
servers emit errors constantly during normal editing — every transient HMR
message became an alert, the rate limiter throttled them, and the harness
eventually disabled the watch entirely.

That is defect #3 again, one level up: a signal that fires on non-events trains
you to ignore it, and then you miss the real one. Watch for *specific* strings
on *bounded* processes; a long-lived dev server needs no watcher at all,
because the gates already tell you when the build is broken.

> Good monitoring is defined by what it does not alert on.

---

## Related

- `docs/GOAL-LOOPS.md` — the loop concept, doors, and first worked example
- `loops/retrieval_loop.py` — exercise 1
- `docs/PLAN.md` — P0/P3 phases this feeds
- `research/` — the goal-tracker UX brief informing the controls above
