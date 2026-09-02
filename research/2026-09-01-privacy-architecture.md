# Privacy-Preserving Storage for Mental-Health Notes — Technical Brief

*Scope: solo-dev web app, NZ-based, holding free-text mental-health journal entries with semantic search + LLM features. Written to be defensible, not just compliant-looking.*

---

## 1. Threat model — who can actually read the notes

Start from "who holds a copy of the bytes, and in what form." Sensitivity here is *identifiability + content*: a mental-health note is re-identifying even without a name attached.

| Adversary / exposure | Realistic access path | Mitigation | What it actually buys you |
|---|---|---|---|
| **You (DB admin / service_role key)** | `select * from notes` in the SQL editor | App-layer encryption with keys outside the DB | Real. Removes the single most likely breach (you, or a leaked service key) |
| **Cloud provider staff (Supabase/AWS)** | Support access, host memory, disk | E2EE or self-host | Meaningful but low-probability; audited providers gate this heavily |
| **Attacker with a stolen DB dump / backup snapshot** | Leaked backup, PITR archive, `pg_dump` on a laptop | Ciphertext-at-rest in the *column*, not just the disk | Very high value — backups outlive your access controls |
| **Compromised app server / RCE** | Reads plaintext in memory as it decrypts | Only true E2EE helps; otherwise minimise plaintext residency | Honest answer: server-side crypto does **not** stop this |
| **LLM API provider** | You POSTed the note text to them | ZDR agreement + redaction + local models | Contractual, not technical. Real but auditable only on paper |
| **Logs / error trackers (Sentry, Vercel, Postgres logs)** | Request bodies, stack frames with locals, slow-query logs | Scrub/deny-list, never log note bodies, `beforeSend` filters | Extremely high value per hour spent. This is the #1 real-world leak for small apps |
| **XSS / malicious browser extension** | Reads DOM after decryption | Strict CSP, nonces, short idle lock | Partly; extensions are effectively out of scope |
| **Legal process / subpoena** | Compelled disclosure | E2EE (you can't produce plaintext) | The only mitigation that's technically binding |

**Blunt point:** for a solo project, the top three real risks are (a) an accidentally-public table with RLS off, (b) note text landing in Sentry or a log, (c) a leaked `service_role` key. Exotic crypto solves none of those. Do those three first.

---

## 2. Encryption options, ranked by practicality

| Option | Protects against | Breaks | Effort | Verdict |
|---|---|---|---|---|
| **1. At-rest disk/volume encryption** (default on Supabase/RDS) | Stolen physical disks. Nothing else — DB is transparently decrypted for anyone with a connection | Nothing | Zero | Necessary, near-useless alone. Do not claim it as "your data is encrypted" |
| **2. Postgres column encryption (`pgcrypto` / pgsodium TCE)** | Casual dump reading — *only if the key isn't in the DB* | Indexing, sorting, `LIKE` on that column | Low | Weak. Key management is the whole problem and pgcrypto punts it. Supabase now explicitly deprecates pgsodium TCE for "high operational complexity and misconfiguration risk" |
| **3. App-layer envelope encryption, per-user DEK wrapped by KMS** | DB admin, dump thief, backup snapshots, most insider access | Server-side SQL search on ciphertext; you must decrypt in app | Medium | **Best effort/reward ratio.** AES-256-GCM per note, DEK per user, KEK in AWS KMS / GCP KMS / Supabase Vault |
| **4. True E2EE (key derived from user passphrase, never leaves browser)** | Everything server-side, including you and legal process | Server-side embedding, RAG, full-text search, server-rendered previews, password reset (lost passphrase = lost data), email digests | High | Gold standard, real product cost. Phase 3 or opt-in "private vault" mode |

**The hard trade-off:** an embedding model must see plaintext. If plaintext never reaches your server, the server cannot embed, cannot re-embed when you change models, cannot run server-side RAG, and cannot full-text search. You either move that work to the client or you give up zero-knowledge. There is no free option — anyone claiming both is doing (3), not (4).

---

## 3. Semantic search over encrypted-ish data

| Approach | How | Cost | Who does this |
|---|---|---|---|
| **Client-side embedding + encrypted blobs** | Embed in-browser (transformers.js / ONNX), upload vector + ciphertext; server does ANN on vectors it can't invert-read | 20–100MB model download, slow on old devices, model upgrades = full client re-index | Nia's E2E mode; some notes apps |
| **Per-user vector namespaces + server plaintext** | Plaintext embeddings, strict tenant isolation | No privacy from operator; good blast-radius control | Nearly every AI note/journal product |
| **Searchable / blind-index encryption** | HMAC deterministic tokens for exact-match filters (tags, dates, contacts) | Keyword-only, leaks frequency; no true semantics | Common as a *supplement* to E2EE |
| **Homomorphic vector search (CKKS)** | Encrypted-vector similarity server-side | ~100ms+/query, big storage, research-adjacent | Emerging (e.g. Akita); not solo-dev territory in 2026 |
| **"Server sees plaintext + strong access control"** | RLS, least privilege, audit logs, ZDR, no logging of bodies | Honest, cheap, defensible | **What almost every real mental-health/journaling product actually does** |

**Caveat that matters:** embeddings are not anonymisation. Inversion attacks recover substantial source text from vectors. Treat a vector as if it were the note.

---

## 4. Supabase specifics

- **RLS is the load-bearing control.** Enable on *every* table in an exposed schema; deny-by-default; policy on `auth.uid() = user_id`; name roles in `to authenticated`; index the policy column. Test with two real accounts, not a linter. RLS stops at the table — views, storage buckets and column grants need separate treatment (`security_invoker=on` on views).
- **`service_role` bypasses every policy.** Server-only, env var, never in client bundles, rotate.
- **pgvector** works fine per-user; add `user_id` to the vector table with its own RLS policy and filter *inside* the ANN query, not after.
- **Vault** stores secrets (API keys, wrapped KEKs) encrypted with a per-project root key held in Supabase's backend, outside your DB — good for secrets, *not* a design for bulk note encryption. Note: `pg_dump`/restore to a new project loses the key unless you copy the root key via the Management API.
- **What Supabase can see:** everything in your DB, on managed infra. Their root key means they *can* decrypt Vault contents. If you don't want that, keys must live in your own KMS or the browser.
- **Self-hosting** removes the provider from the threat model and replaces it with you as sysadmin — patching, backups, key custody. For a learning project that is a real, probably worse, risk trade.

---

## 5. Sending notes to LLM providers (2026)

| Provider | Default API retention | Training on API data | Hardening available |
|---|---|---|---|
| **Anthropic** | ~7 days, then deleted | No, flat policy | ZDR addendum (enterprise approval); HIPAA-ready BAA path. Trust & Safety classifier flags can retain longer even under ZDR |
| **OpenAI** | 30 days abuse monitoring | No (API/Enterprise) | ZDR or Modified Abuse Monitoring via sales; ZDR forces `store=false` |
| **Google Gemini (paid) / Vertex AI** | ZDR default on paid Gemini API; Vertex under GCP terms | No | Vertex: CMEK, VPC-SC, data residency, HIPAA/SOC 2 |

Practical stance: (a) get onto commercial API terms, never consumer tiers; (b) **redact before the call** — strip names, locations, employers, clinician names via regex + NER, substitute tokens, rehydrate client-side; (c) send the minimum span, not the whole journal; (d) make LLM features **opt-in per user with a clear disclosure**; (e) for the strongest posture, run a local model (Ollama/llama.cpp, self-hosted) so notes never leave your infra — quality is lower but for summarisation/tagging it is often sufficient.

---

## 6. New Zealand legal frame

- **Privacy Act 2020**, 13 IPPs. **IPP 5** (security safeguards), **IPP 6** (access), **IPP 9** (retention), **IPP 11** (disclosure limits), **IPP 12** (cross-border), plus **IPP 3A** notification duties phased in through 2026. Notifiable privacy breach regime: notify the OPC and affected people if serious harm is likely — for mental-health notes, assume any breach qualifies.
- **Health Information Privacy Code 2020** (current version in force 1 May 2026) replaces the IPPs with 13 health-specific rules **for health agencies**. A personal journaling app is likely *not* a health agency — but if you offer it to clinicians or present it as health support, you may be captured. Design to HIPC anyway; the delta is small and it's the honest default.
- **IPP 12 / cross-border:** using Supabase (US/AU), Anthropic or OpenAI is a cross-border disclosure unless the provider is purely your *agent* acting on your instructions (the common cloud-hosting reading). Either way: do due diligence, use the OPC's model contract clauses where you can, and **state plainly in your privacy policy that data is stored and processed overseas**.
- **Comparison:** GDPR treats mental-health data as Article 9 special category → explicit consent, DPIA, DPO thresholds. HIPAA only applies to US covered entities/BAs — it does **not** apply to your app, and claiming "HIPAA compliant" would be misleading. NZ has no general data-residency mandate for private-sector health info (public health sector has stricter procurement rules).
- **Data residency option:** Supabase Sydney (`ap-southeast-2`) is the closest practical region; there is no NZ region.

---

## 7. Recommended architecture — phased

### Phase 1 — Pragmatic (ship this)
- Supabase (Sydney), RLS deny-by-default on every table incl. `note_embeddings`; `service_role` server-only.
- **App-layer AES-256-GCM on note bodies**, per-user DEK, DEK wrapped by a KEK in Supabase Vault or a cloud KMS. AAD binds ciphertext to `note_id` so blobs can't be swapped between rows.
- Server decrypts transiently to embed → pgvector, per-user namespace, RLS-filtered ANN.
- **Logging discipline:** never log request bodies; Sentry `beforeSend` strips note fields; disable Postgres statement logging of note tables; scrub URLs.
- LLM calls: commercial terms only, ZDR requested, PII redaction pass, opt-in toggle, minimal spans.
- Backups: verify they're encrypted; short PITR window; documented retention + deletion (IPP 9) with hard delete, not soft.
- Privacy policy that says exactly what you can read. Don't overclaim.

### Phase 2 — Harden
- Move KEK to your own AWS/GCP KMS so Supabase alone can't decrypt; per-user key rotation and crypto-shredding on account delete.
- Swap hosted embeddings for a self-hosted embedding model → note text stops leaving your infra for search.
- Local LLM (Ollama) for tagging/summarising; cloud model only for explicitly user-initiated, disclosed requests.
- Audit log of every decrypt, exposed to the user. Idle lock, strict CSP with nonces.

### Phase 3 — Zero-knowledge
- Opt-in **"private vault"**: passphrase-derived key in the browser (Argon2id), per-note DEK, `content_ciphertext` only; DB CHECK constraint enforcing `content_plain IS NULL AND embedding IS NULL` when `is_encrypted`.
- Client-side embeddings (ONNX in a Web Worker) + HMAC blind indexes for tags/dates.
- Accept and *document* the losses: no server-side RAG, no cloud LLM without explicit per-request decrypt-and-send consent, no passphrase recovery.

**Recommendation:** Phase 1 is genuinely trustworthy and shippable in a weekend or two. Phase 3 is the right *aspiration* but adds a support burden (lost passphrases = lost therapy journals) that a learning project should enter deliberately, as an opt-in mode, not as the default.

---

## Sources

- Privacy Act 2020 — https://www.legislation.govt.nz/act/public/2020/0031/latest/LMS23223.html
- IPP 12 (cross-border) — https://www.privacy.org.nz/privacy-principles/12
- OPC: Sending information overseas + model clauses — https://www.privacy.org.nz/responsibilities/disclosing-personal-information-outside-new-zealand/
- Health Information Privacy Code 2020 — https://www.privacy.org.nz/privacy-principles/codes-of-practice/hipc2020/
- Supabase Vault — https://supabase.com/docs/guides/database/vault
- Supabase pgsodium (pending deprecation) — https://supabase.com/docs/guides/database/extensions/pgsodium
- Supabase: column encryption is SQL-only now — https://supabase.com/changelog/18849-column-encryption-is-sql-only-now
- Supabase RLS guide — https://supabase.com/docs/guides/database/postgres/row-level-security
- Anthropic data usage / retention — https://code.claude.com/docs/en/data-usage · https://privacy.anthropic.com/
- ZDR cross-provider reference — https://github.com/abubakarsiddik31/zdr
- LLM API retention comparison — https://therouter.ai/blog/llm-api-privacy-data-retention-cross-provider-reference
- Client-side E2E embedding architecture (worked example) — https://docs.trynia.ai/e2e-encryption
- E2EE notes crypto reference implementation + threat model — https://github.com/Knovya-Labs/knovya-crypto
- Encrypted vector search (CKKS) — https://github.com/gauthierpiarrette/akita
