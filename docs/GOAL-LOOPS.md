# Goal Loops — the concept behind Feature One

*This document is a learning artefact first and a spec second. Runnable code:
`loops/retrieval_loop.py`.*

---

## The thing you asked about

> "until X is achieved, continue work"

That sentence is the whole idea, and it hides three hard questions:

1. **What is X, exactly?** If X is "the answers are good", no loop can ever
   check it, so the loop never terminates — or worse, the agent *decides* it
   is done, which is not the same thing.
2. **What does the loop change between attempts?** A loop that retries the
   identical thing is just a slow way to get the same answer.
3. **When does it give up?** "Until X" with no other exit is a money fire on
   an impossible goal.

A loop that answers all three is a **goal loop**. A `while True:` that answers
none of them is the naive version everyone writes first.

---

## Feature One as a goal loop

**Feature One:** point the app at a book about a modality; it learns to use
those techniques in conversation.

The tempting way to state the goal:

> ❌ "The app understands Jungian technique."

Nothing can check that. Restated so a machine can:

> ✅ **recall@5 ≥ 0.85** — for 85% of a fixed set of questions, the correct
> passage from the book is in the top 5 retrieved.
> **AND faithfulness ≥ 0.90** — 90% of answer claims trace to a passage that
> was actually retrieved.

Two numbers, computed by code that runs *outside* the model. That is X.

Both are needed, and this is the point: retrieval can be perfect while the
model still invents things, and the model can be scrupulously grounded in the
wrong passages. One number alone is gameable.

---

## Anatomy

```
        ┌──────────────────────────────────────────────┐
        │  GOAL   recall@5 ≥ 0.85  ∧  faith ≥ 0.90     │
        └──────────────────────┬───────────────────────┘
                               ↓
   ┌───────────→  ACT      run the pipeline with current config
   │                               ↓
   │              OBSERVE   evaluate against the golden set   ← judge is
   │                               ↓                            NOT the agent
   │              CHECK     met? / budget? / plateau?
   │                               ↓ no
   │              PLAN      pick ONE change from the ladder
   │                               ↓
   │              CHECKPOINT  write state to disk  ← survives a kill
   └───────────────────────────────┘
```

### The five parts

| Part | Rule | Why |
|---|---|---|
| **Goal** | A number, not a sentence | Otherwise "done" is an opinion |
| **Judge** | Runs outside the thing judged | An agent grading itself always passes |
| **Ladder** | One change per iteration | Two changes = you learn nothing about either |
| **Exit doors** | Three, not one | Success is not the only way a loop should end |
| **Checkpoint** | Written every iteration | A 6-hour loop that can't resume is a 6-hour loop you can't afford to interrupt |

---

## The three doors

This is the part people leave out.

| Door | Fires when | Means |
|---|---|---|
| **Success** | Target met | Ship it |
| **Budget** | Out of iterations/money | Unknown — resumable. Raise the budget and continue. |
| **Plateau** | N iterations, no real gain | **Stop. The goal may be wrong, or the ladder is exhausted.** |

The plateau door is the one that saves you. Without it, an unreachable target
runs until your credits are gone and reports nothing useful. With it, the loop
comes back and says *"I got to 0.976 and stopped improving"* — which is real
information.

**Budget must not be terminal.** Running out of iterations is not a verdict, so
raising `--max` resumes from the checkpoint. Only success, plateau and
out-of-ideas are final. *(I got this wrong on the first pass — see Log below.)*

---

## The ladder

Ordered cheapest-and-most-likely-to-work first. Each rung changes exactly one
thing, so any score movement is attributable.

| # | Change | Why it's on the list |
|---|---|---|
| 1 | 1200 → 600 tokens, 12% overlap | Big chunks bury the answer in noise |
| 2 | Structure-aware chunking | A chunk should be one idea, not one arbitrary window |
| 3 | Contextual prefix per chunk | Each chunk says where it came from before embedding. Biggest measured win, ~$0.50/book |
| 4 | Hybrid search + RRF | Vectors miss exact terms like "active imagination"; BM25 catches them |
| 5 | Reranker | Cross-encoder over the top 50. Usually beats upgrading the embedding model |
| 6 | Strict citation validation | Drop invented chunk_ids server-side. Raises faithfulness directly |
| 7 | Widen top_k to 8 | More context, once precision can afford it |

