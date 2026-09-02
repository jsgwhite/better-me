# Design Research: Goal Tracking & Metric Logging UX

Scope: UI/UX patterns for the cross-intervention **Goals & Tasks** screen in better-me. Constraint: no streaks-as-pressure, no gamification, no engagement optimisation.

## 1. Landscape survey

| App | Implied data model | LOGGING UI | REVIEWING UI | Steal / avoid |
|---|---|---|---|---|
| **Habitica** ([site](https://habitica.com/)) | Habit(±), Daily(due-on-days), To-Do(one-off), Reward. Tasks carry XP/gold. | Tap ± on card; checkbox for Dailies | Avatar, party, none real | **Avoid**: damage-on-miss is punishment mechanics |
| **Streaks** ([streaksapp.com](https://streaksapp.com/)) | ≤24 binary-or-quantity tasks, daily/n-per-week target; HealthKit-backed | Long-press hex tile; widget; Health auto-complete | Streak count, per-task calendar + bar chart | Steal: 12-tile home grid, auto-complete. Avoid: streak-as-score |
| **Exist.io** ([API docs](https://developer.exist.io/reference/object_types/)) | **Attribute** (name, label, group, value_type int/float/duration/bool/string, `manual` flag) → one value per **day**. Day-granularity only. | Manual attributes get inline entry in a day sheet | Correlations w/ p-value + "stars", trend text | **Best data model to copy**: attribute + daily value + templated types |
| **Gyroscope** ([gyrosco.pe](https://gyrosco.pe/)) | Aggregated 3rd-party streams | None (passive) | Yearly/weekly "story" pages | Steal: review-heavy, log-light |
| **Reflectly** | Entry + mood enum + AI prompt | Card-swipe conversational wizard | Weak (mood calendar) | Avoid: wizard costs too many taps |
| **Daylio** ([daylio.net](https://daylio.net/)) | Entry = timestamp + 1 mood (5-pt ordinal) + N activity tags + note | 5 emoji taps → icon grid multi-select → save. ~5s. | Mood-over-time line, mood/activity bar breakdown, year-in-pixels | **Steal: the fastest logging flow in the category** |
| **Notion habit templates** | Rows × checkbox columns in a DB; rollups | Manual cell toggling (slow, no widget) | Formula-built bars, gallery | Avoid: generic-DB tax |
| **Apple Health** ([HealthKit types](https://developer.apple.com/documentation/healthkit/data-types)) | `HKQuantitySample` (value+unit+interval), `HKCategorySample` (enum), `HKCorrelation`. Sample = interval, not day. | "Add Data" numeric keypad per type | Range charts (min/avg/max bands), D/W/M/6M/Y toggle | **Steal: quantity vs category split; band charts not point lines** |
| **Oura** ([readiness contributors](https://support.ouraring.com/hc/en-us/articles/360057791533)) | Derived scores 0–100 from weighted contributors, baselined **against your own average** | Passive + tags | Ring gauge → contributor bars vs personal baseline | **Steal: personal baseline, not population norm; explainable composite** |
| **Beeminder** ([api.beeminder.com](http://api.beeminder.com/)) | Goal + **datapoints** (timestamp, value, comment); goal types `do more / do less / weight-loss / gain`; bright-red-line road | One numeric field + comment; API/Zapier | The road graph: cumulative data vs target line, "safe days" | **Steal: cumulative-vs-target-line graph.** Avoid: money pledges/derailment |
| **Levels** ([levelshealth.com](https://www.levelshealth.com/)) | Continuous glucose stream + meal log events | Photo/text meal log, timestamped | Overlay of glucose curve on events; "zone" bands | Steal: event annotations on a continuous series |
| **Bearable** ([review](https://neura.health/insight/bearable-symptom-tracker-app-review)) | User-defined symptoms/factors, severity 0–4, multiple times/day, meds | One long batch check-in form, sectioned | Correlation reports, overlay charts | Steal: batch check-in. Avoid: form length → 30-day churn |
| **Finch** ([design critique](https://ixd.prattsi.org/2025/09/design-critique-finch-ios-app-2/)) | Goals + virtual-pet energy currency | Tap goal → pet gains energy | Pet growth | **Avoid entirely**: pet-guilt is the canonical dark pattern for this project |
| **Way of Life** ([App Store](https://apps.apple.com/us/app/way-of-life-habit-tracker/id393159800)) | Per-day trit: **Yes / No / Skip** (+ note, tags) | Tap Y/N/S, auto-advance to next habit | Colour calendar grid + trend % chart | **Steal: the Skip state.** Skip means "not applicable", doesn't count as failure |

Cross-cutting: churn is ~50% in month one for symptom trackers ([UX benchmark](https://interface-design.co.uk/blog/symptom-tracking-apps-in-2026-the-physician-problem-no-one-is-solving)) — almost always logging friction, not lack of charts.

## 2. Measurement type taxonomy

| Type | Real example | Storage | Control | Success semantics |
|---|---|---|---|---|
| **Binary** | "Took meds today" | bool per day | Checkbox / Yes-No-Skip segmented | done / not / N/A |
| **Cumulative → target** | "10 exposure exercises this month" | numeric events, summed | Stepper (+1) with optional numeric override | sum ≥ target by date |
| **Limit (stay under)** | "≤2 drinks/day", "≤30min doomscrolling" | numeric per day | Stepper or numeric entry | value ≤ cap; over ≠ failure, it's a datapoint |
| **Band (keep within)** | "Sleep 7–9h", "weight 78–82kg" | numeric + min/max | Numeric entry, chart shows shaded band | in/below/above band |
| **Trend direction** | "Anxiety trending down over 8 weeks" | series + rolling mean | none (derived) | slope of 7/28-day mean |
| **Milestone (one-off)** | "Write letter to my father" (Jungian) | done_at nullable | Checkbox + optional date | done once |
| **Duration / timer** | "20 min mindfulness (ACT)" | seconds per session | Start/stop timer **plus** manual minutes entry | sum vs target |
| **Subjective rating** | "Urge intensity 0–10 (DBT)", SUDS | int 0–10 | Discrete 11-stop slider or 0–10 chip row | no pass/fail — never |

Two axes are enough to generate all of these: `value_kind` ∈ {bool, count, duration, rating, quantity} × `evaluation` ∈ {none, at_least, at_most, within_band, trend}. Ratings and trends must be `evaluation = none` by default.

## 3. Fast daily logging (target: 5 metrics < 15s)

Budget: ~3s/metric. That means **one tap per metric, zero navigation, zero keyboard**.

| Pattern | Rule for better-me |
|---|---|
| Single check-in surface | One "Today" sheet listing all active measures; never one screen per goal |
| Control sized for thumb-tap | Ratings as a row of 11 chips (tap, don't drag). Steppers as big ±. Numeric keypad only for genuine quantities |
| Auto-advance | Way of Life: logging item N scrolls to N+1 automatically |
| Prefill defaults | Prefill last value for slow-moving quantities (weight, sleep). **Never prefill ratings or binaries** — that fabricates mood data |
| "Same as yesterday" | Offer as an explicit *bulk* action with a visible diff, not silent copy |
| Retroactive backfill | Date-scrubber at the top of the same sheet; missing days shown as neutral "no entry", editable forever. No lockout window |
| Partial saves | Autosave each control on change; no submit button that can be abandoned |
| Skip | Every measure gets a "not today / N/A" that is recorded, not blank |
| Where it lives | A collapsed check-in strip at the top of the Goals screen; also entry point at end of a Session |

## 4. Honest visualisation

**Use:** small multiples (one sparkline per measure, shared x-axis) as the default review surface; calendar grid with 3 neutral states (logged / skipped / no entry — no red); cumulative-vs-target-line (Beeminder's road, minus the stakes); rolling 7- and 28-day mean over raw points; shaded band for band goals; range bars (Apple Health) not false-precision lines; personal-baseline comparison (Oura) not norms; annotations linking a datapoint to the Session/Artefact that produced it (Levels-style event overlay).

**Refuse:** streak counters as headline numbers; "you broke your streak" copy; badges/levels/XP; variable-ratio rewards or surprise animations; leaderboards; loss-framed push notifications; red empty cells; any pet or avatar whose state depends on user compliance.

**Reframing streak → information:** show "logged 12 of the last 14 days" as a small grey line of text under the sparkline, alongside "last entry: Tuesday". It's a coverage statistic for interpreting the chart, not a score. Never make it larger than the data.

## 5. Tasks

Model: `Goal` (durable, cross-intervention) → `Task` (one-off or recurring, optional `estimate_minutes`, optional `actual_minutes`, `due_on` nullable). Goals also link to measures from §2 — a goal can be evidenced by tasks, by a measure, or both.

- **Estimates optional, private by default.** "Roughly how long?" with coarse chips: 5 / 15 / 30 / 60 / 90+ min. Free-text minutes is second-class.
- **Actual captured passively** (timer, or "took about…" on completion), *never* shown as a coloured delta. No "148% over estimate".
- After ~10 completed tasks, offer one aggregate framed as calibration: *"Your 30-minute tasks usually take about 50 minutes."* Spolsky's evidence-based scheduling ([planning fallacy](https://instil.co/blog/planning-fallacy)) — fix the *estimate*, don't shame the *person*.
- Recurring tasks generate occurrences lazily; a missed occurrence expires quietly instead of accumulating a red backlog (the biggest guilt generator in to-do apps).
- Decomposition: inline "add a step" on the goal card, flat list, one level max. Progress as "3 of 7 steps", not a percentage bar (percentages imply the denominator is right).

## 6. Empty states & onboarding

- **Zero goals:** don't show a blank page or a sad illustration. Show 4–6 *modality-appropriate* starter measures the user can accept in one tap (CBT: thought-record completed (binary), mood 0–10, avoidance episodes (count). DBT: urge intensity 0–10, skill used (binary). ACT: values-aligned action minutes (duration)). Say plainly: "You can change or delete any of these."
- **Goal with no data yet:** render the empty chart axes with a caption "needs about a week of entries before a trend means anything." Sets an honest expectation and pre-empts the "my chart is empty = I failed" read.
- **Returning after a gap:** neutral copy — "Welcome back. Last entry was 18 days ago. Want to log today, or backfill?" Never "you missed 18 days."
- **Onboarding order:** pick modality → intervention starts → *then* propose measures in context of the first Session. Don't front-load a tracker setup wizard.

## Recommendation for better-me

Ship exactly five measurement types: **binary (Yes/No/Skip)**, **count toward-or-under a target**, **duration**, **rating 0–10**, **quantity in a band**. Controls: segmented Y/N/S, big stepper, timer + manual minutes, 11-chip row, numeric field. One `measures` table (`value_kind`, `evaluation`, `target`, `band_min/max`, `unit`) + one `measure_entries` table (`measure_id`, `local_date`, `value_numeric`, `state` ∈ logged|skipped, `note`, `session_id` nullable). Day-granularity like Exist; add a timestamp column now, ignore it until needed. Default review surface = small multiples with 28-day rolling mean and a grey coverage line. No streak component in the codebase at all — if you don't build the primitive, you can't accidentally ship the dark pattern.
