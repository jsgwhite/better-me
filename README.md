# better-me

> ⚠️ **Safety disclaimer.** This is a personal **learning project**. It is not a
> medical device, not a diagnostic tool, and not a substitute for therapy or any
> professional mental-health care. It must never be used by anyone in crisis.
> Crisis-escalation rails are a required feature, not a stretch goal.
> **NZ:** Need to Talk? free call or text **1737**. Emergency: **111**.

A learning project exploring how large language models are *actually* integrated
into production software. The vehicle is a self-reflection app: a person picks a
style of psychological practice — Jungian, CBT, DBT, pure behavioural, ACT —
which starts an **Intervention** (a course of work) made up of many **Sessions**
(conversations over time) that produce durable **Artefacts** (worksheets, thought
records, goals, tasks, questionnaires, dream logs) the user can return to years
later.

The app is the excuse. The engineering is the point.

---

## Status

**Planning.** Repo scaffolded, no application code yet.
Research briefs land in `research/`, plans in `docs/`.

## Goals

Learn, hands-on and in this order:

- **RAG** end-to-end, hand-rolled before touching a framework
- **MCP** (Model Context Protocol) — build a server, not just consume one
- **Fine-tuning / LoRA** — do it once, then honestly measure whether it beat RAG
- **Evals** — treat prompts as code under test
- **Guardrails** — crisis detection, refusal handling, PII
- **Privacy-by-design** — how do you responsibly store someone's therapy notes
- **Long-running agent loops** — durable, checkpointed, self-verifying pipelines

## Non-Goals

- **Not a medical device.** No diagnosis, no treatment claims.
- **Not a therapy replacement.** It is a structured reflection tool.
- **Not for crisis use.** Any crisis signal short-circuits to human resources.
- Not a commercial product. Not seeking users.

## Planned Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router), TypeScript strict mode, Tailwind |
| Backend | Python, FastAPI |
| Database | Supabase Postgres + pgvector + Row Level Security |
| Models | Anthropic / OpenAI / local, provider-agnostic from day one |
| Evals | promptfoo, then DeepEval |
| Tracing | Langfuse |

## Repo Layout

```
better-me/
├── docs/        # plans, architecture decisions, phase specs
├── research/    # research briefs that informed the plans
├── README.md
├── CONTRIBUTING.md
└── LICENSE
```

## Licence

MIT — see [LICENSE](LICENSE).
