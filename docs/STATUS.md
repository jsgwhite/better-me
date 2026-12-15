# Status

**Last updated:** 2026-12-15. Open this first; everything else in `docs/` is detail.

## Where it stands

A local-first CBT / self-reflection app (Next.js 16, SQLite via `node:sqlite`,
single user, no auth). Strict honesty rules: nothing is fabricated, empty states
state facts, no gamification (`web/scripts/check-honesty.mjs` is a CI gate), and
model calls follow gate in code -> pure prompt -> strict parse -> honest rejection.

Moving the database to the cloud (Supabase, see `docs/P0-SUPABASE.md`) is the
planned next stage once the current state is signed off.

## What exists (rail: Home, PIEM, Habits, Routines, Goals, Mindfulness, Self talk, Analysis, Readings, Settings)

| Area | Routes | Notes |
|---|---|---|
| Home | `/`, `/first-run`, `/do`, `/flow` | report of what the app knows; guided track -> sit -> talk |
| PIEM | `/piem` | the daily 1-10 reading's own page since #92: the entry form (moved from `/goals/log` and from Home's toggle, which now link here; the routine runner and `/flow` keep their own copy), and a remembered toggle between a radar of the reading (rings 0-10, previous reading dashed, a missing area drawn as absent, a table of the same numbers) and the area cards Home shows. The name PIEM is not settled (renaming to PIE would drop Meaning); Jason's call |
| Habits | `/goals`, `/goals/habits`, `/goals/log` (its Analyse step goes to `/analysis/areas`) | habit logging, month history; the Habits landing (`/goals`) shows no routines since #90, but Manage habits (`/goals/habits`) still names each habit's routines and keeps "Add to <routine>" |
| Routines | `/goals/routines`, `/goals/routines/[id]/run` | own rail entry since #90 (routes kept under `/goals`; the rail lights Routines, not Habits, there); each routine shows closed and opens to edit; the per-routine "done today" / "for now" list (the Habits strip) is gone and is not shown anywhere else yet; Home's routine card shows only the one routine for now (`routineForNow`: part of day, then nearest "roughly when" time, set in each routine's editor; sit/talk-only routines are never picked, since nothing they do is saved), or a line saying none is left or none fits |
| Goals | `/plans` | ongoing and short-term goals (short-term goals are stored as Task rows, the former todos; the UI says goals only since #71); each links to any number of habits (association only, `task_metrics`); one "Add a goal" form picks the horizon with option buttons (short term saves a Task, long term a Goal; nothing new is stored) and shows a date field only for "By a date" (#72); ongoing goals carry `createdAt`/`updatedAt` (schema v14, NULL for goals from before v14) and show an activity state (active / going quiet / resting, `goalActivity` in `lib/plans.ts`) with filters for going quiet, resting and no habit (#74) |
| Mindfulness | `/meditate`, `/meditate/landing`, `/meditate/analysis` | timer + usefulness read |
| Self talk | `/sessions/landing`, `/sessions/live`, `/sessions`, `/sessions/[id]`, `/sessions/analysis`, `/sessions/voice` | live model-led sessions, mood before/after, per-turn gists, the model's wrap-up summary kept on the session page, thread tracking, on-device Whisper journal |
| Analysis | `/analysis`, `/analysis/areas`, `/analysis/patterns` | one place since #95, tabs Calendar, List, Findings, Your areas, Patterns; calendar and Self talk topic map in the app's own card style (rough.js removed); `/artefacts`, `/timeline`, `/goals/analysis` and `/goals/analysis/patterns` redirect (next.config.ts) |
| Readings | `/readings`, `/readings/[id]`, `/readings/new` | `research/*.md` imported (`npm run import:research`), rendered as Markdown; pasted text / links; model summarise + ask; save a session; "things you could look for" on open threads (named from model memory, never searched) |
| Helper | Cmd/Ctrl-K, rail button, `/api/entity-proposal` | natural language -> proposed goals/todos/habits; nothing written until Create on a card |

## Gates

```bash
cd web
npm run gates      # tsc + honesty lint + vitest + playwright (prod build)
```

Last unit run: 672 tests, all passing. Last full e2e run: 258, all passing.
e2e servers blank the model API keys so a local `.env.local` key cannot change
results. The demo e2e server (port 3100) turns on the test-only "Sample input
(test)" toggle (`BETTER_ME_SAMPLE_INPUT=on`); it is off everywhere else,
including the empty-world server (3101).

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
- A model-written session summary is kept only when it is produced at wrap-up
  (`session_summaries`, decision record 0005); sessions wrapped up before that
  have none, and there is no button to run it again on a past session.
- Thread leads need a substantive raising insight (many are just a goal name).
- The helper creates entities only; recording log entries by natural language is
  deliberately a later change (a wrong value or date would become analysed data).
- Mood scale relabel (e.g. optimism) not built.
- Editing a saved PIEM round in place (`docs/decisions/0003-piem-edit-round-in-place.md`)
  has its data side now: `updatePiemLogRound` in the store and the
  `updatePiemReading` action correct a round's values, add an area the round
  did not have, remove one it no longer does, keep the round's own timestamp and
  rebuild `piem_ratings` from what is left. What is missing is the screen:
  `/piem` still only offers Delete on a saved round, so a typo is fixed by
  retyping today's boxes, which appends a new round.
- Duplicate entry points are still live: `/do` and `/flow` both start the fixed
  flow, and goals are listed on both `/goals` and `/plans`. The daily reading can
  still be given in three places (`/piem`, the routine runner and `/flow` step 1).
  Retiring them is proposed in `docs/decisions/0004-one-entry-point-per-job.md`;
  nothing is removed until Jason accepts it.
- After a revalidating server action (e.g. the first live-session turn), the page
  can briefly have no `<title>` while the refreshed tree and its streamed metadata
  arrive. `e2e/live-session.spec.ts` L7 now waits for actions to finish and the
  title to return before scanning (#66); the app-side gap itself is not changed.

- The routine for now uses the server's local clock, like `today()`. From 00:00
  to 03:59 it is still "evening", and coverage reads rows from both the
  previous date and today (`coverageAt`), so an evening routine done at 22:00
  or at 00:30 is not offered again after midnight. Known limit: rows carry a
  date, not a time, so a routine run at 00:30 also counts as done for that
  calendar day's evening. In the demo seed "now" is always a time on the
  fixture date (21:00 unless `BETTER_ME_CLOCK` is set). The Supabase move will need the client's time
  zone for both.

Out of scope until decided: Supabase/auth/encryption, Tier B deploy (no Dockerfile),
fine-tuning.

## Notes for whoever picks this up

- Provider layer is single-turn text: no tool use, no web search. Anything that
  sounds like "the model found X" must be reframed as "the model named X".
- `research/` is outside `web/`; the importer is idempotent on `source_ref`.
- Schema is additive (`CREATE TABLE IF NOT EXISTS`, `addColumn`); current
  `SCHEMA_VERSION` is 14.
