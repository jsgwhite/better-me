# Cheap Models for Transcript Analysis — a practical brief

**Context:** better-me, privacy-first CBT reflection app. Transcription is already local (whisper.cpp large-v3-turbo). This covers what happens *after* the words exist. Assume a 60-min session ≈ 8–10k words.

---

## 1. The task ladder — difficulty is not uniform

Transcript "analysis" is eight different jobs with wildly different capability floors. Rank by *how much judgement is irreducible*:

| # | Task | Capability need | Why | Verifiable mechanically? |
|---|---|---|---|---|
| 1 | Punctuation / disfluency cleanup | **Very low** | Near-deterministic local edit; whisper already emits punctuation | Yes — token-overlap vs source must stay ~1.0 |
| 2 | Speaker attribution (2 speakers, turn-taking) | **Low** | Diarisation is an audio problem, not a text one; text-only attribution is pattern work | Partly — turn alternation is checkable |
| 3 | Extractive summarisation (pull the N most important verbatim lines) | **Low** | Output is a subset of input; hallucination is detectable by string match | **Yes — strongest guarantee available** |
| 4 | Structured extraction into fixed schema (CBT thought record) | **Low–medium** | Schema constrains the output space; fields map to spans | Yes — schema validity + span grounding |
| 5 | Theme extraction / clustering | **Medium** | Requires abstraction, but errors are low-stakes and user-correctable | Weakly |
| 6 | Abstractive summarisation | **Medium–high** | Free generation over 10k words = hallucination surface | No — needs faithfulness check |
| 7 | Sentiment / intensity estimation (SUDS-style 0–100) | **High** | Poorly calibrated in all models; ordinal scales drift between chunks | No |
| 8 | Cognitive-distortion labelling + **safety triage** | **Highest** | Clinical judgement; asymmetric cost of a miss | No — see §6 |

**Design consequence:** tasks 1–4 are ~70% of the pipeline's token volume and can run on the cheapest tier. Tasks 7–8 are ~5% of volume and should absorb most of the budget.

---

## 2. Cheap models and long context — what the benchmarks actually say

The headline finding, repeated across independent evaluations: **advertised context ≠ usable context.**

| Evidence | Finding | Source |
|---|---|---|
| NoLiMa (Adobe Research, ICML 2025) | Remove literal keyword overlap and 10–11 of 12–13 models tested drop below **half** their short-context accuracy by **32k tokens**; GPT-4o falls 99.3% → 69.7% | https://arxiv.org/abs/2502.05167 |
| RULER (NVIDIA) | Effective context ≈ **half or a third** of advertised; models claiming 32k are often usable to 4–16k | https://github.com/NVIDIA/RULER |
| Chroma "context rot" (2025) | All 18 frontier models tested degrade as input grows, on tasks unrelated to context content; degradation observed at ~30k tokens | https://research.trychroma.com/context-rot |
| Lost in the Middle (Liu et al., Stanford) | Mid-context recall drops ~30%+ vs. start/end | https://arxiv.org/abs/2307.03172 |
| LongBench v2 | Realistic long-doc reasoning, not synthetic needles — much harder than NIAH | https://longbench2.github.io/ |

**Good news for better-me:** a 10k-word transcript is ~13–14k tokens. That is *below* the cliff for every model on the OpenCode list. Long-context degradation is therefore **not your binding constraint for a single session** — it becomes one only if you concatenate a whole treatment history.

Family-level read (map to whichever point release your subscription exposes):

| Family | Long-context posture | Structured extraction | Fit here |
|---|---|---|---|
| **Qwen (max / flash)** | Largest advertised windows (256K native, 1M via YaRN on Plus/Max tiers); Apache-2.0 lineage, native function-call format | Strong, well-supported tool/JSON schemas | **Default workhorse.** Flash for tasks 1–5 |
| **GLM (flash)** | ~200–262K; MIT; tuned for token-efficiency in harnesses; Zhipu publishes trajectories | Very good tool-use discipline | **Best cheap extractor** for schema-filling |
| **Kimi (k2/k3)** | Built reputation on long context + stability across 200–300 sequential tool calls; #2 on Artificial Analysis Agentic Index | Strong | Overkill per-call, but your **$30 quota** makes it the verifier tier |
| **MiniMax (m2/m3)** | Very low active-param footprint (~10B active on M2 class) → cheapest per step; large window | Good, occasionally looser | **Cheap map-stage bulk work**; $30 quota |
| **Grok / GPT-5.x-class** | Frontier judgement | Best | Reserve for §5–§6 verification only |

