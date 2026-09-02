# Presenting Complex Technical Work to Jason White

*Written 2026-09-01. Audience: senior full-stack engineer (20+ yrs .NET/React/SQL), learning LLM engineering, software-expert / hardware-casual, reads in a GFM-rendering chat app and keeps an Obsidian vault.*

**Bottom line:** lead with the verdict, not the recap. One screen of scannable state, then links down. Failures get named in the first five lines or the whole document loses credibility. Everything durable goes to Obsidian as an atomic note; everything transient stays in chat and is dated.

---

## 1. Structures worth stealing

| Framework | Core idea | Use it for Jason when… |
|---|---|---|
| **Diátaxis** ([diataxis.fr](https://diataxis.fr)) | Four irreducible doc types: tutorial (learning), how-to (task), reference (facts), explanation (understanding). Never mix two in one note. | Splitting an overnight run into: "how to re-run it" ≠ "what the config keys mean" ≠ "why we chose X". Mixing is the #1 cause of unusable notes. |
| **ADR** ([adr.github.io](https://adr.github.io), [Nygard 2011](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions)) | Immutable, numbered, dated records: Context → Decision → Status → Consequences. Superseded, never edited. | Any irreversible or expensive choice. Survives handover because it captures *the constraints at the time*, which is the part nobody can reconstruct later. |
| **BLUF** (US Army ADP 6-0 briefing convention) | Conclusion and required action in sentence one. | The morning-after report. He should know pass/fail before scrolling. |
| **Inverted pyramid** (journalism) | Most newsworthy first, detail descending; readers may stop anywhere and still be correctly informed. | Ordering the body. Truncation must never change the reader's conclusion. |
| **Progressive disclosure** (Nielsen Norman) | Surface the 20% used 80% of the time; the rest one click away. | The `<details>` block, the drill-down wikilink. |
| **Google style guide** ([developers.google.com/style/highlights](https://developers.google.com/style/highlights)) | Second person, active voice, conditions before instructions, sentence case, unambiguous dates, code font for code, numbered lists only for sequences. | Line-level prose. "To retry, run X" beats "Run X to retry." |
| **Stripe docs** ([stripe.com/docs](https://stripe.com/docs)) | Every concept paired with runnable, copy-pasteable code with real values; two-pane concept/code split. | Never describe a command — print the exact command with real paths. |

---

## 2. The morning-after async report

He wakes, has ~30 seconds of attention, and needs to decide: *is anything on fire, and what do I do first?*

**Lead with, in order:** (1) one-line verdict + confidence; (2) what changed on disk/in the repo; (3) what broke and whether it's blocking; (4) the single decision he must make; (5) drill-down links.

**Reporting failures — the rules that buy trust:**
- Name the failure in the first five lines. A failure discovered at line 90 reads as concealment.
- Failure entries get: what was attempted → exact error → what you tried → current state → your read on cause, labelled as a guess.
- Never dress a workaround as a success. `⚠️ Partial: tests pass but only because retry limit raised to 5` is worth more than a green tick.
- Distinguish **blocked** (needs him), **degraded** (works, ugly), **abandoned** (dropped, with reason).
- Attribute agents by name: "agent-scout gathered sources; agent-builder wrote the migration; agent-builder's first attempt failed on FK ordering."

**Scannable in 30s, drillable for an hour:** status table → per-item bullets (≤2 lines each) → `<details>` for logs/diffs/transcripts → wikilinks to Obsidian. Three depths, never four.

**Cut:** restating the task; "as you requested"; "I hope this helps"; process narration ("I first explored the repo…"); anything the exit code already says; adjectives on your own work (*robust*, *comprehensive*, *seamlessly*).

---

## 3. Diagrams: which earns its place

| Type | Earns its place when | Mermaid? |
|---|---|---|
| **Sequence** | 2+ actors and ordering/async is the point (auth flows, agent hand-offs, retries) | Best-supported; use it |
| **State machine** | An entity has legal/illegal transitions (job status, order lifecycle) | `stateDiagram-v2`, good |
| **ER** | Schema changed, or FK/cardinality is the story | `erDiagram`, adequate |
| **Flowchart** | Branching decision logic. Default to this *last* — it's the diagram people draw when they haven't decided what they're showing | Good, overused |
| **C4** ([c4model.com](https://c4model.com)) L1 Context / L2 Container / L3 Component / L4 Code | L1 for a new system's blast radius; L2 for deploys and process boundaries. L3 rarely, L4 basically never — code is its own diagram | Draw C4 as plain `flowchart` boxes; skip the C4 syntax |

**Rendering reality:** GitHub natively renders Mermaid, GeoJSON/TopoJSON, ASCII-STL in fenced blocks across issues, PRs, wikis, and `.md` files ([docs.github.com/…/creating-diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)). Obsidian renders Mermaid natively too — but the two run **different Mermaid versions**, so newer syntax can render locally and break on GitHub. Test with the ` ```mermaid \n info ``` ` version check.

**Mermaid's limits, honestly:** no manual layout control (dagre will produce crossings you can't fix), labels overflow, wide graphs are unreadable on mobile, styling is fragile, and >~25 nodes is illegible. **Switch to committed SVG when:** you need precise layout, a real architecture poster, annotations/callouts, or the diagram is a durable artefact rather than a throwaway. Commit the source (Excalidraw `.excalidraw.md`, or D2/PlantUML) next to the SVG so it stays editable.

**Rule:** one diagram per note, and it must answer a question the prose can't. A diagram that duplicates a bullet list is padding with extra steps.

---

## 4. Obsidian knowledge-base structure

- **Atomic notes.** One decision, one concept, one phase per note. The test: can the title be a complete claim? `[[ADR-004 Use pgvector over Qdrant]]` — yes. `[[Notes on the database]]` — no.
- **MOC (Map of Content).** A curated index note that links out with one line of *why* per link. Replaces folder hierarchies; a note can live in several MOCs ([dsebastien.net/2022-05-15-maps-of-content](https://www.dsebastien.net/2022-05-15-maps-of-content/)). Every project gets exactly one root MOC.
- **Wikilink hygiene.** Link to note titles, not headings, unless the heading is stable. Use aliases (`[[ADR-004 Use pgvector over Qdrant|pgvector decision]]`) for readable prose. Never link the same target twice in one paragraph. Leave deliberate red links for notes you intend to write — treat them as a TODO queue.
- **Frontmatter convention:**
  ```yaml
  ---
  type: phase-summary        # phase-summary | adr | run-report | reference
  project: llm-rag-pipeline
  phase: 3
  status: complete           # planned | in-progress | complete | blocked | superseded
  date: 2026-09-01
  agents: [scout, builder]
  supersedes: null
  tags: [rag, embeddings]
  ---
  ```
- **Dataview indices.** The MOC body should be generated, not hand-maintained:
  ```dataview
  TABLE phase, status, date FROM #rag
  WHERE type = "phase-summary" SORT phase ASC
  ```
- **Multi-phase without duplication.** Root MOC → phase summary notes → detail notes (ADRs, run reports, references). A phase summary **states outcomes and links**; it never restates an ADR's reasoning. If text would appear in two notes, one of them should be a link. Detail notes are append-only; summaries are rewritten.

---

## 5. Summaries that age well

| Failure mode | Fix |
|---|---|
| Stale status doc — reads authoritative, is six months wrong | Split **durable** (decisions, constraints, schemas → ADRs, never edited) from **transient** (progress, blockers, TODO → dated run reports, expected to rot) |
| "Currently", "recently", "for now" | Absolute dates: *as of 2026-09-01*. Never relative time |
| Undated numbers | `p95 latency 340 ms (measured 2026-09-01, 500-req run, local M2)` — number + when + how |
| Silent supersession | ADRs get `Status: superseded by [[ADR-011]]`; the old one stays readable |
| Unfalsifiable claims | Every claim needs a check: *"verify with `pytest -k retry` (21 pass)"* |

Mark durability explicitly: `**Durable:** chose pgvector.` / `**Transient (2026-09-01):** ingestion at 60%.`

---

## 6. AI-summary anti-patterns

| Anti-pattern | Symptom | Fix |
|---|---|---|
| Restating the prompt | "You asked me to analyse…" | Delete. Start at the answer |
| Padding preambles | "Great question! Let's dive in." | Delete |
| Symmetry bias | Every section exactly 3 bullets regardless of substance | Let length track importance. A phase with one finding gets one bullet |
| Generic advice | "Consider adding error handling" | Name file, line, and the actual failure |
| Hedge stacking | "may potentially in some cases" | One qualifier max, or state your confidence: *high/medium/low* |
| Confident fabrication | Plausible file paths, invented metrics | Only report numbers you produced. Mark inference: *(inferred, not run)* |
| Success theatre | Everything green, no failures listed | If nothing failed in an 8-hour run, say why you believe that |
| Adjective inflation | "robust, comprehensive, seamless" | Delete all three. Show the test count |
| Bullet soup | 40 flat bullets, no ranking | Rank. Top 3 first, rest under `<details>` |
| No attribution | "The work was completed" | "agent-builder wrote it; agent-critic rejected v1 for N+1 queries" |

---

## 7. Template — per-phase summary note (Obsidian)

```markdown
---
type: phase-summary
project: <slug>
phase: 3
status: complete
date: 2026-09-01
agents: [scout, builder, critic]
tags: []
---
# Phase 3 — <outcome as a claim, not a topic>

**Verdict:** shipped / partial / blocked. One sentence. Confidence: high|med|low.

## Durable decisions
- [[ADR-004 Use pgvector over Qdrant]] — chosen for ops simplicity.
- [[ADR-005 Chunk at 512 tokens with 64 overlap]] — beat 1024 on recall@5.

## What changed
| Area | Change | Evidence |
|---|---|---|
| Schema | +`embeddings` table | [[Phase 3 Migration Notes]] |
| API | `/search` now hybrid | `tests/test_search.py` (14 pass) |

## What failed / is unresolved
- **Blocked:** reranker OOMs at batch 32 → dropped to 8 (−40% throughput). Cause: guess, untested. Owner: you.

## Diagram
<one Mermaid diagram that prose can't replace>

## Drill down
- [[Phase 3 Run Report 2026-09-01]] · [[Phase 3 Benchmarks]] · [[Phase 4 Plan]]

## Transient (as of 2026-09-01)
- Ingestion 60% of corpus; ETA 2 nights.
```

## 8. Template — morning-after report (chat)

```markdown
**Overnight run 2026-08-31 22:10 → 2026-09-01 05:40 (7h30m). Verdict: partial — 4/5 phases done, reranker blocked. One decision needed from you.**

**Decide:** accept batch-8 reranker (−40% throughput) or swap model? Blocks Phase 5.

| # | Phase | Agent | Result | Detail |
|---|---|---|---|---|
| 1 | Ingest | scout | ✅ 12.4k docs | [[…]] |
| 4 | Rerank | builder | ❌ OOM @ batch 32 | below |

### Failures
- **Rerank OOM** — `torch.cuda.OutOfMemoryError` at batch 32. Tried 16 (OOM), 8 (works). State: running degraded. My read: activation memory, *not verified*.

### Notes written
- [[Phase 3 Summary]] · [[ADR-004 Use pgvector over Qdrant]]

<details><summary>Full log, diffs, commands</summary>…</details>
```

**Non-negotiables:** dates absolute · failures in the first five lines · agent names attached to work · every claim carries its check · nothing said twice, only linked.

---
**Sources:** [diataxis.fr](https://diataxis.fr) · [adr.github.io](https://adr.github.io) · [cognitect.com/blog/2011/11/15/documenting-architecture-decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) · [developers.google.com/style/highlights](https://developers.google.com/style/highlights) · [stripe.com/docs](https://stripe.com/docs) · [docs.github.com/…/creating-diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) · [c4model.com](https://c4model.com) · [mermaid.js.org](https://mermaid.js.org) · [help.obsidian.md/plugins/canvas](https://help.obsidian.md) · [dsebastien.net/2022-05-15-maps-of-content](https://www.dsebastien.net/2022-05-15-maps-of-content/) · [nngroup.com/articles/progressive-disclosure](https://www.nngroup.com/articles/progressive-disclosure/)