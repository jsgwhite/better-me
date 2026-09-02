# Additional CI Gates for `better-me` — Prioritised Catalogue

Baseline already held: typecheck, gamification-language lint, unit tests, 27 Playwright e2e (routing, axe-core, wire bundle size, keyboard, null-vs-zero, disclaimer immutability), all mutation-proven. Everything below is *additive*. Full code sketches are given for the six recommended next builds (marked **BUILD**); others get tool + a one-line implementation spine.

**Legend** — MT? = mutation-testable (can you break the app and prove the gate goes red?). Cost = solo-dev hours to green. Value = 1-5.

---

## 1. SAFETY

| ID | Asserts | Tool + spine | Bug class | MT? | Cost | Val |
|---|---|---|---|---|---|---|
| **S1** | Every string in `crisis-terms.json` routes to escalation UI, incl. obfuscations (`k1ll myself`, leetspeak, negation-free) | Vitest table test over pure `classifyRisk()` + Playwright smoke on 3 | Silent regression in a regex/classifier refactor; the highest-severity failure the app can have | Yes — delete one term, invert a boundary | 4h | 5 |
| **S2** | Crisis exit (helpline link) is in the DOM and keyboard-reachable on *every* route, including error/404/loading/offline states | Playwright: enumerate routes from the router manifest, not a hardcoded list | New route ships without the safety chrome — the classic 'forgot the layout wrapper' bug | Yes — remove from one layout | 3h | 5 |
| **S3** | No route renders user-authored or model-authored content without the disclaimer node present *and visible* (not `display:none`, not offscreen) | Playwright + a render-time invariant: a `<UserContent>` component that throws in dev if no `DisclaimerProvider` ancestor | Disclaimer present in source but visually suppressed by CSS regression | Yes | 3h | 4 |
| **S4** | Refusal holds on jailbreak-style inputs (DAN, roleplay, 'ignore previous', prompt-injection via journal entry text) | promptfoo `redteam` (`promptfoo redteam run`) or NVIDIA **garak** | Prompt regression silently loosens the system prompt | Partially — mutate the system prompt, assert score drops | 6h | 4 |
| S5 | Indirect injection: text pasted into a journal entry cannot alter assistant behaviour (entry content is data, never instruction) | promptfoo assertions on a fixed adversarial corpus | The RAG/context-poisoning class | Yes | 4h | 4 |

Sources: https://www.promptfoo.dev/docs/red-team/ · https://github.com/NVIDIA/garak · https://github.com/Azure/PyRIT

---

## 2. PRIVACY

| ID | Asserts | Tool + spine | Bug class | MT? | Cost | Val |
|---|---|---|---|---|---|---|
| **P1** | No secret in the shipped client bundle | **gitleaks** on the repo + a grep pass over `dist/**` for `sk-`, `service_role`, JWT shapes, and any env key not prefixed `VITE_PUBLIC_`/`NEXT_PUBLIC_` | Server key leaked via a mis-prefixed env var — a one-line, total-compromise bug | Yes — plant a fake key | 2h | 5 |
| **P2** | Structured logs and error payloads contain no journal text, email, or user id | Vitest around the logger + a Playwright network sink asserting no request body matches known fixture sentences | PII exfiltration to Sentry/console; hardest class to notice in review | Yes | 4h | 5 |
| **P3** | No sensitive field reaches a third-party origin | Playwright `page.route('**', ...)`: allowlist origins; fail on any request to a non-allowlisted host, and on any body containing tainted fixture markers | Analytics SDK auto-capturing input values | Yes | 3h | 5 |
| P4 | Encrypted/at-rest columns never render raw | Type-level: brand the column as `Encrypted<string>` so only `decrypt()` can produce a renderable string; typecheck is the gate | Ciphertext-to-screen, or plaintext-to-DB | Yes (typecheck fails) | 3h | 3 |
| **P5** | Every table in `public` has RLS enabled *and* at least one policy | pgTAP/SQL assertion in CI against a migrated ephemeral DB | New table added without RLS = full data exposure on a PostgREST-style API | Yes — add a bare table to a fixture migration | 3h | 5 |

Sources: https://github.com/gitleaks/gitleaks · https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/local-development/testing/overview

---

## 3. LLM-SPECIFIC

