# Proposal — the Analysis view on `/artefacts`

**Status:** proposal, not a design doc. Researched and written by
`claude-opus-5`.

> **Update (2026-09-05) — partly built.** `?view=analysis` on `/artefacts`
> shipped in commit `3282af0`. Built: all seven finding kinds (trend, flat,
> goal, co-occurrence, topic, session-mood, coverage) computed in
> `web/src/lib/analysis.ts`, the "what this cannot tell you" block, the
> copy rules in §5, and the suppression floors in §3/§6. **Not built:** the
> optional model prose/follow-up layer (§2's "model owns only the prose"
> split) — the two toggles for it exist on `/settings`
> (`analysis.prose`, `analysis.followups`) and both ship **off**. The screen
> is fully useful with the model off, which is the default. See
> `docs/STATUS.md` for the current picture.

The brief: an **Analysis** button at the top of `/artefacts` that gives *"a
detailed breakdown on trends and genuine progress made"* — and that is **not
soft or patronising**. Plain facts, real issues, real progress.

---

## 1. What the field actually does, and where it fails

| App | The idea worth stealing | The failure to avoid |
|---|---|---|
| **[Exist.io](https://exist.io/)** | Correlations are the headline feature — *"what makes me happiest?"*. This is the right ambition. | It phrases them causally — *"Your weight is higher when you wake more during sleep"* — with **no n, no confidence, no effect size** shown. That sentence is a claim the data cannot support. |
| **Way of Life** | A colour-coded grid plus weekly trend charts; deliberately simple. Distinguishes *did*, *did not*, and **skipped on purpose** — three states, not two. | Its "scoreboard" and 2026 "trend forecasting" (predicting when you will break a streak, then pushing harder reminders) is engagement machinery aimed at compliance. |
| **Daylio** | Pairs a mood rating with activity logging, then correlates. Closest to what this app already has. | Same causal phrasing problem, at higher stakes because the variable is mood. |

And the counterweight, which matters more than the feature list. The
systematic-review literature on self-tracking finds that health-tracking data
carries **real emotional cost — anxiety and low mood** — and that surfacing
correlations in mood data *without being able to suggest anything meaningful*
is a known harm, not a hypothetical one. The broader critique is that
quantification buys "data at the expense of meaning", and that hitting a
tracker's targets says nothing about whether the underlying relationship is
healthy.

**The conclusion I draw:** the interesting engineering problem here is not
computing the statistics. It is refusing to overstate them — while still being
blunt. Those are compatible. Vagueness is not the same as honesty.

---

## 2. The architecture question: LLM, or just JS?

**Both, layered — and the split is the whole design.**

```
  fixtures ──► lib/analysis.ts ──► Finding[]  ──► deterministic sentences  ──► screen
   (data)       PURE, TESTED        (typed,          (templates, no model)
                every number        with n and
                computed here       confidence)
                                        │
                                        └──► optional: model writes ONLY the
                                             connective prose, is handed the
                                             findings and no raw data, and
                                             every number it emits is checked
                                             back against the findings
```

Three consequences worth having:

1. **The model cannot invent a statistic**, because it never sees the raw
   rows — only `Finding` objects that already carry their numbers. This is the
   same shape as the existing `session-summary.ts`: parse, validate, reject a
   fabrication, fall back to the deterministic version and *say so*
   (`fellBack: true`).
2. **The screen is fully useful with the model turned off.** That is the
   default. The model is polish on top of a working feature, so a budget
   ceiling or an opencode outage degrades wording, never correctness.
3. **Every number is unit-testable** without a network call.

So: build the JS layer first. It is most of the value. Wire the model behind
the existing flag pattern (`BETTER_ME_ANALYSIS_PROSE`, default off) once the
findings are right.

Where a model *does* earn its keep — and where it does not:

| Job | Who |
|---|---|
| trend direction, effect size, n, in-band counts, co-occurrence | **JS.** Deterministic, cheap, testable. |
| deciding a finding is too weak to show | **JS.** A confidence rule, not a judgement call. |
| ordering findings by how much they matter | **JS** first pass (a salience score); a model could improve it later. |
| turning 6 findings into 3 paragraphs that read like a person wrote them | **Model.** This is genuinely hard in templates. |
| naming a *theme* across the transcript topics and the metrics together | **Model.** The one place it might see something JS cannot. |
| any number at all | **JS. Never the model.** |

---

## 3. What the analysis would actually say about your current data

I ran the real fixtures. This is the honest output, and it makes the case for
the tone better than any style guide:

```
m_gym      n=27   34.7 → 31.3 min      (first half → second half)
m_coffee   n=29   2.36 → 2.60 cups
m_deep     n=24   3.50 → 3.50 hours    ← exactly flat
m_screen   n=29   2.36 → 2.60 hours
m_sleep    n=29   7.50 → 7.60 hours
m_mood     n=29   6.14 → 6.00          ← slightly down
m_meds     n=29   0.71 → 0.80

sleep in the 7–9 band:  22 of 29 logged days
sessions rated at both ends: 5 of 6 — mood rose in 3, fell in 2
sleep on gym days: 7.61h (n=18) vs 7.45h on other days (n=11)
sessions with no transcript: 3 of 6
```

**Almost nothing has moved.** Deep work is identical to two decimal places.
Mood is slightly down. Gym time is down. The one difference that looks like a
finding — sleep on gym days — is **10 minutes**, which is noise at n=18.

A patronising app renders that as *"Great work — you're building momentum!"*
This one should render it as:

> **Sleep is holding, most things are flat.**
> Sleep averaged 7.6 hours over the second half of the last 29 days, against
> 7.5 in the first — 22 of 29 logged days landed in your 7–9 band. Deep work
> has not moved at all: 3.5 hours in both halves. Gym time is down, 34.7
> minutes to 31.3.
>
> **Mood is slightly down, and it is too early to say why.**
> 6.1 to 6.0 across 29 days. That is well inside the noise of a 0–10 rating;
> it is reported because it is the direction, not because it is a result.
>
> **You sleep ten minutes longer on gym days.** 7.6h across 18 gym days
> against 7.4h across 11 others. At this sample size that is a coincidence
> until it survives another month. It is not advice.
>
> **Half your sessions have no transcript**, so the topic analysis above
> covers 3 of 6 sessions. "The worry about work" recurring in sessions 2, 4
> and 5 is a real pattern in the half that was recorded.

That is blunt, specific, and never once says "you should".

---

## 4. Proposed views

### 4.1 The Analysis panel — `?view=analysis`

**Replaces** the calendar in the same slot. Not an overlay: the calendar is
not context for the analysis, and a panel over a grid is unreadable at the
sizes involved. Same `[ Calendar | List | Analysis ]` toggle already on the
page, one more entry. Server-rendered; zero client JS in the default path.

Layout: a **headline block** (2–4 sentences, the strongest true statement
available), then **finding cards**, then **"what this cannot tell you"**.

### 4.2 Finding card types

Each is a typed `Finding` in `lib/analysis.ts` with its own renderer, its own
confidence rule, and its own unit tests.

| Card | Says | Suppressed when |
|---|---|---|
| **Trend** | first-half vs second-half average for one metric, with n and the direction stated in units | n < 8, or the metric has no numeric value |
| **Against a goal** | "22 of 29 logged days were in your 7–9 band" — for goals that have a metric | the goal has no metric (e.g. *"Make peace with my father"* — deliberately never scored) |
| **Flat** | explicitly reports *no change* as a finding, because silence reads as "no data" | n < 8 |
| **Co-occurrence** | "X on days you did Y, versus Z on days you didn't", both n's stated, always with the "difference, not a cause" line | either group n < 5 |
| **Topic recurrence** | pulls the existing `aggregateTopics` result in — which sessions, and whether it has appeared recently | already handled by `canDrawRecurrenceLine` (3+) |
| **Session mood** | "mood rose in 3 of 5 sessions rated at both ends" | fewer than 3 sessions rated at both ends |
| **Coverage gap** | "3 of 6 sessions have no transcript" — the hole in the data, stated as a finding rather than hidden | never suppressed; this one is the honesty backstop |

### 4.3 "What this cannot tell you"

A short fixed block at the bottom, and the single most important thing on the
screen. Names the window (29 days), the gaps (3 sessions unanalysed), and the
one sentence the research above demands: **none of these are causes, and a
month is not enough to be sure of any of them.**

### 4.4 Smaller views worth adding at the same time

- **Metric detail** (`?view=analysis&metric=m_sleep`) — one metric, the full
  window, the band drawn, the raw table under it. Reuses `<Sparkline>` and the
  `metric-chart` pattern.
- **Compare two metrics** — the Exist idea, done honestly: two sparklines
  stacked on one time axis, co-occurrence numbers underneath, and no
  correlation coefficient (an *r* on n=29 self-reported daily values is
  theatre).

---

## 5. Copy rules for not being patronising

Extends `UI-HOME.md` §6. These are the additions an *interpretive* screen
needs.

1. **Lead with the number, not the verdict.** "7.5 to 7.6 hours" before any
   characterisation of it.
2. **Report a null result as a result.** "Deep work has not moved" is a
   finding. Omitting it implies there was no data.
3. **Name what is not working in the same voice as what is.** No softening
   clause, no compliment sandwich. "Gym time is down" is a complete sentence.
4. **Never say "you should".** The screen reports; the person decides. No
   suggested actions attached to a finding.
5. **Say when a difference is too small to mean anything** — and still show
   it, so it is not a secret.
6. **Distinguish "no change" from "not enough data"** — the null-vs-zero rule
   this repo already enforces on charts, applied to prose.
7. **No second person praise.** "Most sessions you rated useful" is fine — it
   is a count. "Well done for keeping it up" is banned by G8 *and* by taste.
8. **The strongest available true statement, not the nicest one.**

---

## 6. What I would build, in order

1. `lib/analysis.ts` + tests — the `Finding` types and every computation.
   Standalone, no UI. This is the bulk of the value.
2. `?view=analysis` rendering findings with deterministic sentences. Ship it.
   **Usable and honest with no model at all.**
3. Metric detail + compare views.
4. *Then* the optional prose layer behind a default-off flag, reusing the
   `session-summary.ts` validate-or-fall-back pattern.

Step 1–2 is the phase. Steps 3–4 are the phase after.

**This wants the local DB first**, or at least alongside — analysis over
fixtures is a demo of the algorithm, and the moment it runs on data you
actually entered it becomes the reason to open the app. That is the argument
for doing the `node:sqlite` repository layer before, not after, this.

---

## 7. Open questions for Jason

1. **Analysis replaces the calendar, or gets its own route?** I propose
   replacing it in the same slot (`?view=analysis`), keeping one page. A
   separate `/analysis` competes with the existing `/sessions/analysis`, which
   is about topics specifically.
2. **How hard should the co-occurrence cards push?** I have them stating both
   n's and refusing to imply cause. The alternative is not showing them until
   there is more data — safer, less interesting.
3. **Prose layer on or off by default** once it exists? I propose off, with a
   visible toggle, so the model is opt-in per view and the bill is predictable.
4. **Does the analysis get a date-range control**, or always "the window we
   have"? First pass: always the whole window, stated. A range picker invites
   cherry-picking your own data.
5. **`/sessions/analysis` already exists** (topics + the chalk map). Does this
   new analysis absorb it, link to it, or stay separate? I lean: stay
   separate now, absorb later — merging two half-built analysis screens is how
   both end up worse.

---

## Sources

- [Exist.io](https://exist.io/) — correlations as the headline feature, and its causal phrasing
- [Reclaim — best habit tracker apps 2026](https://reclaim.ai/blog/habit-tracker-apps) — correlation views, Way of Life's three-state grid, Daylio's mood pairing
- [How Self-tracking and the Quantified Self Promote Health and Well-being: Systematic Review (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8493454/) — emotional cost of tracking; correlations without actionable meaning
- [Quantified self critique (Slate)](https://slate.com/human-interest/2013/12/quantified-self-critique-personal-data-apps-for-calories-exercise-sleep-reading.html) — "data at the expense of meaning"
- [Interpreting fitness: self-tracking through a postphenomenology lens (Springer)](https://link.springer.com/article/10.1007/s00146-021-01146-8) — what target-hitting does and does not tell you
