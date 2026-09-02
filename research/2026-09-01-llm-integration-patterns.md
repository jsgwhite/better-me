# Integrating LLMs into a Web App — 2026 Field Guide

*For a senior .NET/React/Node engineer. No frameworks required. Mental model first: an LLM call is a **stateless HTTP POST that returns tokens**. Everything else — RAG, MCP, agents — is plumbing you already know how to build.*

---

## 1. RAG, end to end

RAG = *retrieve relevant text with normal search, paste it into the prompt, ask the model to answer only from it*. It is a **search problem wearing an AI hat**. Your SQL background is the advantage here, not a gap.

### Pipeline
`ingest → chunk → embed → index → (hybrid retrieve → rerank) → prompt assembly → generate with citations → eval`

### Chunking

| Strategy | How | Use when |
|---|---|---|
| Fixed-token + overlap | 400–800 tok, 10–15% overlap (`tiktoken`, `js-tiktoken`) | Baseline. Start here, always. |
| Structure-aware | Split on Markdown headings / HTML `<section>` / code AST (`unstructured`, `langchain-text-splitters`) | Docs, wikis, repos. Usually the single biggest quality win. |
| Semantic | Embed sentences, cut at cosine-distance spikes | Prose with no headings; costly, marginal gains |
| Late chunking / contextual retrieval | Prepend an LLM-written 1-line "this chunk is from X, about Y" to each chunk before embedding | Best measured accuracy win in practice; costs one cheap LLM call per chunk |

Always store `doc_id, chunk_id, ordinal, heading_path, url, tenant_id` alongside. Retrieval without metadata filtering is a security bug waiting to happen in multi-tenant apps — **filter by tenant in SQL, never in the prompt.**

### Embedding models (2026)

| Model | Dim | Ctx | ~$/1M tok | Notes |
|---|---|---|---|---|
| OpenAI `text-embedding-3-small` | 1536 | 8k | $0.02 | Safe default, everything integrates with it |
| `text-embedding-3-large` | 3072 | 8k | $0.13 | Better, Matryoshka-truncatable |
| Voyage `voyage-3-large` / v4 | 1024–2048 | 32k | $0.06–0.18 | Top-tier retrieval quality; domain variants (`voyage-law-2`, `voyage-code`) |
| Cohere `embed-v4` | 1024 | short | ~$0.10 | Strong, multimodal |
| Gemini `embedding-001` | 3072 flex | 2k | $0.15 | Strong general |
| Qwen3-Embedding-8B, BGE-M3, `jina-embeddings-v3` | var | 8–32k | $0 self-host | Apache-2.0; run on your own GPU/Ollama |

Matryoshka (MRL) models let you truncate 3072→512 dims and keep ~98% quality — 6× cheaper index. **Changing embedding model = re-embedding your whole corpus.** Store the model name per row and version your index.

### Vector store

| | pgvector | Chroma | Pinecone |
|---|---|---|---|
| Ops | It's just Postgres | `pip install`, or Chroma Cloud | Fully managed only |
| Index | HNSW + IVFFlat, `halfvec`/quantization | HNSW | Proprietary serverless |
| Hybrid | Native FTS (`tsvector`) + `sparsevec` (HNSW capped at 1000 nonzeros) | Weak | Dense + sparse + rerank built in |
| Ceiling | Comfortable to ~10–20M vectors | <1M | Billions |
| Cost | Your existing DB (~$50–120/mo) | ~$0–80 | ~$70+ Starter, ~$140–220/mo at 10M vec/5M queries |

**Opinion: use pgvector.** You already have Postgres, transactions, joins, row-level security, and backups. One store for business data *and* vectors means your authorization filter is a `WHERE` clause, not a distributed-systems problem. Reach for Qdrant/Pinecone only past ~20M vectors or when you need heavy multi-tenant sharding. Chroma is for the notebook, not production.

### Hybrid search + reranking (this is where accuracy comes from)

Pure vectors miss SKUs, error codes, names, acronyms. Run both and fuse with **Reciprocal Rank Fusion** — 15 lines of code, no tuning:

