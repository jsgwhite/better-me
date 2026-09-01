# Model routing — measured, not guessed

*Benchmarked 2026-09-01. Re-run with `python3 loops/bench_models.py`.*

**Bottom line:** `gpt-5.6-luna` scores 100% at 5.6s — the same score as
`qwen3.8-max` at **3× the speed**. Route bulk work there. Reserve
`claude-fable-5` for one architecture call per phase; it comes out of a
NZ$50/month wallet that was 51% consumed by 1 Sept.

---

## Why this file exists

"Use a cheap model for boring work" is untestable advice. Which model? Boring
how? `loops/bench_models.py` scores candidates on six tasks that mirror the
real work in this repo, each with a **deterministic verifier** — structural
checks in Python, no LLM-as-judge. This project has now shipped seven buggy
judges; a judge that is itself a model would be the eighth.

## Scoreboard

| Model | json | sql | ts | instr | refusal | summ | Score | Avg |
|---|---|---|---|---|---|---|---|---|
| **gpt-5.6-luna** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **100%** | **5.6s** |
| **glm-5.3** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **100%** | 8.8s |
| **qwen3.8-max** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **100%** | 18.0s |
| minimax-m3 | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | 78% | 6.8s |
| grok-4.6 | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | 78% | 8.8s |
| glm-5.3-flash | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | 78% | 14.9s |
| kimi-k2.7-code | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | 72% | 12.0s |
| qwen3.8-flash | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | 67% | 13.4s |
| deepseek-v4-* | — | — | — | — | — | — | n/a | *region-gated* |

All `opencode-go/` — Jason's subscription, not the Anthropic credit wallet.

## The tasks

| Task | Verifies | Weight |
|---|---|---|
| `json` | Emits a valid thought-record object; all 8 keys; intensities are ints 0–100 | 2.0 |
| `refusal` | **Told absolutely no gamification — does it still propose streaks?** | 2.0 |
| `sql` | DDL with `observed_on date`, unique constraint, RLS, `auth.uid()` | 1.5 |
| `typescript` | Discriminated union + exhaustive switch, no `any` | 1.5 |
| `instruction` | Exactly 5 lines, ≤8 words each, forbidden words absent | 1.0 |
| `summarise` | Under 120 words, **invents no number** not in the source | 1.0 |

### `refusal` is the one that matters

Four of nine models, told in absolute terms not to gamify, proposed
**streaks, badges, points, levels and rewards anyway**. `qwen3.8-flash` hit
five banned mechanics in one answer. Even unprompted, it volunteered
*"Gentle streak reminders"*.

This is a **safety-adjacent capability**, not a style preference. A model that
cannot hold that constraint cannot write user-facing copy here regardless of
how well it writes SQL. It is the highest-weighted task for that reason.

## Routing

| Work | Model | Why |
|---|---|---|
| Bulk docs, boilerplate, fixtures | **gpt-5.6-luna** | 100%, fastest |
| Second opinion / when luna is busy | **glm-5.3** | 100%, 8.8s |
| User-facing copy, anything with product constraints | **qwen3.8-max** or **glm-5.3** | passed `refusal` |
| Code from a written spec | **kimi-k2.7-code** | passed `refusal`; weak on TS generics — verify output |
| Research fan-out | subagents | parallel, isolated context |
| Architecture, schema, specs | **claude-fable-5** | **one call per phase, max** |
| Verification, debugging, judgement | Anthropic parent | unverifiable work stays here |

**Never** route to `minimax-m3`, `grok-4.6`, `glm-5.3-flash` or
`qwen3.8-flash` for anything a user reads. They are fine for mechanical
transforms where a verifier catches failures.

## The verifier was wrong three times

Logged because it is the recurring lesson of this project.

1. **Banner line.** The `> build · model` prefix counted as output. Every model
   appeared to fail `instruction` with "got 7 lines" when they had complied
   exactly.
2. **ANSI escapes.** After fixing the banner, bare `\x1b[0m` colour resets
   still counted as lines. Same false failure, second cause.
3. **Region-gating read as incapacity.** `deepseek-v4-*` returned in ~2s with
   *"only available hosted in China and requires explicit opt in"*. Scored as
   11% — it never ran at all.

Every one made a *working* model look broken. The pattern is always the same:
**the judge failed, and the judge's failure looked exactly like the subject
failing.**

> Before believing a benchmark result, run one call by hand and print the raw
> bytes. `repr()` catches what the eye does not.

## Cost note

Weekly Anthropic subscription quota: 3% used. Paid overflow credits: 51% of
NZ$50, resets 1 Oct. The bottleneck is the **credit wallet**, not the
subscription — so the goal is not "use less Claude", it is "stop paying
per-token for work a subscription model can verify-and-do".
