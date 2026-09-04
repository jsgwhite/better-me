# UI — Home (`/`) and the full flow (`/flow`)

**Status:** design. Drafted by `claude-opus`; parent-reviewed. Companion to a
new pure module `lib/home-summary.ts` (to be built alongside) and to
`docs/UI-MEDITATION.md`, whose single-island reasoning this doc inherits
wholesale.

Two screens, designed together because one leads into the other:

1. **`/`** — the overview. What is actually true about this app's data, stated
   once, without interpretation. Almost entirely a server component.
2. **`/flow`** — the recommended three-step run: track → sit → talk. One route,
   one client island, three steps of one machine.

Constraints inherited: `PLAN.md` §0 — not therapy, not a medical device, no
engagement mechanics. `check-honesty.mjs` (G8) bans `streak` / `badge` / `XP` /
`level up` / `don't break` / `you lost` / `keep it up` / `well done` / `fail*` /
`reward` / `points earned` as whole words in `web/src`. This design is written
against that gate at the *concept* level: no streak by another name, no
calendar heatmap with future cells to fill, no completion percentage, no praise
on the done screen. Nothing on either screen is saved (there is no store yet —
P0). The rail's `safety-disclaimer` + `crisis-link` block (G-S1) is never
covered, dimmed, or scrolled under.

**Home is a report, not a coach.** It says what happened. It never says what it
means, whether it was enough, or what you should do about it — except for one
button, which is the whole point of the second half of this doc.

---

## 1. Screen map

```
        ┌──────────────────────────────────────────┐
        │  /  HOME                                 │
        │  where things stand · what keeps coming  │
        │  up · activity                           │
        └───────────────┬──────────────────────────┘
                        │  [ Start the full flow ]
                        ▼
  /flow ──────────────────────────────────────────────────────────
   ●○○              ○●○                ○○●              ✓
  ┌────────┐  next  ┌──────────┐ done  ┌──────────┐ wrap ┌───────┐
  │ 1 track│ ─────► │ 2 sit    │ ────► │ 3 talk   │ ───► │ recap │
  └────────┘  skip  └──────────┘ skip  └──────────┘      └───────┘
       ▲  ▲              ▲  ▲              ▲                  │
       └──┴──────────────┴──┴──────────────┘                  │
        the step header is clickable — any step, any order    │
                                                              ▼
                                              [ Back to home ] (rail always)
```

All three steps stay **mounted** for the life of the run; the step header hides
the inactive ones. Unmounting step 2 would close the `AudioContext`;
unmounting step 3 would drop the `LiveSession` reducer; unmounting step 1 would
throw away the day you just logged. Refresh returns to step 1 with nothing
carried — same as `/meditate`, same as `/sessions/live`.

---

## 2. The overview (`/`)

```
┌──────────────────────────────────────────────────────────────────────┐
│  Home                                                                │
│  What the app can honestly say it knows. Nothing here is a target.   │
│                                                                      │
│  ┌────────────────┐ ┌────────────────┐ ┌────────────────┐            │
│  │ 29             │ │ 6              │ │ 4              │            │
│  │ of the last 30 │ │ sessions       │ │ goals          │            │
│  │ days have a log│ │ 21 Jul – 25 Aug│ │ 3 with a       │            │
│  │ nothing today  │ │ 3 analysed     │ │ measure        │            │
│  └────────────────┘ └────────────────┘ └────────────────┘            │
│                                                                      │
│  ┌──────────────────────────────────────────────────────────────┐    │
│  │  THE FULL FLOW                                    ~20 min    │    │
│  │  Three steps, in this order:                                 │    │
│  │    1  Log today, and pick something to carry                 │    │
│  │    2  Sit for ten minutes                                    │    │
│  │    3  Say what came up, for about five                       │    │
│  │                                                              │    │
│  │  [ Start the full flow ]                                     │    │
│  │  You can skip a step or stop at any point. Nothing is saved. │    │
│  └──────────────────────────────────────────────────────────────┘    │
│  Or go straight to  Goals & tasks · Meditation · Analysis            │
│                                                                      │
│  WHAT KEEPS COMING UP                                                │
│  topics from n = 3 of 6 sessions analysed                            │
│                                                                      │
│   “the worry about work”            ● ─ ● ─ ●     sessions 2, 4, 5   │
│   “I keep circling back to the same worry about work.”      (s5)     │
│                                                                      │
│   “checking the clock”              ●   ●         sessions 4, 5      │
│   “every time I check it the worry comes straight back.”    (s5)     │
│                                                                      │
│   ▸ 9 more topics appeared in a single session each                  │
│                                                                      │
│  ACTIVITY                                                            │
│  6 sessions between 21 July and 25 August. The last one is still     │
│  open. Something was logged on 29 of the last 30 days; nothing yet   │
│  for 1 September. Meditation is not counted here — it saves nothing, │
│  deliberately.                                                       │
└──────────────────────────────────────────────────────────────────────┘
```

