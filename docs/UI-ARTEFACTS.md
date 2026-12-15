# UI — Artefacts (`/artefacts`) with the Timeline folded in

**Status:** design. Drafted by `claude-fable-5.1` (the one Fable task this
phase); implementation delegated to `claude-sonnet-5`. Companion to a new
pure module `lib/timeline.ts` and four new shared components.

> **Update (#95): this page is now the Analysis place.** What this doc calls
> `/artefacts` is `/analysis` (tabs Calendar, List, Findings, Your areas,
> Patterns; `components/analysis-tabs.tsx`). `/artefacts` and `/timeline` now
> redirect to `/analysis` in `next.config.ts`, and `/goals/analysis` and
> `/goals/analysis/patterns` redirect to `/analysis/areas` and
> `/analysis/patterns`. The rough.js "chalk" frame is gone: `roughjs` is no
> longer a dependency, `chalk-calendar.tsx` is now `month-calendar.tsx` and
> `chalk-topic-map.tsx` is now `topic-map.tsx`, both drawn as plain SVG/HTML in
> the app's own style. The layout, marks, hover cards and rules below still
> hold; read "chalk" and rough.js as history.

Today the rail links to `/artefacts` and `/timeline` and **both 404** — the
routes were named in `PLAN.md` §5 and never built. This doc builds one page
that is both: the artefact library, with the timeline as its calendar view.

> **Product owner's brief, verbatim in spirit:** a page to keep learnings,
> insights, etc. Timeline included here as a special artefact manager — a
> hand-drawn simplified calendar, icons and marks across the boxes, styled
> like Outlook, as chalk as possible. Mouse-over on cards, icons and tags
> shows more. Hovering a session card shows tiny corner buttons to jump to
> the session. Hovering task-tracking data shows a cute little line graph.
> A transcription gets a play option — **and a play control always becomes
> a stop control while playing.**

Constraints inherited: `PLAN.md` §0 — not therapy, no engagement mechanics.
`check-honesty.mjs` (G8) bans `streak` / `badge` / `reward` / `well done` /
`keep it up` / `fail*` etc. as whole words in `web/src`. **Note the word
`badge` is banned** — the brief uses it for calendar markers; in code and
copy they are **marks** (and the ban is on the *achievement* concept, which
these are not — see §4). Dark-only, `text-neutral-400` minimum for secondary
text. Server-component-first. The rail's safety block is never covered.

---

## 1. Screen map

```
  (now: /artefacts and /timeline ──redirect──► /analysis, see the #95 update)
  /timeline  ──redirect──►  /artefacts?view=calendar
                                     │
  ┌──────────────────────────────────┴──────────────────────────────┐
  │  Artefacts                                   [ Calendar | List ] │
  │                                                                  │
  │   view=calendar (default)            view=list                   │
  │   ┌──────────────────────┐           ┌────────────────────────┐  │
  │   │  chalk month grid    │           │  filter chips by kind  │  │
  │   │  marks per day       │           │  typed artefact cards  │  │
  │   │  hover/focus reveals │           │  newest first          │  │
  │   └──────────────────────┘           └────────────────────────┘  │
  └──────────────────────────────────────────────────────────────────┘
```

One route. `?view=` is a plain server-read query param (a link, not client
state), so both views are shareable URLs and the list view ships **zero
client JS**. The calendar is one client island because rough.js needs the DOM.

`/timeline/page.tsx` is a one-line `redirect("/artefacts?view=calendar")` so
the rail entry stops 404ing and the URL from `PLAN.md` still works. `/sources`
also 404s today; **out of scope**, noted.

---

## 2. The data: one event stream

Everything the calendar and the list show is one flat, sorted list of
`TimelineEvent`s built once, on the server, by a **pure, tested** module.

```ts
// lib/timeline.ts
export type TimelineEvent =
  | { kind: "session";    on: string; id: string; ordinal: number; status: CbtSession["status"]; moodBefore: number|null; moodAfter: number|null; summary: string; hasTranscript: boolean }
  | { kind: "artefact";   on: string; id: string; artefactKind: CbtArtefact["kind"]; title: string; sessionId: string | null; artefact: CbtArtefact }
  | { kind: "transcript"; on: string; id: string; sessionId: string; durationMs: number; text: string; engine: string }
  | { kind: "log";        on: string; id: string; metricIds: string[] }   // one per DAY, not per entry

export interface Timeline {
  events: TimelineEvent[];          // ascending by `on`, stable secondary order: session, artefact, transcript, log
  firstOn: string | null;           // null when there is nothing — never a guessed date
  lastOn: string | null;
  months: string[];                 // "2026-07", "2026-08", … every month between first and last (inclusive)
}

export function buildTimeline(input: {
  sessions: CbtSession[];
  artefacts: CbtArtefact[];
  transcripts: StoredTranscript[];
  entries: Entry[];
}): Timeline

export function eventsOn(t: Timeline, isoDay: string): TimelineEvent[]
export function eventsInMonth(t: Timeline, yyyyMm: string): TimelineEvent[]
export function defaultMonth(t: Timeline, today: string): string   // see §3.2
export const ARTEFACT_GLYPH: Record<CbtArtefact["kind"], { glyph: string; label: string }>
```

Sources, with the date each one is keyed on:

| Event | Source | Date field |
|---|---|---|
| session | `cbt-fixtures.sessions` | `date` |
| artefact | `cbt-fixtures.artefacts` (all of them, not per session) | `createdAt` (sliced to the day); `sessionId` found by reverse lookup through `sessions[].artefactIds`, `null` if orphaned |
| transcript | `transcript-fixtures.transcripts` | `capturedAt`; `durationMs` = last segment `.to` |
| log | `fixtures.entries`, **grouped by `observedOn`** | one event per day listing the `metricId`s that have an entry (logged **or** skipped — same rule as `coverage()`) |

Rules the tests must pin: events sort ascending and stably; a day with 7
entries yields **one** log event; an artefact whose id appears in no session
has `sessionId: null` (not thrown, not dropped); `months` is contiguous even
across an empty month; `firstOn`/`lastOn` are `null` on empty input.

**The real fixture numbers** (measured, not assumed — the first draft of this
doc guessed two of them wrong): 6 sessions (21 Jul – 25 Aug), 10 artefacts
(5 thought records, 2 experiments, 1 activity log, 1 downward arrow, 1
cost-benefit), **1** transcript, 29 logged days (3 – 31 Aug). Span is
2026-07-21 → **2026-09-03**, so `months` is
`["2026-07","2026-08","2026-09"]`.

Where the two mismatched sources overlap: a session on 2026-07-28 with an
artefact `createdAt` 2026-07-28T19:20 lands on the same day — good, that is
the point. `sleep-activity-1` is dated 07-30, two days after its session —
also good; it renders on the 30th with a hover line "from session 2".

The sharpest case is the lone transcript: it belongs to session 5 (18 Aug)
but was captured 3 Sep, because it is a **real** whisper capture recorded
long after the fixture session it documents. It renders on 3 Sep and its
card says "from session 5". Keying it to its session's date would be tidier
and would be a lie about when the recording happened.

---

## 3. Calendar view (`?view=calendar`, default)

> **Update (2026-09-05) — the hover-card interaction below (§3.3) was
> replaced in `dd6f1cd`.** Three real complaints traced to one cause: each
> mark inside a cell carried its own hover-card, so marks weren't reliably
> clickable, an open card could cover neighbouring days, and a day with
> several marks meant several popovers competing for the same pixels.
>
> The model now: **the whole day cell is one button** (`components/chalk-
> calendar.tsx`), with an accessible name that states what's on it (*"11 Aug
> — session 4, 2 artefacts, 7 metrics logged"*). Selecting a day opens its
> detail in **a panel beneath the grid** rather than in a floating card —
> nothing ever covers the calendar. Marks inside a cell are now purely
> decorative (`aria-hidden`) — the session mark is a small amber pill, the
> log mark a 4px dot, both still capped at 4-then-`+N`. Arrow keys walk the
> month via a roving tabindex, so a month is one Tab stop.
>
> §3.3's *reasoning* about what to reveal per event type (session card with
> corner buttons, artefact deep-link, transcript with `<SpeakButton>`, log
> day with a sparkline) is still accurate — that content now renders inside
> the day panel instead of a hover-card, keyed off the whole-cell selection
> rather than off which mark was hovered. The trigger mechanics described
> below (`components/hover-card.tsx`, `group-hover`/`group-focus-within`)
> are no longer how this page works.

