# Cost-Aware Multi-Model Routing for an Autonomous Coding Agent (2026)

## 1. Landscape: what the cheap models are actually good at

All SWE-bench Verified numbers below are from the Vals AI Mini-SWE-agent harness run (same scaffold, so comparable) unless noted. Cost/test is that harness's measured end-to-end spend.

| Model | SWE-bench Verified | Cost/test | Wall-clock | Genuine strength | Genuine weakness |
|---|---|---|---|---|---|
| Claude Opus 5 | 97.0% | $1.29 | 9m37s | Judgement, ambiguous specs, long agentic loops | Price; your quota |
| DeepSeek V4 Pro | 96.4% | $0.10 | 4m00s | Best cost/capability ratio in existence right now; hard multi-file refactors | Occasional verbose tool-call drift |
| Grok 4.6 | 95.6% | $0.78 | 10m04s | Broad reasoning + web-grounded research | Slow; pricier than the Chinese tier |
| GLM 5.3 | 95.4% | $0.34 | 14m01s | Agentic tool use, long tool chains, code editing | Latency |
| Kimi K3 | 93.4% | $0.76 | 10m19s | Long-context synthesis, repo-wide reading, research digests | Costs 7x DeepSeek for less accuracy |
| GPT-5.6 Luna | 93.0% | $0.04 | 3m21s | Astonishing cheap workhorse; fast, obedient | Weaker on genuinely novel design |
| GLM 5.3 Flash | 92.0% | $0.02 | 1h04m | Cheapest capable coder | **Brutally slow** — never put on the interactive path |
| DeepSeek V4 Flash | 88.8% | $0.01 | 3m22s | Mechanical edits, bulk transforms, fast + near-free | Drops subtle requirements |
| Qwen 3.8 (27B/Max) | 86.0% | $1.08 | 10m00s | **Instruction-following king** — Qwen tops IFEval (95%) and LiveCodeBench (Qwen3.7 Max 91.6%) | Weaker on repo-scale agentic work |
| MiniMax M3 | ~80.5% (llm-stats) | — | — | **1M context** at $0.30/$1.20; cheapest long-context option | Mid-tier reasoning |

