# Plan — Session workflow redesign (interactive turn loop)

**Status:** proposed
**Date:** 2026-09-03
**Drafted by:** `claude-opus` (planning agent) from
`research/2026-09-03-interactive-reflection-session-flow.md`; parent-reviewed.
**Implements:** `research/2026-09-03-interactive-reflection-session-flow.md`

---

## 1. Goal + what changes

The voice work drifted into a standalone toy: `/sessions/voice` records one
monologue, transcribes it, and reads back a scripted line. This plan folds that
capability **into a session** and replaces the monologue with a turn loop —
speak, transcribe, extract, one reflective move, speak again. Session opening
gains a bridge from prior material plus 1–3 optional openers. Analysis splits
into two levels: a small per-session summary on `/sessions/[id]`, and a durable
longitudinal profile on `/sessions/analysis` that is fed back into the next
session's opening. Removed: the standalone voice route, the single-recording
`VoiceJournal` phase machine, and the `SessionRecorder` stub on `/sessions/new`.

Still a scaffold: in-memory + fixtures, no DB (that stays P0-real). The data
shapes are designed now so persistence is a swap, not a rewrite.

---

## 2. Target screen flow

```
/sessions              list  ──►  "Start a session"
   │
   ▼
/sessions/new          create → mint LiveSession(id) → redirect
   │
   ▼
/sessions/[id]/live    ┌ 1. BRIDGE      "Last time you talked about X" + source session + n
                       │                (dismissible in one action; absent for session 1)
                       ├ 2. OPENERS     1–3 optional questions, or "just start"
                       ├ 3. TURN LOOP   listening → endpointing → transcribing →
                       │                extracting → responding → listening
                       │                (person's turn primary; ONE tool move per turn)
                       └ 4. CLOSE       recap + unresolved threads + save/discard
   │
   ▼
/sessions/[id]         session detail + per-session analysis (SessionSummary)
   │
   ▼
/sessions/analysis     longitudinal: which session an issue arose in, how it recurred
```

| Step | Route | Component |
|---|---|---|
| list / create | `/sessions`, `/sessions/new` | existing pages, `SessionRecorder` removed |
| bridge + openers | `/sessions/[id]/live` (new) | `session-opening.tsx` (new, server-rendered) |
| turn loop | same route | `session-turn-loop.tsx` (new, the one client island) |
| close | same route | part of `session-turn-loop.tsx` |
| per-session analysis | `/sessions/[id]` | `session-summary-card.tsx` (new) |
| longitudinal | `/sessions/analysis` | `chalk-topic-map.tsx` (existing, gains source-session links) |

---

## 3. Data shapes

New pure module `web/src/lib/live-session.ts` — types from the research doc §6,
plus a pure reducer `advance(state, event): LiveSession` so the state machine is
unit-testable without a browser.

| Type | Lives | Notes |
|---|---|---|
| `LiveSession` | **in-memory only** (`session-store.ts`, module-scoped `Map`) | `{ id, startedAt, turns, runningKeyPoints, currentPhase, lastEndpointAt?, safetyState, conversationModel }`. `conversationModel` is pinned at creation (§4). Cleared on reload; session marked incomplete, never silently resumed. |
| `Turn` | in-memory, inside `LiveSession` | `{ id, speaker: "person"\|"tool", transcript?, startMs?, endMs?, responseKind?, evidenceIds? }` |
| `SessionSummary` | **stored** (fixtures now, DB at P0-real) | `{ sessionId, createdAt, version, topics: {label, quote, offsets, confidence}[], openThreads, confirmedByUser, userEdits }` |
| `LongitudinalProfile` | **stored, durable, recomputed** | `{ version, updatedAt, themes: {key, label, firstSessionId, sessionIds, mentionCount, evidenceQuotes}[], analysedSessionIds, dismissedThemeKeys }` |

Relation to what exists:

- `SessionSummary.topics` is `ExtractedTopic[]` from `topic-extraction.ts` plus
  user confirmation state. `parseTopicExtraction` stays the gate — a summary is
  never built from unparsed model output.
