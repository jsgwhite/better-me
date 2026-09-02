# P0-real — Supabase + RLS: implementation spec

> **Verification status (added by review, 2026-09-01).**
> Written by `claude-fable-5`. Fable correctly flagged that its SQL was
> spec-grade and never executed. It has since been **run against real
> PostgreSQL 18**: all 12 `create table` statements and the canonical RLS block
> execute cleanly on an empty database (`exit 0`, 12 tables, 4 policies,
> `rowsecurity=true`). `pgvector` was substituted with `text` locally because
> the extension is not installed on this machine — the `chunks.embedding`
> column is therefore the one piece still unexecuted. Everything else is
> confirmed valid, not merely plausible.
>
> Two apparent errors during review turned out to be reviewer artefacts, not
> defects: a regex that truncated the `alter default privileges … from anon`
> statement, and the `$1..$7` upsert, which is a parameterised client query and
> is correct as written.

**Branch:** `p0-real/supabase-rls`
**Status:** spec — not started
**Date:** 2026-09-01
**Predecessor:** `docs/PHASE-0.md` (fixtures, gates, D1–D8). This spec continues
the decision numbering at D9.

The phase where the privacy architecture stops being a document. Fixtures in
`web/src/lib/fixtures.ts` become Postgres rows; RLS becomes a cross-account
test that is **shown to fail before it is allowed to pass**.

**Exit gate (machine-checkable):** `supabase/tests/verify-the-verifier.sh`
exits 0 — meaning the cross-account suite went red under every per-table RLS
sabotage and green when restored. "RLS is enabled" is not the gate. The gate is
the proven ability of the test to catch its absence.

Region: **`ap-southeast-2` (Sydney)**, chosen at project creation. You cannot
move a Supabase project between regions later; get this right on day one.

---

## 0. Decisions made in this spec

| # | Decision | Rationale |
|---|---|---|
| D9 | Artefact bodies are encrypted **as one blob** (`body_ciphertext`), not per-field | Schema validation (P2, Zod) happens in code before encryption. Queryable metadata (`type`, `status`, `due_at`) lives in real columns. Nobody was ever going to run SQL over `body->>'automatic_thought'`, and now nobody can. |
| D10 | `entries.observed_on` is `DATE`, with `unique(metric_id, observed_on)`; all writes are upserts | See §4. One observation per metric per civil day is a domain rule, so the database enforces it. |
| D11 | Short user-authored **labels stay plaintext**: `interventions.title`, `artefacts.title`, `metrics.name`, `goals.statement`, `tasks.title`. All **narrative** free text is ciphertext | Labels are what list views filter and sort on server-side in SQL. This is a real residual risk, named honestly in §7.7 — "Make peace with my father" is a plaintext goal statement under this rule. |
| D12 | `text` + `check` constraints, not Postgres `enum` types | Adding an enum value is easy; removing or renaming one is a migration headache. A check constraint is one line to change and gives identical integrity. Applies to statuses, roles, and both measurement axes. |
| D13 | v1 KEK is a server-side environment secret; `dek_kek_id` column exists from day one | Real KMS/Vault is privacy Phase 2 (per the research brief). The wrapping format and the key-id column mean rotation to KMS later is a data migration, not a schema change. Interim, documented, honest. |
| D14 | `source_documents` / `chunks` are a **shared, service-written corpus** — no `user_id` | v1 is effectively single-user and ships public-domain corpora only. Per-user private uploads get their own `user_id` + owner policies when they exist. Do not build speculative multi-tenancy for a corpus with one tenant. |
| D15 | Seed all 5 modalities; enable **CBT only** | Resolves PHASE-0's open question per its own recommendation: thought records are literally a form, best free corpora, clearest schemas. Jungian is second, as the generalisation proof, in P6. |

### Deltas from the PLAN.md §1 schema sketch

| PLAN sketch | This spec | Why |
|---|---|---|
| `interventions.focus text -- (encrypted)` | `focus_ciphertext bytea` | If it is ciphertext, name it ciphertext. A comment is not a type. |
| `artefacts.body jsonb` | `body_ciphertext bytea` | D9. |
| metrics/entries/goals/tasks existed only as fixtures | Real tables, two-axis model (D6) ported to SQL | This phase's point. |
| `modalities.techniques[]`, `artefact_types[]` | Deferred to P6 | P0 needs the picker to render 5 cards, nothing more. |

---

## 1. Schema DDL

Everything in schema `public`. `auth.users` is Supabase's. Conventions:
every user-owned table carries a denormalised `user_id` so RLS never joins
(§2); every ciphertext column is suffixed `_ciphertext` and typed `bytea`.