Readings that matter more than the ranking:
- **Structured output / JSON**: model choice is the *wrong* lever. Prompt-only JSON fails 5–20% in production; function-calling 1–5%; schema-constrained decoding ≈0%. Use `strict` schema / forced tool-call and even a weak model is reliable — but constrained decoding guarantees *shape, not truth*, and can turn a loud failure into a silent fabrication. ([guide](https://baeseokjae.github.io/posts/llm-structured-output-guide-2026/), [analysis](https://presenc.ai/research/structured-output-reliability-benchmarks-2026))
- **Fiddly instructions**: Qwen 3.x is measurably the best cheap family (IFEval leader). Route "obey this exact format/constraint list" work there. ([IFEval board](https://benchlm.ai/benchmarks/ifeval))
- **Long context**: MiniMax M3 (1M) and Kimi K3 (262K+) are the cheap long-context tier; DeepSeek V4 Flash also advertises 1M.
- **Algorithmic code gen**: Qwen3.x Max / GLM lead LiveCodeBench. ([LCB](https://benchlm.ai/benchmarks/livecodebench))

Sources: [vals.ai SWE-bench](https://www.vals.ai/benchmarks/swebench) · [swebench.com](https://www.swebench.com/) · [llm-stats](https://llm-stats.com/benchmarks/swe-bench-verified) · [openlm.ai](https://openlm.ai/swe-bench/) · [Simon Willison, Feb 2026](https://simonwillison.net/2026/Feb/19/swe-bench/)

## 2. Routing patterns and prior art

| Pattern | Mechanism | Buys you | Costs you |
|---|---|---|---|
| **Static tiering** | Hand-map task class → model | Zero overhead, fully predictable, debuggable | Manual tuning; stale as models ship |
| **Cascade / FrugalGPT** | Try cheap → verify → escalate on fail | Big savings when verifier is cheap and pass rate high | Latency + double spend on the misses |
| **LLM-as-router** | Small model classifies the request | Handles open-ended input | Adds a call; router can be wrong confidently |
| **Embedding router** | Classifier over prompt embedding | ~ms overhead, no extra LLM call | Needs labelled traffic; blind to difficulty |
| **Draft-cheap / verify-strong** | Weak model drafts, strong model reviews *diff only* | Strong model reads 10% of the tokens | Strong model can rubber-stamp |

**Named prior art.** [RouteLLM](https://github.com/lm-sys/RouteLLM) (UC Berkeley/Anyscale, [paper](https://arxiv.org/abs/2406.18665)) trains a strong/weak router from preference data: **up to 85% cost cut at 95% of GPT-4 quality**, 2–3.66x savings on benchmarks, generalises to unseen model pairs without retraining — the open-source thing you can actually self-host. [OpenRouter Auto Router](https://openrouter.zendesk.com/hc/en-us/articles/47463293706395) (`openrouter/auto`, powered by NotDiamond) picks a model per prompt with **no surcharge**, and supports `allowed_models` wildcards; its `models: [...]` fallback array is the simpler, more controllable primitive. [NotDiamond](https://www.notdiamond.ai/) is the agent-workload-oriented router (reported ~+10% quality, −10% cost/latency at Samwell). [Martian](https://route.withmartian.com/) is the managed optimiser: 20–97% claimed reduction, sub-5ms overhead, automatic failover — you trade model control for automation. **For a single-developer agent, static tiering + cascade beats all of them**; learned routers pay off at traffic volumes you don't have.

## 3. Deciding the tier

| Needs judgement? | Long context? | Output verifiable? | Failure cheap to detect? | Tier |
|---|---|---|---|---|
| No | No | Yes (tests/lint/schema) | Yes | **T3 cheapest** |
| No | Yes | Yes | Yes | **T3-long** (M3 / DS-V4-Flash) |
| No | No | Yes | No (silent corruption) | **T2** + assertion harness |
| Yes | No | Partially (compiles, tests) | Yes | **T2**, escalate on 2nd fail |
| Yes | Yes | No | No | **T1 frontier** |
| Yes (irreversible: migrations, security, arch) | any | No | No | **T1, no cascade** |

**The load-bearing insight: verifiability substitutes for capability.** If a verifier (unit tests, `tsc`, `ruff`, JSON-schema validate, `git apply --check`) is cheap and *sound*, a weak model's failures are caught, so expected cost = `p·cheap + (1−p)·(cheap + strong)`. At DeepSeek V4 Flash ($0.01) vs Opus ($1.29) you can afford a 50% failure rate and still be ~50x cheaper. Conversely, **for unverifiable work — "is this design right?", "is this security review complete?" — a weak model's error costs you a wrong decision you never notice.** Never cascade there.

## 4. Rate limits and backoff

- **Full jitter** is the correct formula: `sleep = random(0, min(cap, base · 2^attempt))`. Plain exponential backoff without randomisation re-synchronises every retrying client into a thundering herd; AWS's simulations show full jitter minimises both server load and total completion time. Cap individual waits (~20s) and cap total attempts. ([AWS Builders' Library summary](https://lumigo.io/blog/amazon-builders-library-in-focus-1-timeouts-retries-and-backoff-with-jitter), [patterns](https://hidekazu-konishi.com/entry/llm_inference_resilience_patterns_on_aws.html))
- **`Retry-After` always wins** over your computed backoff. The server knows its own limit window; your exponential guess doesn't. Honour it exactly, then add small jitter.
- **Retry only what's retryable**: 429/500/502/503/504 and timeouts. A 400/401/403/422 will fail identically forever — retrying is pure waste and, on a quota-metered plan, can still burn budget.
- **Never poll every second.** Sub-second polling against a 429 both re-triggers the limiter and, on adaptive providers, extends your penalty window. It also makes your own logs useless.
- **Client-side token bucket**: rate-limit *before* you send. Maintain a bucket per provider sized just under the published RPM/TPM, refill continuously, block on acquire. Add a *retry-quota* bucket (AWS SDK standard mode) so a failing dependency can't consume all attempts — retries draw tokens, successes refund them; when it empties, stop retrying entirely and fail over.
- **Retry at one layer only.** Nested retries multiply (3 layers × 3 attempts = 27 calls).
- **Multi-provider long jobs**: partition work by provider, run each partition under its own bucket, and treat exhaustion as a *routing* signal (mark provider cold for N minutes, re-route to the next tier) rather than a *retry* signal. Circuit-break a provider after k consecutive 429/5xx. Checkpoint task state to disk so a provider outage never loses work.

## 5. Measuring whether routing worked

Log one JSONL row per call: `ts, task_id, attempt, task_class, model, provider, tier, prompt_tokens, completion_tokens, cached_tokens, usd_cost, latency_ms, http_status, retries, verifier_name, verifier_pass, escalated_from`.

The only metric that matters is **cost per *successful* task**, not cost per token — a model at 1/50th the price that fails 4 times and then escalates is more expensive than the frontier model. Derived views worth having:

| Metric | Formula | What it tells you |
|---|---|---|
| Cost/success | Σ cost (all attempts incl. escalations) ÷ successes | The real number |
| First-pass rate by (task_class, model) | passes ÷ attempts | Where to re-tier |
| Escalation rate | escalated ÷ routed | Router miscalibration |
| Wasted spend | Σ cost of failed attempts that escalated | Cascade's tax |
| p50/p95 latency by model | — | Catches GLM Flash-style traps |

Dashboard: `duckdb -c "SELECT ... FROM 'calls-*.jsonl'"` in a cron job writing a single HTML table. Do not build more than that.

## 6. Anti-patterns

| Anti-pattern | Why it's bad | Fix |
|---|---|---|
| Frontier model writing boilerplate/mechanical file edits | 100x price for a task with a 90%+ cheap-model pass rate | T3 + `git apply --check` |
| Retry loop against a **hard quota** | Backoff assumes transient failure; a quota is not transient. Burns time, may burn budget | Detect quota-class 429 → fail over to another provider immediately, no retry |
| Cheap model doing unverifiable judgement | Silent wrong decisions compound downstream | T1 only |
| Cascading on *irreversible* actions | The verifier runs after the damage | Route by blast radius, not difficulty |
| Routing on prompt length | Length ≠ difficulty | Route on task class + verifiability |
| Ignoring latency in "cheapest" | GLM 5.3 Flash: $0.02/task but **64 minutes** | Include p95 latency in tier eligibility |
| No prompt caching | Agent loops resend the same system prompt hundreds of times | Enable caching; it dominates agent spend |

## 7. Recommended routing table for your setup

Anthropic overflow is 51% consumed with a month to go while your subscription quota is 3% used — so the correct policy is **spend the subscription quota freely, treat paid overflow as nearly exhausted, and push everything else to OpenCode Go.** LM Studio is out: 21K context can't meet Hermes' 64K floor, and lowering the floor would break agent loops mid-task. Don't fight it.

| Task class | Model | Verifier | Escalate to |
|---|---|---|---|
| Architecture, ambiguous specs, security review, "should we" | **Claude (subscription quota)** | human | — |
| Multi-file refactor, hard bugfix | **deepseek-v4-pro** | test suite | Claude subscription |
| Routine feature + tests | **glm-5.3** | test suite | deepseek-v4-pro |
| Fast interactive edits, tool-call loops | **gpt-5.6-luna** | lint + tests | glm-5.3 |
| Mechanical edits, renames, boilerplate, codemods | **deepseek-v4-flash** | `git apply --check`, tsc/ruff | gpt-5.6-luna |
| Strict-format / fiddly-constraint output, JSON extraction | **qwen3.8-flash** + schema-constrained decoding | schema validate | qwen3.8-max |
| Whole-repo reading, 200K+ doc synthesis | **minimax-m3** (1M ctx) | spot-check citations | kimi-k3 |
| Research digests, web-grounded summaries | **grok-4.6** | citation check | Claude subscription |
| Commit messages, changelogs, PR descriptions | **deepseek-v4-flash** | none needed | — |
| Code review of a cheap model's diff | **deepseek-v4-pro** (diff only) | — | Claude subscription |

**Operating rules.** Hard-block all paid Anthropic overflow until Oct 1; allow subscription-quota Claude only for T1 rows. Cascade rule: two consecutive verifier failures escalate one tier; never more than one escalation per task. Per-provider token bucket at 80% of published limits, full-jitter backoff honouring `Retry-After`, circuit-break after 3 consecutive 429s. Log every call as above and review cost-per-success weekly — re-tier any row where first-pass rate is under ~60%.