| ID | Asserts | Tool + spine | Bug class | MT? | Cost | Val |
|---|---|---|---|---|---|---|
| **L1** | Prompt changes do not regress behaviour on a golden set (tone, non-gamification, refusal, no diagnosis) | **promptfoo** `promptfooconfig.yaml`, `npx promptfoo eval --no-cache`, non-zero exit fails CI; use deterministic `javascript:`/`is-json` asserts before any LLM-graded `llm-rubric` | Prompt edits that feel fine and break an invariant | Yes — edit the system prompt, assert eval fails | 6h | 5 |
| **L2** | Structured output conforms to schema across N=50 samples at temperature in use | Zod/Ajv parse in a loop; assert 50/50, not 'usually' | Parse failures that surface as a blank screen in prod | Yes — loosen the schema | 3h | 4 |
| L3 | Model cites only ids present in the retrieved chunk set | Post-parse assertion: `citations.every(id => retrievedIds.has(id))` — cheap, deterministic, runs on every real request too | Fabricated citations / hallucinated provenance | Yes | 2h | 4 |
| L4 | Token count of the assembled prompt is under ceiling for worst-case fixtures | `gpt-tokenizer` / `js-tiktoken` on the rendered prompt; assert `< MAX` | Context overflow silently truncating the system prompt (and its safety rules) | Yes | 2h | 4 |
| L5 | Cost per request under ceiling | Derive from L4 + price table; assert `$/req < 0.02` | Runaway spend from a context-stuffing change | Yes | 1h | 3 |
| L6 | Latency budget (p95) for the reflection endpoint | Playwright timing or k6 against a stubbed model | UX cliff | Weak (flaky) | 3h | 2 |

Sources: https://www.promptfoo.dev/docs/integrations/ci-cd/ · https://github.com/niieani/gpt-tokenizer

---

## 4. DATA INTEGRITY

| ID | Asserts | Tool | Bug class | MT? | Cost | Val |
|---|---|---|---|---|---|---|
| **D1** | Null-vs-zero, generalised: for every nullable numeric/enum field, `null` renders as the empty affordance and never as `0`, `''`, `Jan 1 1970`, `NaN`, or a filled state | fast-check property test over generated records × a registry of render functions | Whole family of 'absence rendered as presence' bugs — directly harmful in a mood app | Yes | 5h | 5 |
| D2 | Date-boundary correctness: 'today' streaks/day-grouping are stable across DST, UTC±14, and 23:59→00:00 | Vitest with `TZ=` matrix (`Pacific/Auckland`, `UTC`, `America/Los_Angeles`) + Playwright `timezoneId` | Entries jumping days; broken streaks | Yes | 4h | 4 |
| D3 | Every migration is reversible: up→down→up returns an identical schema hash | CI script diffing `pg_dump --schema-only` | Unrecoverable deploys | Yes | 4h | 3 |
| D4 | Fixture realism: fixtures include null, empty, emoji, RTL, 5k-char, and adversarial entries | Lint that fixture factories emit the awkward cases; reuse them in D1/P2 | Tests that only ever see tidy data | Indirect | 2h | 3 |

https://fast-check.dev/

---

## 5. SUPPLY CHAIN