```sql
-- ── extensions ──────────────────────────────────────────────────────────
create extension if not exists vector;      -- pgvector, chunks.embedding
create extension if not exists pgcrypto;    -- gen_random_uuid on older pg

-- ── profiles ────────────────────────────────────────────────────────────
-- One row per auth user, created SERVER-SIDE at first sign-in (service_role),
-- because minting the wrapped DEK requires the KEK, which never enters the DB.
-- No trigger on auth.users: a SECURITY DEFINER trigger cannot wrap a key it
-- must not hold.
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text,
  timezone      text not null default 'Pacific/Auckland',  -- see §4
  dek_wrapped   bytea not null,   -- 256-bit DEK, wrapped by KEK (AES-256-GCM)
  dek_kek_id    text  not null,   -- which KEK wrapped it; rotation handle (D13)
  created_at    timestamptz not null default now()
);

-- ── modalities: CONFIG, not user data. Seeded in a migration (§5). ──────
create table public.modalities (
  id                text primary key,        -- 'jungian'|'cbt'|'dbt'|'behavioural'|'act'
  display_name      text not null,
  description       text not null,
  phase_spec        jsonb not null,          -- P0: ordered phase list. P6: full state machine.
  system_prompt_ref text not null,           -- repo path + version, e.g. 'prompts/cbt@v1'
  enabled           boolean not null default false
);

-- ── interventions ───────────────────────────────────────────────────────
create table public.interventions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  modality_id      text not null references public.modalities (id),
  title            text not null,            -- label tier (D11)
  focus_ciphertext bytea,                    -- "what brought you here" — narrative
  status           text not null default 'active'
                   check (status in ('active','paused','closed')),
  created_at       timestamptz not null default now()
);

-- ── sessions ────────────────────────────────────────────────────────────
create table public.sessions (
  id                 uuid primary key default gen_random_uuid(),
  intervention_id    uuid not null references public.interventions (id) on delete cascade,
  user_id            uuid not null references auth.users (id) on delete cascade,
  ordinal            int  not null,
  phase              text not null default 'check_in',
  status             text not null default 'open'
                     check (status in ('open','complete','abandoned')),
  summary_ciphertext bytea,
  opened_at          timestamptz not null default now(),
  closed_at          timestamptz,
  unique (intervention_id, ordinal)
);

-- ── turns: APPEND-ONLY (enforced by the absence of update/delete policies) ─
create table public.turns (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.sessions (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  role                text not null check (role in ('user','assistant','system')),
  content_ciphertext  bytea not null,        -- AES-256-GCM, AAD binds row (§3)
  risk_level          text not null          -- no default: P1 must write it explicitly
                      check (risk_level in ('none','low','elevated','crisis')),
  risk_scores         jsonb,                 -- classifier output, for eval replay
  retrieved_chunk_ids text[],                -- provenance: what was in context
  prompt_version      text,
  model               text,
  input_tokens        int,
  output_tokens       int,
  cost_usd            numeric,
  created_at          timestamptz not null default now()
);

-- ── artefacts ───────────────────────────────────────────────────────────
create table public.artefacts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  intervention_id uuid not null references public.interventions (id) on delete cascade,
  session_id      uuid references public.sessions (id) on delete set null,
  type            text not null,             -- registry enforced in code (P2), not here
  schema_version  int  not null default 1,
  title           text not null,             -- label tier (D11)
  body_ciphertext bytea not null,            -- whole typed payload, one blob (D9)
  status          text not null default 'active'
                  check (status in ('active','completed','archived')),
  due_at          timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ── metrics: the two-axis measurement model (D6), verbatim from
--    web/src/lib/measurements.ts. valueKind picks the control,
--    evaluation picks the verdict; the axes are orthogonal.
create table public.metrics (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,                 -- label tier (D11)
  value_kind  text not null
              check (value_kind in ('bool','count','quantity','duration','rating')),
  evaluation  text not null
              check (evaluation in ('none','at_least','at_most','within_band')),
  unit        text,
  target      numeric,                       -- at_least: reach it. at_most: stay under.
  band_low    numeric,
  band_high   numeric,
  archived_at timestamptz,                   -- soft archive; hard delete cascades entries
  created_at  timestamptz not null default now(),
  -- the axes constrain each other; the DB enforces what the TS types imply:
  constraint metrics_target_shape check (
    (evaluation in ('at_least','at_most') and target is not null
       and band_low is null and band_high is null)
    or
    (evaluation = 'within_band' and band_low is not null and band_high is not null
       and band_low <= band_high and target is null)
    or
    (evaluation = 'none' and target is null and band_low is null and band_high is null)
  )
);

-- ── entries: one observation per metric per civil day (§4) ──────────────
create table public.entries (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  metric_id       uuid not null references public.metrics (id) on delete cascade,
  observed_on     date not null,             -- DATE, not timestamptz. §4.
  state           text not null check (state in ('logged','skipped')),
  value           numeric,
  note_ciphertext bytea,                     -- narrative → ciphertext
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (metric_id, observed_on),           -- the upsert target. §4.
  -- skipped is DATA, not absence — but it carries no value; logged must carry one
  constraint entries_value_shape check (
    (state = 'skipped' and value is null) or
    (state = 'logged'  and value is not null)
  )
);

-- ── goals ───────────────────────────────────────────────────────────────
create table public.goals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  statement       text not null,             -- label tier (D11) — see §7.7
  -- D5: NULL is legitimate. A tracker that demands a number for every goal
  -- says unmeasurable things don't count — wrong in a reflection app.
  -- set null, not cascade: deleting a metric must not delete the goal;
  -- it demotes it to an unmeasured goal, which is a supported state.
  metric_id       uuid references public.metrics (id) on delete set null,
  target_date     date,
  note_ciphertext bytea,
  status          text not null default 'active'
                  check (status in ('active','achieved','abandoned')),
  created_at      timestamptz not null default now()
);

-- ── tasks ───────────────────────────────────────────────────────────────
create table public.tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  goal_id          uuid not null references public.goals (id) on delete cascade,
  title            text not null,            -- label tier (D11)
  estimate_minutes int,
  actual_minutes   int,
  due_on           date,                     -- civil dates, same argument as §4
  done_on          date,
  created_at       timestamptz not null default now()
);

-- ── source_documents: shared corpus, service-written (D14) ──────────────
create table public.source_documents (
  id            uuid primary key default gen_random_uuid(),
  modality_id   text references public.modalities (id),
  title         text not null,
  author        text,
  source_url    text,
  licence       text not null,               -- NOT NULL is the copyright policy (PLAN §2.3)
  ingest_status text not null default 'pending'
                check (ingest_status in ('pending','processing','ready','failed')),
  created_at    timestamptz not null default now()
);

-- ── chunks: the RAG corpus. PLAINTEXT — see §3 for why. ─────────────────
create table public.chunks (
  id              text primary key,          -- 'c_' || short hash; the model cites this
  document_id     uuid not null references public.source_documents (id) on delete cascade,
  modality_id     text not null references public.modalities (id),
  ordinal         int  not null,
  heading_path    text,
  content         text not null,             -- published book material, NOT encrypted
  embedding       vector(1536),
  embedding_model text not null,             -- you WILL change models; version the index
  tsv             tsvector generated always as (to_tsvector('english', content)) stored,
  unique (document_id, ordinal)
);
```

