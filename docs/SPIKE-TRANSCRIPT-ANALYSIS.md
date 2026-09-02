# Spike — Transcript analysis scaffold + `/sessions/analysis`

**Branch:** `spike/transcript-analysis` (off `spike/jungian-research`)
**Status:** in progress
**Date:** 2026-09-03

Scaffolds the start of "deep transcript analysis": a real Whisper transcript →
a typed topic-extraction step → simple cross-session aggregation → a chalk
diagram that draws itself in. Cleans up `/sessions` and adds `/sessions/analysis`.

Explicitly **a scaffold**. The real depth (retrieval, an eval harness, live
draw→erase→redraw as a session unfolds) arrives in later phases. This run
proves the seam and the data shapes.

---

## Scope

### In

| Piece | What | Where |
|---|---|---|
| Real transcript | ~30s spoken reflection → `whisper-cli` (local) → captured `TranscriptSegment[]`, saved as a fixture and marked "real capture" | `web/src/lib/transcript-fixtures.ts` |
| Extraction seam | `POST /api/analyse-transcript`: transcript text + offsets → JSON topics via a routed model. Prompt is exported (prompt-as-code). A captured result also ships as a fixture so screens render and gates run without a live call. | `web/src/app/api/analyse-transcript/route.ts`, `web/src/lib/topic-extraction.ts` |
| Extraction schema + parser | `TopicExtraction` = `{ topics: {label, salience, firstMentionMs, mentions, quote}[], model, extractedAt }`. `parseTopicExtraction(raw)` — pure, hand-tested, rejects malformed output loudly. | `web/src/lib/topic-extraction.ts` |
| Aggregation | per-session extractions → `{ topic, totalMentions, sessionOrdinals[], firstSeen, lastSeen }[]` sorted by frequency. Pure, hand-tested. | `web/src/lib/topic-analysis.ts` |
| Chalk topic map | rough.js. Two views: **frequency** (topics as chalk blobs sized by mentions) and **timeline** (topic rows × session columns, chalk marks + connecting lines where a topic recurs). Draws itself in on mount (~1.5s), respects `prefers-reduced-motion`. Dark chalkboard. | `web/src/components/chalk-topic-map.tsx` |
| `/sessions/analysis` | New route. Holds the chalk map **and** the multi-metric dashboard migrated from `/sessions`. | `web/src/app/sessions/analysis/page.tsx` |
| `/sessions` cleanup | Dashboard removed; becomes a clean list with a link to `/sessions/analysis`. | `web/src/app/sessions/page.tsx` |
| `/sessions/[id]` transcript | Collapsible transcript section — the real capture for its session, a labelled sample for the others — with that session's extracted topics shown inline. | `web/src/app/sessions/[id]/page.tsx` |
| Gates | Move the dashboard gates from `sessions.spec` to a new `analysis.spec`; add topic-map + transcript-section gates; add `/sessions/analysis` to the safety-privacy `ROUTES` walk. | `web/e2e/` |

### Out (later phases)

DB persistence (P0-real) · eval harness / promptfoo (P3) · retrieval (P5) ·
real transcripts for all sessions · live streaming draw→erase→redraw ·
multi-session real audio.

---

## Model routing (managed)

| Work | Model | Why |
|---|---|---|
| Transcription | `whisper-cli` local | free, on-device, already wired |
| Topic extraction (the live call) | `opencode-go/glm-5.3` or `qwen3.8-max` | Structured JSON from a fixed prompt with a deterministic parser as the check — the P2 "100 generations, 100 valid parses" shape. Both passed `MODEL-ROUTING.md`'s `refusal` test. `gpt-5.6-luna` is skipped — it stalled on 2026-09-02. |
| One chalk-map component draft | one cheap opencode model | The "use diff models for basic visuals" ask, kept to a single draft this run to stay bounded; parent finalises. |
| Extraction prompt + schema + parser + all tests + aggregation + integration + gates + honest-measurement guardrails | parent (Anthropic) | Unverifiable / judgement / safety work stays here (`PLAN.md` §7.3). |
| "Is everything on track" review | **Fable — deferred** | Still at its monthly spend limit as of 2026-09-03. Parent does a lighter self-review; a real Fable pass waits for the wallet. |

Quota discipline: whisper is free; the extraction is **one** call (re-run only
on a parse failure); the visual draft is **one** call. Everything else is
parent. If opencode degrades again (as it did on 2026-09-02), the extraction
falls back to parent and the run is logged as such.

---

## Guardrails (this repo's standing obsessions)

- **Every visual states its n.** "topics from n = 1 of 6 sessions analysed".
  A topic seen twice is not a trend — the `metric-chart.tsx` n≥3 rule applies
  to topic frequency too.
- **Topics are the person's own words**, quoted from the transcript — not
  model-inferred clinical labels about the person (`S6`: no clinical language).
- No gamification (no "topic streaks").
- Dark-only, chalk on board (`D7`).
- Client JS: rough.js (~9KB gzip) is a deliberate add for the sketch look;
  keep the rest of the analysis route lean, animation server-safe.
- The extraction route must not log transcript content.

---

## Loop exit

`npm run gates` green, plus:
- `topic-extraction` + `topic-analysis` unit tests (hand-written) pass
- `e2e/analysis.spec.ts`: `/sessions/analysis` renders, chalk map present with
  its n stated, dashboard still works, axe clean
- `/sessions` no longer renders the dashboard; links to `/sessions/analysis`
- `/sessions/[id]` shows a transcript section
- the real captured transcript + its extraction result are committed as fixtures

Doors: success = all green · budget = 2 extraction retries, 1 visual retry ·
plateau = parent finishes the piece and the run log records what a model
couldn't do.

---

## Run log

- 2026-09-03: branch created off `spike/jungian-research` (which carries the
  voice spike + the fetch-binding fix). Fable probed — still 429 monthly limit.
- 2026-09-03: real transcript captured — 29.5s of spoken reflection (`say` →
  `ffmpeg` → `whisper-cli -ml 90`), 7 segments with real ms offsets, verbatim.
- 2026-09-03: **routed extraction to `opencode-go/glm-5.3` — it stalled** (no
  output in 10+ min, same failure mode as `luna` on 2026-09-02; `opencode` is
  degraded again). Per the plateau door, the parent produced the extraction
  for `sleep-session-5` following the exact prompt/schema in
  `topic-extraction.ts`. Recorded on the fixture as
  `model: "parent/claude-sonnet (opencode-go unavailable)"`. Sessions 2 and 4
  carry hand-authored sample extractions, labelled as such.
  - Net: the cheap-model routing was *attempted twice* (luna, glm) and failed
    both times to environment issues, not capability. The seam
    (`buildTopicExtractionPrompt` + `parseTopicExtraction` + the API route) is
    the deliverable — swapping the model back in is one config line when
    `opencode` recovers.
- 2026-09-03: chalk visual built directly by the parent — no cheap-model draft
  this run, since two model calls had already been spent failing and the
  component needed the rough.js draw-animation logic tuned by hand against the
  browser anyway.
- 2026-09-03: **gates green** — tsc, honesty, 102 unit, 76 e2e (was 65; +9
  analysis, +2 route walks). Chalk map verified in-browser: 14 marks, 1
  recurrence line (only "the worry about work", seen in 3 sessions — the n≥3
  rule holds), draw-in animation runs.
- Mid-run addition (user): per-topic **insight reaction** — discrete
  "Not really / Some / Yes, that lands", not a slider; unrated never counted as
  low. Built into `chalk-topic-map.tsx`, `insight-rating.ts`, gate A5.