Sources: https://longbench2.github.io/ · https://qwen.ai · https://github.com/zai-org/GLM-4.5 · https://github.com/MoonshotAI/Kimi-K2 · https://artificialanalysis.ai/

---

## 3. The engineering pattern: stage, don't dump

A single 13k-token prompt asking for "summary + themes + distortions + thought record" fails for four compounding reasons: (a) attention dilution across the middle of the transcript; (b) multi-objective prompts degrade every objective; (c) one bad token poisons all outputs — no partial recovery; (d) you cannot attribute a failure to a stage.

**Recommended pipeline:**

```
segment → map → reduce → extract → verify
```

| Stage | Method | Model tier | Notes |
|---|---|---|---|
| Segment | 1,200–1,800 tokens/chunk, **10–15% overlap**, split on speaker-turn boundaries never mid-utterance | none (code) | Overlap prevents losing a thought that straddles a cut |
| Map | Per-chunk: extractive key quotes + 2–3 candidate themes + emotion mentions, as JSON | cheapest (flash / MiniMax) | Parallelisable; cheap; each output is span-grounded |
| Reduce | Merge/dedupe chunk outputs (~1.5k tokens total) into session themes | mid (GLM/Qwen) | Reduce input is small → no long-context risk |
| Extract | Fill the CBT thought-record schema from the *reduced* set + retrieved supporting spans | mid, constrained decoding | Schema-constrained |
| Refine | One optional pass: model sees draft + original spans, may only revise or flag | strong | Bounded edit, not free regeneration |
| Verify | Grounding check: every quoted span must appear verbatim in transcript | code + strong model | Hard gate |

**Keeping output schema-valid.** Do not prompt-and-pray. There are four escalating levels, and you should sit at level 3–4:

1. Prompt-level instruction — degrades under long context
2. JSON mode — syntactically valid, schema-unaware
3. **Provider strict structured outputs** (`strict: true`, JSON Schema) — grammar-constrained sampling; invalid tokens are masked to −∞ so they *cannot* be emitted
4. **Local grammar-constrained decoding** — llama.cpp GBNF / Outlines / XGrammar; the privacy-preserving option, and the one that matches better-me's on-device default

Two warnings: provider strict modes each honour a *different subset* of JSON Schema (numeric bounds, array lengths often ignored — validate with Pydantic anyway), and **a schema-valid response is not a correct one** — CRANE (ICML 2025) showed hard constraints can cost up to ~10pp on reasoning, recoverable by alternating constrained/unconstrained windows.

Sources: https://platform.openai.com/docs/guides/structured-outputs · https://github.com/ggml-org/llama.cpp/blob/master/grammars/README.md · https://dottxt-ai.github.io/outlines/ · https://arxiv.org/abs/2502.09061

---

## 4. Cost modelling

**Token estimate for one 60-min session:**

| Quantity | Value |
|---|---|
| Speech rate | ~140 wpm conversational → 8,400 words |
| Tokens (≈1.35 tok/word English) | **~11,500 input tokens** |
| Chunks @1,500 tok + 12% overlap | ~9 chunks |
| Map-stage input (chunks + ~400 tok prompt each) | ~17k tok |
| Map output | ~9 × 350 = ~3.2k tok |
| Reduce + extract + refine I/O | ~8k in / ~2.5k out |
| **Pipeline total** | **~25k input / ~6k output** |

**Per-session cost at representative public rates:**

| Tier | Rate (in/out per 1M) | Cost/session |
|---|---|---|
| Cheap (MiniMax M2-class $0.30/$1.20) | 0.30 / 1.20 | **~$0.015** |
| Cheap (Qwen Plus-class ~$0.33) | 0.33 / ~1.30 | ~$0.016 |
| Mid (Kimi K2-class $0.95/$4.00) | 0.95 / 4.00 | **~$0.048** |
| Frontier (~$3/$15) | 3.00 / 15.00 | **~$0.165** |
| Cascade (cheap map + mid reduce + frontier verify on 15% of sessions) | — | **~$0.03** |

Rates: https://www.atlascloud.ai/ · https://openrouter.ai/models · https://llm-stats.com/

**Per-session ceiling.** Set a hard budget object per session: `max_input_tokens`, `max_output_tokens`, `max_escalations`, `max_wall_clock`. Enforce in code, not prompt. Rule of thumb: ceiling = 3× the modelled cost. Exceeding it degrades gracefully to *extractive-only* output (task 3), which is always safe, never hallucinated, and still useful to the user. Given the OpenCode quotas ($7.50 most / $30 kimi+minimax / $15 flash), a $0.03 cascade means the $7.50 frontier-ish bucket alone covers ~250 sessions/week — quota is not your constraint either. **Budget is not the reason to use cheap models here; latency, privacy, and blast-radius are.**