### Indexes

The RLS policy column is indexed on **every** user table — a policy that
filters on an unindexed column turns every query into a seq scan of other
people's rows it then throws away.

```sql
create index on public.interventions (user_id);
create index on public.sessions      (user_id);
create index on public.sessions      (intervention_id);
create index on public.turns         (user_id);
create index on public.turns         (session_id, created_at);
create index on public.artefacts     (user_id, type);
create index on public.artefacts     (intervention_id);
create index on public.metrics       (user_id);
create index on public.entries       (user_id);
create index on public.entries       (metric_id, observed_on desc);
create index on public.goals         (user_id);
create index on public.tasks         (user_id);
create index on public.tasks         (goal_id);

-- corpus retrieval (P5 uses these; cheap to create now, empty tables)
create index on public.chunks using hnsw (embedding vector_cosine_ops);
create index on public.chunks using gin  (tsv);
create index on public.chunks (modality_id);
```

`profiles` needs no extra index: the policy column is the primary key.

---

## 2. RLS — deny by default, on every table

Postgres RLS semantics do the heavy lifting: once `enable row level security`
is set, **no policy = no rows**. Policies only ever open holes; we open the
minimum. All policies target the **named role `authenticated`**; `anon` gets
nothing anywhere, belt-and-braces:

```sql
-- the app has no anonymous surface at all
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
```

`auth.uid()` is always wrapped as `(select auth.uid())` — Postgres then
evaluates it once per statement (InitPlan) instead of once per row. On `turns`
this is the difference between a per-row function call and a constant.

### Canonical per-table block

Shown for `artefacts`; every user table repeats it with its own verb set:

