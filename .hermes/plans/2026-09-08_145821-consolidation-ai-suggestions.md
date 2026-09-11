# Consolidation + AI-suggestion phase — Implementation Plan

> **For Hermes:** Use subagent-driven-development to implement this plan task-by-task.
> **Branch:** `feature/consolidate` (from `origin/main`, which already contains PRs #21–#26).
> **⚠️ Coexistence rule:** Claude Desktop also works in this repo. It owns `design/goals/*.dc.html` mockups and its work lands via squash-merged `feature/*` PRs. Before *every* task's first edit, `git fetch && git status` and confirm `git log origin/main --oneline -1` hasn't moved. Keep PRs small and single-purpose to minimise overlap.

**Goal:** One unified nav (no duplicated groups), a shared **View · Add · Analyse** pattern for Talk / Meditation / Track, today's PIEM reading surfaced on Home and Goals, pause-capture in meditation (same capture component as Self talk), and real opencode model output powering the Reflection box with habit suggestions — shipped as small PRs on one branch.

**Architecture:** Next.js 16 App Router, server-component pages + small client islands; server actions return `{saved, reason?}`; SQLite store. Model calls shell out to the `opencode` CLI (`web/src/lib/opencode.ts` — already built and verified working today on both `opencode-go/glm-5.3` and `opencode-go/glm-5.3-flash`). All model-backed features ship flag-gated with deterministic fallbacks — the `/api/session-summary` route is the established pattern.

**Tech stack:** Next 16.3.4 / React 19 / TS / Tailwind 4 / vitest / Playwright / better-sqlite3 store.

---

## Current context (verified 2026-09-08)

- Working tree clean on `feature/checkins`; `e03ad5c` (routines: schema v4 tables, `lib/routines.ts`, `routine-defaults.ts`) is the **only unlanded commit** — PR it before this branch starts (Task 0).
- The **two nav groups** to merge live in `web/src/lib/nav.ts`: "Home" children (Big picture / Habits / Meditation / Self talk — the *View* group) vs "Do the work" children (Track numbers / Sit / Talk — the *Do* group). Same activities, split by intent. Decision: **merge into one**; each nav item becomes a landing page following **View · Add · Analyse**. `/sessions/page.tsx` already shows the target pattern (list + Analysis + Add buttons) — the model the other landings copy.
- AI bridge exists: `lib/opencode.ts` (`runModel`, `DEFAULT_PROSE_MODEL=opencode-go/glm-5.3`, `DEFAULT_EXTRACT_MODEL=opencode-go/glm-5.3-flash`); `/api/session-summary` already shells out in `live` mode with stub fallback. **Verified live 2026-09-08**: both models respond. The "real model content" goal is plumbing + UI, not new infrastructure.
- Store: `metrics` table already has `evaluation` + `direction` (habits *are* metrics). No `insight_captures` table exists; one is needed for pause-capture persistence (schema bump to v5).
- macOS dup files (`web/src/app/goals/actions 2.ts`, `web/src/lib/today 2.ts`, `web/src/lib/ids 2.ts`, `web/src/components/new-habit-form 2.ts`, `web/src/components/area-choice 2.tsx`, `web/src/lib/starter-habits 2.ts`, `web/e2e/empty-state.spec 2.ts`) — see Task 7.
- Model smoke (2026-09-08): `opencode run --pure -m opencode-go/glm-5.3-flash` → `OK-FLASH`; `glm-5.3` → `OK-PROSE`.

---

## Task 0 — Land the routines commit (pre-flight)

**Objective:** Main is the single base; don't branch off a stale tip.

- `git fetch origin && git checkout feature/checkins` (clean, pushed) → `gh pr create --base main --head feature/checkins --fill` → gates → merge (expected squash, matching #21–#26 convention).
- **Verify:** `gh pr view --json state,mergeCommit` = MERGED and `git log origin/main --oneline -1` contains the routines commit.

---

## Task 1 (PR1) — Cleanup + branch + shared capture component + nav merge

**Objective:** Remove dead files, branch, build the shared capture component Jason specified ("they should share the same component"), merge the nav groups into one with landing pages on the View·Add·Analyse pattern.

**Files:**
- Create: `web/src/components/insight-capture.tsx` — shared "write down an insight / issue / habit" island
- Create: `web/src/lib/capture.ts` (pure logic) + `web/src/components/insight-capture.test.tsx` + `web/src/lib/capture.test.ts`
- Modify: `web/src/lib/nav.ts`
- Create landing pages: `web/src/app/goals/landing/page.tsx`, `web/src/app/meditate/landing/page.tsx`, `web/src/app/sessions/landing/page.tsx` (thin: heading + one-liner + View·Add·Analyse buttons; delegate to existing screens)
- Delete (macOS dupes — exact list at edit time via `git ls-files | grep -E " 2\."`): 7 files, see Task 7
- Test: `web/e2e/consolidate-nav.spec.ts`

**Step 1 — branch:** `git fetch && git checkout -b feature/consolidate origin/main`

**Step 2 — TDD the shared capture component.** Client island `insight-capture.tsx`:
- Props: `context: "meditation" | "session" | "routine"`, `onDone?`, `autoOpen?`
- UI: textarea ("What came up?"), **Save** / **Skip** buttons
- On save → `POST /api/capture` (wired for real in PR5; PR1 can stub the endpoint with a `capturePending` note) → "Saved — it will sit in the day's record" + an Add-habit hint line pointing at `/goals/add` (PR5 wires the prefill)
- Pure logic in `lib/capture.ts`: trims, refuses empty, carries `context`; vitest covers save/skip/error paths

**Step 3 — merge the nav groups** in `nav.ts`. The two groups become ONE:

```
Home         ⌂  note: the picture, and your routines
   Overview ✦  ·  Habits ◈  ·  Meditation ◎  ·  Self talk ◇
Do the work  ▶  note: start a check-in, or one piece of it
   Track numbers ✓  ·  Sit ○  ·  Talk ◉
```

becomes

```
Home ⌂
   Overview ✦ · Habits ◈ · Meditation ◎ · Self talk ◇ · Track numbers ✓ · Sit ○ · Talk ◉
```

Each child becomes a **landing page** with the pattern from img1: `View · Add · Analyse`:

| Landing | href | View → | Add → | Analyse → |
|---|---|---|---|---|
| Overview | `/` | (is the view) | Start the full flow | `/goals/analysis` |
| Habits | `/goals` | (is the view) | `/goals/add` | `/goals/analysis` |
| Meditation | `/meditate/landing` | `/meditate` (the sit itself) | `/meditate` (Begin) | `/meditate/analysis` (exists) |
| Self talk | `/sessions/landing` | `/sessions` (session list) | `/sessions/live` | `/sessions/analysis` (exists) |
| Track numbers | `/goals/log` | (is the view) | (row per metric) | `/goals/analysis` |
| Sit | `/meditate` | (is the sit) | — | `/meditate/analysis` |
| Talk | `/sessions/live` | `/sessions` | (this is Add) | `/sessions/analysis` |

Pragmatics: Meditate/Sessions/Talk already work as activity screens, so their "landing" is light — a compact header block (View/Add/Analyse links) rendered by a shared `<LandingLinks>` island at the top of the existing pages, rather than new wrapper routes. **Landing pages are plain `page.tsx` files** (static by default — no mutable data read) except where they reuse existing force-dynamic pages.

**Step 4 — e2e** (`consolidate-nav.spec.ts`): rail shows the 7 children under one group; no "Do the work" heading; Sit → `/meditate` shows View·Add·Analyse; Talk → `/sessions/live` intact.

**Step 5 — gates + PR:** `cd web && npm run gates` → green; commit `feat(nav): one group — landings on the View·Add·Analyse pattern`; PR → merge.

---

## Task 2 (PR2) — PIEM today's-read on Home + Goals

**Objective:** "we really want to encourage this as much as possible" — today's PIEM on every key surface.

**Files:**
- Modify: `web/src/app/page.tsx`, `web/src/app/goals/page.tsx`
- Reuse: `web/src/components/piem-quick-entry.tsx`, `web/src/lib/piem-summary.ts` (extend, don't fork)
- Test: extend `web/src/lib/piem-summary.test.ts` + `web/e2e/piem-surface.spec.ts`

**Step 1 — pure helper** (TDD): `piemTodayFor(ratings, today)` → `{ rating?, compact, cta }`; unread day → `compact: "—"`, `cta: "Log today's read"`. Honesty rules: "—" never renders as `0`; a stale date shows the date, not a fake "today".

**Step 2 — Home** (`app/page.tsx`): a **PIEM tile** in the existing three-tile grid (→ four tiles): value = today's overall (e.g. `6.8`) or `—`; line: `Today's read · nothing yet today`; links to `/goals/log`.

**Step 3 — Goals** (`app/goals/page.tsx`): PIEM strip near the top (img2): today's overall + per-area mini-reads + `Log today's read` link; reuse `Gauge` from `components/piem.tsx` where a position exists.

**Step 4 — e2e:** unread → `—` never `0`; after logging → number. Gates → PR `feat(piem): today's read on Home and Goals` → merge.

---

## Task 3 (PR3) — Meditation pause-capture

**Objective:** "when paused a standard UI component (from self talk) will be added to active meditation screen… then they unpause."

**Files:**
- Modify: `web/src/components/meditation-player.tsx`
- Reuse: `insight-capture.tsx` (PR1) keyed `context="meditation"`
- Test: `web/e2e/meditation-pause-capture.spec.ts`

**Step 1 — meditation-player.tsx:** in the `phase === "paused"` branch (~line 567), render `<InsightCapture context="meditation" />` below Resume/Stop:
- Pause → clock stops, voice+bed already silenced by the existing paused-effect → capture panel appears
- An **Add habit/data item** affordance inside the capture (Jason: "They will also have the option to add a habit/data item as well") → `/goals/add` prefill (PR5)
- Resume → capture hides, sit continues (`elapsedRef` untouched — clock intact)
- Note: pause-on-tab-hide must NOT force the capture open on mobile backgrounding — only an explicit Pause tap shows it. (Track a `pausedByUser` flag.)

**Step 2 — e2e** (`?fast=1`): Begin → Pause → capture visible → type → Save → Resume → sit continues; capture endpoint hit (or pending state asserted if PR5 hasn't landed).

**Step 3 —** gates → PR `feat(meditation): pause-capture with the shared insight capture` → merge.

---

## Task 4 (PR4) — AI suggestions: `suggest-track` API + live-session Reflection wiring

**Objective:** "populate the Reflection box with real content from an active AI and the potential ongoing advice for new items to track" — real glm-5.3 reflections in `/sessions/live`, plus "suggest something to track".

**Files:**
- Create: `web/src/lib/suggest-track.ts` — prompt builder + strict parser (mirror `session-summary.ts` conventions)
- Create: `web/src/app/api/suggest-track/route.ts` — loopback guard, validate, `runModel`, honest fallback (mirror `api/session-summary/route.ts`)
- Modify: `web/src/components/session-turn-loop.tsx` — model reflection when flag on
- Modify: `web/src/lib/flags.ts` — `MODEL_REFLECTIONS_ENABLED` (env `BETTER_ME_MODEL_REFLECTIONS`), `SUGGEST_TRACK_ENABLED` (env `BETTER_ME_SUGGEST_TRACK`)
- Test: `web/src/lib/suggest-track.test.ts` (parser, prompt, failure markers) + `web/e2e/suggest-track.spec.ts`

**Step 1 — TDD parser** (`parseSuggestion(text)`): returns `{ reflection: string; habits: {name: string; why: string}[]; sourced: "model" | "script" }`. JSON from the model; 0–3 habit suggestions max; each needs `name` + `why`; drop invalid entries, never fabricate; empty habits array is valid → renders no section.

**Step 2 — API route** mirroring `session-summary/route.ts`: loopback guard → body `{text, recentTopics?}` → `runModel({model: DEFAULT_PROSE_MODEL, prompt, timeoutMs: 120_000})` → parse → on flag-off/any failure: scripted reflection via existing `oneReflectionFor()` with `habits: []`, `sourced: "script"`. `export const runtime = "nodejs"`.

**Step 3 — turn loop wiring** (`session-turn-loop.tsx:193-214`, the reflection effect): flag on → `fetch("/api/suggest-track", {text})` with a run-id ref guarding races (mirror the `summaryRunId` pattern already in the file); success → `dispatch TOOL_TURN` with model text, then render a "Suggested things to track" list below the bubble (name + why), each with **Add** → `/goals/add?name=...&why=...` (PR5 wires prefill). Flag off / error → byte-identical scripted path (keep `usedMoveIds`).

**Step 4 — e2e:** flag-off → scripted bubble (regression); flag-on in dev harness → non-empty reflection + add-links present; **never assert exact model text**; **no real model call in CI** (two-world harness runs flag-off by default; a live smoke is a manual dev step — costs opencode-go budget).

**Step 5 —** gates → PR `feat(sessions): model reflections + suggest-a-metric in the live session` → merge.

**Honesty notes:** suggestions are "consider" copy, never directives (G8 ethic); when the model didn't answer, the existing disclosure line says so — never pass scripted text off as model output.

---

## Task 5 (PR5) — `/goals/add` + capture persistence (schema v5)

**Objective:** the Add screen where suggestions become tracked items; gives the capture component its persistence target.

**Files:**
- Create: `web/src/app/goals/add/page.tsx` + `web/src/app/goals/add/add-form.tsx` (client island)
- Create: `web/src/app/api/capture/route.ts` (loopback-only, like session-summary)
- Modify: `web/src/lib/store/schema.ts` — **schema v5**: `insight_captures` table; bump `meta.schema` "4" → "5"
- Modify: `web/src/lib/store/{types,index,sqlite-store}.ts` — `addInsightCapture`, `listInsightCaptures({on?, context?})`
- Modify: `web/src/app/goals/actions.ts` — `createMetricFromSuggestion` server action
- Test: `web/e2e/goals-add.spec.ts`, store test additions

**Step 1 — schema v5** (`insight_captures`): `id TEXT PK · text TEXT NOT NULL · context TEXT NOT NULL CHECK(context IN ('meditation','session','routine')) · suggested_metric_id TEXT · created_at TEXT NOT NULL`. Migration test red→green.

**Step 2 —** TDD store methods: roundtrip save → list by context → list by day.

**Step 3 —** `createMetricFromSuggestion({name, why, direction, areaId?})` in `goals/actions.ts`: creates a metric row (evaluation/direction semantics matching `lib/measurements.ts`) + `metric_areas` link when `?area=` passed; follows the write-path store patterns; returns `{saved, reason?}`.

**Step 4 —** `/goals/add` page + form: reads `?name=&why=&direction=&area=` (the "AI suggested this" prefill), user edits any field; direction chips (higher-is-better / lower-is-better / no direction); Save → redirect to `/goals`; "AI suggested" badge when `why` came in the URL (origin is honest).

**Step 5 —** `/api/capture` POST: loopback guard → `{text, context}` → `addInsightCapture` → `{saved:true}`; wire PR1's stub to the real endpoint.

**Step 6 — e2e:** prefill → save → metric visible on `/goals`; capture save → row exists. Gates → PR → merge.

---

## Task 6 (PR6) — Replace "Big picture" with Routines landing (stretch)

**Overview child "Big picture" → "Routines", `href /routines`** — View·Add·Analyse landing for configured check-ins.

**Files:**
- Create: `web/src/app/routines/page.tsx` (+ `routines-runner.tsx` island is Phase-2 of PLAN-CHECKINS, not this PR)
- Modify: `web/src/lib/nav.ts` — swap the child entry
- Reuse: `lib/routines.ts` + `lib/routine-defaults.ts` (on main after Task 0) — `DEFAULT_ROUTINES` = the one-tap "start from this" prefill
- Test: `web/e2e/routines-landing.spec.ts`

**Step 1 — landing:** server component, `force-dynamic`. **View** = today's step-coverage per routine (derived from `step_responses`/`entries`/`piem_ratings` — no run table, per PLAN-CHECKINS §1.1); **Add** = "Build a check-in" → builder form with prefill chips from `DEFAULT_ROUTINES` + free-text name (obvious suggestions: "Morning", "Evening", "End of week"); **Analyse** = link to `/do` (the existing coverage view) until a dedicated analysis exists.

**Step 2 — e2e:** empty world shows "you haven't built any check-ins yet"; prefill chip → builder → save → appears on landing. Gates → PR → merge.

**Design note:** PLAN-CHECKINS predates the landing-pattern decision; where they conflict, this plan wins for the landing shell, PLAN-CHECKINS still governs the runner internals and the no-completion-table ethic.

---

## Task 7 — Repo hygiene (ride along with PR1)

- `git rm` the 7 macOS duplicate files (`git ls-files | grep -E ' 2\.'`): `web/src/app/goals/actions 2.ts`, `web/src/lib/today 2.ts`, `web/src/lib/ids 2.ts`, `web/src/components/new-habit-form 2.ts`, `web/src/components/area-choice 2.tsx`, `web/src/lib/starter-habits 2.ts`, `web/e2e/empty-state.spec 2.ts` — iCloud sync artifacts; nothing imports them (verify with `search_files` before deleting); rebuild gates.

---

## Verification (per PR, then final)

- Every PR: `cd web && npm run gates` green (tsc + honesty checker + vitest + Playwright two-world harness)
- Final: `git log origin/main --oneline` shows the PR squashes; no ` 2.` files remain; `nav.ts` has ONE group with 7 landings; open-PR list clean
- Coexistence check each session start: `git fetch && git status && gh pr list` — if Claude Desktop landed PRs mid-flight, rebase `feature/consolidate` before continuing; never touch `design/goals/*.dc.html`
- Live-model smoke (manual, dev-only, spends budget): `BETTER_ME_MODEL_REFLECTIONS=on BETTER_ME_SUGGEST_TRACK=on npm run dev` → live session → model reflection + add-habit links; check `opencode` weekly meter after

---

## Risks / tradeoffs / open questions

- **Claude overlap — the #1 risk.** Mitigation: small single-purpose PRs off `origin/main`; fetch before every task; Claude's territory (`design/`) untouched.
- **Budget:** every real model call spends the shared opencode-go weekly meter. All model features default OFF in CI (scripted/stub fallbacks); live mode is an explicit dev choice.
- **Squash merges:** branch SHAs die on merge — verify state via `gh pr view` + `origin/main` log, never branch existence.
- **Model drift:** `stripOpencodeChrome` breaks if the opencode CLI updates — it has unit tests against real captures; re-run them if the CLI updates mid-phase.
- **Open Q1 — Track's Analyse:** `/goals/analysis` (correlations) exists; use it. No new screen.
- **Open Q2 — `/do`:** leave as-is this phase (it still solves "what is due" without duplicating landings); fold into the landing pattern later if wanted.
- **Open Q3 — routine runner:** PLAN-CHECKINS §runner is built but unshipped; PR6 lands the landing only, runner wiring stays behind its own flag next phase.
