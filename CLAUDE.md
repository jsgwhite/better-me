# better-me: instructions for agents

Read this first, then `docs/STATUS.md` (what exists and what is outstanding),
`CONTRIBUTING.md` (working rules) and `docs/decisions/` (settled choices; do
not reopen them without writing a new decision record).

The app lives in `web/`; its own `web/CLAUDE.md` / `web/AGENTS.md` apply there
(Next.js 16 has breaking changes: read `node_modules/next/dist/docs/` before
using an API you are unsure of).

## Commands (run from `web/`)

| Purpose | Command |
|---|---|
| Install | `npm ci` |
| Type check | `npx tsc --noEmit` |
| Honesty gate | `node scripts/check-honesty.mjs` |
| Unit tests | `npx vitest run src/` |
| End-to-end | `npx playwright install --with-deps chromium && npm run build && npx playwright test` |
| Everything | `npm run gates` |

A change is not done until the gates it could affect pass. CI (`.github/workflows/gates.yml`)
runs all of them on every push.

## Product rules that are never traded away

- Safety first: the disclaimer and crisis rails are required features. Never
  weaken crisis detection, never remove the 1737 / 111 signposting.
- Honesty: nothing fabricated. Empty states state facts. No gamification
  language (streaks, points, badges, rewards); the honesty gate enforces this.
- Model calls follow one pattern: a gate in code, a pure prompt, a strict
  parse, then an honest rejection rather than invented data.
- The provider layer has no tool use or web search: say "the model named X",
  never "the model found X".
- Schema changes are additive (`CREATE TABLE IF NOT EXISTS`, `addColumn`) and
  bump `SCHEMA_VERSION`.

## The AI factory

This repo is improved over time by scheduled agents working from a GitHub
issue queue. How it works, the labels and the budget rules are in
`docs/FACTORY.md`. Each scheduled role has its prompt in `.claude/factory/`.

Rules for any agent run:

1. Only work on issues labelled `agent:ready` (or a PR you opened). Never
   invent work outside the queue; propose it as an `agent:proposed` issue.
2. One issue, one branch (`claude/<issue-number>-<slug>`), one draft PR. Keep
   diffs small enough to review in about ten minutes.
3. Never push to `main`, never force-push a branch you did not create, and never merge, except the reviewer role in the auto-merge lane (`docs/FACTORY.md`), which only applies to issues Jason labelled `agent:automerge`.
4. Record decisions: small ones in the PR's Decisions section, hard-to-reverse
   or cross-cutting ones as a decision record in `docs/decisions/` with status
   `proposed`.
5. If you are blocked or need a human call, comment the question on the issue,
   label it `agent:needs-human`, and stop.
6. Update `docs/STATUS.md` in the same PR when you change what exists or what
   is outstanding.