---

## What a run looks like

```
GOAL  recall@5 >= 0.85  AND  faithfulness >= 0.9
DOORS success | budget(12) | plateau(3)

it  change                        recall@5   faith     gap
────────────────────────────────────────────────────────────
 0  baseline                         0.558   0.705   0.487
 1  tune chunk size                  0.611   0.707   0.432
 2  structure-aware chunking         0.721   0.709   0.320
 3  contextual prefix                0.784   0.742   0.224
 4  hybrid search + RRF              0.863   0.785   0.115
 5  reranker                         0.967   0.856   0.044
 6  strict citation validation       0.956   0.933   0.000 ✓
────────────────────────────────────────────────────────────
EXIT: SUCCESS after 8 iterations
```

Read the shape, not just the ending. Recall crosses the line at iteration 4;
faithfulness lags until iteration 6. **Retrieval and honesty are different
problems and they are fixed by different rungs.** A single blended score would
have hidden that entirely.

### And a regression, kept on purpose

Running against an impossible target (0.999) to test the plateau door produced
this at iteration 7:

```
 6  strict citation validation       0.967   0.946   0.085
 7  widen top_k                      0.976   0.913   0.109       ← worse
```

More context raised recall and *lowered* faithfulness — more material to drift
away from. The gap got bigger. That is exactly the kind of trade a loop with a
real judge surfaces and a loop with an agent's self-report never would.

---

## Run it

```bash
python3 loops/retrieval_loop.py            # run / resume
python3 loops/retrieval_loop.py --reset    # start fresh
python3 loops/retrieval_loop.py --max 3    # small budget, then resume
```

Kill it mid-run and start it again — it continues from the last checkpoint.
State lives in `loops/state/retrieval_loop.json` (gitignored).

`evaluate()` is currently a **simulator**, so this runs today with no API keys
and no corpus. Everything else is real structure. At phase P5 the simulator is
replaced by an actual eval against pgvector — the loop, the doors, the ladder
and the checkpointing do not change. That substitution is the point: the
scaffolding is the lesson.

---

## Where this goes next

| Now | Later |
|---|---|
| Simulated scores | Real golden set: 30 questions, known-correct chunk_ids |
| One config knob per rung | An LLM proposes the next rung from the failure pattern |
| Single process | Durable execution (Temporal/Inngest/DBOS) so it survives a reboot |
| Runs on demand | Nightly cron; regression alert if a change drops a score |

The last row is when it stops being a script and becomes the P9 long-running
agent from `PLAN.md`.

---

## Build log — what actually broke

**Budget was terminal.** First version wrote `status: budget_exhausted` and
treated it like success or plateau, so re-running with a bigger budget printed
"already finished" and refused to continue. The checkpoint was being written
correctly and then ignored — a durable loop that could not actually resume.
Fixed by splitting terminal states (`success`, `plateau`, `out_of_ideas`) from
resumable ones (`budget_exhausted`).

Worth recording because it is the classic durability bug: the state file was
never the problem, the state *machine* was.

**Duplicate iteration on resume.** Iteration 3 re-ran the same config as
iteration 2, because the budget door breaks before the next change is planned.
Harmless — one wasted eval — and honest, so left alone rather than papered over.

---

## Related

- `loops/retrieval_loop.py` — the code
- `docs/PLAN.md` — phases P3 (evals), P5 (RAG), P9 (long-running loops)
- `research/2026-09-01-long-running-agents.md` — ReAct, plan-and-execute,
  context rot, durable execution, framework comparison
- `docs/GLOSSARY.md` — recall@k, faithfulness, checkpointing, goal drift