### What is on it, and why it earned the space

| Block | Content | Why it is there / what it is not |
|---|---|---|
| **Title + one line** | "Home" / *"What the app can honestly say it knows. Nothing here is a target."* | Sets the contract in one sentence. **Not** "Welcome back" — that fabricates a relationship and implies a return schedule. |
| **Three tiles** | days-with-a-log in a 30-day window · sessions with their date span and how many were analysed · goals and how many have a measure | Three counts, each with its denominator or its dates *inside the tile*, not in a footnote. No fourth tile: the moment tiles wrap to a second row they read as a dashboard to fill. |
| **Full-flow card** | The three steps named, an honest duration, one button, one line of terms | The primary action, given a bordered card because it is the only *thing to do* on the page. Naming the three steps before the click is the consent moment — there is no separate intro screen inside `/flow`. |
| **Escape hatch** | one line of plain links: Goals & tasks · Meditation · Analysis | The flow is a recommendation, not a funnel. A person who wants ten minutes of quiet should not have to decline a wizard first. |
| **What keeps coming up** | recurring topics (`sessionCount >= 2`), each with its recurrence marks, the sessions it appeared in, and one quote | The emotional core. These are the person's own words, coming back. Everything else on the page is arithmetic. |
| **Activity** | prose sentences, not tiles: session span, open session, logging coverage, and the stated hole in the data | Prose because these facts have caveats, and a caveat in a tile becomes a subtitle nobody reads. |

### The tiles, precisely

Rendered from `lib/home-summary.ts` (§5), never computed in JSX.

- Every number carries a **denominator or a date**. "29" alone is meaningless;
  "29 of the last 30 days" is a fact. This is the same rule G-D1 already
  enforces on `/sessions/analysis`, applied to a place with no chart.
- **`0` is only rendered where zero is a real observation** over a known set
  ("0 sessions" is true). Where the underlying data is *absent* the tile shows
  `—` and says what is missing. This is G-D3 generalised off the charts.
- **No deltas, no arrows, no colour.** All three tiles are the same neutral
  card; the number is `text-neutral-100 tabular-nums`, the caption
  `text-neutral-400`. Nothing is green because it is high.
- **No trend line anywhere on home.** The 30-day sparklines live on `/goals`,
  the multi-metric dashboard on `/sessions/analysis`. Home links, and does not
  duplicate a smaller, less-caveated copy of either.
- The "nothing today" line is deliberate and my favourite thing on the screen:
  today is genuinely empty in the fixtures, and stating that plainly — with no
  colour, no nudge, no "log now" button attached — is the whole design in
  miniature.

### "What keeps coming up", precisely

The wording is a deliberate departure from the brief's *"ongoing issues"*.
Calling a recurring topic an **issue** is an interpretation the data cannot
support: `aggregateTopics()` counts label repetitions, and (per its own
docstring) matches on normalised strings, not meaning. "Keeps coming up" is
what the numbers actually show.

- Source: `aggregateTopics(topicExtractions, { sessionsTotal: sessions.length,
  ordinalOf })` — computed on the server, exactly as `/sessions/analysis` and
  `/sessions/live` already do it.
- **The caption goes above the list, not below it.** `analysisCaption(analysis)`
  → *"topics from n = 3 of 6 sessions analysed"*. Half the sessions have no
  extraction; the reader learns that before they read the list, not after they
  have believed it.