```sql
WITH vec AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> $1) rank
  FROM chunks WHERE tenant_id = $3 ORDER BY embedding <=> $1 LIMIT 50),
bm AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(tsv, q) DESC) rank
  FROM chunks, plainto_tsquery('english',$2) q
  WHERE tenant_id=$3 AND tsv @@ q LIMIT 50)
SELECT id, SUM(1.0/(60+rank)) score FROM (
  SELECT * FROM vec UNION ALL SELECT * FROM bm) u
GROUP BY id ORDER BY score DESC LIMIT 25;
```

Then **rerank** the top ~25–50 with a cross-encoder — Cohere Rerank 3.5, Voyage `rerank-2.5`, or self-hosted `BAAI/bge-reranker-v2-m3` — and keep the top 5–8. Reranking is typically a bigger accuracy jump than upgrading your embedding model, for ~$2/1k searches.

### Citation & grounding
Don't ask for prose citations. Ask for **structured output with chunk IDs**, then resolve IDs to URLs server-side and *drop any ID the model invented*:

```
[1] (chunk_id=c_88f2) <text>
...
Answer ONLY from the sources. Cite as [n]. If insufficient, say "I don't know."
```
Schema: `{answer: string, citations: [{marker:int, chunk_id:string}]}`. Post-validate that every `chunk_id` was actually in context. That single check kills most hallucination complaints.

### When RAG is the WRONG tool

