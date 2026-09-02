# Spike — Voice journal (on-device transcription + spoken reflection)

**Branch:** `spike/voice-journal`
**Status:** complete, gates green (tsc · honesty · 70 unit · 65 e2e)
**Date:** 2026-09-02

A spike, not a numbered phase. It builds the record → transcribe → save →
append → edit → hear-a-reply loop against the machine's local `whisper-cli`,
and lays down the first `app/api/*` route the repo has.

---

## Why this exists ahead of the plan

`PLAN.md` §8 Q4 defers voice: *"Adds latency, cost, and transcript-privacy
surface for no new learning."* Jason asked for it anyway, and on inspection it
*does* carry new ground the plan wants elsewhere:

- **`MediaRecorder` + `getUserMedia`** capture, MIME negotiation, chunk handling
- **The first server route** — `POST /api/transcribe` — i.e. the `app/api`
  pattern, multipart handling, an error contract, a subprocess boundary
- **The transcription seam made real.** `transcription.ts` had only
  `NullTranscriber`; there is now a `LocalWhisperTranscriber` behind the same
  interface, chosen at wiring time.
- **A privacy contract that is enforced, not asserted** — loopback-only route,
  audio deleted in a `finally`, nothing logged.

Per `PLAN.md` §7.1 ("current code and decisions outrank this plan"), this doc
records the deviation rather than the plan silently being wrong.

---

## Deliberate deviations from PLAN.md

| Plan says | Spike does | Why | Reversible? |
|---|---|---|---|
| §8 Q3 — a separate **Python FastAPI** service for this kind of work | An in-process **Next.js route handler**, TypeScript | Jason does not know Python yet; keeping it one language got the loop working today. | Yes — the `Transcriber` seam means the subprocess call can move to FastAPI with zero caller changes. |
| §8 Q4 — voice is **deferred** | Built as a spike | It teaches routes + the seam + a real privacy gate. | Branch is isolated; nothing on `main` depends on it. |
| "Counsellor" replies come from the model (post-P4) | **Scripted** reflections, keyword-selected, no model | D4: nothing generates free-form counsellor speech before the P4 safety layer. | The speak-back UI is engine-agnostic; swap `reflectionsFor()` for a guarded model call later. |

---

## What shipped

### Code

| Path | Purpose |
|---|---|
| `web/src/lib/transcription-local.ts` | `LocalWhisperTranscriber implements Transcriber`; `parseWhisperJson()` (pure, the whisper.cpp JSON → segments mapper). |
| `web/src/app/api/transcribe/route.ts` | `POST` = blob → 0600 temp file → ffmpeg 16k mono wav → `whisper-cli -oj` → parse → **delete audio** → `{segments, audioDiscarded:true}`. `OPTIONS` = availability probe. Loopback-only. |
| `web/src/lib/counsellor-reflections.ts` | Deterministic keyword → reflection table. Always grounds; surfaces the 1737 / 111 crisis line on distress cues. No LLM. |
| `web/src/lib/voice-journal.ts` | +`journalSegmentsFromTranscript()` — the one crossing point between the transcription types and the editor types. |
| `web/src/components/voice-journal.tsx` | Rewritten: two capture modes (**sample** — deterministic, the e2e path; **microphone** — real, shown only when the route probe passes), real `MediaRecorder`, mic-denied handling, scripted reflection panel with local-voice-only TTS. In-memory state only. |
| `web/src/app/sessions/voice/page.tsx` | The route. Server component; one client island. |
| `web/src/lib/nav.ts` | +`/sessions/voice` in the rail. |

### Tests (hand-written — the impl came from a model, the tests did not)

| File | Claims |
|---|---|
| `transcription-local.test.ts` | JSON offset mapping, leading-space trim, silence-row drop, throw-vs-guess on missing offsets, `[]` for no-speech; `LocalWhisperTranscriber` posts multipart, surfaces status, `isAvailable()` gating. |
| `counsellor-reflections.test.ts` | Always ends grounded, never empty, crisis line first on distress, cap on cue count, determinism, no clinical/diagnostic language. |
| `voice-journal.test.ts` | +`journalSegmentsFromTranscript` (all `original`, distinct ids, `[]` not a blank segment). |
| `e2e/voice-journal.spec.ts` | V1–V9: route renders, rail marks current, sample default, record→save editable, append is a new line, edit keeps the original text, scripted reflection + read-aloud present, **nothing in browser storage**, axe clean idle + saved. |
| `e2e/safety-privacy.spec.ts` | `/sessions/voice` added to `ROUTES` so the disclaimer / crisis-link / storage / origin gates all walk it. |

