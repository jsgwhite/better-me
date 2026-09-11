# Proposal — the Session Analysis surface

**Status:** proposal, not a design doc. Researched and written by `claude-opus-5`, 2026-09-11.

The brief: (1) make `/sessions/analysis` do something real, (2) be explicit about
what belongs on the per-session screen vs. the across-sessions screen, (3) follow
the thread from a session → the issue it raised → the goal → its steps → whether
anything was actually logged since.

---

## 1. Research — what comparable tools do, and the verdict on each

The closest analogue to "themes across sessions" is not a journalling app. It is
qualitative research software. The closest analogue to "did anything come of it"
is 1:1 / commitment tracking. Neither is a wellness product, which is why they
are the better sources.

| Pattern | Where it comes from | Verdict |
|---|---|---|
| **Every synthesised claim is answered with the verbatim quote and a link back to the source** | Dovetail, Delve, NVivo | **Borrow — already the house rule.** `session-summary.ts` enforces quote-is-a-substring; `session-analysis.ts` requires `quote` per observation. Extend it: the *thread* view must be traceable too — every row links to the insight, goal and session it came from. |
| **Code frequency as the ranking of what matters** ("top themes by mention count") | Enterpret, most auto-tagging tools | **Reject as a ranking; keep as a fact.** Braun & Clarke are explicit that reflexive thematic analysis is not "count frequency, report what came up most" — a theme voiced once can matter more than one coded twenty times. `aggregateTopics` may keep its sort order, but the screen must never say "your biggest theme". Say "appeared in sessions 2, 4, 5". |
| **Auto-applied sentiment flags on highlights** | Dovetail | **Reject.** A sentiment score on a person's own sentence is a number the app did not earn, and it reads as a grade. |
| **Recurring-topic detection presented as a revelation** ("the themes you keep circling back to without realising") | Mindsera, Rosebud, Reflection | **Borrow the mechanic, reject the voice.** Reviews of this category name exactly our failure mode: pattern detection is statistical, not psychological — it can label feelings incorrectly, surface themes that are not there, or claim patterns that do not survive a careful reread. Show the appearances and the quotes; let the person do the noticing. |
| **Routine outcome measurement** — chart a scored instrument (PHQ-9, OQ-45) per session, signal "off track" | TheraPlatform, ICANotes, Mentalyc | **Reject wholesale.** Clinician instruments for a clinician's caseload. An "off track" signal about a person, shown to that person, with no clinician present, is the most dangerous pattern in the survey — and it collides with the no-diagnostic-language rule. |
| **Session-by-session measures charted with an explicit "not recorded" state** | Way of Life's did / did-not / skipped triad | **Already borrowed and correct.** `MetricChart` + `coverage()` + the `—` cell. Keep. No trend line under `TREND_MIN_N`. |
| **Open the meeting by reviewing what was committed last time** — not reviewing prior commitments "sends a message that commitments weren't real" | Windmill, Leapsome, Small Improvements | **Borrow — the best idea in the survey, and the owner's ask.** The full chain already exists in the schema (`insights.session_id` → `insights.goal_id` → `goals` → `tasks` → `goal_metrics` → `entries`). Nothing renders it. |
| **Completion percentage on the commitment tracker** | every action-item tracker | **Reject the percentage, keep the count.** "3 of 4 steps have a done date" is a fact; "75% complete" is a grade. The goal page already gets this right. |
| **Streak of sessions attended** | Reflectly, Day One, Stoic | **Reject.** G8 fails the build on the word, correctly. A gap between sessions is information, not a lapse. |

**Conclusion:** the research tools are right that synthesis must be traceable;
the 1:1 tools are right that the unreviewed commitment is the thing that quietly
rots. Most of the rest is a score in disguise, or a model inventing a finding
from thin data.

---

## 2. Do the two screens merge? No.

They answer different questions and have different denominators.

- **`/sessions/[id]/analysis` — the record.** "What did this one session
  produce?" Denominator is one session. Everything is a fact about it; nothing
  is a comparison.
