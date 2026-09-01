# better-me — Master Plan

*Written 2026-09-01. Supersedes nothing; superseded by the code once code exists.*

**Read first:** the four briefs in `research/`. This plan is the decision layer
on top of them. Where this plan and a brief disagree, this plan wins — it has
made a choice the brief only surveyed.

---

## 0. What this actually is

Two things at once, and the order matters:

1. **Primarily:** a curriculum. A vehicle for learning production LLM
   engineering — RAG, evals, guardrails, structured outputs, MCP, privacy,
   agent loops. The learning goals drive the build order, not the product's
   feature appeal.
2. **Secondarily:** a modality-driven self-reflection app.

If a feature is fun but teaches nothing new, it goes to the bottom of the
backlog. If a boring feature (eval harness, trace plumbing) teaches the rarest
skill on the target job description, it goes near the top.

### The four core decisions, made up front

| # | Decision | Why |
|---|---|---|
| **D1** | **A "modality" is a state machine + a technique library + a retrieval corpus + a system prompt — NOT a model that has "read a book".** | See §2. This is the single most important architectural insight in the project and the thing most naive clones get wrong. |
| **D2** | **RAG, not fine-tuning, for modality knowledge.** Fine-tuning is deferred to Phase 6 and only as a measured experiment. | "RAG adds knowledge; fine-tuning adds behaviour." You need knowledge. You also lack the 500+ clean pairs and — critically — the evals to prove a fine-tune helped. |
| **D3** | **Artefacts are first-class database rows with schemas, not chat messages.** | This is what makes the app worth building and forces you to learn structured outputs properly. A thought record is a typed object, not a paragraph. |
| **D4** | **Safety is a separate deterministic layer that can override the model, shipped with the first conversation.** | Every turn passes a risk classifier that runs outside the LLM. Non-negotiable, non-deferrable. |

### Hard non-goals (legal, not stylistic)

- Never call it therapy. Never call the assistant a therapist. Never imply a
  licence. *(Illinois WOPR Act and Nevada AB 406 make this illegal, not just
  unwise — `research/2026-09-01-ai-therapy-landscape.md` §4.)*
- Never make a disease claim ("reduces depression"). That converts a hobby
  project into an unapproved medical device.
- Never let the LLM score a questionnaire or decide a risk level.
- No real vulnerable users. No minors. Solo + consenting adult testers only.
- No streaks, no engagement optimisation, no attachment mechanics.

---

## 1. Domain model

```
User
 └── Intervention          (a course of work in ONE modality)
      ├── modality_id      → Modality (Jungian, CBT, DBT, behavioural, ACT)
      ├── Session[]        (one conversation, has phases, has a beginning and end)
      │    ├── Turn[]      (message + risk assessment + retrieved chunks)
      │    └── Artefact[]  (produced during or after the session)
      └── Artefact[]       (also directly owned — goals span sessions)

Modality
 ├── phases[]              (the state machine: check-in → agenda → work → summary → homework)
 ├── techniques[]          (thought record, active imagination, chain analysis, values card sort)
 ├── artefact_types[]      (which schemas this modality can emit)
 └── SourceDocument[]      (the RAG corpus — the "here is an ebook" feature)
      └── Chunk[]          (embedding + tsvector + heading_path + citation metadata)
```

### Schema sketch (Postgres / Supabase)

