#!/usr/bin/env python3
"""
retrieval_loop.py — a goal-directed loop for Feature One.

GOAL (in English):  "The app can answer questions about a modality using the
                     ingested book, and its answers are actually grounded in it."

GOAL (machine-checkable):  recall@5 >= 0.85  AND  faithfulness >= 0.90
                           on a fixed golden set of questions.

The loop runs "until X is achieved" — but with THREE exit doors, not one:
    1. SUCCESS  — the target was met
    2. BUDGET   — ran out of iterations/money
    3. PLATEAU  — tried things, nothing is improving any more

A loop with only door 1 is a bug: it burns money forever on an impossible goal.

State is checkpointed to disk after every iteration, so the loop is DURABLE —
kill it and re-run it, and it continues instead of starting over.

Run:  python3 loops/retrieval_loop.py
      python3 loops/retrieval_loop.py --reset      # start fresh
      python3 loops/retrieval_loop.py --max 3      # smaller budget

NOTE: evaluate() is currently a SIMULATOR so the loop is runnable today with no
API keys and no corpus. Everything else is the real structure. Phase P5 swaps
the simulator for a real eval against pgvector — nothing else changes.
"""

from __future__ import annotations

import argparse
import json
import random
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timezone
from pathlib import Path

STATE_PATH = Path(__file__).parent / "state" / "retrieval_loop.json"

# ─────────────────────────────────────────────────────────────────────────────
# 1. THE TARGET.  This is "X" in "until X is achieved".
#    It is a number a machine can check, not an opinion an agent can claim.
# ─────────────────────────────────────────────────────────────────────────────

TARGET = {"recall_at_5": 0.85, "faithfulness": 0.90}

MAX_ITERATIONS = 12          # budget door
PLATEAU_PATIENCE = 3         # plateau door: N iterations with no real gain
MIN_GAIN = 0.005             # smaller than this doesn't count as improvement


# ─────────────────────────────────────────────────────────────────────────────
# 2. THE KNOBS.  What the loop is allowed to change between attempts.
# ─────────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class Config:
    chunk_tokens: int = 1200
    overlap_pct: int = 0
    structure_aware: bool = False      # split on headings, not blindly
    contextual_prefix: bool = False    # 1-line "this is from X, about Y" per chunk
    hybrid: bool = False               # vector + BM25 fused with RRF
    reranker: bool = False             # cross-encoder over the top 50
    top_k: int = 3
    strict_citations: bool = False     # drop any chunk_id not really in context


# The experiment backlog, in the order a human would try them.
# Each entry: (name, how it changes the config, why you'd try it)
LADDER = [
    ("tune chunk size",
     lambda c: replace(c, chunk_tokens=600, overlap_pct=12),
     "1200-token chunks bury the answer in noise; 600 with overlap is the usual sweet spot"),

    ("structure-aware chunking",
     lambda c: replace(c, structure_aware=True),
     "split on headings so a chunk is one idea, not one arbitrary window"),

    ("contextual prefix",
     lambda c: replace(c, contextual_prefix=True),
     "each chunk states where it came from before embedding; biggest measured win, ~$0.50/book"),

    ("hybrid search + RRF",
     lambda c: replace(c, hybrid=True),
     "vectors miss exact terms like 'active imagination'; BM25 catches them"),

    ("reranker",
     lambda c: replace(c, reranker=True),
     "cross-encoder re-scores the top 50; usually beats upgrading the embedding model"),

    ("strict citation validation",
     lambda c: replace(c, strict_citations=True),
     "drop invented chunk_ids server-side; raises faithfulness directly"),

    ("widen top_k",
     lambda c: replace(c, top_k=8),
     "more context per answer, once precision is good enough to afford it"),
]


# ─────────────────────────────────────────────────────────────────────────────
# 3. THE JUDGE.  Runs OUTSIDE the thing being judged.
#    The agent never grades its own homework.
# ─────────────────────────────────────────────────────────────────────────────

def evaluate(cfg: Config, seed: int) -> dict:
    """
    SIMULATED for now. Real version (P5):
      - load golden set: 30 questions with known-correct chunk_ids
      - run the retrieval pipeline configured by `cfg`
      - recall@5   = fraction of questions whose correct chunk was in the top 5
      - faithfulness = fraction of answers whose every claim traces to a
                       retrieved chunk (LLM-as-judge, or citation check)
    """
    rng = random.Random(seed)

    recall = 0.55
    if cfg.chunk_tokens <= 800:   recall += 0.05
    if cfg.overlap_pct >= 10:     recall += 0.02
    if cfg.structure_aware:       recall += 0.09
    if cfg.contextual_prefix:     recall += 0.08
    if cfg.hybrid:                recall += 0.07
    if cfg.reranker:              recall += 0.10
    if cfg.top_k >= 8:            recall += 0.02
    recall += rng.uniform(-0.012, 0.012)

    faith = 0.70
    if cfg.contextual_prefix:     faith += 0.05
    if cfg.hybrid:                faith += 0.03
    if cfg.reranker:              faith += 0.07
    if cfg.strict_citations:      faith += 0.09
    if cfg.top_k >= 8:            faith -= 0.02      # more context, more to drift from
    faith += rng.uniform(-0.010, 0.010)

    return {"recall_at_5": round(min(recall, 0.99), 3),
            "faithfulness": round(min(faith, 0.99), 3)}