---

## Measured signals

```
tsc --noEmit                     clean
check-honesty.mjs (G8)           pass
vitest run src/                  70 passed
playwright                       65 passed   (was 52; +9 voice + 4 route-walk)
```

Real path, proven by hand (not in CI — a headless browser has no voice):

```
say → ffmpeg → whisper-cli large-v3-turbo-q5_0 → parseWhisperJson
  "Today I felt anxious but I think I should rest first."
  → [{ startMs: 0, endMs: 30000, text: "Today I felt anxious but I think I should rest first." }]

POST http://127.0.0.1:<port>/api/transcribe  (multipart wav)
  → 200 {"segments":[…verbatim…],"audioDiscarded":true}
OPTIONS same route            → 200  (binary + model present)
Host: evil.example.com        → refused
temp dirs left behind         → 0
```

---

## What broke (kept, per §7.5)

1. **Honesty lint vs. the word "fail".** `check-honesty.mjs` bans `fail`/`failed`
   as whole words in `src/**` (user-facing copy rule: "a missed day is data, not
   failure"). The pre-existing `voice-journal.tsx` already tripped it 5×; the new
   error copy added 3 more. All error strings reworded ("did not complete",
   "could not run"). The lint scans `.test.ts` too, so a test that *listed*
   banned words as string literals tripped it — trimmed that list to the
   clinical terms the lint does **not** already cover.

2. **`n = 2` a11y regression.** The phase label rendered `text-neutral-500`
   (#737373) on the demo's `bg-neutral-950` (#0a0a0a) — contrast 4.17, below AA.
   Same class passes elsewhere because those surfaces are `bg-neutral-900`
   (#171717). Bumped every small secondary text in the component to
   `text-neutral-400`. Caught by the new V9 axe gate on its first run — the
   gate earned its place.

3. **`readFile(MODEL)` in the availability probe.** The `OPTIONS` handler read
   the entire ~600MB model file just to check it exists. Swapped for
   `access(MODEL)`.

4. **`.next/` duplicated under Google Drive.** Two concurrent `next build`/`start`
   runs on different ports left `routes.d 2.ts`, `cache-life.d 3.ts` etc., which
   `tsc` then reported as duplicate-identifier errors. `rm -rf .next` clears it.
   Not a code fault — but `web/.next` living inside a Drive-synced tree will keep
   doing this. Worth moving the repo out of `~/Documents` later.

---

## Not done

- **No streaming / progress.** Whole-file batch only. Fine for short reflections;
  a 60-min session would block. `research/2026-09-01-local-transcription.md` §4
  has the VAD-split + SSE design for when it matters.
- **No audio retention option.** Audio is always discarded. The opt-in
  Keychain-AES path (brief §5) is not built.
- **Mic path is not in CI.** Only the sample path is gated. The real path has a
  hand-run check (above) and no automated regression guard.
- **Reflection selection is shallow** — first-match keyword table, English only,
  no negation handling ("not anxious" still fires the worry cue).
- **`LocalWhisperTranscriber.transcribe()` ignores `onProgress`** except a final
  100.

## Next

If voice graduates from spike to feature: streaming + SSE progress, then the
audio-lifecycle work (temp-only default is done; the opt-in retention + purge UI
is not), then move the subprocess call into the FastAPI service P-real will
stand up — the seam already allows it.

---

## Run it

```bash
cd web && npm run dev                 # http://localhost:3000/sessions/voice
```

The **Microphone → on-device Whisper** button enables itself when
`whisper-cli` and the model are found. Overrides:

```
BETTER_ME_WHISPER=/path/to/whisper-cli
BETTER_ME_WHISPER_MODEL=/path/to/ggml-large-v3-turbo-q5_0.bin
BETTER_ME_FFMPEG=/path/to/ffmpeg
```

Gates: `cd web && npm run gates`.

---

## Related

- `research/2026-09-01-local-transcription.md` — the brief this implements
- `web/src/lib/transcription.ts` — the seam (`ENGINES`, `Transcriber`)
- `docs/PLAN.md` §8 Q3, Q4 — the deviations above
- `docs/GLOSSARY.md` — MediaRecorder, route handler, seam