---

## 5. Draft cheap, verify strong

The cascade only works where verification is **cheaper than generation**. Classify every step:

| Step | Cheap-safe? | Verification mechanism |
|---|---|---|
| Punctuation cleanup | ✅ | Diff ratio vs source; reject if >8% word change |
| Chunk key-quote extraction | ✅ | Exact substring match against transcript |
| Theme candidate generation | ✅ | Human-visible, user-editable in UI |
| Thought-record field filling | ✅ | Schema validation + each field cites a span |
| Theme merge/dedupe | ⚠️ mid | Strong model spot-checks 1-in-N |
| Abstractive session summary | ⚠️ | Strong model faithfulness pass: "is every claim supported by these spans?" |
| Distortion labelling | ❌ | Judgement; low-confidence → present as *question*, not label |
| Intensity/SUDS scoring | ❌ | Ask the user; never infer silently |
| Safety triage | ❌ | See §6 |

**Key asymmetry:** extractive output is *self-verifying* (it's in the transcript or it isn't). Abstractive output is not. Push as much of the pipeline as possible into extractive form, then let one strong pass do the abstraction over a 2k-token distillate — that pass is cheap precisely because the map stage did the reading.

---

## 6. Safety triage — the one thing you must not cheap out on

Risk detection is structurally different from every other task here: **the cost of a false negative is unbounded and irreversible; the cost of a false positive is a mildly annoying screen.**

What the literature establishes:

- Ground truth is genuinely uncertain — five clinical experts rating the same chatbot conversations reached only **Fleiss' κ = 0.34** (fair agreement). Model "errors" cluster on exactly the cases clinicians disagree about.
- The FN/FP trade-off is monotonic and steep: a high-sensitivity prompt variant missed **1 of 92** high-risk cases (1.1% FNR) but produced a **40.7% false-positive rate**. Eliminating the last ~1% of misses cost ~8pp more false positives.
- Base rates are brutal: only **2.55%** of 3,608 interactions were clinician-labelled high-risk. In rare-event detection, absolute false positives will always vastly exceed true positives.
- Conclusion drawn by the authors, and the right one for better-me: this is **an architectural problem, not a classifier problem**.

Source: https://www.medrxiv.org/content/10.64898/2026.01.12.26343914v1.full-text · C-SSRS LLM evaluation: https://arxiv.org/html/2505.13480v1 · VERA-MH human validation: https://pmc.ncbi.nlm.nih.gov/articles/PMC13365878/

**Defensible layered design:**

| Layer | Mechanism | Tuning | Runs on |
|---|---|---|---|
| L0 | Deterministic lexicon/regex over risk phrases + means/plan/timeline terms | Max recall, no ML | Local, always, per-chunk |
| L1 | Small local classifier or cheap model, **high-sensitivity prompt**, binary flag only | Tuned for ~0% FNR, tolerate 40% FPR | Local / flash tier |
| L2 | Strong model adjudication on anything L0/L1 flags — never allowed to *downgrade* to "no risk", only to categorise | Judgement | Frontier tier |
| L3 | Deterministic response policy: crisis resources surfaced, session analysis suppressed or softened, no autonomous reassurance | Rule-based | Code |
| L4 | Never-suppress rule: resources shown on *any* L0/L1 hit regardless of L2, plus user-visible "always available" affordance | — | UI |

**Non-negotiables:** (1) the risk detector runs **independently** of the summariser — separate call, separate prompt, optimised only for sensitivity, so therapeutic-tone objectives can never dilute it; (2) it runs on **every chunk**, never only on a reduced summary — reduction is exactly where a single quiet sentence disappears; (3) no cheap model is ever the *last* decision-maker, and no model at any tier may clear a flag raised by a deterministic rule; (4) log every flag and outcome for later clinical review.

---

## Bottom line

| Question | Answer |
|---|---|
| Do cheap models suffice? | For ~80% of the pipeline, yes — because a staged design makes the outputs verifiable |
| Is 10k words "long context"? | No — ~13k tokens sits below the documented degradation cliff. Chunk anyway, for quality and attributability |
| Which cheap model? | GLM-flash or Qwen-flash for schema extraction; MiniMax for bulk map-stage; Kimi/frontier as verifier |
| Real cost? | ~$0.03/session cascaded — quota is not the constraint |
| Where to spend? | Faithfulness verification of the abstractive summary, and safety triage |
| Where cheap is forbidden? | Risk detection as a sole decision-maker. Layer it, bias it to over-trigger, and make the response deterministic |