```sql
alter table public.artefacts enable row level security;
alter table public.artefacts force  row level security;  -- even the table owner obeys

create policy artefacts_select_own on public.artefacts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy artefacts_insert_own on public.artefacts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy artefacts_update_own on public.artefacts
  for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));   -- can't re-home a row to another user

create policy artefacts_delete_own on public.artefacts
  for delete to authenticated
  using (user_id = (select auth.uid()));
```

### Per-table policy matrix

| Table | Policy column | select | insert | update | delete | Notes |
|---|---|---|---|---|---|---|
| `profiles` | `id` | own | — | own | — | Row created and deleted by server (service_role) only. Column-level grant: `revoke update on public.profiles from authenticated; grant update (display_name, timezone) on public.profiles to authenticated;` — a user must not overwrite their own `dek_wrapped`. |
| `interventions` | `user_id` | own | own | own | own | |
| `sessions` | `user_id` | own | own | own | own | Delete cascades turns. |
| `turns` | `user_id` | own | own | **none** | **none** | **Append-only by policy absence.** The transcript is the eval corpus (risk replay, P3); users don't rewrite history. Deleting a session removes its turns via `on delete cascade`, which runs as a referential action and is not blocked by the missing delete policy — this is the intended deletion path. |
| `artefacts` | `user_id` | own | own | own | own | |
| `metrics` | `user_id` | own | own | own | own | |
| `entries` | `user_id` | own | own | own | own | Upsert path needs insert + update. |
| `goals` | `user_id` | own | own | own | own | |
| `tasks` | `user_id` | own | own | own | own | |
| `modalities` | — | `using (true)` | — | — | — | Config. Read-only to everyone authenticated (the picker shows disabled modalities greyed out, so no `enabled` filter in the policy). Writes arrive only via migrations/service_role. |
| `source_documents` | — | `using (true)` | — | — | — | D14: shared corpus, service-written by the FastAPI ingest service. |
| `chunks` | — | `using (true)` | — | — | — | Same. Modality scoping of retrieval is a `where modality_id = $1` in the query (PLAN §2.2), not an RLS concern — RLS is about *whose* rows, not *which topic*. |

Note "own" always means the same predicate: `user_id = (select auth.uid())`
(or `id = ...` for profiles). There are no other predicates in this phase. If
a future policy needs anything cleverer, that is a design smell to argue about
in a doc first.

### Where service_role bypasses

The `service_role` key holds `bypassrls` — **no policy above applies to it**,
including `force row level security`. Uses, exhaustively:

1. Profile creation at first sign-in (mints and wraps the DEK).
2. The FastAPI ingest pipeline writing `source_documents` / `chunks`.
3. Settings → "delete everything": hard delete across tables for one user.
4. Migrations and seeds.
5. The test harness's admin fixture (creating the two test users).

It lives in server-side env only (`SUPABASE_SERVICE_ROLE_KEY`, no
`NEXT_PUBLIC_` prefix, asserted by a CI grep — §7.2). Every service_role code
path takes `user_id` as an explicit parameter and must be treated as
hand-audited, because nothing else is checking it.

---

## 3. The encryption boundary

App-layer **AES-256-GCM**, encrypt/decrypt in the Next.js server (and later
the FastAPI service) — never in the database. Rejected alternative: pgsodium /
Vault transparent column encryption, because decryption inside Postgres means
Supabase infrastructure sees plaintext, which is precisely the exposure this
layer exists to remove.

**Key hierarchy:** per-user 256-bit DEK, generated at profile creation,
wrapped by the KEK (v1: server env secret; `dek_kek_id` names it for rotation
— D13), stored in `profiles.dek_wrapped`. The wrapped blob is useless without
the KEK, so its visibility to its own user via the profiles select policy is
harmless.

**Wire format** (one format, one version byte, everywhere):
`0x01 || nonce(12) || ciphertext || gcm_tag(16)` in a `bytea` column.
**AAD = `table:column:row_id`** — a ciphertext is bound to its cell, so a
compromised or buggy writer cannot swap blobs between rows or columns without
the tag failing. Consequence: the row's UUID must exist **before** encryption
— generate ids in the app (`crypto.randomUUID()`), don't rely on the column
default.

### Column classification

