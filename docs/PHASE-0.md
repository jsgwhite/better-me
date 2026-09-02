# Phase 0 — Scaffolding and documents

**Branch:** `phase-0/scaffolding-and-docs`
**Status:** complete, gates green
**Date:** 2026-09-01

The groundwork phase: research, plan, a running app skeleton, and — the part
that took the most effort — a working set of judges.

---

## What shipped

### Documents
| File | Contents |
|---|---|
| `docs/PLAN.md` | Master plan: domain model, SQL schema, safety architecture, navigation, 11 build phases |
| `docs/GOAL-LOOPS.md` | The "until X is achieved" loop concept, three exit doors, first worked example |
| `docs/LOOP-GOALS-UI.md` | Loop-driven development applied to a UI feature, plus the full build log of failures |
| `docs/GLOSSARY.md` | 63 LLM-engineering terms in plain English, each with a project-specific example |
| `docs/ui-navigation-study.html` | Clickable 4-screen navigation and layout study |

### Research (all source-cited)
| File | Subject |
|---|---|
| `2026-09-01-ai-therapy-landscape.md` | 14 products, common feature set, US state laws banning AI therapy, known failures |
| `2026-09-01-llm-integration-patterns.md` | RAG end-to-end, MCP, fine-tune decision table, production plumbing |
| `2026-09-01-privacy-architecture.md` | Threat model, encryption tiers, Supabase RLS, NZ Privacy Act / HIPC |
| `2026-09-01-long-running-agents.md` | Agent loop anatomy, context engineering, durable execution, frameworks |
| `2026-09-01-goal-tracking-ux.md` | 14 trackers surveyed, measurement taxonomy, honest visualisation |

### Code
| Path | Purpose |
|---|---|
| `loops/retrieval_loop.py` | Runnable goal loop with success/budget/plateau doors and checkpointing |
| `web/` | Next.js 16 + TS strict + Tailwind |
| `web/src/app/goals/page.tsx` | Goals & tasks — server component |
| `web/src/components/quick-log.tsx` | The one client island |
| `web/src/lib/measurements.ts` | Two-axis measurement model |
| `web/e2e/goals.spec.ts` | 10 gates, mutation-verified |
| `web/scripts/check-honesty.mjs` | G8 no-gamification lint |

---

## Measured gate results

```json
{
  "G1": true,                      // route renders
  "G2": true,                      // nav wiring + active state
  "G3": true,                      // all 5 controls, no slider for ratings
  "G4_interactions": 5,            // target <= 6
  "G5": true,                      // backfill writes to chosen day
  "skip_is_data": true,
  "copy_excludes_subjective": true,
  "G7_violations": 0,              // axe critical + serious
  "G7b": true,                     // keyboard path
  "G9_kb": 459.2                   // measured on the wire, budget 500
}
```

`npm run gates` → `tsc --noEmit && check-honesty && playwright test` → 10 passed.

---

## Decisions made

| # | Decision | Rationale |
|---|---|---|
| D1 | A modality is a state machine + technique library + retrieval corpus + prompt, **not** a model that "read a book" | The single most important architectural insight; most naive clones get this wrong |
| D2 | RAG for modality knowledge; fine-tuning deferred to P10 as a measured experiment | RAG adds knowledge, fine-tuning adds behaviour. No eval set yet = no way to prove a fine-tune helped |
| D3 | Artefacts are typed rows with schemas, not chat messages | Forces real structured-output work |
| D4 | Safety is a deterministic layer outside the model, shipped with the first conversation | Non-deferrable |
| D5 | `goals.metric_id` is nullable | A tracker that demands a number for every goal says unmeasurable things don't count — wrong in a reflection app |
| D6 | Two-axis measurement model (`valueKind` × `evaluation`) | "quantity" and "limit" were never different kinds — same value, different comparison |
| D7 | App is dark-only, `color-scheme: dark` | Found by the harness: light mode rendered at contrast 1.1 |
| D8 | Evals (P3) come before RAG (P5) | Without a judge you cannot tell whether reranking helped |

---

## Model routing actually used

| Work | Model | Outcome |
|---|---|---|
| Research briefs ×5 | Subagents (inherit parent) | All succeeded |
| `docs/GLOSSARY.md` | `opencode-go/qwen3.8-max` | Succeeded — 63 terms, verified, one gap patched |
| Plan, architecture, UI, harness | Anthropic (parent) | — |
| Boring file writing (first attempt) | `opencode/gemini-3.7-flash` | **Failed** — wrong namespace, $0 Zen workspace |
| UI design research | Intended `claude-fable-5` | **Unavailable** — Zen namespace only |

**Namespace lesson:** `opencode-go/<model>` is the working subscription;
`opencode/<model>` is the old Zen workspace with no balance. Both share one API
key, so the prefix alone routes billing.

---

## What broke — the short version

Six defects, five of them in the *judges* rather than the feature. Full write-up
in `docs/LOOP-GOALS-UI.md`.

1. `tsc --noEmit` passed while the bundler failed on stale imports
2. Honesty lint scanned rendered HTML and flagged Next's own devtools
3. Honesty lint flagged the project's own principle ("not failure")
4. **Light mode was unreadable at contrast 1.1** — the only feature bug, invisible to me because my browser is dark
5. G9's "≤40KB gzipped" budget was invented before anything could measure it
6. A mutation test served a stale bundle and reported success against old code

> A green suite that was never shown to fail is decoration.

---

## Not done in this phase

- No database. All data is fixtures in `web/src/lib/fixtures.ts`
- No auth, no RLS, no encryption — all deferred to P0-real
- `evaluate()` in `retrieval_loop.py` is a simulator, not a real eval
- `ui_loop.py` (the loop runner over the 10 gates) not written
- G4's interaction count is measured on a happy path only

## Next phase

**P0-real: Supabase + RLS.** Fixtures become a real database; the privacy
architecture stops being a document and becomes a cross-account test that must
fail before it passes.

Open question for the next phase: **first modality — CBT or Jungian?**
Recommendation is CBT (thought records are literally a form, best free corpora,
clearest artefact schemas), with Jungian second as proof the modality engine
generalises.