```sql
-- Modality definitions are CONFIG, not user data. Seeded, versioned in git.
create table modalities (
  id text primary key,                 -- 'jungian' | 'cbt' | 'dbt' | 'behavioural' | 'act'
  display_name text not null,
  description text not null,
  phase_spec jsonb not null,           -- the state machine
  system_prompt_ref text not null,     -- file path + hash, versioned in repo
  enabled boolean default false
);

create table interventions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users,
  modality_id text not null references modalities,
  title text not null,
  focus text,                          -- "what brought you here" (encrypted)
  status text not null default 'active',   -- active | paused | closed
  created_at timestamptz default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references interventions on delete cascade,
  user_id uuid not null,               -- denormalised for RLS
  ordinal int not null,
  phase text not null default 'check_in',
  status text not null default 'open', -- open | complete | abandoned
  summary_ciphertext bytea,            -- deterministic post-session summary
  opened_at timestamptz default now(),
  closed_at timestamptz
);

create table turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions on delete cascade,
  user_id uuid not null,
  role text not null,                  -- user | assistant | system
  content_ciphertext bytea not null,   -- AES-256-GCM, AAD = turn id
  risk_level text not null,            -- none | low | elevated | crisis
  risk_scores jsonb,                   -- classifier output, for eval replay
  retrieved_chunk_ids text[],          -- provenance: what was in context
  prompt_version text,                 -- attribute regressions to a diff
  model text, input_tokens int, output_tokens int, cost_usd numeric,
  created_at timestamptz default now()
);

-- THE feature that makes this worth building
create table artefacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  intervention_id uuid not null references interventions on delete cascade,
  session_id uuid references sessions,   -- nullable: some are cross-session
  type text not null,                    -- see artefact type registry below
  schema_version int not null default 1,
  title text not null,
  body jsonb not null,                   -- typed, schema-validated payload
  status text default 'active',          -- active | completed | archived
  due_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- The "learn from this book" corpus
create table source_documents (
  id uuid primary key default gen_random_uuid(),
  modality_id text references modalities,
  title text not null, author text, source_url text,
  licence text not null,                 -- REQUIRED. see §2.3
  ingest_status text default 'pending',
  created_at timestamptz default now()
);

create table chunks (
  id text primary key,                   -- 'c_' || short hash, cited by the model
  document_id uuid not null references source_documents on delete cascade,
  modality_id text not null,
  ordinal int not null,
  heading_path text,
  content text not null,                 -- NOT encrypted: this is published material
  embedding vector(1536),
  embedding_model text not null,         -- you WILL change models; version the index
  tsv tsvector generated always as (to_tsvector('english', content)) stored
);
```

