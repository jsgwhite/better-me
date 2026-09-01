# Long-Running Agent Programming: A Technical Brief

For engineers who already live in Claude Code, subagents, cron and MCP — this is the formal vocabulary for what you're already doing, plus the parts you're probably missing.

---

## 1. Loop Anatomy

Every agent is a control loop over a stochastic policy. The canonical cycle is **perceive → plan → act → observe**, but the named variants differ in *where* deliberation happens:

| Pattern | Shape | Strength | Failure mode |
|---|---|---|---|
| **ReAct** ([2210.03629](https://arxiv.org/abs/2210.03629)) | interleaved thought→action→observation, replanned every step | adaptive, grounded, low ceremony | no global plan; drifts on 50+ step tasks |
| **Plan-and-Execute** ([LangChain](https://www.langchain.com/blog/planning-agents)) | plan once, execute steps with a cheap model, replan on failure | cheaper, auditable plan artifact, parallelisable | brittle plans; replanning cost |
| **Reflexion / self-critique** ([2303.11366](https://arxiv.org/abs/2303.11366)) | act → evaluate → write verbal self-feedback to memory → retry | large gains when an *external* signal grades the attempt | degenerates to self-congratulation without a real evaluator |
| **Orchestrator–worker** ([Anthropic](https://www.anthropic.com/engineering/building-effective-agents)) | lead agent decomposes, subagents execute in isolated contexts | context isolation, parallelism | coordination overhead, token multiplier |

Anthropic's guidance is blunt: **find the simplest thing that works** — a single augmented LLM loop beats a multi-agent graph until you can prove otherwise (https://www.anthropic.com/engineering/building-effective-agents).

### Why the naive `while True:` fails

- **Context rot.** Model accuracy degrades non-uniformly as input tokens grow — Chroma's study shows this on tasks far simpler than needle-in-haystack (https://research.trychroma.com/context-rot). Anthropic frames it as a finite **attention budget**: every token spent depletes it. A loop that appends every observation is a machine for burning that budget.
- **Error compounding.** With per-step reliability *p* over *n* steps, success ≈ *pⁿ*. At p=0.99, a 300-step run succeeds ~5% of the time. Long horizons require *error correction* per step, not merely good steps.
- **Goal drift.** After compaction or a long tool detour, the original objective becomes the least-recently-attended text. Mitigation: re-inject an immutable goal/constraints block every turn, and keep a durable plan file the agent must re-read.
- **No progress signal.** A naive loop cannot distinguish "working" from "thrashing." You need a monotone progress metric (tests passing, items written, budget consumed) plus a stall detector.

---

## 2. Context Engineering for Long Horizons

Anthropic's *Effective context engineering for AI agents* is the reference text (https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents). Core principle: **the smallest set of high-signal tokens that maximises the chance of the desired outcome.** Four techniques:

1. **Compaction.** At a threshold (e.g. 80% of window), summarise the transcript into a structured artifact — decisions made, files touched, open questions, next action — and restart the loop from it. Tune what you *discard* as hard as what you keep; drop raw tool payloads, keep architectural decisions. This is what Claude Code's `/compact` does; the discipline is doing it *deliberately* with a schema rather than free-form prose.
2. **Structured note-taking / files as memory.** Persist state outside the window: `PLAN.md`, `NOTES.md`, `progress.jsonl`. The filesystem is unbounded, greppable, diffable, and survives process death. This is the single highest-leverage move for hours-to-days runs.
3. **Sub-agent context isolation.** Spawn a subagent with a narrow brief; it burns 50k tokens exploring and returns 1k of distilled result. The lead agent's context stays clean. Anthropic reports substantial gains over single-agent on research tasks (https://www.anthropic.com/engineering/multi-agent-research-system). Hermes subagents are exactly this primitive.
4. **Just-in-time retrieval.** Don't pre-load context; give the agent *identifiers* (paths, IDs, queries) and let it pull data at the moment of need. Progressive disclosure beats RAG-stuffing: metadata (filename, timestamp, size) carries signal, and the agent's own navigation builds a working relevance model. Corollary — tool design matters: token-efficient, unambiguous, non-overlapping tools (https://www.anthropic.com/engineering/writing-tools-for-agents). MCP servers returning 40k-token blobs are an anti-pattern; prefer code-execution over raw tool result dumps.

**Memory taxonomy:** working (context window) · episodic (transcript/summaries) · semantic (vector or file KB) · procedural (skills, CLAUDE.md, learned playbooks). Long-running agents need all four; most homegrown loops only have the first.

---

## 3. Durable Execution

A multi-hour agent is a **long-running workflow with non-deterministic steps and expensive, non-idempotent side effects**. That is a solved distributed-systems problem, and the solution is durable execution: persist an event log of every step; on crash, replay the log to rebuild state and resume at the first incomplete step. Requirements: deterministic orchestration code, side effects wrapped in retryable/journaled *steps*, and an idempotency strategy.

Why agents specifically need it: runs outlive process lifetimes and rate limits; LLM calls fail transiently at 1–5%; steps cost real money so re-running from zero is expensive; and human-in-the-loop approval means suspending for hours or days.

| System | Model | Fit for agents |
|---|---|---|
| **Temporal** (https://temporal.io/blog/durable-execution-meets-ai-why-temporal-is-the-perfect-foundation-for-ai) | workflows + activities, replay-based, external cluster | heaviest, most battle-tested; best for enterprise agents with SLAs, signals for HITL |
| **Restate** (https://docs.restate.dev/ai/patterns/durable-agents) | durable RPC/handlers, single binary, journal-based | lowest-friction durable *loop*; explicitly ships agent patterns |
| **Inngest** (https://www.inngest.com/docs/learn/durable-agents) | event-driven `step.run()`, serverless-native | fits Vercel/Lambda deploys; AgentKit adds networks/routers |
| **DBOS** (https://docs.dbos.dev/) | library, state in Postgres, no separate server | least operational overhead; nice for solo devs already running Postgres |
| **LangGraph persistence** (https://docs.langchain.com/oss/python/langgraph/persistence) | checkpointer saves graph state per super-step; threads, time-travel, interrupts | in-framework; gives resume, HITL interrupts, and branch-from-checkpoint for free |

**Rule of thumb:** if your agent's expected run time exceeds the p99 uptime of the process running it, you need checkpointing. Everything longer than ~20 minutes qualifies. PydanticAI is notable for making durability pluggable across Temporal/DBOS/Restate (https://pydantic.dev/docs/ai/capabilities/durable_execution/overview/).

---

## 4. Orchestration Frameworks (2026)

| Framework | Lang | Core abstraction | Actually good for | Watch out |
|---|---|---|---|---|
| **LangGraph** | Py/TS | stateful graph, checkpointer | complex branching, HITL interrupts, time-travel debugging; the default for durable agent graphs | verbose; LangChain ecosystem gravity |
| **CrewAI** | Py | roles/tasks/crews + Flows | fast prototyping of role-play pipelines; readable demos | weak long-horizon state; Flows added to compensate |
| **AutoGen / AG2 → MS Agent Framework** | Py/.NET | conversational multi-agent | research on emergent multi-agent dialogue; enterprise .NET | governance churn; durability still debated (github.com/microsoft/agent-framework/discussions/1092) |
| **OpenAI Agents SDK** | Py/TS | agents + handoffs + guardrails + sessions (https://openai.github.io/openai-agents-python/) | minimal, low-ceremony production loops with built-in tracing | OpenAI-centric; thin on durability |
| **Google ADK** | Py/Java | agent hierarchies, deployable to Vertex/Agent Engine (https://github.com/google/adk-docs) | GCP-native, managed sessions/memory | cloud lock-in gradient |
| **Mastra** | TS | agents + workflows + memory + evals (https://mastra.ai) | full-stack TS teams; best-in-class DX and local playground | younger ecosystem |
| **PydanticAI** | Py | typed agents, validated outputs, pluggable durability | type-safe production Python; structured outputs you can actually assert on | fewer batteries for multi-agent topologies |
| **Claude Agent SDK** | Py/TS | the Claude Code harness as a library — file tools, subagents, hooks, auto-compaction (https://docs.claude.com/en/docs/agent-sdk/subagents) | coding/computer-use agents where filesystem-as-memory and subagent isolation are the whole point | Claude-only; opinionated loop |

**Selection heuristic:** need arbitrary control flow + resume → LangGraph. Need it durable across infra failure → wrap in Temporal/Restate/DBOS. Need a coding agent → Claude Agent SDK. Need typed outputs → PydanticAI. Need TypeScript → Mastra. Need a demo by Friday → CrewAI.

---

## 5. Verification & Harness Design

**The rule: never trust the self-report.** LLMs are trained to produce plausible completion narratives; "I've fixed the bug and all tests pass" is a *token sequence*, not evidence. Every long-running agent needs a **machine-checkable success signal** external to the model:

- Compiler/type-checker exit code, test suite results, linter, schema validation.
- Golden-file diffs, property-based tests, invariant assertions.
- SWE-bench is the archetype: the harness applies the patch in a container and runs FAIL_TO_PASS / PASS_TO_PASS tests — the agent never grades itself (https://www.swebench.com/SWE-bench/reference/harness/).

Harness design principles: (a) the verifier runs in a sandbox the agent cannot edit; (b) reward-hacking defence — check that the agent didn't delete the failing test or `except: pass`; (c) reflection loops only work when fed a *real* signal (Reflexion's gains come from environment feedback, not introspection); (d) build a regression eval set of 20–50 recorded task instances and run it on every prompt/tool change; (e) LLM-as-judge is acceptable only for subjective dimensions, and must itself be calibrated against human labels.

---

## 6. Observability & Cost Control

Instrument with **OpenTelemetry GenAI semantic conventions** (`gen_ai.*` spans) so traces are portable across LangSmith, Langfuse, Datadog, Arize, Braintrust (https://opentelemetry.io/blog/2025/ai-agent-observability). One trace per run; one span per step, tool call, and subagent, carrying token counts and cost.

Minimum viable control plane for a multi-hour run:

| Control | Implementation |
|---|---|
| Hard budget | token/dollar ceiling; abort or escalate on breach |
| Step ceiling | max iterations + max wall-clock |
| Loop/thrash detection | hash the last *k* (action, observation) pairs; break on repetition |
| Progress metric | monotone counter; kill if flat for *n* steps |
| Model routing | cheap model for extraction/classification, frontier for planning |
| Prompt caching | stable system prompt + tool defs prefix — often 5–10× cost reduction |
| Kill switch | external flag the loop checks each iteration |
| Audit log | append-only JSONL of every action, replayable |

Self-hosted Langfuse vs hosted LangSmith is the usual build/buy axis; both ingest OTel now.

---

## 7. Learning Ladder — Five Exercises, Five Artifacts

1. **Bare ReAct loop, no framework** (~200 LOC). Tool registry, JSON tool-calling, transcript, step ceiling. Solve 10 file-manipulation tasks. *Artifact: a repo + a README documenting exactly where it breaks.*
2. **Add context engineering.** Same loop + compaction at 80% window + `NOTES.md` external memory + just-in-time file retrieval. Measure task success and token use before/after. *Artifact: a benchmark writeup with the delta.*
3. **Make it durable.** Port to LangGraph with a Postgres checkpointer, or wrap in DBOS/Restate. Kill the process mid-run; prove it resumes. Add a human-approval interrupt. *Artifact: a demo repo with a documented crash-resume trace.*
4. **Build the harness.** A nightly cron agent that fixes real issues in one of your repos, verified only by tests-pass + CI green, plus a 25-case regression eval and an anti-reward-hacking check. *Artifact: merged PRs authored by your agent, and an eval dashboard.*
5. **Multi-hour orchestrator–worker with full telemetry.** Lead agent + isolated subagents, OTel traces to Langfuse, budget caps, thrash detection, model routing. Run it for 6+ hours on a real research or migration task. *Artifact: a public trace + cost/quality postmortem.*

**Key sources:** Anthropic context engineering & building effective agents; Chroma context-rot; ReAct (2210.03629); Reflexion (2303.11366); LangGraph persistence docs; Temporal/Restate/Inngest/DBOS durable-agent docs; SWE-bench harness; OpenTelemetry GenAI conventions.