- **Recurrence marks, not a chart, not a calendar.** One mark per session
  ordinal 1..N, filled where the topic appeared. `canDrawRecurrenceLine(topic)`
  (already written, already tested) decides whether the marks are joined:
  3+ appearances get a connecting line, 2 get bare marks — the same rule
  `metric-chart.tsx` applies to a two-point series.
- Why this is not a heatmap in disguise: the cells are **sessions that
  happened**, a complete and closed denominator. A calendar has future cells,
  and a row of empty future cells is an invitation not to break the chain. There
  are no future sessions to draw. Unfilled marks are the same neutral hue as
  filled ones, so a sparse row reads as sparse, not as poor.
- The sessions are named as ordinals ("sessions 2, 4, 5"), never as a fraction
  ("3/6") — a fraction of sessions is a score.
- One quote per topic, attributed to its session, from `topic.quotes`. The
  quote is the payload; the numbers are the caveat.
- Topics with `sessionCount === 1` are **not promoted** — one session is not a
  pattern. They are counted in a collapsed `<details>` so nothing is hidden.
- Cap the promoted list at 5. Beyond that the screen is asking you to survey
  yourself.
- **No interpretation, ever.** No severity, no "this is affecting your sleep",
  no suggested action attached to a topic, no sentiment colour. The one thing
  the screen offers to do with a topic is carry it into step 3 — and that offer
  lives in the flow, not here.

### Empty and thin states

| State | What renders |
|---|---|
| No sessions at all | The topics block is one line: *"Nothing yet — topics appear here once there are sessions to read."* No illustration, no "get started!" |
| Sessions exist, none analysed | *"6 sessions, none analysed yet."* The block does **not** disappear; a missing analysis is information. |
| Analysed, nothing recurring | *"Nothing has come up more than once. One session is not a pattern."* |
| No entries in the window | Tile shows `—` and *"nothing logged in the last 30 days"*. Never `0 of 30` styled as a shortfall. |

### Explicitly not on this screen

A streak or "days in a row" in any phrasing. A calendar heatmap. A completion
ring. A percentage of anything. A comparison to last week or last month. A
"you've used the app N times" total (a lifetime counter is a score with no
denominator). Any target for usage. A next-session date the app invented. A
notification or reminder affordance. Confetti, praise, or a greeting that
implies the app noticed you were away.

---

## 3. The full flow (`/flow`)

### 3.1 Route and island model

**One route, one client island.** `app/flow/page.tsx` is a server component
that reads every fixture and hands the data down as props;
`components/flow-runner.tsx` is `"use client"` and owns the step machine. This
mirrors `app/sessions/live/page.tsx` exactly, and it is not a style
preference — a route per step (`/flow/1`, `/flow/2`, …) would remount the leaf
on every navigation, closing the meditation's `AudioContext` mid-sit and
resetting the `LiveSession` reducer. The alternative that could work — hoisting
the players into a `flow/layout.tsx` so they survive the leaf swap — moves
interactive state into a layout to work around routing, which is worse than not
routing.

Steps stay mounted and are hidden with `hidden` when inactive, so going back to
step 1 to fix a metric does not throw away step 3's conversation.

Steps 2 and 3 are **lazily mounted on first entry** (`next/dynamic`, `ssr:
false`) and then kept alive. Mounting all three eagerly would pull
`MeditationPlayer`, `SessionTurnLoop` and the local-Whisper client into the
first paint of the heaviest route in the app, and would fire
`LocalWhisperTranscriber.isAvailable()` on page load for a step the person may
never reach. (There is no automated bundle-size gate in `package.json` today —
only the principle stated in `rail.tsx`. Worth adding one when this lands.)

### 3.2 The step header

```
   ●━━━━━○─────○     1 Track   ·  2 Sit  ·  3 Talk
```

Text and dots, borrowed straight from the session phase indicator in
`PLAN.md` §5 (`○──○──●──○──○`). It is a **position indicator, not a progress
indicator**: it says where you are in a short, fixed, pre-declared sequence —
the information a page title gives. What it must never become: a filling bar, a
percentage, a ring, an accumulating row of ticks, or anything that survives the
run. A completed step's dot goes back to hollow-with-a-dot, not to a checkmark;
a collected row of checkmarks is a small achievement grid.

