# UI/UX — the live-session flow

**Status:** proposed
**Date:** 2026-09-03
**Drafted by:** `claude-opus` (planning agent) from
`research/2026-09-03-interactive-reflection-session-flow.md`; parent-reviewed.
**Serves:** `docs/PLAN-SESSION-WORKFLOW.md` phases 2–4
**Honours:** `research/2026-09-03-interactive-reflection-session-flow.md` §§1, 2, 4, 5, 7

Design only. No implementation. Phases 1–2 are built (`/sessions/live`); this
refines the opening, adds a session setup step, replaces the turn-count nudge,
and designs the ending.

Two repo constraints that shape wording before anything else:

- `web/scripts/check-honesty.mjs` bans `badge`, `reward`, `well done`,
  `keep it up`, `fail/failure` as whole words in `web/src`. **The completion
  signal cannot be called a badge in code.** It is a *ready marker*. The error
  state is "the notes did not come back", never "failed".
- `Rail`'s `safety-disclaimer` + `crisis-link` block is asserted on every route
  by G-S1. Nothing in this flow may cover, collapse, or scroll it away —
  including the ready marker and any nudge.

---

## 1. Screen map

```
                        /sessions/live
  ┌──────────────────────────────────────────────────────────────┐
  │ A. OPENING + SETUP            ← merged, one screen  [CHANGED]│
  │    bridge (n of N, dismissible) | first-session orientation  │
  │    + type · goal · target length            [NEW]            │
  │    + 3 openers · "Just start talking"       [built]          │
  └───────────────────────────┬──────────────────────────────────┘
                              │ OPEN { opener?, setup }
  ┌───────────────────────────▼──────────────────────────────────┐
  │ B. TURN LOOP                                        [built]  │
  │    listening → (person speaks) → reflecting → listening      │
  │    + session strip: type · target · goal    [NEW, muted]     │
  │                                                              │
  │    C. OFFER TO WRAP  — ONCE per session     [CHANGED]        │
  │       trigger: target reached, or 6 person-turns if no       │
  │       target. Declinable. Never auto-ends.                   │
  └───────────────────────────┬──────────────────────────────────┘
                              │ REQUEST_WRAP  (nudge, or the always-on button)
  ┌───────────────────────────▼──────────────────────────────────┐
  │ D. CLOSE                                            [CHANGED]│
  │    your words · your goal, asked back (optional answer)      │
  │    · "looking over this — you don't have to wait"            │
  │    [ End session ] → navigable away immediately              │
  └───────────────────────────┬──────────────────────────────────┘
                              │ analysis job (async, non-blocking)
             ┌────────────────┴─────────────────┐
             ▼                                  ▼
  ┌──────────────────────┐         ┌──────────────────────────┐
  │ E. READY MARKER [NEW]│         │ F. DID-NOT-RETURN   [NEW]│
  │ strip + rail dot,    │         │ same slot, neutral,      │
  │ persists, one link   │         │ [Try again] [Not now]    │
  └──────────┬───────────┘         └──────────────────────────┘
             ▼
  ┌──────────────────────────────────────────────────────────────┐
  │ G. SUMMARY VIEW  /sessions/[id]                     [NEW]    │
  │    your words · your goal · topics (quoted) · open threads   │
  │    · where this came up before (n stated) · provenance       │
  └──────────────────────────────────────────────────────────────┘
```

Crisis short-circuit is orthogonal: it can fire from B at any moment, replaces
the tool's move for that turn, and does not change phase. Setup, nudges, and the
summary never gate it.

---

## 2. Start settings (screen A)

**One screen, not two.** A separate setup step is a form wall in front of the
one thing that matters — the person speaking. Every field has a working default,
so "Just start talking" is reachable in one click from page load. The settings
sit *between* the bridge and the openers, because that is the order of
commitment: what happened before → what today is for → where to start.

```
┌ Live session ──────────────────────────────────────────────┐
│ You talk. It reflects one thing back, then it's your turn. │
│                                                            │
│ ┌ From your recent sessions ──────────────────── [Skip] ┐  │
│ │ Last time, "sleep" kept coming up — in 3 of 6         │  │
│ │ sessions so far. Has anything shifted on that?        │  │
│ │ Raised in sessions 2, 4, 5 · a prompt, not a verdict  │  │
│ └───────────────────────────────────────────────────────┘  │
│                                                            │
│ TODAY IS FOR                                               │
│  (•) Open reflection   ( ) One thing   ( ) Venting         │
│  ( ) Planning          ( ) Just listening                  │
│                                                            │
│ WHAT WOULD MAKE THIS WORTH YOUR TIME?         optional     │
│  [ ............................................. ]         │
│                                                            │
│ HOW LONG, ROUGHLY?                            your guess   │
│  [ 5 min ] [ 10 min ] [ 20 min ] [ No target ✓ ]           │
│  ↳ count turns instead                                     │
│                                                            │
│ A PLACE TO START, IF IT HELPS                              │
│  [ What has been taking up the most space…?          ]     │
│  [ What would be useful to notice today?             ]     │
│  [ What has happened since last time…?               ]     │
│                                                            │
│  [ Just start talking ]                                    │
└────────────────────────────────────────────────────────────┘
```