- **`/sessions/analysis` — the pattern.** "What is true across the series?"
  Denominator is *N sessions*, and it must stay visible (`analysisCaption`
  already does this: `n = 3 of 6 sessions analysed`).

Merging forces a lie in one direction: either the per-session screen starts
implying "this session vs. your usual" (a comparison from n=1), or the
cross-session screen fills with per-session detail and the denominator is lost.
Keep them separate and link them explicitly both ways.

**The thread belongs on both, scoped differently.** Per-session: threads that
*started here*. Cross-session: *every* open thread, oldest first. Same pure
function, different filter.

---

## 3. Per-session — `/sessions/[id]/analysis`

Keep the existing sections and empty states. Add two.

### 3a. "What came of it" — the thread

For each insight raised in this session that created a goal:

```
The commute                                    raised in this session
└ became a goal:  "Leave before 7:20"          → /goals/g_12
  steps:          2 have a done date, 1 does not
                  ✓ move the standup           done 4 Sep
                  ✓ tell Priya                 done 5 Sep
                  ○ book the earlier train     no due date set
  measure:        "Left before 7:20"  — 6 days logged since 3 Sep
                  last logged 9 Sep
```

**Derived from:** `insights` filtered on `sessionId` + `goalId != null` →
`goals` → `tasks` → `goalMetrics` + `metrics` → `entries`. (`entryLogs` are
counted separately and never mixed into coverage — the store contract is
explicit that they never feed the analysis maths.)

**Phrasing rules, non-negotiable:**
- Count, never percentage. Reuse the goal page's wording so the two can't disagree.
- A step with no `doneOn` is "no done date" — not "incomplete", not "overdue"
  unless `dueOn` is genuinely past, and then stated flat.
- Logging: "6 days logged since 3 Sep", denominator visible. Never "6/14 (43%)".
- No congratulation, no good/bad colour semantics.
- Unrecorded ≠ zero: "Nothing has been logged against this measure since it was
  set up on 3 Sep" — not "0 entries".

**Empty states, most specific first:**
- No insights: *"Nothing was captured during this session."* (reuse verbatim.)
- Insights but no goal: *"Notes were kept, but nothing from this session became a goal."*
- Goal with no steps and no measure: *"This goal has no steps and no measure. That may be deliberate."*
- Goal with a measure and no entries: the sentence above, naming the set-up date.

### 3b. The session's own shape — a topic timeline

`TopicExtraction` carries `firstMentionMs`; the transcript carries segment
offsets. One horizontal axis, session duration from the last segment's `to`, a
tick per topic at first mention, quote on expand. A *placement* of facts, not an
interpretation.

**Empty state:** *"No topics have been extracted from this session."* If there is
an extraction but no transcript, keep the provenance line — *"A hand-authored
sample, not a real analysis · {model}"*. That line does real work.

### 3c. One line of series context, and only one

Under the h1: *"Session 4 of 6."* No "your longest session", no "you said more
than usual".

---

## 4. Across sessions — `/sessions/analysis`

### 4a. Promote "Open threads" above the topic map

Every goal that came from a session insight, **oldest raised first** — the ones
most likely to have quietly died at the top. That ordering is the honest one and
the opposite of what an engagement product would choose.

| Raised | From | Goal | Steps | Last logged |
|---|---|---|---|---|
| 28 Aug | Session 2 | Leave before 7:20 | 2 of 3 have a done date | 9 Sep |
| 31 Aug | Session 3 | Say the thing at standup | no steps | never logged |

Two computed lines beneath it:
- *"{k} of {n} goals raised in sessions have had nothing logged against them since they were created."*
- *"{m} goals were created outside a session and are not shown here."* — otherwise
  the table silently redefines "your goals".

**Empty state:** *"No session has raised an issue that became a goal."*

### 4b. Fix the topic map's honesty gap