Each step name is a button. Jumping is allowed in any direction and any order.
The numbers describe the *recommendation*, not a requirement.

### 3.3 Step 1 — Track goals and issues

```
┌──────────────────────────────────────────────────────────────┐
│  ●━━━○───○   1 Track  ·  2 Sit  ·  3 Talk                    │
│                                                              │
│  Three steps, about twenty minutes. You can skip any of      │
│  them and stop at any point. Nothing you do here is saved —  │
│  this is the shape of the thing, not the storage yet.        │
│                                                              │
│  LOG FOR A DAY                                               │
│  <QuickLog />              ← reused verbatim, date = TODAY   │
│                                                              │
│  GOALS                                                       │
│  Sleep between 7 and 9 hours      logged 29 of last 30 days  │
│  Less doomscrolling in the evening  logged 29 of last 30     │
│  Move most days                     logged 29 of last 30     │
│  Make peace with my father          not measured             │
│                                                              │
│  CARRY SOMETHING INTO THE TALK                               │
│  [ the worry about work ] [ checking the clock ]             │
│  [ something else… ] [ nothing ]                             │
│                                                              │
│  [ Next: sit for ten minutes ]        [ Skip to the talk ]   │
└──────────────────────────────────────────────────────────────┘
```

- `<QuickLog metrics initialEntries today>` — reused as-is, no new props.
- The goals list is **condensed**: statement + the coverage line only. No
  sparkline, no task list. That detail is `/goals`; duplicating it here makes
  step 1 a second goals page and the flow feel long. There is deliberately **no
  link out to `/goals` from inside the flow** — following it would unmount the
  run and lose the entries. The rail is the exit, and leaving is always allowed.
- **The orientation strip is not dismissible.** It is three lines, it only
  exists on step 1, and it disappears by advancing. A dismissal is state to
  keep and a disclosure to lose.
- **"Carry something into the talk"** is the hand-off the brief asks for, done
  as one single-select chip row rather than a checklist. Chips are the recurring
  topics from `aggregateTopics` (same data as home), plus "something else…"
  (reveals a one-line text input) and "nothing" (the default). A checklist of
  issues turns the person's own words into a to-do list.
- Honesty note rendered once under QuickLog: *"Nothing here is saved yet."*
  This is true today — `QuickLog` holds entries in React state — and saying it
  is better than letting someone believe they logged their week.

### 3.4 Step 2 — Meditation

- `<MeditationPlayer initialMinutes={10} active={step === 2} onDone={…} />`.
  The whole setup screen renders as normal, including the voice bench.
- **The wizard cannot auto-start the sit, and this is settled by physics, not
  taste**: the `AudioContext` must be created inside a user gesture (see
  `UI-MEDITATION.md` §5, autoplay policy). The person presses **Begin**. Good —
  a meditation that starts *at* you is a worse meditation.
- **Length: 10 minutes**, the player's existing default, passed explicitly so
  the intent is visible. *Alternative considered:* preset 5 to make a
  twenty-minute wizard likelier to be finished. Rejected — "likelier to be
  finished" is engagement reasoning, and `UI-MEDITATION.md` already argues that
  below ~8 minutes the breath-anchor bulk collapses. The chips are right there
  if 10 is wrong today.