| Situation | Do this instead |
|---|---|
| Corpus < ~200k tokens and stable | **Long context + prompt caching.** Paste it all. Cached input is ~10% price. Simpler, more accurate. |
| Question needs aggregation ("how many orders last quarter") | **Text-to-SQL / tool call.** Vector search cannot count. |
| You need a *format, tone, or taxonomy* learned | Fine-tune / LoRA, or few-shot examples |
| Data changes per-request and is small | Just fetch it in code and inject it |
| Domain vocabulary the model has never seen | Fine-tune + RAG (RAG alone won't fix unknown jargon) |

Rule of thumb: **RAG adds knowledge; fine-tuning adds behavior.** They are not alternatives.

---

## 2. MCP (Model Context Protocol)

MCP is **JSON-RPC 2.0 over stdio or HTTP that standardizes how an LLM host discovers and invokes your capabilities.** It is *not* a new way to talk to models. Think "LSP, but for tools instead of editors," or "OpenAPI for agents."

- **Host/Client**: Claude Desktop, Cursor, VS Code, your own agent loop. Client speaks MCP.
- **Server**: your process, exposing capabilities.
- **Transports**: `stdio` (server is a subprocess; local, no auth needed, trivially fast) vs **Streamable HTTP** (one POST endpoint returning `application/json` *or* `text/event-stream`; remote, OAuth 2.1). The **2026-07-28 spec revision made the core stateless** — it removed the GET SSE stream, removed protocol-level sessions/`Mcp-Session-Id`, added a required `MCP-Protocol-Version` header, header-based routing, and cacheable list results. That change is what makes MCP servers deployable behind an ordinary load balancer, like any stateless REST service. ([spec](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), [announcement](https://blog.modelcontextprotocol.io/posts/2026-07-28/))

| Primitive | Controlled by | Analogy |
|---|---|---|
| **Tool** | Model | `POST` — a side-effecting function the LLM chooses to call |
| **Resource** | App/client | `GET` — addressable read-only context (`file://`, `db://orders/42`) |
| **Prompt** | User | A parameterized template the user picks from a slash-menu |

**Relationship to function calling:** identical semantics. Function calling is *your code* handing a JSON-Schema tool list to *your* model call. MCP is *a wire protocol* for discovering those tools from a separate process at runtime.

**When to build an MCP server for your own app:** only when a **third-party host** must reach your capabilities — you want Claude/Cursor/ChatGPT users to query your SaaS, or you want internal tools shared across many agents/teams. **If your React app calls your Node backend which calls the model, do NOT add MCP.** Just define tools with Zod and execute them in-process; MCP would add a hop, a serialization layer, and an auth surface for zero benefit. Build the plain functions first, and wrap them in `@modelcontextprotocol/sdk` later if a host needs them — the tool bodies are the same code either way.

---

## 3. Prompting vs RAG vs LoRA vs full fine-tune

| | Prompt eng. | RAG | LoRA / QLoRA | Full FT |
|---|---|---|---|---|
| Fixes | Format, reasoning, tone | Missing/fresh facts | Style, schema fidelity, latency/cost of a small model | Deep domain shift |
| Data needed | 5–20 examples | Your docs | **500–10,000** clean pairs | 100k+ |
| Effort | Hours | Days–weeks | Days + a labeled dataset you probably don't have | Weeks + real ML |
| Cost (2026) | ~$0 | Embedding + storage + rerank | **$5–150** of GPU for a 7–14B QLoRA | $1k–$50k+ |
| Tooling | Any SDK | pgvector + Cohere rerank | **Unsloth** (fastest, single GPU, free Colab), **Axolotl** (YAML configs, multi-GPU), **HF PEFT/TRL**, **Together**/**OpenPipe** (managed, hosted serving) | Axolotl/Together, 8×H100 |
| Iteration | Seconds | Minutes | Hours | Days |

```yaml
# axolotl lora.yml — the whole thing
base_model: meta-llama/Llama-3.1-8B-Instruct
adapter: lora
lora_r: 32
lora_alpha: 16
datasets: [{ path: data.jsonl, type: sharegpt }]
num_epochs: 3
optimizer: adamw_bnb_8bit
# axolotl train lora.yml
```

**Honest advice: as a solo learner, do NOT fine-tune yet.** Not because it's hard — Unsloth makes a QLoRA run a 30-minute Colab notebook — but because you almost certainly lack the two things that matter: **≥500 high-quality, consistent input/output pairs** and **an eval set to prove it helped**. Without evals, you cannot tell a fine-tune from a regression. 90% of "we need to fine-tune" turns out to be a bad prompt, missing retrieval, or the wrong model tier. Do fine-tune when: (a) prompt+RAG is measurably good but *too slow or too expensive*, and you want to distill a frontier model's outputs into a 7B; (b) you need rigid output style no prompt reliably produces; (c) you have real production logs to train on (OpenPipe's whole pitch). Do it *after* you have evals. ([Unsloth guide](https://unsloth.ai/docs/get-started/fine-tuning-llms-guide))

---

## 4. Production plumbing

**Structured outputs.** As of 2026 OpenAI, Anthropic and Google all do **grammar-constrained decoding** against JSON Schema — not "please return JSON." This is your API boundary; treat model output like untrusted form input.
- Node/TS: **Vercel AI SDK** `Output.object({ schema: z.object({...}) })` with `streamText`, giving `partialOutputStream` for progressive UI. Caveat: Anthropic rejects constraint keywords OpenAI accepts (`minItems`, `minimum`) — strip them ([issue](https://github.com/vercel/ai/issues/13355)).
- Python: **Pydantic AI** or **Instructor** (`response_model=MyModel`, auto-retries on validation failure).
- OpenAI strict mode requires `additionalProperties:false` and *every* field in `required` — model optionality as `.nullable()`, not `.optional()`.

**Streaming.** SSE from your Node/.NET endpoint → React. Use AI SDK's `toUIMessageStreamResponse()` + `useChat`, or hand-roll `text/event-stream`. Non-obvious requirements: disable proxy buffering (`X-Accel-Buffering: no`), propagate `AbortSignal` on client disconnect so you stop paying for tokens, and persist the assistant message in `onFinish` (not on the client).

**Prompt versioning.** Prompts are code. Put them in the repo as files with a semver/hash, or in Langfuse's prompt registry with labels (`production`/`staging`). Log the prompt version ID on every trace so you can attribute a quality regression to a diff.

**Evals.** Non-negotiable, and the actual skill that separates people who ship. Build a golden set of 30–100 `{input, expected/rubric}` cases *before* optimizing. Run in CI.
- **promptfoo** — YAML-driven, best CI ergonomics, model-vs-model comparison. Start here.
- **DeepEval** — pytest-style, RAG-specific metrics (faithfulness, contextual precision/recall, answer relevance).
- **Ragas** — retrieval metrics specifically.
- **Braintrust** — hosted datasets, scoring, playground.
Retrieval evals (`recall@k`, `nDCG@10`) matter more than answer evals: if the right chunk isn't in context, no prompt can save you.

**Tracing / cost.** Instrument with **OpenTelemetry GenAI semantic conventions** (`gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.tool.name`, `gen_ai.conversation.id`) and export OTLP. Then the backend is a swappable detail — Langfuse (OTLP at `/api/public/otel`), Arize Phoenix, Datadog LLM Obs, LangSmith all ingest it. Vendor decorators (`@traceable`, Braintrust loggers) lock your schema in; the 2026 consolidation (ClickHouse acquired Langfuse) is a good reason to instrument to the standard. Store `input_tokens, output_tokens, cached_tokens, model, cost_usd, user_id, tenant_id` in **your own Postgres table** too — that's your chargeback/rate-limit source of truth, and it's a `GROUP BY`. Enable **prompt caching** (system prompt + retrieved docs first, volatile content last); ~90% discount on cached prefixes is usually the single biggest cost lever.

**Guardrails & PII.** Layered, in your code, not in the prompt: (1) input — length caps, per-tenant rate/spend limits, PII detection & redaction with **Microsoft Presidio** before anything leaves your VPC; (2) prompt — clearly delimit untrusted retrieved text and state it is data, never instructions; (3) output — schema validation, allowlist for links/citations, moderation API, and **never let a model-emitted string reach SQL, shell, or an unparameterized HTTP call**. Treat every tool the model can invoke as an unauthenticated public endpoint: authorize with the *user's* session, not a service account. Prompt injection is unsolved — architect so a successful injection can't do anything worse than produce bad text.

---

## 5. Learning order (smallest project per concept)

| # | Concept | Smallest project | Done when |
|---|---|---|---|
| 1 | Raw API + tokens | Node script → `chat.completions`, print token counts & cost | You can predict a call's cost |
| 2 | Structured output | Zod schema extracting `{name, email, intent}` from a support email | 100/100 parse without try/catch |
| 3 | Streaming | React page, SSE, cancel button that actually aborts | Tokens render live; abort stops billing |
| 4 | Tool calling | Two tools: `getOrder(id)`, `searchDocs(q)`; hand-write the while-loop agent | You understand the loop is ~40 lines |
| 5 | Evals | promptfoo on 30 cases from #2 in CI | A bad prompt change fails the build |
| 6 | RAG v1 | 50 Markdown docs → pgvector, fixed chunks, top-5, cited answers | Answers cite real chunk IDs |
| 7 | RAG v2 | Add BM25 + RRF + Cohere rerank; measure recall@5 before/after | You have a number, not a vibe |
| 8 | Tracing | Langfuse or Phoenix via OTLP over #7 | You can click a bad answer → see its chunks |
| 9 | MCP | Wrap #4's tools in an MCP stdio server; connect Claude Desktop | You can articulate why your web app doesn't need it |
| 10 | Fine-tune (optional) | Unsloth QLoRA on 500 pairs distilled from #2, eval vs base | You can prove it won *or* honestly that it didn't |

**Sources:** [MCP spec 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) · [MCP release notes](https://blog.modelcontextprotocol.io/posts/2026-07-28/) · [Vercel AI SDK structured data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data) · [OpenAI Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs) · [pgvector](https://github.com/pgvector/pgvector) · [embedding model comparison](https://www.premai.io/blog/best-embedding-models-for-rag-2026-ranked-by-mteb-score-cost-and-self-hosting) · [vector DB comparison 2026](https://heycc.cn/en/posts/vector-database-comparison-2026) · [Unsloth fine-tuning guide](https://unsloth.ai/docs/get-started/fine-tuning-llms-guide) · [Axolotl](https://github.com/axolotl-ai-cloud/axolotl) · [promptfoo](https://www.promptfoo.dev/) · [DeepEval](https://github.com/confident-ai/deepeval) · [Langfuse](https://langfuse.com/) · [OTel GenAI semconv](https://opentelemetry.io/docs/specs/semconv/gen-ai/) · [Presidio](https://microsoft.github.io/presidio/) · [Instructor](https://python.useinstructor.com/)
