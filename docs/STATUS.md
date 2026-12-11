# Status

**Last updated:** 2026-10-09. Open this first; everything else in `docs/` is detail.

## Where it stands

A local-first CBT / self-reflection app (Next.js 16, SQLite via `node:sqlite`,
single user, no auth). Strict honesty rules: nothing is fabricated, empty states
state facts, no gamification (`web/scripts/check-honesty.mjs` is a CI gate), and
model calls follow gate in code -> pure prompt -> strict parse -> honest rejection.

Moving the database to the cloud (Supabase, see `docs/P0-SUPABASE.md`) is the
planned next stage once the current state is signed off.

## What exists (rail: Home, Habits, Goals & todos, Mindfulness, Self talk, Calendar, Readings, Settings)

| Area | Routes | Notes |
|---|---|---|
| Home | `/`, `/first-run`, `/do`, `/flow` | report of what the app knows; guided track -> sit -> talk |
| Habits | `/goals`, `/goals/habits`, `/goals/log`, `/goals/routines`, `/goals/analysis` | habit logging, month history, routines |
| Goals & todos | `/plans` | goals (ongoing) and todos (short term); each links to any number of habits (association only, `task_metrics`) |
| Mindfulness | `/meditate`, `/meditate/landing`, `/meditate/analysis` | timer + usefulness read |
| Self talk | `/sessions/landing`, `/sessions/live`, `/sessions`, `/sessions/[id]`, `/sessions/analysis`, `/sessions/voice` | live model-led sessions, mood before/after, per-turn gists, thread tracking, on-device Whisper journal |
| Calendar | `/artefacts` | chalk calendar, list, analysis |
| Readings | `/readings`, `/readings/[id]`, `/readings/new` | `research/*.md` imported (`npm run import:research`), rendered as Markdown; pasted text / links; model summarise + ask; save a session; "things you could look for" on open threads (named from model memory, never searched) |
| Helper | Cmd/Ctrl-K, rail button, `/api/entity-proposal` | natural language -> proposed goals/todos/habits; nothing written until Create on a card |

## Gates

```bash
cd web
npm run gates      # tsc + honesty lint + vitest + playwright (prod build)
```

Last full run: 486 unit tests, 240 e2e, all passing. e2e servers blank the model
API keys so a local `.env.local` key cannot change results.

## Outstanding before "complete"

Honesty / safety
- Crisis detection is still a deterministic phrase list (now including oblique
  ideation) rather than the classifier plus red-team suite in `docs/PLAN.md` §3 / P3-P4.
- Prompt evals (`web/src/evals/`) cover the counsellor turn and the entity
  proposal only, with hand-written outputs; no recorded live-model outputs
  and no evals for the other prompts or the crisis rail yet (PLAN P3).
- `/sessions/analysis` topic section is labelled sample data; there is no real
  topic-extraction pipeline over real sessions yet.

Product
- A live session stores the person's own words as `summary`; the model-written
  summary from `/api/session-summary` is shown at wrap-up but not persisted.
- Thread leads need a substantive raising insight (many are just a goal name).
- The helper creates entities only; recording log entries by natural language is
  deliberately a later change (a wrong value or date would become analysed data).
- "Sample input (test)" scaffolding still ships in the live session UI.
- Mood scale relabel (e.g. optimism) not built.
- `e2e/live-session.spec.ts` L7 (a11y) can flake on a document-title streaming race.

Out of scope until decided: Supabase/auth/encryption, Tier B deploy (no Dockerfile),
fine-tuning.

## Notes for whoever picks this up

- Provider layer is single-turn text: no tool use, no web search. Anything that
  sounds like "the model found X" must be reframed as "the model named X".
- `research/` is outside `web/`; the importer is idempotent on `source_ref`.
- Schema is additive (`CREATE TABLE IF NOT EXISTS`, `addColumn`); current
  `SCHEMA_VERSION` is 13.