def meets_target(scores: dict) -> bool:
    return all(scores[k] >= v for k, v in TARGET.items())


def headroom(scores: dict) -> float:
    """How far from the goal, summed. Lower is better. Used to detect plateau."""
    return sum(max(0.0, v - scores[k]) for k, v in TARGET.items())


# ─────────────────────────────────────────────────────────────────────────────
# 4. DURABLE STATE.  Written after every iteration so the loop can resume.
# ─────────────────────────────────────────────────────────────────────────────

def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text())
    return {"iteration": 0, "config": asdict(Config()), "tried": [],
            "history": [], "best_headroom": None, "since_gain": 0,
            "status": "running", "started_at": _now()}


def save_state(state: dict) -> None:
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, indent=2))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# ─────────────────────────────────────────────────────────────────────────────
# 5. THE LOOP.
# ─────────────────────────────────────────────────────────────────────────────

def run(max_iterations: int = MAX_ITERATIONS) -> dict:
    state = load_state()

    # Terminal vs resumable. Running out of budget is NOT a permanent verdict —
    # re-running with a bigger budget must continue from the checkpoint, not
    # restart. Only success / plateau / out_of_ideas are final.
    TERMINAL = {"success", "plateau", "out_of_ideas"}
    if state["status"] in TERMINAL:
        print(f"Loop already finished: {state['status']}. Use --reset to start over.")
        return state

    if state["status"] == "budget_exhausted":
        if state["iteration"] >= max_iterations:
            print(f"Checkpoint is at iteration {state['iteration']} and the budget "
                  f"is {max_iterations}. Raise it: --max {state['iteration'] + 4}")
            return state
        print(f"Budget raised to {max_iterations}; resuming.")
        state["status"] = "running"

    if state["iteration"] == 0:
        print(f"GOAL  recall@5 >= {TARGET['recall_at_5']}  AND  "
              f"faithfulness >= {TARGET['faithfulness']}")
        print(f"DOORS success | budget({max_iterations}) | plateau({PLATEAU_PATIENCE})\n")
        print(f"{'it':>2}  {'change':<28} {'recall@5':>9} {'faith':>7}  {'gap':>6}")
        print("─" * 60)
    else:
        print(f"Resuming from iteration {state['iteration']} "
              f"(checkpoint: {STATE_PATH.name})\n")

    while True:
        cfg = Config(**state["config"])

        # --- act + observe ---------------------------------------------------
        scores = evaluate(cfg, seed=state["iteration"])
        gap = headroom(scores)
        label = state["tried"][-1] if state["tried"] else "baseline"

        state["history"].append({
            "iteration": state["iteration"], "change": label,
            "config": asdict(cfg), "scores": scores,
            "headroom": round(gap, 4), "at": _now(),
        })

        flag = "✓" if meets_target(scores) else " "
        print(f"{state['iteration']:>2}  {label:<28} "
              f"{scores['recall_at_5']:>9.3f} {scores['faithfulness']:>7.3f}  "
              f"{gap:>6.3f} {flag}")

        # --- progress accounting ---------------------------------------------
        prev = state["best_headroom"]
        if prev is None or gap < prev - MIN_GAIN:
            state["best_headroom"] = gap
            state["since_gain"] = 0
        else:
            state["since_gain"] += 1

        state["iteration"] += 1
        save_state(state)                      # ← checkpoint. survives a kill.

        # --- the three exit doors --------------------------------------------
        if meets_target(scores):
            state["status"] = "success"
            break
        if state["iteration"] >= max_iterations:
            state["status"] = "budget_exhausted"
            break
        if state["since_gain"] >= PLATEAU_PATIENCE:
            state["status"] = "plateau"
            break
        if len(state["tried"]) >= len(LADDER):
            state["status"] = "out_of_ideas"
            break

        # --- plan the next change (ONE knob, so the result is attributable) ---
        name, mutate, why = LADDER[len(state["tried"])]
        state["tried"].append(name)
        state["config"] = asdict(mutate(cfg))
        state["reason"] = why
        save_state(state)

    state["finished_at"] = _now()
    save_state(state)

    print("─" * 60)
    print(f"EXIT: {state['status'].upper()} after {state['iteration']} iterations")
    if state["history"]:
        last = state["history"][-1]["scores"]
        print(f"final  recall@5 {last['recall_at_5']}  faithfulness {last['faithfulness']}")
        print(f"target recall@5 {TARGET['recall_at_5']}  faithfulness {TARGET['faithfulness']}")
    print(f"state  {STATE_PATH}")
    return state


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="delete checkpoint and start fresh")
    ap.add_argument("--max", type=int, default=MAX_ITERATIONS, help="iteration budget")
    a = ap.parse_args()
    if a.reset and STATE_PATH.exists():
        STATE_PATH.unlink()
        print("checkpoint cleared\n")
    run(max_iterations=a.max)