- **"Done" does not auto-advance.** The player's done screen exists to say
  *"take a moment before moving on"*; shoving the person into a conversation the
  instant the bell fades contradicts the screen they are reading. `onDone` tells
  the wizard the sit ended; the wizard renders **`[ Go on to the talk ]`**
  beneath the player, next to the player's own `[ Again ]` and `[ Change
  settings ]`. Nothing advances until it is clicked.
- **`active={false}` pauses a running sit.** Jumping to step 3 mid-sit must not
  leave a voice speaking from a hidden div. The player treats `active` going
  false exactly as the Pause button: `speechSynthesis.cancel()`, background gain
  to 0, clock stopped, graph and context alive. Coming back to step 2 shows the
  paused screen with `[ Resume ]`.
- `[ Skip the meditation ]` is present from the start, not revealed after a
  delay.

### 3.5 Step 3 — A short talk

- `<SessionTurnLoop bridge carried initialSetup active={step === 3} … />`,
  reusing the whole existing loop — `SessionOpening`, the Eliza responder, its
  disclosure, the sample/microphone modes, the wrap-up offer.
- **Framing line, from the brief, verbatim in spirit:** *"Anything that came up
  while you were sitting, or a broader thing you want to put into words."* Note
  what this is: a **prompt, not a hand-off**. The meditation saves nothing and
  you cannot type during it, so there is no data from step 2 to carry. Saying
  "anything that came up" is honest; showing "your meditation themes" would be
  fabrication.
- **What actually carries from step 1:**

  | Chosen at step 1 | What step 3 receives |
  |---|---|
  | a recurring topic | `bridge = bridgeFromHistory(analysis)` narrowed to that topic — real `sessionCount` / `sessionsTotal`, real invitation sentence, unchanged from `lib/session-openers.ts` |
  | "something else…" free text | `bridge = null`, plus `carried = { label, source: "you wrote it" }`. **No synthetic Bridge** — a `Bridge` asserts session history, and inventing counts for a sentence typed four minutes ago is exactly the fabricated continuity `bridgeFromHistory` was written to avoid. |
  | "nothing" (default) | `bridge = bridgeFromHistory(analysis)`, i.e. the standalone `/sessions/live` behaviour |

  `carried` is one new optional prop, forwarded to `SessionOpening` and rendered
  as a plain line above the bridge: *"You said you wanted to come back to: 'the
  worry about work'."* It is also offered as one of the openers.
- **Length: about 5 minutes** — `initialSetup={{ target: { kind: "time",
  minutes: 5 } }}`, one of the existing `TIME_PRESETS`, changeable on the
  opening screen like always. The brief says *short*; the loop's own default is
  10.
- The Eliza disclosure (`ELIZA_DISCLOSURE`) renders exactly as it does today.
  Nothing about being inside a wizard softens it.
- Step 3 ends via the loop's existing **Wrap up** — the wizard does not add a
  competing "Finish" control. When the loop reaches `closed`, the wizard shows
  the recap.

### 3.6 The recap

```
┌──────────────────────────────────────────────────────────────┐
│  That is the three steps.                                    │
│                                                              │
│    Tracked      7 metrics for 1 September                    │
│    Sat          10 minutes                                   │
│    Talked       6 turns, about 5 minutes                     │
│                                                              │
│  None of it was saved. When there is a database, this screen │
│  will list what gets stored — before you start, not after.   │
│                                                              │
│  [ Back to home ]                                            │
└──────────────────────────────────────────────────────────────┘
```

- Three past-tense facts about **this run only**. A skipped step is a neutral
  row — *"Sat — skipped"* — in the same grey as the others. Not "missed", not
  struck through, not absent.
- **No praise, no total, no cumulative count, no next step.** No "great
  session", no "that's your third this week", no "come back tomorrow", no
  scheduling affordance. The meditation done screen is the precedent: state
  what happened, then get out of the way.
- One control. `[ Start again ]` is deliberately absent — a one-click re-entry
  into a twenty-minute loop is a loop, and the rail can start it in two clicks
  if someone genuinely wants it.

---

## 4. Behaviour details

| Situation | Behaviour |
|---|---|
| **Refresh mid-flow** | Back to step 1, everything gone — the logged day, the sit, the conversation. Same as `/meditate` and `/sessions/live`. Nothing is persisted; there is nowhere honest to put it yet. |
| **Deep link to `/flow`** | Always opens at step 1. **No `?step=` param** — a URL that lands on step 3 skips the orientation strip and implies the earlier steps happened. |
| **Close the tab mid-flow** | Existing unmount teardown runs: the player cancels speech, ramps gain, closes the context; the loop stops the mic stream and cancels speech. |
| **`beforeunload` "are you sure?"** | **No.** An app that is hard to leave is an engagement mechanic. It is also useless here, since there is nothing to lose that saving would preserve. |
| **Abandon at step 2 or 3** | Nothing happens. No "you left" message, no resume prompt on the next visit, no partial record. Home looks identical to how it would if you had never started. That is the point, not an omission. |
| **Jump backwards from step 3** | Allowed. The loop is hidden, not unmounted; `active={false}` stops the mic and any speech. Returning shows the conversation exactly where it was. |
| **Skip every step** | Perfectly legal. The recap reads "skipped / skipped / skipped" with no comment. |
| **Steps reordered** | Not a first-pass feature — the header allows jumping, but the numbering keeps stating the recommended order (settle, then sit, then speak; the step-1 carry only makes sense before step 3). |
| **No microphone / no voice** | Both components already degrade on their own (sample mode; on-screen cues). The flow adds no new gate. |
| **`prefers-reduced-motion`** | Inherited from the player. The step header has no animation to begin with. |
| **Contrast** | `text-neutral-400` minimum for secondary text everywhere, including tile captions and the topic caption. `text-neutral-500` on `bg-neutral-950` is 4.17 and fails AA. |
| **Safety block** | The rail renders it on both routes via the layout; neither screen uses a modal, an overlay, or a full-height scroll container that could push it out of view. `/flow` joins `ROUTES` in `e2e/safety-privacy.spec.ts`. |

---

## 5. Component + data inventory

| Path | What |
|---|---|
| `web/src/app/page.tsx` | **Rewritten.** Server component. Reads fixtures, calls `homeSummary()`, renders tiles / CTA card / topics / activity. Zero client JS. |
| `web/src/lib/home-summary.ts` | **New, pure, unit-tested.** All the counting and all the "is this absent or is it zero" decisions in one place, so the honesty rules are testable instead of scattered through JSX. |
| `web/src/components/recurrence-marks.tsx` | **New.** Server component; inline SVG marks per session ordinal, joined only when `canDrawRecurrenceLine(topic)`. No library, no client JS — same approach as the `/goals` sparkline. |
| `web/src/app/flow/page.tsx` | **New.** Server shell: reads `fixtures`, `cbt-fixtures`, `transcript-fixtures`, computes `aggregateTopics` + `bridgeFromHistory`, passes everything down. |
| `web/src/components/flow-runner.tsx` | **New.** `"use client"`. Owns `step`, the carried item, and the per-step "what happened" facts for the recap. Lazily mounts steps 2 and 3, keeps them mounted after. |
| `web/src/components/quick-log.tsx` | Reused unchanged. |
| `web/src/components/meditation-player.tsx` | **+2 optional props:** `initialMinutes?: number`, `active?: boolean` (default `true`; false pauses a running sit), and fires `onDone?: () => void` on entering `done`. Standalone `/meditate` behaviour is unchanged. |
| `web/src/components/session-turn-loop.tsx` | **+3 optional props:** `initialSetup?: Partial<Setup>`, `carried?: CarriedContext \| null`, `active?: boolean`. `carried` forwards to `session-opening.tsx`. |
| `web/src/lib/topic-analysis.ts` | Reused: `aggregateTopics`, `canDrawRecurrenceLine`, `analysisCaption`. No changes. |
| `web/src/lib/session-openers.ts` | Reused: `bridgeFromHistory`, `Bridge`, `FIRST_SESSION_ORIENTATION`. No changes. |
| `web/src/lib/nav.ts` | `{ href: "/flow", label: "Full flow", glyph: "◎" }` added to the first group, under Home. One static link is not a nudge, and someone who wants the flow should not have to route through home. |
| `web/e2e/safety-privacy.spec.ts` | `/flow` added to `ROUTES` (G-S1, G-S2, G-P2, G-P3 all then cover it). |
| `web/e2e/home.spec.ts` | **New.** Every number on home renders with a denominator or a date; the topic caption states its n; an absent value renders `—`, never `0`. |
| `web/e2e/flow.spec.ts` | **New.** Drives the three steps with real clicks (`?fast=1` already compresses the meditation clock); asserts skip works, back-navigation preserves the conversation, and the recap contains no praise. |

```ts
// lib/home-summary.ts — sketch
export interface HomeSummary {
  logging: {
    daysWithAnyEntry: number;      // distinct observedOn in the window
    windowDays: number;            // the denominator, always rendered
    lastLoggedOn: string | null;   // null → "—", never a date we guessed
    todayHasEntry: boolean;
  };
  sessions: {
    total: number;
    analysed: number;              // = analysis.sessionsAnalysed
    firstOn: string | null;
    lastOn: string | null;
    openCount: number;             // status === "in_progress"
  };
  goals: { total: number; withMeasure: number };
  recurring: AggregatedTopic[];    // sessionCount >= 2, capped at 5
  singleSessionCount: number;      // the <details> count
  caption: string;                 // analysisCaption(analysis)
}