`analysisCaption` says `n = 3 of 6`. Make the missing three **nameable**:
"sessions 1, 3 and 6 have no extraction". Otherwise the reader cannot tell
whether a topic is absent from session 6 or merely unanalysed — the
unrecorded-vs-zero error at series level. Keep the "first pass" hedge until
extraction covers every session.

### 4c. Cross-link topics to threads — carefully

Where a topic and a goal share the anchor insight, show it. **Only via the
insight's `sessionId`/`goalId`, never by text similarity** — a fuzzy match would
be a fabricated connection indistinguishable from a real one.

---

## 5. What should NOT be built

1. Any session score — "quality", "depth", "engagement", word count as effort.
2. **`moodBefore` → `moodAfter` as an improvement delta.** The columns exist. Two
   self-reports thirty minutes apart do not support a graded arrow. Chart them as
   points with "not recorded" visible; never subtract and call it a result.
3. Percentages in the thread view. Counts with denominators only.
4. "Top theme" presented as importance.
5. Sentiment on the person's own sentences.
6. **Nudges derived from the thread view.** It exists to be looked at. The moment
   it generates reminders it is a compliance machine with a different UI.
7. Semantic clustering by string normalisation — an embeddings problem; papering
   over it produces a merge the person cannot audit.
8. Any narrative paragraph on either screen until it comes from the modality
   slot, named and quoted.

## 6. What requires a model (and waits for the modality slot)

- Real topic extraction across all sessions — the pre-req for the map being more
  than scaffolding.
- Semantic clustering of topics.
- A CBT reading of one session (`MODALITIES[0]`), rendered by `ModalitySlot`.
- Any sentence connecting a topic to an outcome. A co-occurrence is never a
  cause — and the thread view's value is that it shows the chain *as recorded
  links*, not as inference. That distinction dies the moment a model narrates it.

**Both screens must be fully useful with every model off.**

---

## 7. Implementation — prioritised, PR-sized

**PR 1 — `web/src/lib/session-threads.ts`, pure + unit-tested. [mechanical]**
`sessionThreads(snapshot, opts?: { sessionId?: string })` → `Thread[]` with
`{ insight, session, goal, steps: {withDoneDate, withoutDoneDate, items}, measures:
{metric, daysLogged, windowDays, firstLoggedOn, lastLoggedOn}[], raisedOn }`.
No React, no copy.
*Gates:* (1) a goal whose metric has zero entries yields `lastLoggedOn === null`,
never `0`/`""`; (2) a goal created outside a session is excluded and counted as
`orphanGoalCount`; (3) `opts.sessionId` returns a strict subset.

**PR 2 — `<ThreadList>` + the per-session "What came of it". [judgement]**
*Gates:* (1) renders `/\d+ of \d+ steps? (have|has) a done date/` and no `%` in
the section; (2) with no goal-creating insight, renders the exact sentence and
the section contains no digit; (3) Axe clean.

**PR 3 — "Open threads" on `/sessions/analysis`. [judgement]**
*Gates:* (1) ordered oldest-first; (2) the denominator line matches
`/\d+ of \d+ goals/`; (3) a goal with no entries shows "never logged" and the row
contains no `0`.

**PR 4 — name the unanalysed sessions in the caption. [mechanical]**
*Gates:* (1) unit — extractions for 2,4,5 of 6 → `[1,3,6]`; (2) e2e — the section
contains `/sessions 1, 3 and 6 have no extraction/i`.

**PR 5 — per-session topic timeline. [mechanical]**
*Gates:* (1) `role="img"` with an `aria-label` naming length and topic count;
(2) "Show the numbers" reveals a table of topic + timestamp.

**PR 6 — series context line + cross-links. [judgement]**

**Do not start** the model work until PRs 1–4 are in. The thread view is the
highest-value item and needs no model at all.

**Sources:** Dovetail review 2026 · Enterpret thematic-analysis tools 2026 ·
Braun & Clarke reflexive TA · AI-journaling warnings (empathdash,
reflection.app) · Routine outcome measurement (Wikipedia) · Mentalyc progress
tracking · Read.ai action-item tracking · Windmill 1:1 software.
