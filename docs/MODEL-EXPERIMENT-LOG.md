# Model experiment log

Running record of what was actually routed where, and how it went. Feeds
`docs/MODEL-ROUTING.md` (the measured routing table) — this file is the raw
notes, that file is the conclusion.

Method: pick a task, route it, keep the output only if a deterministic check
(a parser, a rubric, a gate) passes. Never trust a model's self-report,
including the parent's.

---

## Cycle: voice spike + transcript analysis + session-workflow research (2026-09-02 → 03)

### Models exercised

| Model | Access path | Tasks | Outcome |
|---|---|---|---|
| `claude-fable-5-1` | `Agent(model:"fable")` | Jungian research probe ×2; online check | **429 "monthly spend limit" every call. 0 output.** The NZ$50 wallet in `MODEL-ROUTING.md` is dry until it resets. |
| `opencode/claude-fable-5-1` | opencode Zen | trivial reply | **"Insufficient balance." 0 output.** Same finding as PHASE-0. |
| `opencode-go/gpt-5.6-luna` | opencode Go | Jungian techniques probe; Jungian full brief ×2; interactive-flow research brief | probe ✓ ~90s (8 techniques, correct CW cites). Flow brief ✓ — 180 lines, real citations (Sacks/Schegloff/Jefferson 1974, Beck 2011, Rogers 1961, Sohn/Kim/Sung 1999, Bickmore & Picard 2005), `[verify]` on uncertain ones. Jungian brief: **stalled 2026-09-02** (30 min, 0 output), **succeeded 2026-09-03** (221 lines, passed all 12 rubric checks). **Most reliable model for citation-heavy research briefs this cycle.** |
| `opencode-go/glm-5.3` | opencode Go | one-word probe; Jungian full brief ×2; flow research (cancelled) | one-word probe ✓ fast. **Both long-form attempts stalled with 0 output** (2026-09-02 and 2026-09-03). Fine for a one-liner, unreliable for a document this cycle. |
| `opencode-go/qwen3.8-max` | opencode Go | interactive-flow research brief ×2 | attempt 1: killed (two agents writing one path) then auto-rejected on a `/tmp` write. attempt 2 ✓ — 192 lines, **sharper than luna in places** (concrete latency budgets, Stivers et al. 2009, Gravano & Hirschberg 2011, Fitzpatrick et al. 2017, backchannel-filler technique). Finicky: refuses writes outside the repo, needs an explicit in-repo target path. |
| `opencode/nemotron-3.5-lightning-free` | opencode Zen (free) | one-word reply | ✓ but **~2 min for one word.** Free tier works as a last-resort fallback; too slow for interactive or bulk. |
| `claude-opus` | `Agent(model:"opus")` | `docs/PLAN-SESSION-WORKFLOW.md` | ✓ — and caught two real repo inconsistencies while planning (`/api/analyse-transcript` referenced but never built; no feature-flag mechanism). Worth the cost for a plan that has to be right about the codebase. |
| `claude-sonnet` (parent, this session) | — | all app code; all code review; all verification/gates; the `sleep-session-5` topic extraction when opencode stalled; integrating and fact-checking every model's output | The unverifiable / judgement / safety tier. |

### `opencode run` is an agent, not a prompt→text call

It explores the repo, makes a todo list, and **writes files directly** (it
created `docs/VOICE-ARCHITECTURE-LEARNING.md` and both 2026-09-03 research
briefs on its own). Consequences: give it an explicit output path, expect it to
touch `git status`, review whatever it wrote, and never point two runs at the
same path.

### opencode-go was degraded on the evening of 2026-09-02

Every routed call stalled that night (luna 30 min, glm, a free-model one-liner
over 2 min). The same models worked the next morning. When routing stalls,
fall back to the parent and log it — do not keep retrying.

---

## What to route where (this cycle's conclusion)

| Work | Route to | Why |
|---|---|---|
| **Citation-heavy research briefs** | `opencode-go/gpt-5.6-luna` first, `qwen3.8-max` second | Both produced verified, well-cited briefs. luna was the more reliable starter; qwen sometimes sharper on specifics. Run both and merge when the brief matters. |
| **Strict-schema extraction** (topic extraction, transcript cleanup, candidate ranking) — "the easy calls" | any of `luna` / `glm-5.3` / `qwen3.8-max` — the cheap tier that passed `refusal` | Output is JSON checked by `parseTopicExtraction` / `parseWhisperJson`, never spoken. A stall just means retry or fall back to parent. `glm-5.3` unreliable for anything long this cycle. |
| **Transcription** | `whisper-cli` local (not an LLM) | On-device, free, already wired. No model routing decision here. |
| **The conversational analysis + spoken feedback in a session** | **ONE Anthropic model, pinned per session** (parent tier, or a fixed Sonnet/Opus) — **never** a cheap opencode model | The cheap tier fails `refusal` and cannot hold product constraints in user-facing copy. Adjacent turns from different models drift in voice, assumptions and memory policy (research doc §4; Bickmore & Picard 2005). Coherence over a whole session requires one model. |
| **Illustrations / diagrams** (the chalk topic map) | **not yet measured** | Intended to route SVG drafts to 2–3 cheap models this cycle; did not — two model calls had already stalled and the rough.js draw-animation needed hand-tuning against the browser. **Open experiment for the next cycle**: give `qwen3.8-max`, `kimi-k2.7-code`, `glm-5.3` the same "chalk-style timeline SVG component" spec and compare on: renders, respects the n≥3 rule, a11y label carries values, animation logic. |
| **Plans that must be correct about the codebase** | `claude-opus` planning agent | Caught real repo drift a cheaper model would have planned around. |
| **Review, verification, safety, integration** | parent | Unverifiable work stays here. |

Cost note: Fable is still the bottleneck (wallet dry). The working budget this
cycle was `opencode-go` (Jason's subscription) + the parent session. Free
opencode models exist but are too slow to lean on.