// components/flow-runner.tsx
type FlowStep = 1 | 2 | 3 | "recap";
type Carried =
  | { kind: "topic"; topic: AggregatedTopic }
  | { kind: "text"; text: string }
  | { kind: "none" };
// NOTHING here is persisted. lib/settings.ts stays booleans-only.
```

---

## 6. Copy principles

Extends `UI-MEDITATION.md` §7; these are the additions a data screen needs.

1. **Every number carries its denominator or its date.** "29" is not a fact.
   "29 of the last 30 days" is.
2. **Report, never interpret.** The screen says a topic appeared in three
   sessions. It does not say it is a problem, that it is getting worse, or what
   to do about it.
3. **A gap is stated, not styled.** "Nothing logged for 1 September" in the same
   grey as everything else. No amber, no icon, no nudge attached.
4. **Never invent continuity.** No "welcome back", no "since you were last
   here", no implied schedule. The app does not know when you left.
5. **Say what the machine did not do.** *"Meditation is not counted here — it
   saves nothing, deliberately."* A hole in the data, named, is more trustworthy
   than a complete-looking dashboard.
6. **The person's words are quoted; the app's words are plain.** Topic labels
   and quotes go in quotation marks with a session attribution. Everything else
   is the app talking, and it talks in short declaratives.
7. **Nothing is scored, counted cumulatively, or congratulated.** A per-run
   recap is description. A lifetime total is a score.
8. Second person, present tense, no exclamation marks, no imperative except on
   buttons.

---

## 7. Open questions for Jason (parent picked a default for the first pass)

1. **"Ongoing issues" or "What keeps coming up"?** The brief says issues; I
   used the latter, because `aggregateTopics` matches normalised label strings
   and cannot tell an issue from a recurring noun. **First pass: "What keeps
   coming up."** Easy to change if you want the sharper word — it is one string.
2. **Should the flow be in the rail at all?** A permanent link to the
   recommended path is arguably a permanent nudge. **First pass: yes, one
   static entry under Home** — a link that never changes and never counts
   anything is furniture, not a prompt. Removing it is one line.
3. **Should step 1's carried topic also seed the *meditation*?** ("Sit with
   the worry about work.") Tempting, and wrong: that is a directed practice
   with contraindications, and `UI-MEDITATION.md` already refuses to promise an
   outcome. **First pass: the meditation is unaware of the rest of the flow.**
4. **Persist anything across a run?** Losing a logged day to an accidental
   refresh is the one genuinely annoying consequence of persisting nothing.
   The honest fix is P0 (a real store with a real "this is what is saved"
   disclosure), not `sessionStorage` — G-P3 walks browser storage for session
   words, and stashing a conversation there to survive a refresh is precisely
   the leak that gate exists to catch. **First pass: nothing persisted.**
5. **Is 20 minutes the right total?** 10 + 5 + a few minutes of logging.
   **First pass: yes, and every step is skippable**, so the real answer comes
   from watching which step you actually skip.
6. **Does the recap deserve a "what changed" line** comparing mood before/after
   the flow? It would need a mood reading at both ends, and asking twice to
   produce a delta is measurement theatre on n = 1. **First pass: no.**

---

## Related

- `docs/PLAN.md` §0 (non-goals), §5 (navigation and route map)
- `docs/UI-MEDITATION.md` — the single-island argument, the autoplay
  constraint, the done-screen precedent
- `docs/UI-SESSION-FLOW.md`, `docs/PLAN-SESSION-WORKFLOW.md` — the turn loop
  this flow's step 3 reuses
- `web/scripts/check-honesty.mjs` — G8, the gate this design is written against
- `web/e2e/safety-privacy.spec.ts` — G-S1/G-S2/G-P2/G-P3/G-D1/G-D3
