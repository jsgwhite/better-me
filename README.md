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

![The home screen with demo data](docs/screenshot.png)

## Status

**Working local-first app**, single user, no accounts. See
[docs/STATUS.md](docs/STATUS.md) for what exists and what is still outstanding.

- **Habits, goals and todos:** daily logging, month history, routines, analysis views
- **Live sessions:** model-led reflection with mood before and after, per-turn gists and thread tracking
- **Voice journal:** on-device Whisper transcription
- **Readings:** the research briefs plus pasted text and links, with summarise and ask
- **Natural-language helper:** proposes goals, todos and habits; nothing is written until you confirm
- **MCP server:** lets Claude Desktop read and log the same data ([web/mcp](web/mcp/README.md))

## Engineering highlights

- **Model calls follow one pattern:** a gate in code, a pure prompt, a strict parse, then an honest rejection rather than invented data.
- **Product rules enforced in CI:** [`check-honesty.mjs`](web/scripts/check-honesty.mjs) fails the build on gamification language.
- **Layered gates:** type check, unit tests (Vitest) and end-to-end tests (Playwright, with axe accessibility checks) against both a demo and an empty database.
- **Hermetic tests:** the end-to-end servers blank the model API keys, so results don't depend on a local key.

## Quick start

Needs Node 22.5 or newer (for `node:sqlite`).

```bash
cd web
npm ci
cp .env.example .env.local        # add ANTHROPIC_API_KEY for the model features
BETTER_ME_SEED=demo npm run dev   # http://localhost:3000 with demo data
npm run gates                     # type check, honesty gate, unit and e2e tests
```

## Learning goals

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

## Stack

| Layer | Now | Planned |
|---|---|---|
| App | Next.js (App Router), React, TypeScript, Tailwind | |
| Data | SQLite via `node:sqlite` | Supabase Postgres + pgvector + Row Level Security |
| Models | Anthropic API; local Whisper for transcription | provider-agnostic routing |
| Tooling | MCP server, Vitest, Playwright | eval suite, tracing |

## Repo layout

```
better-me/
├── web/         # the app, MCP server and tests
├── docs/        # plans, architecture decisions, phase specs
├── research/    # research briefs that informed the plans
├── design/      # design work
└── loops/       # long-running agent loop scripts
```

## Licence

MIT — see [LICENSE](LICENSE).