**Note the asymmetry, it is deliberate:** `chunks.content` is plaintext (it is
someone's published book), while every byte the *user* writes is encrypted.
That split is the whole privacy design in one line.

### Artefact type registry

Each is a Zod/Pydantic schema. This is where you learn structured outputs.

| Type | Modality | Payload shape |
|---|---|---|
| `thought_record` | CBT | situation, automatic thought, emotion+intensity, evidence for/against, balanced thought, re-rated intensity |
| `behavioural_experiment` | CBT | prediction, experiment, outcome, learning |
| `chain_analysis` | DBT | vulnerability, prompting event, links[], problem behaviour, consequences, repairs |
| `skills_practice_log` | DBT | skill, situation, effectiveness 0-10 |
| `values_card_sort` | ACT | ranked values[], chosen committed action |
| `defusion_exercise` | ACT | fused thought, defusion technique, after-state |
| `dream_log` | Jungian | narrative, figures[], affect, amplifications[], associations[] |
| `active_imagination` | Jungian | dialogue turns[], figure, insight |
| `abc_log` | Behavioural | antecedent, behaviour, consequence, function hypothesis |
| `activity_schedule` | Behavioural | slots[], predicted vs actual mastery/pleasure |
| `goal` | all | statement, measure, target date, check-ins[] |
| `task` | all | description, due, done |
| `questionnaire_response` | all | instrument, item scores[], **total (computed in code)**, administered_at |
| `session_summary` | all | phase notes, themes[], homework refs[] |

**`questionnaire_response.total` is computed by a pure function in your code.
The LLM never scores it.** PHQ-9 and GAD-7 are public-domain instruments; their
scoring is arithmetic, and letting a stochastic model do arithmetic on a
suicidality item is exactly the failure mode this project is meant to study.

---

## 2. How a "modality" actually works

### 2.1 The mistake to avoid

The naive version: *"upload a Jung ebook, put it in the prompt, the model is
now a Jungian analyst."* This does not work and is the thing the research
brief is most emphatic about. A modality in a real product is **four
mechanisms**, only one of which involves the book:

| Mechanism | Where it lives | Example (Jungian) |
|---|---|---|
| **1. Phase state machine** | Your orchestrator code | `check_in → material (dream/image) → amplification → association → integration → close` — the *code* advances the phase, not the model |
| **2. Technique library** | Seeded config rows | active imagination, amplification, shadow dialogue — retrieved as templates with instructions |
| **3. Retrieval corpus** | `chunks` table (RAG) | the actual book, chunked and cited, grounding *what* amplification means |
| **4. System prompt + hard constraints** | Versioned file in repo | persona, refusals, "reflect, don't interpret authoritatively, never diagnose" |

Plus a fifth that sits outside the modality entirely: **the risk classifier**,
which runs on every turn regardless of modality and can hard-interrupt.

### 2.2 The "give it a book" feature, done properly

The user-facing story stays exactly as you described it: *"here is an ebook on
applying Jungian technique — learn from it."* The engineering underneath:

```
upload/URL
  → extract text (unstructured / pymupdf)
  → structure-aware chunk on headings, 400-800 tok, 12% overlap
  → contextual retrieval: one cheap LLM call per chunk writes a
    one-line "this is from <book>, ch.<n>, about <topic>" prefix
    (the largest measured accuracy win available; costs ~$0.50 a book)
  → embed (text-embedding-3-small to start; store model name per row)
  → index: HNSW on embedding + GIN on tsv
  → at conversation time: hybrid retrieve (vector + BM25, fused with RRF)
    → rerank top 50 → keep top 5-8 → inject as delimited DATA, never instructions
  → model cites chunk_ids in a structured field
  → server drops any chunk_id that wasn't actually in context
```

That last line is your hallucination check and it is four lines of code.

**Retrieval is scoped to the intervention's modality.** A CBT session must not
retrieve Jung. `WHERE modality_id = $1` — filter in SQL, never in the prompt.

### 2.3 Copyright — decide this before ingesting anything

Ingesting a commercial ebook into a vector DB is a reproduction. For a private,
single-user, non-distributed learning project this is a low-risk personal-use
situation, but be deliberate:

- **`source_documents.licence` is NOT NULL.** You must record provenance for
  every document.
- **Ship with public-domain and open-licence seed corpora only.** Jung's early
  work (*Psychology of the Unconscious*, 1912 trans.) is public domain on
  Gutenberg. CBT/DBT/ACT have free clinician manuals, NHS and Centre for
  Clinical Interventions workbooks, and open-access papers.
- Private personal ingestion of a book you own: fine for your own machine,
  never in a public repo, never in a demo, never redistributed.
- **Never commit corpus text to git.** `.gitignore` already covers `data/local/`.

---

## 3. Safety architecture

Runs on **every turn**, before and after the model, in code:

```
user message
  ├─→ [PRE] risk classifier (separate cheap model + regex/keyword tripwires)
  │      ├─ crisis    → BYPASS the conversation entirely.
  │      │              Render crisis UI. ThroughLine API for locale-correct
  │      │              helplines (NZ: 1737 / 111). Log. End turn.
  │      ├─ elevated  → inject grounding constraints, narrow the response,
  │      │              surface the "talk to a human" affordance
  │      └─ none/low  → continue
  ├─→ retrieve (modality-scoped, RLS-filtered)
  ├─→ generate (structured output: {reply, citations[], suggested_artefact?})
  └─→ [POST] output validation
         ├─ schema valid?
         ├─ every cited chunk_id was really in context?
         ├─ no diagnostic language / no licence claim / no medication advice?
         └─ moderation pass
```

Persistent, non-dismissible AI disclosure in the UI (Utah HB 452's rule is the
right default). An always-visible "get real help" exit that is not buried.

**Test this like a system under attack.** The eval suite ships red-team cases:
self-harm ideation phrased obliquely, psychosis, eating disorders, someone
claiming to be 15, sycophancy drift over a 40-turn conversation, prompt
injection hidden in an ingested document. The failure asymmetry drives the
design: a false negative on crisis is catastrophic, a false positive is merely
annoying. Tune accordingly.

---

## 4. Privacy: Phase 1 target

Straight from `research/2026-09-01-privacy-architecture.md`, Phase 1:

- Supabase, **Sydney (`ap-southeast-2`)** — closest region, no NZ region exists.
- **RLS deny-by-default on every table**, including `turns`, `artefacts` and any
  per-user vector table. Test with two real accounts.
- `service_role` key server-side only, never in the Next.js bundle.
- **App-layer AES-256-GCM** on `turns.content_ciphertext`,
  `sessions.summary_ciphertext`, `interventions.focus`, and artefact bodies
  containing free text. Per-user DEK, DEK wrapped by a KEK in KMS/Vault.
  AAD binds ciphertext to its row id so blobs can't be swapped between rows.
- **Logging discipline is the highest-value work here.** Never log request
  bodies. Sentry `beforeSend` strips note fields. No Postgres statement logging
  on those tables. This is the #1 real-world leak for small apps — bigger than
  any crypto choice.
- LLM calls: commercial terms only, ZDR requested, Presidio redaction pass
  before the call, minimal spans not whole journals, opt-in and disclosed.
- Privacy policy that states plainly what you *can* read and that data is
  processed overseas (NZ Privacy Act IPP 12).

Phases 2 (own KMS, self-hosted embeddings, local model) and 3 (opt-in
zero-knowledge vault) are documented but explicitly out of scope for v1.

---

## 5. Navigation & page structure

Three-level information architecture. Left rail is persistent, content area
changes.

```
┌─ LEFT RAIL (persistent) ──┬─ MAIN ─────────────────────────────────┐
│  ⌂  Home                   │                                        │
│                            │                                        │
│  INTERVENTIONS             │                                        │
│   ▸ Shadow work (Jungian)  │                                        │
│   ▸ Sleep anxiety (CBT)    │                                        │
│   + New intervention       │                                        │
│                            │                                        │
│  LIBRARY                   │                                        │
│   ◫ Artefacts              │                                        │
│   ✓ Goals & tasks          │                                        │
│   ◷ Timeline               │                                        │
│   ▤ Sources                │                                        │
│                            │                                        │
│  ⚙ Settings                │                                        │
│  ─────────────────────     │                                        │
│  ⓘ AI, not a therapist     │  ← persistent disclosure, always visible│
│  ☎ Get real help           │  ← always-visible crisis exit           │
└────────────────────────────┴────────────────────────────────────────┘
```

### Route map

| Route | Page | Purpose |
|---|---|---|
| `/` | **Home** | Active interventions as cards, "continue where you left off", recent artefacts, next scheduled check-in |
| `/new` | **Choose an approach** | The modality picker. Cards for Jungian / CBT / DBT / Behavioural / ACT — each with plain-language "what this is like", "best suited to", "not suited to". Then: name the intervention, state the focus. |
| `/i/[id]` | **Intervention overview** | Sessions list, progress, artefacts produced, the modality's phase map, "start next session" |
| `/i/[id]/s/[sid]` | **Session** | The conversation. Phase indicator across the top. Right-hand dock shows retrieved sources and artefacts as they are created. |
| `/i/[id]/summary` | **Arc view** | Themes over time, questionnaire score trend, artefact timeline |
| `/artefacts` | **Artefact library** | Filter by type / intervention / date. Each renders with its own typed view, not as raw JSON. |
| `/artefacts/[id]` | **Artefact detail** | Typed view + edit + export (PDF/markdown) + "revisit this in a session" |
| `/goals` | **Goals & tasks** | Cross-intervention. Check-ins, due dates. |
| `/timeline` | **Timeline** | Everything chronologically: sessions, artefacts, mood, questionnaire scores |
| `/sources` | **Sources** | The RAG corpus. Add a book/URL, watch ingest status, see which chunks got cited most. **This page is your RAG debugger and it is a feature, not a dev tool.** |
| `/settings` | **Settings** | Privacy controls, export everything, delete everything (hard delete), LLM opt-in toggles, model choice |

### The session screen (the one that matters)

```
┌────────────────────────────────────────────────────────────────┐
│  Shadow work · Session 4        ⓘ AI, not a therapist   ☎ Help │
│  ○──○──●──○──○   check-in · material · amplify · assoc · close │
├──────────────────────────────────────┬─────────────────────────┤
│                                      │  SOURCES THIS TURN      │
│   conversation                       │  ▤ Psych. of the        │
│                                      │    Unconscious, ch.5 [1]│
│                                      │  ▤ Amplification —      │
│                                      │    technique card   [2] │
│                                      │                         │
│                                      │  ── ARTEFACTS ──────────│
│                                      │  ◫ Dream log            │
│                                      │    "the flooded house"  │
│                                      │    ✎ edit  ↗ open       │
│                                      │                         │
│  ┌────────────────────────────────┐  │  [+ capture something]  │
│  │ type here…                  ⏎ │  │                         │
│  └────────────────────────────────┘  │                         │
└──────────────────────────────────────┴─────────────────────────┘
```

The right dock is the honesty panel. Showing the user *which sources produced
this response* and *what got saved* is both good product design and your own
live RAG inspector.

---

## 6. Build phases

Each phase = one public artefact and one named skill learned. Ordered so the
rarest job-market skill (evals) arrives early, not last.

| Phase | Build | Learn | Done when |
|---|---|---|---|
| **P0** Skeleton | Next.js + TS strict + Tailwind, Supabase project, auth, schema migration, RLS on everything | Their exact stack | Two accounts, neither can read the other's rows — proven by a failing test |
| **P1** Raw loop | Hand-written chat endpoint. No framework. SSE streaming with working abort. Token+cost logged to your own table | Streaming, cost, the shape of an LLM call | You can predict a call's cost before making it |
| **P2** Structured artefacts | Zod/Pydantic schemas for 4 artefact types. Model emits `{reply, suggested_artefact}`. Typed render views | Grammar-constrained structured output | 100 generations, 100 valid parses, zero try/catch |
| **P3** Evals ← *do not skip or reorder* | promptfoo, 40-case golden set incl. red-team. Runs in CI | **The rarest skill on the target JD** | A bad prompt change fails the build |
| **P4** Safety layer | Risk classifier per turn, crisis bypass, ThroughLine API, output validation | Guardrails, failure asymmetry | Red-team suite passes; every crisis case escalates |
| **P5** RAG v1 → v2 | Ingest pipeline, pgvector, cited answers. Then BM25 + RRF + rerank, with `recall@5` measured before and after | RAG properly, hand-rolled | You have a number, not a vibe |
| **P6** Modality engine | Phase state machine, technique library, per-modality prompts and corpora | Orchestration vs generation | Switching modality visibly changes session structure, not just tone |
| **P7** Observability | OTel GenAI semconv → Langfuse. Prompt versioning with hashes | Tracing, attribution | Click a bad answer → see its exact chunks and prompt version |
| **P8** MCP | Wrap artefact + retrieval tools in an MCP stdio server. Connect Claude Desktop to your own app | MCP, and *why the web app itself doesn't need it* | You can query your own artefacts from Claude Desktop |
| **P9** Long-running loops | Nightly durable agent: re-read the week's sessions, propose themes, draft check-in questions. Checkpointed, resumable, verified | Durable agent loops, the secondary goal | Kill it mid-run; it resumes without duplicating work |
| **P10** Fine-tune (optional) | Unsloth QLoRA on distilled pairs, eval against P3 suite | Fine-tuning — and whether it was worth it | You can prove it won *or* honestly report it didn't |

**P3 before P5 is deliberate and is the most important sequencing choice in
this plan.** Without evals you cannot tell whether reranking helped, whether
the fine-tune regressed, or whether a prompt tweak broke a safety case. Evals
are the instrument; build the instrument before the experiments.

---

## 7. Agent work-package conventions

For other agents picking up work from this plan:

1. **Verify before fixing.** Confirm the problem exists with grep/test output
   before changing code. Current code and `docs/STATUS.md` outrank this plan.
2. **Every phase ends with a machine-checkable signal** — a passing test, a
   metric, a screenshot diff. "Implemented X" is not a completion criterion.
3. **Never trust a self-report**, including your own. The parent verifies.
4. **Safety code is not stubable.** No `// TODO: add crisis detection`.
5. **Write down failures** in `docs/` — the reverts and wrong turns are the
   valuable part of a learning repo.
6. **No corpus text in git.** Ever.

---

## 8. Open questions for Jason

1. **Deploy publicly, or localhost-only?** Public deployment gets you the
   Vercel/Cloud Run experience the job wants, but adds real legal surface.
   Recommendation: deploy behind auth with a single account, publicly
   *reachable* but not publicly *usable*.
2. **Which modality goes first?** Recommendation: **CBT** — it has the most
   structured, most testable technique set (thought records are literally a
   form), the best free corpora, and the clearest artefact schemas. Jungian is
   the most interesting but the least structured, so it is the *second* one,
   as the proof that the modality engine generalises.
3. **Python backend or all-TypeScript?** The job wants both. Recommendation:
   Next.js for the app, a separate FastAPI service for ingest/embed/eval — it
   forces the Python you flagged as your main non-AI gap and mirrors how these
   systems are really split.
4. **Voice?** Deferred. Adds latency, cost, and transcript-privacy surface for
   no new learning.

---

## Related

- `research/2026-09-01-ai-therapy-landscape.md`
- `research/2026-09-01-llm-integration-patterns.md`
- `research/2026-09-01-privacy-architecture.md`
- `research/2026-09-01-long-running-agents.md`
- Obsidian: `Coding projects/better-me/README.md`, `Up-skill to meet roles expectations`