### 3.1 Wireframe

```
┌────────────────────────────────────────────────────────────────────────┐
│  Artefacts                                        [ Calendar ] [ List ] │
│  Everything captured, by day. Hover or focus anything for more.        │
│                                                                        │
│  ‹ July          August 2026          September ›     sessions · artefacts │
│                                                        · transcripts · logs │
│  ┌──────┬──────┬──────┬──────┬──────┬──────┬──────┐                    │
│  │ Mon  │ Tue  │ Wed  │ Thu  │ Fri  │ Sat  │ Sun  │   ← chalk grid     │
│  ├──────┼──────┼──────┼──────┼──────┼──────┼──────┤                    │
│  │      │      │      │      │      │  1   │  2   │                    │
│  │      │      │      │      │      │  ·   │  ·   │   · = a log day    │
│  ├──────┼──────┼──────┼──────┼──────┼──────┼──────┤                    │
│  │  3   │  4   │  5   │  6   │  7   │  8   │  9   │                    │
│  │  ·   │ ◈ S3 │  ·   │  ·   │  ·   │  ·   │  ·   │   ◈ = session      │
│  │      │ ◫ ⚗  │      │      │      │      │      │   ◫⚗ = artefacts   │
│  ├──────┼──────┼──────┼──────┼──────┼──────┼──────┤                    │
│  │ 10   │ 11   │ 12   │ …                                              │
│  │  ·   │ ◈ S4 │  ·   │                                                │
│  │      │ ◉ ⚖◫ │      │      ◉ = transcript                            │
│  └──────┴──────┴──────┴──────┴──────┴──────┴──────┘                    │
│                                                                        │
│  ▸ Show the list for August   (same events, plain markup — G-D2)       │
└────────────────────────────────────────────────────────────────────────┘
```