| Field | Control | Default | Optional? | Copy intent |
|---|---|---|---|---|
| Type | 5 radio chips, single row-wrap, `role="radiogroup"` | Open reflection | yes (default stands) | Names a mode, not a diagnosis. Plain verbs. No "session type" jargon in the label — "Today is for". |
| Goal | one-line text, ~120 chars, no counter until 100 | empty | **yes**, and visibly so | Asks what *they* want, not what the tool will do. Stored verbatim and never rewritten, summarised, or scored. |
| Target | 4 chips (3 durations + "No target", pre-selected); a text link swaps to 3 / 6 / 10 turns | **No target** | yes | "your guess" sits in the label. Never "limit", "budget", "goal". |

**Types and what each actually changes:**

| Chip | Intent | Real now | Real at phase 3 |
|---|---|---|---|
| Open reflection | default, no agenda | opener slice | move mix unchanged |
| One thing | stay on one topic | opener slice | move policy prefers content reflection over topic-hop |
| Venting | be heard, few questions | opener slice | question rate down |
| Planning | concrete next step | opener slice | summary-for-confirmation weighted |
| Just listening | no questions back | opener slice + a stated line in the strip | `response-policy.ts` suppresses questions until revoked (research §4) |

In the scaffold, type changes **only which openers are shown** plus a line in
the strip. The screen must not imply more. "Just listening" is the one type
whose promise the current scripted reflections cannot keep — either ship it with
a plain "not wired yet" note or hold it to phase 3 (open question Q1).

**Defaults rationale.** No target is the default because a prefilled 10 min is
the tool asserting a shape for the person's time. With no target, the existing
6-person-turn offer remains the fallback, so the wrap path is never dead.

---

## 3. In-loop UI (screen B)

### The session strip

One muted line directly under the loop header, above the transcript — never
between the last reflection and the input control, which is where the person's
attention has to land.

```
Open reflection · ~10 min · "stop rehearsing Thursday"          [edit]
```

- Small (`text-[11px]`), `text-neutral-400`, no border, no icon.
- Goal truncated to one line with a `title`; full text in the `[edit]` popover.
- `[edit]` opens a small `<details>` with the same three controls. Changing the
  target mid-session is allowed and does **not** re-arm a dismissed offer.
- Absent entirely when type is default *and* no goal *and* no target — an
  unconfigured session shows no strip at all.

### No visible clock

**Do not show a running timer or countdown.** A live clock turns a reflective
turn into a timed performance, and the app's own sample transcript names the
problem ("every time I check it the worry comes straight back"). Elapsed time
lives behind the existing "Session so far" list as a footer line, on demand:
`14 minutes · 7 turns`. The target is honoured by the nudge, not by a dial.

### The length nudge (screen C)

Merges with, and replaces, the current 6-turn offer. **At most one offer per
session.**

| | |
|---|---|
| Trigger, time target | `now - startedAt >= targetMinutes` |
| Trigger, turn target | `personTurnCount >= targetTurns` |
| Trigger, no target | `personTurnCount >= NUDGE_AT_PERSON_TURNS` (6, as built) |
| Gate | fires only while `phase === "listening"`. If the target passes mid-recording or mid-reflection, it waits for the next listening state. Never interrupts a turn. |
| Once | `nudgeShown` latches; `nudgeDismissed` suppresses forever. No second reminder at 2×, no "still going?" |
| Never | auto-wrap, auto-save, auto-end, countdown, or a re-appearance after decline |

Same visual slot and controls as today (amber strip, `role="status"`, two
buttons). Wording states its evidence and offers both directions symmetrically:

- time: *"That's about the 10 minutes you planned. Keep going, or wrap up?"*
- turns: *"That's the 6 turns you planned. Keep going, or wrap up?"*
- no target: *"You've covered a fair bit — want to wrap up?"* (unchanged)

