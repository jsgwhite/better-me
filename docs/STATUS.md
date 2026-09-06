# Status

**Last updated:** 2026-09-05, describing `f2b8516` (`feature/analysis-and-store`, PR #19 open against `main`).

This is the base page — open this first. Update it at the start/end of each
phase; everything else in `docs/` is detail, this is the map.

---

## Current phase

**Goals screen — full design pass.** Being designed visually first, using
Claude Design canvas artboards, before any code changes. Introducing a
**PIEM** structure (Physical / Intellectual / Emotional / Meaning) for
grouping metrics and goals on `/goals`. No PIEM code or docs exist yet — this
is upstream of implementation.

---

## What is built and merged

Route list from `web/src/app/**/page.tsx`; nav from `web/src/lib/nav.ts`.

| Route | What it does | Design doc |
|---|---|---|
| `/` | Home overview — a report of what the app knows, once, no coaching | `docs/UI-HOME.md` |
| `/flow` | Guided 3-step run: track → sit → talk, reusing QuickLog / MeditationPlayer / SessionTurnLoop | `docs/UI-HOME.md` §3 |
| `/meditate` | Standalone guided-mindfulness timer + voice-clarity bench | `docs/UI-MEDITATION.md` |
| `/sessions` | List of past CBT sessions | `docs/UI-SESSION-FLOW.md` |
| `/sessions/[id]` | One session's detail (transcript, artefacts, phases) | `docs/UI-SESSION-FLOW.md` |
| `/sessions/new` | Start a session — talk-it-out recorder or thought record | `docs/UI-SESSION-FLOW.md` |
| `/sessions/new/thought-record` | Structured thought-record form | — |
| `/sessions/live` | Interactive turn loop (the recommended path) | `docs/PLAN-SESSION-WORKFLOW.md` |
| `/sessions/voice` | Voice-journal spike (on-device Whisper) | `docs/SPIKE-VOICE.md` |
| `/sessions/analysis` | **Older** screen: chalk topic map + multi-metric dashboard | *(no dedicated doc — predates PROPOSAL-ANALYSIS.md)* |
| `/artefacts` (`?view=calendar`, default) | Chalk calendar — one event stream (sessions/artefacts/transcripts/logs), day is the click target, detail opens in a panel below the grid | `docs/UI-ARTEFACTS.md` §3 |
| `/artefacts?view=list` | Same events as a filterable, screen-readable list | `docs/UI-ARTEFACTS.md` §5 |
| `/artefacts?view=analysis` | **New** honest-findings Analysis view — every number computed in JS, no model | `docs/PROPOSAL-ANALYSIS.md` (status note at top) |
| `/goals` | Goals & tasks, QuickLog (now persists — see below) | `docs/GOAL-LOOPS.md`, `docs/LOOP-GOALS-UI.md` |
| `/timeline` | Redirects to `/artefacts?view=calendar` | `docs/UI-ARTEFACTS.md` §1 |
| `/settings` | Storage status, feature toggles, write-only model API key | — |

Two things worth knowing before you click around:

- **`/sessions/analysis` and `/artefacts?view=analysis` are two different screens** that both happen to be called "Analysis" — the first is the older topic-map/dashboard, the second is the new honesty-first findings view. The nav rail links to the first as "Analysis"; the second is only reachable via the button on `/artefacts`.
- **`/sources`** is in the nav rail (`web/src/lib/nav.ts`) but has no `page.tsx` — it 404s. Not built yet.

### Persistence (new)

A local SQLite store now exists (`web/src/lib/store/`): a `Store` interface,
a `node:sqlite` adapter, and a fixture-backed read-only fallback for hosts
with a read-only filesystem. Seeded from `web/src/lib/fixtures.ts` on first
run. Database at `web/.data/better-me.db` (gitignored).

- `BETTER_ME_DB_PATH` — override the database file location.
- `BETTER_ME_STORE=fixtures` — force the read-only fixture path (used by e2e gates so the suite never mutates a real database).

QuickLog on `/goals` (and `/flow` step 1) now writes through this store and
survives a reload — the read path and the write path both landed as of
`f2b8516`.

---

## What is in flight

Open PRs (`gh pr list --state open`):

| # | Title | Branch |
|---|---|---|
| [#19](https://github.com/jsgwhite/better-me/pull/19) | feat: analysis view, local SQLite store, settings, and a calendar that works | `feature/analysis-and-store` |

(Run `gh pr list --state open --json number,title,headRefName,url` for live links.)

---

## What is explicitly NOT done yet

- **Analysis model layer** — the prose/follow-up layer for `/artefacts?view=analysis` is not built. The two toggles for it (`analysis.prose`, `analysis.followups`) exist on `/settings` and both ship **off** by default. The view is fully useful with the model off, which is the point.
- **`/sources`** — linked from the nav rail, no route exists (404).
- **PIEM goal grouping** — see "Current phase" above; design-only right now.
- **Supabase / real auth / multi-user** — still just a spec, `docs/P0-SUPABASE.md`. Nothing from it is implemented; the SQLite store is a separate, smaller step (single-user, local file, no RLS, no auth).
- **Tier B deploy (server-side Whisper + real summary in a container)** — no Dockerfile exists; see `docs/DEPLOYMENT.md` §2.

---

## The gates

```bash
cd web
npm run gates       # tsc --noEmit && honesty lint && vitest run src/ && playwright test
npm run test:unit   # vitest only
npm run test:e2e    # playwright only
```

Most recent numbers (from the `f2b8516` commit message — read from git log,
not re-run for this doc):

**263 unit tests, 152 e2e tests, green.**

---

## Run it locally

```bash
cd /Users/jasonwhite/Documents/developer/better-me/web
npx next dev -p 3200
```

No env vars or external services required for the core demo — see
`docs/DEPLOYMENT.md` for the optional Whisper/summary/model-key setup.

---

## Updating this page

One phase, one pass:
1. Bump **Current phase** and **Last updated** (date + `git rev-parse HEAD`).
2. Re-run `find web/src/app -name page.tsx` if routes changed; diff against the table.
3. Re-run `gh pr list --state open --json number,title,headRefName`.
4. Pull gate counts from the latest commit message rather than re-running `npm run gates` unless you need fresh numbers.