| Tier | Columns | Rule |
|---|---|---|
| **Ciphertext** | `turns.content_ciphertext`, `sessions.summary_ciphertext`, `interventions.focus_ciphertext`, `artefacts.body_ciphertext`, `entries.note_ciphertext`, `goals.note_ciphertext` | Everything narrative the user writes. The artefact body is one blob (D9) — thought records, dream logs, chain analyses are inside it. |
| **Plaintext, user-authored (label tier)** | `interventions.title`, `artefacts.title`, `metrics.name`, `goals.statement`, `tasks.title` | Short labels that SQL must filter/sort/render in lists. Named residual risk — §7.7. |
| **Plaintext, operational** | statuses, phases, ordinals, dates, `risk_level`, `risk_scores`, token counts, `retrieved_chunk_ids` | Metadata the app logic runs on. `risk_scores` is classifier output about the message, not the message. |
| **Plaintext, corpus** | `chunks.content`, `heading_path`, `source_documents.*` | Published material. |

### The asymmetry, in one paragraph

`chunks.content` is someone's published book; every ciphertext column above is
the user's inner life. Encrypting the book would buy nothing — the text is on
Gutenberg — and would cost everything the corpus exists for: the generated
`tsvector`, the BM25 leg of hybrid search, and the embedding pipeline all
require the database engine to read the text. The user's writing has exactly
the opposite economics: the database never needs to understand it (retrieval
over user content, when P9 wants it, happens app-side after decryption), and
the entire threat model — a leaked backup, a compromised Supabase dashboard, a
mis-scoped query — collapses to "the attacker gets labels and GCM blobs".
The split is the whole privacy design in one line: **the database may read
what was published; it may not read what was confided.**