`[ Wrap up ]` and `[ Keep going ]`, in that order, equal weight. "Keep going" is
not styled as the escape hatch — neither choice is the right one.

---

## 4. The ending

### Close screen (D) — nothing blocks

Renders instantly, in this order:

1. **Your words** — `personTranscript(session)`, as built.
2. **What you said you wanted** — the goal quoted back as a question, not a
   scorecard: *"You said you wanted to stop rehearsing Thursday. Anything to add
   about that now?"* One optional textarea + `[ Skip ]`. **No met/not-met
   control, no rating, no celebration.** If no goal was set, this block is absent
   — do not invent one retroactively.
3. **Status line** — *"Looking over this session. It takes a moment, and you
   don't have to wait here."*
4. `[ End session ]` — leaves the page. The job continues.

### The analysis job — real vs faked

| Piece | Scaffold now | Real later |
|---|---|---|
| Trigger | `REQUEST_WRAP` starts a `useSessionSummaryJob` hook | same call site |
| Transport | `setTimeout` 2–4 s resolving a pure `session-summary.ts` build over the in-memory turns + fixture topics | `POST /api/session-summary` → `{ jobId }`, then poll `GET /api/session-summary/[jobId]` |
| Job state | `idle → running → ready \| errored`, held in the module-scoped `session-store.ts` so an in-app navigation keeps it | server-owned job row; poll or SSE |
| Survives reload | **no** — say so plainly, do not spin | yes |
| Error path | forced by a dev-only `?summary=error` param so the gate can drive it | real timeout / non-200 |

The hook's shape is the deliverable; the timer is the stand-in. Because state
already lives in a module-scoped store per the plan, swapping the timer for a
fetch is a one-file change and no UI moves.

### Ready marker (E) / did-not-return (F)

Two surfaces, because one is dismissible and one is not:

1. **A strip**, bottom of the content column, above the fold, `role="status"`,
   `aria-live="polite"`. Does not overlap the rail. **Does not auto-dismiss** —
   a self-hiding toast loses the only pointer to the summary.
   - ready: *"Notes from this session are ready."* → `[ Open ]` `[ Later ]`
   - not returned: *"The notes didn't come back."* → `[ Try again ]` `[ Not now ]`
2. **A quiet dot** beside "Sessions" in the rail (`nav.ts` gains an optional
   `marker` field). Survives dismissing the strip; clears on visiting
   `/sessions/[id]`. No count, no number, no repeat, no colour-only meaning
   (it carries an `aria-label`).

Failure handling: **one** manual retry. After that, `/sessions/[id]` shows the
person's words with *"No notes were generated for this session."* The transcript
is never contingent on the model. Never fabricate a summary from a call that did
not return.

### Summary view (G) — `/sessions/[id]`

New `SessionSummaryCard`, server-rendered, slotted above the existing
`TranscriptSection`. Sections, in order:

| # | Section | Contents | Honesty rule |
|---|---|---|---|
| 1 | **What today was for** | type chip + goal verbatim + the close-screen answer if given | goal shown as written; no paraphrase, no verdict |
| 2 | **Your words** | `<details>`, as `TranscriptSection` does today | audio discarded, stated |
| 3 | **Topics raised** | label · the exact quote it came from · timestamp; rename / dismiss controls | quote must be a substring of the transcript; labels are the tool's, and say so |
| 4 | **Left open** | 1–2 items max, phrased as questions | "left open", never "homework", "action item", or "unresolved" |
| 5 | **Where this came up before** | only for topics with `sessionCount >= 2`: *"'sleep' also came up in sessions 2 and 4 — seen in 3 of 6 sessions analysed."* → links `/sessions/analysis#topic-sleep` | uses `analysisCaption()`; `canDrawRecurrenceLine()` (n≥3) still gates any line or trend word. Two sessions = two observations. |
| 6 | **Provenance** | model id, generated-at, summary version, *"a description of one session, not an assessment of you"* | matches the existing `extraction.model` footer pattern |

Picture: reuse `ChalkTopicMap` cropped to this session's topics with this
session's column emphasised — same rough.js chalk, same numbers-table fallback,
same n caption. Render it only at ≥2 topics; below that a list reads better and
a chart of one row overclaims.

---

## 5. Component inventory

**New**