- `LongitudinalProfile.themes` is `AggregatedTopic` (`topic-analysis.ts`) with
  session **ids** rather than ordinals, so a theme card can link to its source.
  `aggregateTopics` is wrapped, not replaced; `canDrawRecurrenceLine` (n≥3) and
  `analysisCaption` keep governing what may be drawn as a trend.
- Roll-up is **recomputed from canonical `SessionSummary`s**, never mutated in
  place — deletion and model-version changes stay tractable.
- Raw audio: deleted after transcription, as today. Never in `LiveSession`.

---

## 4. Model routing

One coherent conversation model per session, pinned on `LiveSession.conversationModel`
and displayed in the honesty panel. Never swapped mid-session; if it is
unavailable the loop falls back to `counsellor-reflections.ts` and **says so**.

| Step | Model | Spoken? | Verifier |
|---|---|---|---|
| Transcription | `whisper-cli` local | — | `parseWhisperJson` |
| Transcript cleanup / punctuation | cheap (`glm-5.3` / `qwen3.8-max`) | no | strict schema |
| Per-turn topic extraction | cheap, same tier | no | `parseTopicExtraction` (throws loudly) |
| Theme-label normalisation / merge candidates for roll-up | cheap | no | user confirms every merge |
| **Response move selection + wording** | **the session model** | **yes** | `response-policy.ts` caps it at one move |
| **Session summary + bridge wording** | **the session model** | yes | user-editable before it is stored |
| Safety short-circuit | **no model** — deterministic code | yes | `safety-gate.test.ts` |
| Longitudinal roll-up arithmetic | **no model** — pure TS | — | `topic-analysis.test.ts` |

Per `docs/MODEL-ROUTING.md`: never route user-read copy to a model that failed
`refusal`. The cheap tier here only ever produces strict-schema, non-spoken JSON.

---

## 5. Phases

Each phase ships behind `BETTER_ME_LIVE_SESSION` (new flag module,
`web/src/lib/flags.ts`) and ends with `npm run gates` green plus its own check.

| # | Scope | Files | Exit gate |
|---|---|---|---|
| **1** | **Prove the loop.** Push-to-talk → batch transcribe → scripted reflection → repeat. Deterministic sample mode + real mic. No model, no extraction. | new: `lib/live-session.ts`, `lib/session-store.ts`, `lib/flags.ts`, `components/session-turn-loop.tsx`, `app/sessions/[id]/live/page.tsx`; reuse `api/transcribe`, `counsellor-reflections.ts` | new `e2e/live-session.spec.ts` **L1–L4**: three complete person-turns in sample mode; each tool turn is exactly one move; nothing in browser storage; axe clean. Unit: `live-session.test.ts` covers `advance()` incl. reload → `incomplete`. |
| **2** | **Opening sequence.** Bridge from prior material (source session + n stated) + 1–3 openers from a fixed bank + free-start. Close step with recap and discard. | new: `lib/session-openers.ts`, `components/session-opening.tsx`; edit `app/sessions/new/page.tsx` | **L5–L7**: bridge names its source session and its n, is dismissible in one action, and is **absent** for a first session (no fabricated continuity); a free-start reaches turn 1 with no opener. |
| **3** | **Real extraction + one response move + safety.** `POST /api/analyse-transcript` (does not exist yet), per-turn extraction with quoted evidence, `response-policy.ts` move selection, deterministic crisis short-circuit ahead of extraction. | new: `app/api/analyse-transcript/route.ts`, `lib/response-policy.ts`, `lib/safety-gate.ts`; edit `lib/topic-extraction.ts` (per-turn segments) | Unit: `response-policy.test.ts` — one move per turn, never advice, never asserts an emotion; `safety-gate.test.ts` — a crisis cue short-circuits **before** extraction runs and surfaces 1737/111. e2e **L8**: an extraction miss yields acknowledgement, never invention. |
| **4** | **Per-session analysis.** Build `SessionSummary` at close; render it on `/sessions/[id]` with quotes and offsets; user can edit/confirm/dismiss a topic. | new: `lib/session-summary.ts`, `components/session-summary-card.tsx`; edit `app/sessions/[id]/page.tsx` | Unit: `session-summary.test.ts` — summary quotes are substrings of the transcript; unconfirmed ≠ confirmed. e2e: `analysis.spec.ts` **A7/A8** rewritten against the summary card. |
| **5** | **Longitudinal + feedback.** `LongitudinalProfile` recomputed from summaries; Analysis tab shows first-session and recurrence per theme; Phase 2's bridge reads from the profile instead of the fixture. | new: `lib/longitudinal.ts`; edit `lib/topic-analysis.ts`, `components/chalk-topic-map.tsx`, `app/sessions/analysis/page.tsx` | Unit: `longitudinal.test.ts` — recompute is idempotent; a dismissed theme stays out; every theme carries `firstSessionId`. e2e **A10**: each theme links to its source session and states n; no trend language below n = 3. |
| **6** | **Retire the old shape.** Redirect `/sessions/voice`, delete `VoiceJournal` + `SessionRecorder`, migrate gates, flag default on. | delete `components/voice-journal.tsx`, `components/session-recorder.tsx`, `app/sessions/voice/page.tsx`; edit `lib/nav.ts`, `e2e/safety-privacy.spec.ts` | `voice-journal.spec.ts` removed, its claims present in `live-session.spec.ts`; `ROUTES` walks `/sessions/[id]/live` instead of `/sessions/voice`; total e2e count does not drop. |