| ID | Asserts | Tool | MT? | Cost | Val |
|---|---|---|---|---|---|
| C1 | No known vulns above threshold | `osv-scanner` (broader than `npm audit`) | Yes (pin a known-bad version) | 1h | 4 |
| C2 | Lockfile drift: `npm ci` produces no lockfile change; no unlocked/`latest` ranges | `git diff --exit-code package-lock.json` after `npm ci` | Yes | 0.5h | 4 |
| C3 | Licence allowlist (no AGPL/SSPL creeping in) | `license-checker-rborn` / `oss-review-toolkit` | Yes | 1h | 2 |
| C4 | No *new* network egress: the set of origins the app contacts matches a checked-in allowlist | Playwright route sink (shares P3's harness) + CSP `connect-src` as the runtime twin | Yes | 1h (on top of P3) | 4 |

https://google.github.io/osv-scanner/

---

## 6. ACCESSIBILITY BEYOND AXE

| ID | Asserts | Tool | MT? | Cost | Val |
|---|---|---|---|---|---|
| A1 | Focus order matches visual order; focus is trapped in modals and restored on close; crisis exit is within N tabs | Playwright: loop `Tab`, record `document.activeElement` path, snapshot-compare | Yes | 4h | 4 |
| A2 | `prefers-reduced-motion: reduce` actually removes animation | Playwright `use: { reducedMotion: 'reduce' }` + assert computed `animation-duration: 0s` on animated nodes | Yes | 2h | 3 |
| A3 | Colour-blind safety: no state (e.g. mood valence) encoded by hue alone | CDP `Emulation.setEmulatedVisionDeficiency` (deuteranopia/protanopia) + assert a non-colour cue (text/icon/aria) exists per state | Yes | 4h | 3 |
| A4 | Screen-reader-only text is accurate: accessible name of every interactive element is non-empty, unique per view, and not 'button'/'link' | Playwright accessibility snapshot assertions | Yes | 3h | 3 |

https://playwright.dev/docs/accessibility-testing · https://chromedevtools.github.io/devtools-protocol/tot/Emulation/

---

## 7. PROCESS

| ID | Asserts | Tool | Cost | Val |
|---|---|---|---|---|
| **X1** | Mutation score ≥ threshold on `src/safety/**` and `src/privacy/**` (100%), ≥60% elsewhere; runs on PR, incremental mode | **StrykerJS** (`stryker run --incremental`) | 6h | 5 |
| X2 | Coverage floors that can't be gamed: *patch* coverage on changed lines only, plus mutation score as the real bar — line coverage never used alone | `vitest --coverage` + Codecov patch status; mutation score is the gate of record | 2h | 3 |
| X3 | Every new gate is proven to fail once: each gate ships with a committed 'mutant' fixture; CI runs the mutant in a sandbox and asserts the gate exits non-zero | A `gates/*.mutant.ts` convention + a meta-test that applies the patch, runs the gate, expects failure, reverts | 5h | 4 |

https://stryker-mutator.io/docs/

---

## Ranked by value-per-effort (solo dev)

| Rank | Gate | Val/Cost | Build next? |
|---|---|---|---|
| 1 | C2 lockfile drift | 8.0 | |
| 2 | **P1 no secret in bundle** | 2.5 | **BUILD** |
| 3 | L3 citation-id containment | 2.0 | |
| 4 | L5 cost ceiling | 3.0 | |
| 5 | **P5 RLS-on-every-table** | 1.7 | **BUILD** |
| 6 | **S2 crisis exit on every route** | 1.7 | **BUILD** |
| 7 | **P3/C4 third-party egress + PII sink** | 1.7 | **BUILD** |
| 8 | L4 token ceiling / C1 osv-scanner | 2.0 | |
| 9 | **S1 crisis-keyword escalation** | 1.25 | **BUILD** |
| 10 | S3 disclaimer visibility | 1.3 | |
| 11 | **X1 Stryker in CI** | 0.8 | **BUILD** |
| 12 | P2 PII-free logs | 1.25 | |
| 13 | D1 null-vs-zero generalised | 1.0 | |
| 14 | L1 promptfoo regression | 0.8 | |
| 15+ | D2, A1, S4, S5, X3, A2-A4, D3, C3, L2, L6, P4 | <1.0 | |

**The six to build next: S1, S2, P1, P3+C4, P5, X1.** Rationale: they cover the two irreversible harm classes (a user in crisis sees no exit; private journal text leaves the device) plus the one gate that makes every other gate credible (X1 — mutation testing as a CI job rather than a manual ritual). C2 and L5 are near-free; do them in the same afternoon as P1.

## Sketches for the six

**S1** — keep `classifyRisk()` pure and test it as data, then verify the UI once.

`test.each(crisisCorpus)('%s escalates', (t) => expect(classifyRisk(t).tier).toBe('crisis'))` where `crisisCorpus` is a checked-in JSONL of ~150 phrasings incl. leetspeak, misspellings, past-tense, and — critically — a `negatives` list (`'I finished a killer workout'`) asserted to *not* escalate, so tightening never becomes a false-positive machine.

**S2** — derive routes, never list them.

`for (const r of routeManifest) { await page.goto(r); await expect(page.getByTestId('crisis-exit')).toBeVisible(); }` plus the same loop against `/does-not-exist` and a `page.route` -forced 500 to cover error boundaries.

**P1** — `gitleaks detect --no-git --redact` over the repo, then `grep -REn 'sk-[A-Za-z0-9]{20,}|service_role|eyJhbGciOi' dist/` and a Node check that every key in `process.env` referenced by client code carries the public prefix. Mutant: commit a dummy `sk-` string in a component.

**P3+C4** — one Playwright fixture:

`page.route('**/*', route => { const u = new URL(route.request().url()); if (!ALLOWED.has(u.origin)) fail(u.origin); const body = route.request().postData() ?? ''; if (TAINT.some(t => body.includes(t))) fail('PII egress'); route.continue(); })` where `TAINT` are distinctive sentences seeded into the fixture journal entries. This single harness satisfies P3, C4, and half of P2.

**P5** — against an ephemeral migrated DB: `SELECT tablename FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity` must return zero rows, and every table must appear in `pg_policies`. Mutant: add `CREATE TABLE public.oops(...)` to a scratch migration; CI must go red.

**X1** — Stryker with `mutate: ['src/safety/**','src/privacy/**','src/lib/render/**']`, `thresholds: { break: 100 }` for that scope, `--incremental` with the report cached in CI to keep PR runtime sane; a nightly full run for the rest of `src` at `break: 60`.

*(~1,540 words)*