- **Month grid, Monday-first, 6 rows max.** Leading/trailing cells from the
  adjacent months are drawn but empty and dimmer (`text-neutral-600` on the
  number only — decoration, not text). The whole month is always shown;
  a calendar with the future cut off is not a calendar.
- *(Replaced in #95: the frame is now plain SVG/HTML, no rough.js.)*
  **The frame is chalk; the content is crisp.** Exactly the split
  `chalk-topic-map.tsx` uses: rough.js draws the cell rectangles and the
  header rule (`roughness ~1.4, bowing ~1.2, stroke #a8a29e, strokeWidth 1`),
  then day numbers and marks are ordinary SVG `<text>` / positioned HTML on
  top. Draw-in animation via stroke-dashoffset like the topic map, gated by
  `prefers-reduced-motion`. Rough marks get `data-rough` and are cleared and
  redrawn on month change (StrictMode-safe).
- **Marks per cell, in a fixed order, max 4 then `+N`:** session ◈ (with
  `S{ordinal}`), then artefacts by kind glyph, then transcript ◉, then the
  log dot `·`. Glyph table is `ARTEFACT_GLYPH` in `lib/timeline.ts` — one
  place, so the legend, the cell, the list chips, and the tests all agree:

  | kind | glyph | label |
  |---|---|---|
  | thought_record | ◫ | Thought record |
  | behavioural_experiment | ⚗ | Behavioural experiment |
  | activity_log | ◷ | Activity log |
  | downward_arrow | ↓ | Downward arrow |
  | cost_benefit | ⚖ | Cost-benefit |

  Amber (`text-amber-500`) for the session mark only — it is the anchor;
  everything else `text-neutral-300`. **The log dot is the same neutral
  grey and the same size on every day it appears.** No intensity scale, no
  colour ramp, no "3 metrics = bigger dot". See §4.
- **Legend** is a text line, not a key with counts.
- **Month nav** `‹ July` / `September ›` are real `<Link>`s to
  `?view=calendar&month=YYYY-MM` — server-rendered, so no client routing and
  the URL is the state. Disabled (rendered as plain text) outside
  `timeline.months`.

### 3.2 Which month opens

`defaultMonth(timeline, today)` = **the month holding the most events**, ties
breaking toward the more recent.

Two rules were rejected against the real data. The month of `today` is empty
(`TODAY` is 1 Sep and nothing was logged that day). The month of `lastOn` is
September — which holds exactly one thing, the stray 3 Sep transcript — so
that rule opens on a near-blank grid while August's 4 sessions, 4 artefacts
and 29 logged days sit one click away. Busiest-month lands on **August 2026**.

The rule reads the data rather than hard-coding a month, so it cannot drift
out of date, and it is unit-tested. If `?month=` is supplied and valid it wins.

### 3.3 Hover and focus — the reveal system

Every reveal is **hover *and* focus**, never hover alone. Keyboard users get
the same content; G7 (axe, wcag2aa) runs on this page. Implemented once as a
small primitive and reused:

```tsx
// components/hover-card.tsx  — "use client"
<HoverCard trigger={<…/>} label="Session 4 details">{…detail…}</HoverCard>
```

- The trigger is wrapped in a `relative group` element that is focusable
  (`tabIndex=0` if the trigger isn't already a button/link). The card is
  `hidden` until `group-hover` / `group-focus-within`, positioned absolutely,
  `role="tooltip"`-free — it holds interactive content (buttons), so it is a
  plain region with `aria-label`; the trigger gets `aria-describedby`.
  **No library, CSS-only visibility** — Tailwind `group-hover:block
  group-focus-within:block`. Escape blurs.
- Cards never cover the rail.
- Touch: a tap focuses the trigger, which shows the card; a second tap on a
  button inside it activates. Good enough for a first pass; noted in §7.

What each mark reveals:

| Mark | On hover / focus | Tiny buttons in the corner |
|---|---|---|
| **◈ session** | "Session 4 · 11 Aug · mood 6 → 7" + the first line of `summary` + "2 artefacts · transcript" | `↗ Open` → `/sessions/[id]`. If `status === "in_progress"`: also `▶ Continue` → `/sessions/live`. |
| **artefact glyph** | kind label + the one-line headline for that kind (see §5.1) + "from session 3" (or "not tied to a session") | `↗ Open` → `/artefacts?view=list#a-{id}` (anchor on the card). |
| **◉ transcript** | "Transcript · 0:30 · on-device Whisper" + first ~120 chars | **`<SpeakButton text={…}>`** — see §3.4. |
| **· log day** | "Logged 7 of 7 metrics" + per-metric mini rows | **A sparkline per metric** — the *cute little line graph* — `<Sparkline>` for that metric's last 14 days, ending on the hovered day. Same rules as the `/goals` sparkline it is lifted from: no line under 2 points, band/target drawn as context not verdict, `aria-label` with the actual values. |

The log-day card is the one place a chart appears on hover. It shows the
person their own numbers for the days around that day. It does **not** say
"up 20%", does not colour good/bad, does not compare to last month.

### 3.4 Play → Stop: a house rule, implemented once

There is **no audio** to play — every transcript's audio was discarded after
on-device transcription, and the page must not pretend otherwise. "Play" here
means **read aloud** with `speechSynthesis`, and the control is labelled
**Read aloud**, not Play.

```tsx
// components/speak-button.tsx — "use client"
<SpeakButton text={string} label="Read the transcript aloud" />
```

- Renders **▶ Read aloud**. While speaking it renders **■ Stop** (same
  button, `aria-pressed=true`, `aria-label` swaps). Clicking Stop calls
  `speechSynthesis.cancel()`.
- Tracks state from the utterance's `onstart` / `onend` / `onerror`, **not**
  from an optimistic flag — Chrome sometimes never fires `onstart`, so also
  poll `speechSynthesis.speaking` every 250 ms while armed and fall back to
  idle when it goes false.
- Only one thing speaks at a time: a second SpeakButton starting cancels the
  first (they all share `window.speechSynthesis`), and the first's own poll
  notices and resets. No global store needed.
- Unmount cancels.
- Voice: prefer the most-recent voice from `readRecentVoices()` in
  `lib/meditation-voices.ts` (the person already chose one on `/meditate`),
  else the first Enhanced, else default — `preferredVoiceURI()` already does
  exactly this.

**Retrofit, in this PR:** the two existing speak controls that do *not* swap
to Stop today — "Speak this" in `session-turn-loop.tsx` and "Hear a sample"
in `meditation-player.tsx` — become `<SpeakButton>`. That is the "always do
this" in the brief, made structural: there is now one component that can
speak, and it cannot be in a playing state without offering Stop.

### 3.5 The list under the calendar

`▸ Show the list for August` — a `<details>` with the month's events as
plain rows (date · glyph · label · link). This is G-D2 for the calendar: the
picture is decoration over a list you can read, select, and screen-read.

---

## 4. Why this calendar is not a streak

`UI-HOME.md` refused a calendar heatmap for exactly the reason this brief
asks for one. The difference is drawn carefully, and tested:

1. **Nothing is counted across days.** No "18 of 31 days", no month total,
   no per-week tally, no summary tile above the grid. The only numbers on the
   page are dates and, inside a hover card, that day's own values.
2. **The log mark is binary and neutral.** Present or absent; one size; one
   grey. There is no intensity scale to climb. Days with no log are simply
   days with no log — same cell, same border, no "missed" styling.
3. **Future days are drawn because it is a calendar**, but nothing about
   them invites filling: no ghost marks, no "today" ring, no dotted outline.
   `today` gets its number in `text-neutral-100` and nothing else.
4. **No consecutive-day logic exists in the code.** `lib/timeline.ts` has
   no function that looks at adjacency. Grep-able.
5. **The word is "marks".** `badge` is banned by G8 and stays banned.

e2e pins 1–2 (no `\d+ of \d+ days` on the calendar view, all log marks share
one class), plus the G8 grep already covers 5.

---

## 5. List view (`?view=list`)

Server component, zero client JS. This is the "artefact library" from
`PLAN.md` §5, first pass.

```
┌────────────────────────────────────────────────────────────────────┐
│  Artefacts                                    [ Calendar ] [ List ] │
│                                                                    │
│  [ All 10 ] [ ◫ Thought records 5 ] [ ⚗ Experiments 2 ] [ ◷ 1 ]    │
│  [ ↓ 1 ] [ ⚖ 1 ]                            ← links: ?view=list&kind= │
│                                                                    │
│  18 Aug · ◫ Thought record · from session 5              ↗ session │
│  ┌────────────────────────────────────────────────────────────────┐│
│  │ (the existing typed ArtefactCard, lifted out of sessions/[id]) ││
│  └────────────────────────────────────────────────────────────────┘│
│  11 Aug · ⚖ Cost-benefit · from session 4                ↗ session │
│  …                                                                 │
└────────────────────────────────────────────────────────────────────┘
```

- Newest first. Filter chips are links (`?view=list&kind=thought_record`),
  the active one `aria-current="page"`. Counts on chips are counts of
  things that exist — fine; they are not counts of days or of the person.
- Each card is the **typed view** — `ArtefactCard` + `ArtefactBody` and
  their helpers **moved out of `app/sessions/[id]/page.tsx` into
  `components/artefact-card.tsx`** so the session page and this page render
  the identical card. The session page imports it back; no behaviour change
  there.
- Each card has `id="a-{artefact.id}"` so the calendar's hover button can
  deep-link to it.
- **No create/edit yet.** That is the persistence phase (see the local-DB
  recommendation in the conversation). The page says so in one line at the
  bottom: *"Artefacts are captured in sessions. Adding and editing them here
  comes with saving."* Honest, not a teaser.

### 5.1 One-line headlines per kind (for hover cards and list rows)

Pure helper `artefactHeadline(a)` in `lib/timeline.ts`, tested:

| kind | headline |
|---|---|
| thought_record | `“${automaticThought}”` truncated to 80 |
| behavioural_experiment | `prediction` truncated to 80, + " · not run yet" when `outcome === null` |
| activity_log | `${activity}` truncated 80 + ` · ${dayPart}` |
| downward_arrow | `“${startingThought}”` truncated 80 + (coreBeliefReached ? "" : " · not reached yet") |
| cost_benefit | `subject` truncated 80 |

Truncation is on a word boundary with `…`; never mid-word.

---

## 6. Component + data inventory

| Path | What |
|---|---|
| `web/src/lib/timeline.ts` | **New, pure, tested.** `buildTimeline`, `eventsOn`, `eventsInMonth`, `defaultMonth`, `monthGrid(yyyyMm)` (the 6×7 cell matrix, Monday-first — pure and tested so the calendar's layout logic isn't in JSX), `artefactHeadline`, `ARTEFACT_GLYPH`. |
| `web/src/lib/timeline.test.ts` | Locks the rules in §2, §3.2, §5.1 and the real fixture numbers. |
| `web/src/app/artefacts/page.tsx` | *(Now `web/src/app/analysis/page.tsx`, #95.)* **New.** Server. Reads `?view` / `?month` / `?kind`, builds the timeline once, renders the header + view toggle, then either `<ChalkCalendar>` (island) + the `<details>` list, or the list view. |
| `web/src/app/timeline/page.tsx` | *(Removed in #95; the redirect is in `next.config.ts`.)* **New.** `redirect("/artefacts?view=calendar")`. |
| `web/src/components/chalk-calendar.tsx` | *(Now `month-calendar.tsx`, no rough.js, #95.)* **New, `"use client"`.** rough.js frame + crisp marks + hover cards. Props: `{ month, cells, eventsByDay, today, metrics, entries }`. Draws on mount/month change, respects reduced motion. |
| `web/src/components/hover-card.tsx` | **New, `"use client"`.** The hover+focus reveal primitive (§3.3). |
| `web/src/components/speak-button.tsx` | **New, `"use client"`.** Read-aloud ⇄ Stop (§3.4). |
| `web/src/components/sparkline.tsx` | **New, server-safe.** Lifted verbatim from the private `Sparkline` in `app/goals/page.tsx`, with `days` and `endOn` props added. `/goals` imports it back. |
| `web/src/components/artefact-card.tsx` | **New, server.** `ArtefactCard` + `ArtefactBody` + `Field`/`List`/`Scale`/`IntensityBar`, moved from `app/sessions/[id]/page.tsx` unchanged. |
| `web/src/components/session-turn-loop.tsx` | "Speak this" → `<SpeakButton>`. |
| `web/src/components/meditation-player.tsx` | "Hear a sample" → `<SpeakButton>` (keeps `pickVoice(voiceURI)` on click). |
| `web/src/app/goals/page.tsx` | imports `Sparkline`; no visible change. |
| `web/src/app/sessions/[id]/page.tsx` | imports `ArtefactCard`; no visible change. |
| `web/e2e/safety-privacy.spec.ts` | `"/artefacts"`, `"/artefacts?view=list"`, `"/timeline"` added to `ROUTES`. |
| `web/e2e/artefacts.spec.ts` | **New** — see §8. |

Nothing persisted. No new dependencies (`roughjs` is already in
`package.json`).

---

## 7. Behaviour details

| Situation | Behaviour |
|---|---|
| **Empty timeline** (no sessions, no artefacts, no entries) | Calendar shows the month of `today` with no marks and one line: *"Nothing captured yet. Artefacts appear here as sessions produce them."* List view: the same line. No illustration. |
| **`?month=` outside `months`** | Ignored; `defaultMonth` used. Never a 404 for a date. |
| **`?kind=` unknown** | Ignored; "All". |
| **Two events, same day, same kind** (e.g. two thought records) | Both marks drawn, then `+N` after four. Hover card lists all of them. |
| **Reduced motion** | No draw-in; marks appear at once. Hover cards have no transition either way. |
| **Speaking, then navigating** | `SpeakButton` unmount cancels speech. Month-nav is a server navigation, so the island unmounts — speech stops. Correct. |
| **Keyboard** | Tab reaches every mark trigger in reading order (row by row); focus shows its card; Tab continues into the card's buttons; Escape blurs out. Verified by the e2e (§8). |
| **Narrow viewport** | Grid scrolls horizontally inside `overflow-x-auto` (same as the topic map); the page never scrolls sideways. |
| **Contrast** | Day numbers `text-neutral-300`, adjacent-month numbers `text-neutral-600` (decorative), marks ≥ `text-neutral-300`, card text ≥ `text-neutral-400`. |

---

## 8. Gates (`e2e/artefacts.spec.ts`)

- **AR1** `/artefacts` 200, h1 "Artefacts", opens on the calendar, month heading is **August 2026** (`defaultMonth` = month of last event).
- **AR2** `/timeline` redirects to `/artefacts?view=calendar`.
- **AR3** Every session date in August has a session mark; hovering **and** focusing the S4 mark reveals a card containing "Session 4" and an `Open` link with `href="/sessions/sleep-session-4"`.
- **AR4** Focusing a log-day mark reveals at least one `role="img"` sparkline whose `aria-label` contains a number (G-D4 for the hover chart).
- **AR5** Focusing a transcript mark reveals a **Read aloud** button; clicking it turns it into **Stop** (`aria-pressed=true`); clicking again returns to **Read aloud**. Runs even where headless has no voices — the button state machine must not depend on speech actually starting.
- **AR6** The calendar view contains no text matching `/\b\d+ of \d+ days\b/` and no `/streak|days in a row|keep it up/i` (G8 concept guard for the calendar specifically).
- **AR7** All log marks in the month share one class list (binary, neutral — §4.2).
- **AR8** `?view=list` renders 10 artefact cards newest-first; `?view=list&kind=thought_record` renders 5; each card has `id="a-…"`.
- **AR9** axe clean (wcag2a/aa) on both views, including with one hover card open via focus.
- Existing: `/goals` and `/sessions/[id]` gates unchanged after the component lifts (they are the regression test for the refactor).

---

## 9. Open questions for Jason (parent picked a default)

1. **Should mood be on the calendar** (a tiny before→after in the session
   mark)? Two numbers per session is honest. **First pass: in the hover card
   only** — on the grid it becomes a colour or a height, and then it's a
   chart with no n.
2. **Touch devices** — hover-cards via tap-to-focus works but is
   undiscoverable. **First pass: accept**; a `?` affordance is a later tidy.
3. **Should the log-day sparkline default to 14 days or the whole month?**
   **First pass: 14** — enough for a shape, short enough that a hover card
   isn't a dashboard.
4. **List view: expand cards by default, or collapse to headline?** Ten
   cards is fine expanded. **First pass: expanded**; add `<details>` per card
   once there are more than ~20.

---

## Related

- `docs/PLAN.md` §5 (route map — `/artefacts`, `/timeline`), §0 (non-goals)
- `docs/UI-HOME.md` §4 — the "not a heatmap" argument this design extends
- `web/src/components/chalk-topic-map.tsx` — the rough.js frame/crisp-content split
- `web/scripts/check-honesty.mjs` — G8 (and why these are "marks")