---

## 6. What this deprecates

| Deprecated | Replaced by | When |
|---|---|---|
| `/sessions/voice` route | `/sessions/[id]/live` | Phase 6. Phases 1–5 leave it working untouched; Phase 6 makes it a redirect to `/sessions/new` for one release, then deletes it. |
| `VoiceJournal`'s `Phase` union (`idle → recording → stopped → transcribing → transcribed → saved`) | `LiveSession.currentPhase` + `advance()` reducer | Phase 1 introduces the new machine alongside; Phase 6 deletes the old. |
| `SessionRecorder` on `/sessions/new` (its "Transcription lands in phase 4" stub) | "Start a session" → mints a `LiveSession` | Phase 1 |
| `lib/nav.ts` "Voice journal" rail item | nothing — the loop is reached through Sessions | Phase 6 |

**Gate migration** (nothing is deleted without moving its claim):
`V4` (record→transcribe→editable) → `L2`; `V5`/`V6` (append is a new line, edit
keeps the original) → `L3` per-turn; `V7` (reflection + read-aloud) → `L4`;
`V8` (nothing in browser storage) and `V9` (axe idle + after save) move
**verbatim** to `live-session.spec.ts`. `V1`/`V2`/`V3` are dropped with the
route they gated. `counsellor-reflections.test.ts` and
`transcription-local.test.ts` are unaffected — the seams they cover are reused.

---

## 7. Open questions for Jason

- **Turn budget before auto-summary.** Fixed at 3 (the research doc's minimum),
  or open-ended with a manual "wrap up"? A cap makes Phase 1 gateable; an
  open loop is truer to the design.
- **Openers: fixed bank or model-generated?** Recommendation: a fixed bank of
  ~6 for Phases 1–4, model-generated only from Phase 5 once the profile exists.
  Cheaper, testable, and it cannot fabricate continuity.
- **Voice output — TTS now or text-only first?** The current local-voice-only
  TTS works. Keeping it means barge-in and playback-stop become Phase 2 work;
  text-only defers that entirely.
- **Confirmation friction.** Does every extracted topic need an explicit
  confirm before it can enter the longitudinal profile, or does unconfirmed
  count as "seen" with confirmation only gating trend language?
- **Does `/sessions/new` keep the thought-record door?** It is the only
  non-voice way in and it is already gated (`thought-record.spec.ts`), but it
  sits awkwardly beside "start talking".

---

## Related

- `research/2026-09-03-interactive-reflection-session-flow.md` — the design this implements
- `docs/SPIKE-VOICE.md`, `docs/SPIKE-TRANSCRIPT-ANALYSIS.md` — what exists today
- `docs/MODEL-ROUTING.md` — the measured basis for §4
- `docs/MODEL-EXPERIMENT-LOG.md` — the model-routing experiments behind this cycle's research
- `docs/PLAN.md` §2 (modality mechanisms), §7 (agent conventions)