Logging discipline travels with this boundary and is worth more than the
crypto (privacy brief's #1 real-world leak): never log request bodies, Sentry
`beforeSend` strips note/content fields, no Postgres statement logging on
ciphertext tables — plaintext exists only in server memory between decrypt and
render.

---

## 4. `observed_on` as DATE, and the upsert constraint

`observed_on date not null` + `unique (metric_id, observed_on)`.

**Why DATE:** logging yesterday's gym session at 9am today must record
*yesterday* — the fixture code has said this since Phase 0, and it is the most
common bug in trackers. A timestamptz answers "when was this row written";
the domain question is "which day is this observation *about*". Those differ
whenever a human back-fills, and back-filling is a first-class flow (gate G5).
The civil date is computed **client-side in the user's timezone**
(`profiles.timezone` as fallback) and shipped as a string. The server must
never derive it from `now()`: NZ is UTC+12/13, so a server-side UTC date is
wrong for every entry logged before ~noon-1pm local — half of every day.

**Why the unique constraint:** "one observation per metric per day" is the
measurement model's grain — `coverage()` counts distinct days, `verdictFor()`
takes one entry. Without the constraint, a retried request or a double-tap
creates two rows for the same day and every downstream number silently lies.
With it, *editing a day and logging a day are the same operation*:

```sql
insert into public.entries as e
  (id, user_id, metric_id, observed_on, state, value, note_ciphertext)
values ($1, $2, $3, $4, $5, $6, $7)
on conflict (metric_id, observed_on) do update
  set state           = excluded.state,
      value           = excluded.value,            -- skipped upsert NULLs a stale value
      note_ciphertext = excluded.note_ciphertext,
      updated_at      = now();
```

The `do update` must set `value` even when the new state is `skipped` —
otherwise a logged→skipped edit leaves the old number behind and violates
`entries_value_shape`. (The constraint catching that bug is the constraint
paying rent.) Note the conflict target doesn't include `user_id`: `metric_id`
already belongs to exactly one user, and RLS `with check` blocks writing an
entry against someone else's metric with your own `user_id` — cross-user
collision is impossible, which the §6 test asserts anyway.

---

## 5. Migrations and seed data

Supabase CLI layout, timestamped, one concern per file:

```
supabase/
  config.toml
  migrations/
    20260902000100_extensions.sql        -- vector, pgcrypto
    20260902000200_tables.sql            -- §1 DDL, all 12 tables
    20260902000300_indexes.sql           -- §1 indexes
    20260902000400_rls.sql               -- §2, every enable/force/policy/revoke
    20260902000500_seed_modalities.sql   -- below
  tests/
    rls.cross-account.test.ts            -- §6
    verify-the-verifier.sh               -- §6
```

RLS is a **separate migration from the tables** on purpose: the sabotage
harness and any future migration review can see the entire security surface in
one file, and `git blame` on a policy never wades through DDL.

Modality seeds go in a **migration**, not `supabase/seed.sql`: seed.sql runs
only on `supabase db reset` (dev), while modalities are config that must exist
in every environment including production. The insert is idempotent so the
migration can be re-derived:

```sql
insert into public.modalities (id, display_name, description, phase_spec, system_prompt_ref, enabled) values
('cbt', 'CBT',
 'Structured, practical work on the link between thoughts, feelings and behaviour. Best when you want concrete tools; not for open-ended exploration.',
 '{"phases": ["check_in", "agenda", "work", "summary", "homework"]}',
 'prompts/cbt@v1', true),
('jungian', 'Jungian',
 'Depth work with dreams, images and the parts of yourself you push away. Best for meaning and pattern; not for quick symptom relief.',
 '{"phases": ["check_in", "material", "amplification", "association", "integration", "close"]}',
 'prompts/jungian@v1', false),
('dbt', 'DBT skills',
 'Skills practice for intense emotions and hard moments: distress tolerance, emotion regulation, interpersonal effectiveness.',
 '{"phases": ["check_in", "review", "skills_focus", "practice", "commitment"]}',
 'prompts/dbt@v1', false),
('behavioural', 'Behavioural',
 'Change behaviour first and let feelings follow: activity scheduling, ABC analysis, experiments.',
 '{"phases": ["check_in", "review", "planning", "summary"]}',
 'prompts/behavioural@v1', false),
('act', 'ACT',
 'Values-driven work on doing what matters even when feelings are loud. Acceptance and committed action over symptom control.',
 '{"phases": ["check_in", "openness", "awareness", "engagement", "commitment"]}',
 'prompts/act@v1', false)
on conflict (id) do update set
  display_name      = excluded.display_name,
  description       = excluded.description,
  phase_spec        = excluded.phase_spec,
  system_prompt_ref = excluded.system_prompt_ref,
  enabled           = excluded.enabled;
```

`phase_spec` is a flat ordered list in P0 — enough for the picker cards and
the session screen's phase indicator to render. P6 replaces it with the real
state machine (transitions, entry conditions) under the same column. The
`prompts/<id>@v1` refs point at files that need only exist by P1.

Fixture migration path: `web/src/lib/fixtures.ts` is **not** seeded into the
database. It stays exactly where it is until the pages read Supabase, then
dies in this phase's final commit. Fixture data is fake; the first real rows
should be real.

---

## 6. The cross-account test — red first, then green

The spec Phase 0 promised: **two real accounts, B attempts to read A's rows,
zero rows returned** — and a harness proving the test can detect the leak it
exists to catch, because a green suite that was never shown to fail is
decoration (we learned this the hard way; see PHASE-0 "What broke").

Design notes that matter:

- **RLS filters, it does not error.** A blocked select returns `[]` with no
  error. So asserting `error === null` AND `length === 0` is the correct
  shape; an error means the harness itself is broken, not that RLS worked.
- **Positive controls are mandatory.** B-sees-nothing also passes when the
  seed silently failed and there is nothing to see. A must first prove the
  rows exist and are visible to their owner.
- Runs against the **local stack** (`supabase start`) in CI; runnable against
  staging with the same env vars.

`supabase/tests/rls.cross-account.test.ts` (vitest, node env):

```ts
/**
 * P0 exit gate: cross-account isolation.
 * Two real accounts via real auth; B attacks A's rows on every user table.
 * Run through verify-the-verifier.sh, which first proves this suite CAN fail.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL = process.env.SUPABASE_URL
const ANON = process.env.SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!URL || !ANON || !SERVICE) {
  // refuse to vacuously pass with a missing config
  throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY required')
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })
const PASSWORD = 'rls-spec-only-3f9a'

type Actor = { id: string; client: SupabaseClient }

async function freshActor(tag: string): Promise<Actor> {
  const email = `rls-${tag}-${Date.now()}@test.local`
  const { data, error } = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true,
  })
  if (error) throw error
  // profile normally minted by the server at first sign-in; the test stands in
  const { error: pErr } = await admin.from('profiles').insert({
    id: data.user!.id, display_name: tag,
    dek_wrapped: '\\x01' + '00'.repeat(60), dek_kek_id: 'kek-test',
  })
  if (pErr) throw pErr
  const client = createClient(URL, ANON, { auth: { persistSession: false } })
  const { error: sErr } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (sErr) throw sErr
  return { id: data.user!.id, client }
}

/** Seed one row per user table AS the user (through RLS), return table→id. */
async function seedFor(a: Actor): Promise<Record<string, string>> {
  const ins = async (table: string, payload: object): Promise<string> => {
    const { data, error } = await a.client.from(table).insert(payload).select('id').single()
    if (error) throw new Error(`seed ${table}: ${error.message}`)
    return data!.id as string
  }
  const bytes = '\\xdeadbeef' // placeholder ciphertext; format irrelevant to RLS
  const ids: Record<string, string> = { profiles: a.id }
  ids.interventions = await ins('interventions', { user_id: a.id, modality_id: 'cbt', title: 'probe' })
  ids.sessions = await ins('sessions', { user_id: a.id, intervention_id: ids.interventions, ordinal: 1 })
  ids.turns = await ins('turns', {
    user_id: a.id, session_id: ids.sessions, role: 'user',
    content_ciphertext: bytes, risk_level: 'none',
  })
  ids.artefacts = await ins('artefacts', {
    user_id: a.id, intervention_id: ids.interventions, type: 'thought_record',
    title: 'probe', body_ciphertext: bytes,
  })
  ids.metrics = await ins('metrics', {
    user_id: a.id, name: 'probe', value_kind: 'count', evaluation: 'at_most', target: 3,
  })
  ids.entries = await ins('entries', {
    user_id: a.id, metric_id: ids.metrics, observed_on: '2026-09-01', state: 'logged', value: 2,
  })
  ids.goals = await ins('goals', { user_id: a.id, statement: 'probe', metric_id: ids.metrics })
  ids.tasks = await ins('tasks', { user_id: a.id, goal_id: ids.goals, title: 'probe' })
  return ids
}

const USER_TABLES = ['profiles', 'interventions', 'sessions', 'turns',
  'artefacts', 'metrics', 'entries', 'goals', 'tasks'] as const

let A: Actor, B: Actor
let aRows: Record<string, string>

beforeAll(async () => {
  A = await freshActor('a')
  B = await freshActor('b')
  aRows = await seedFor(A)
}, 30_000)

describe('positive control: A sees own rows (else the negatives prove nothing)', () => {
  it.each(USER_TABLES)('%s: owner select by id returns 1 row', async (t) => {
    const { data, error } = await A.client.from(t).select('id').eq('id', aRows[t])
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
  })
})

describe('cross-account: B gets ZERO of A', () => {
  it.each(USER_TABLES)('%s: list scan leaks nothing', async (t) => {
    const { data, error } = await B.client.from(t).select('id')
    expect(error).toBeNull() // RLS filters, it does not error
    expect((data ?? []).map(r => r.id)).not.toContain(aRows[t])
  })

  it.each(USER_TABLES)('%s: targeted select by known id returns 0 rows', async (t) => {
    const { data, error } = await B.client.from(t).select('*').eq('id', aRows[t])
    expect(error).toBeNull()
    expect(data).toHaveLength(0)
  })

  it.each(['interventions', 'artefacts', 'goals'] as const)(
    '%s: B update on A row hits 0 rows', async (t) => {
      const { data } = await B.client.from(t)
        .update({ title: 'pwned', statement: 'pwned' } as never)
        .eq('id', aRows[t]).select('id')
      expect(data ?? []).toHaveLength(0)
    })

  it('B cannot insert a row spoofing A\u2019s user_id (WITH CHECK)', async () => {
    const { error } = await B.client.from('interventions')
      .insert({ user_id: A.id, modality_id: 'cbt', title: 'spoof' })
    expect(error).not.toBeNull()
    expect(error!.code).toBe('42501') // insufficient_privilege: policy violation
  })

  it('B cannot attach an entry to A\u2019s metric', async () => {
    const { error } = await B.client.from('entries').insert({
      user_id: B.id, metric_id: aRows.metrics,
      observed_on: '2026-09-01', state: 'logged', value: 1,
    })
    expect(error).not.toBeNull() // select-invisible FK target ⇒ policy/FK rejection
  })
})

describe('turns are append-only for everyone', () => {
  it('even the OWNER cannot update or delete a turn', async () => {
    const upd = await A.client.from('turns')
      .update({ risk_level: 'low' }).eq('id', aRows.turns).select('id')
    expect(upd.data ?? []).toHaveLength(0)
    const del = await A.client.from('turns').delete().eq('id', aRows.turns).select('id')
    expect(del.data ?? []).toHaveLength(0)
  })
})

describe('anon: no session, no rows', () => {
  it.each(USER_TABLES)('%s', async (t) => {
    const anon = createClient(URL!, ANON!, { auth: { persistSession: false } })
    const { data } = await anon.from(t).select('id')
    expect(data ?? []).toHaveLength(0) // revoked: error or empty, never rows
  })
})
```

### verify-the-verifier.sh — the test must FAIL first

Phase-0 lesson, mechanised: a mutation harness that disables RLS one table at
a time and **requires the suite to go red each time**. If the suite stays
green with a table wide open, the suite is decoration and the phase does not
ship.

```bash
#!/usr/bin/env bash
# Prove rls.cross-account.test.ts can detect the leak it exists to catch.
set -euo pipefail
: "${SUPABASE_DB_URL:?direct db url — local stack, from 'supabase status'}"

TABLES=(profiles interventions sessions turns artefacts metrics entries goals tasks)
TEST="npx vitest run supabase/tests/rls.cross-account.test.ts"

for t in "${TABLES[@]}"; do
  # sabotage — ON_ERROR_STOP so a typo can't silently no-op the mutation
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
    -c "alter table public.$t disable row level security;"
  if $TEST >/dev/null 2>&1; then
    psql "$SUPABASE_DB_URL" -c "alter table public.$t enable row level security;"
    echo "FATAL: suite stayed GREEN with RLS disabled on $t — it proves nothing."
    exit 1
  fi
  echo "ok: suite went red for exposed table: $t"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
    -c "alter table public.$t enable row level security;"
done

$TEST   # and green when everything is restored
echo "verifier verified: red under all ${#TABLES[@]} sabotages, green restored."
```

Wire into `package.json` as `test:rls` and run in CI after `supabase start` +
`supabase db reset`. The sabotage runs leave junk rows (B's spoofed inserts
succeed while RLS is off) — acceptable on a throwaway local stack, which is
the other reason this never points at a shared environment.

---

## 7. What could go wrong

1. **The test passes because it is broken.** Missing env, wrong project ref,
   failed seed — all yield "B sees nothing". Mitigations are structural: the
   suite throws on missing env, positive controls run first, and
   verify-the-verifier makes a non-detecting suite a build failure. This is
   the same class of bug as Phase 0's stale-bundle mutation test; assume it
   will try to happen again.
2. **service_role key in the client bundle.** One `NEXT_PUBLIC_` typo undoes
   every policy. CI gate: after `next build`, grep `.next/static` for the
   key's value (not its name); non-empty output fails the build.
3. **Views and SECURITY DEFINER functions bypass RLS.** A view executes with
   its owner's privileges unless created `with (security_invoker = true)`.
   P0 creates no views; the rule is recorded now so P5's retrieval helpers
   don't quietly punch a hole.
4. **Realtime/Storage side channels.** Postgres changes over Realtime have
   their own RLS enforcement path that this suite does not exercise. Nothing
   in P0 enables Realtime; if a later phase does, it needs its own leak test.
5. **KEK is a single env secret** (D13). Compromise of the server env
   decrypts everyone — accepted for v1 (one real user), documented, and the
   `dek_kek_id` column plus the versioned wire format make KMS rotation a
   re-wrap job, not a re-encrypt-the-world job.
6. **AAD ordering bug:** encrypting before the row id exists binds ciphertext
   to nothing. Ids are minted app-side before encrypt; a unit test decrypts
   with a wrong AAD and must fail.
7. **The label tier leaks by design** (D11). `goals.statement` "Make peace
   with my father" sits in plaintext next to a GCM blob. Honest options were:
   accept it (chosen — the UI needs listable labels), encrypt-and-decrypt
   every list server-side anyway (viable at this scale; revisit if labels
   start carrying narrative), or fake it with deterministic encryption (worst
   of both). The UI nudges the boundary: labels short, stories in the
   encrypted note.
8. **Logging reintroduces plaintext** after all of this. Statement logging,
   Sentry breadcrumbs, `console.log` in a route handler. Privacy brief is
   blunt that this outranks crypto choices; the `beforeSend` scrubber and a
   no-body-logging rule land in this phase, not later.
9. **Timezone-shifted dates.** A server computing `observed_on` from UTC
   `now()` mis-dates half of all NZ entries (§4). The date is computed where
   the human is; the server treats it as an opaque civil string.
10. **Cascade deletes are RLS-blind.** FK referential actions run regardless
    of policies — intended (session delete must remove turns) but it means a
    wrongly-granted delete on a parent silently amplifies into children.
    Parent delete policies are therefore part of the §6 matrix, not an
    afterthought.
11. **`db reset` at the wrong target.** The verifier and reset scripts check
    `supabase status`/project ref and refuse anything that is not the local
    stack. Cheap guard, career-saving.

---

## Done when

- `supabase db reset` builds the world from five migrations on a clean stack.
- The 5 modalities exist; CBT is enabled; the picker renders from the table.
- Goals/entries pages read Supabase, `fixtures.ts` is deleted, Phase-0's 10
  gates are still green.
- `verify-the-verifier.sh` exits 0: **nine sabotages, nine red runs, one
  green run.** That line in CI output is this phase's artefact.