| File | Role |
|---|---|
| `components/session-setup.tsx` | the three controls; pure props in / one `Setup` object out. Renders inside `SessionOpening`. |
| `components/session-strip.tsx` | the muted in-loop line + `[edit]` popover |
| `components/summary-ready-marker.tsx` | the persistent strip (ready + did-not-return states) |
| `components/session-summary-card.tsx` | screen G, server component |
| `lib/session-setup.ts` | `SESSION_TYPES`, `TARGET_PRESETS`, `describeSetup()`, `openersForType()` — pure |
| `lib/session-summary.ts` | pure `buildSummary(turns, setup, analysis)`; no I/O |
| `hooks/use-session-summary-job.ts` | the async job state machine (timer now, fetch later) |

**Changed**

| File | Change |
|---|---|
| `components/session-opening.tsx` | hosts `SessionSetup` between bridge and openers; `onStart` carries the setup object |
| `components/session-turn-loop.tsx` | renders the strip; nudge copy driven by target; close screen gains the goal question + status line; mounts the job hook |
| `lib/live-session.ts` | new fields + events below |
| `lib/nav.ts` | optional `marker?: boolean` on `NavItem` |
| `app/sessions/[id]/page.tsx` | slots `SessionSummaryCard` |
| `lib/session-openers.ts` | `pickOpeners(count, type)` — slice by type |

**Reducer additions** (`live-session.ts`, names only)

```
State:  setup: { type: SessionType; goal: string | null; target: SessionTarget }
        target: { kind: "time"; minutes } | { kind: "turns"; count } | { kind: "none" }
        closingNote: string | null
        (keep nudgeShown / nudgeDismissed — they now mean "the one offer")

Events: OPEN { opener?, setup }        // setup folds into OPEN: one screen, one dispatch
        UPDATE_SETUP { patch }         // the [edit] popover; never re-arms the offer
        MARK_NUDGE_SHOWN               // unchanged
        DISMISS_NUDGE                  // unchanged
        ADD_CLOSING_NOTE { text }      // the optional goal answer

Predicate: shouldOfferWrap(s, elapsedMs)  // time is PASSED IN — the module stays pure
```

Job status stays **out** of the reducer: it is I/O, it outlives the session, and
it must not make `advance()` impure.

---

## 6. Copy principles

1. **Name the evidence in the sentence.** "the 10 minutes you planned",
   "in 3 of 6 sessions" — never "a while", never "a pattern".
2. **One question per surface.** A nudge asks one thing. The close screen asks
   one thing. A summary section states, it does not interrogate.
3. **Tentative for anything the tool inferred, verbatim for anything the person
   said.** "I heard…", "does that fit?" for labels; their goal is quoted
   unchanged.
4. **No praise, no encouragement, no completion language.** Not "well done", not
   "you hit your goal", not a tick. Finishing a session is not an achievement
   and a short session is not a shortfall.
5. **Both options weighted equally.** "Keep going" and "Wrap up" get the same
   size and tone. Continuing is not the preferred answer.
6. **Say what is not real.** "scripted", "nothing is saved yet", "not wired
   yet", "no notes were generated" — the scaffold states its own limits rather
   than performing completeness.
7. **Plain verbs over product nouns.** "Today is for", "How long, roughly?" —
   not "Session type", "Target duration", "Configure".
8. **Optional means visibly optional.** The word "optional" appears beside the
   field; a skip control exists; skipping costs nothing later.

---

## 7. Open questions for Jason

1. **"Just listening" now or at phase 3?** It is the only type whose promise the
   current scripted reflections cannot keep. Ship it with a stated "not wired
   yet", hold it back, or make it a checkbox alongside type rather than a type?
2. **Default target: none or 10 min?** "No target" refuses to impose a shape but
   leaves the new nudge unexercised in most sessions; a prefilled 10 min
   exercises it but asserts a length the person did not choose.
3. **Does the goal reach the LLM?** Passing it makes the summary answer the
   person's actual question; it also lets a model grade them against their own
   words. If it goes in, does it go in read-only ("do not evaluate against this")
   or not at all?
4. **Where does the ready marker live when the person is on another route?**
   A rail dot is quiet and survives navigation; a strip is findable but competes
   with page content. Both, or just the dot?
5. **Does an abandoned session (reload, `incomplete: true`) get a summary?**
   Analysing turns the person never chose to close is a continuity claim they
   did not consent to — but discarding them silently loses real material.

---

## Related

- `research/2026-09-03-interactive-reflection-session-flow.md` — §1 turn loop, §2 opening, §4 what the tool says, §5 two levels of analysis, §7 anti-patterns
- `docs/PLAN-SESSION-WORKFLOW.md` — the 6 phases this serves
- `docs/PLAN.md` §0 (non-goals), `docs/LOOP-GOALS-UI.md` (G8 honesty gate)
- `web/scripts/check-honesty.mjs` — the banned-word list this copy must pass
