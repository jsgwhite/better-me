# Spike — Jungian modality research (Fable 5.1 run)

**Branch:** `spike/jungian-research`
**Status:** in progress — Fable 5.1 unavailable, drafting routed to `gpt-5.6-luna` (see Run log)
**Date:** 2026-09-02

The second modality after CBT, and the first research run routed to
**`claude-fable-5-1`**. Produces the clinical reference the modality engine
will be built against, plus a companion design doc mapping it onto the engine
shape.

Longer arc this feeds: voice-native talk therapy — the "analyst" prompts by
voice, the user speaks dreams and active-imagination dialogue, and eventually
the analyst voice talks back. This run only produces the *reference*; no app
code.

---

## Why Jungian, why now

- `PLAN.md` §8 Q2: CBT first (done — `research/2026-09-01-cbt-session-structure.md`),
  **Jungian second, as the proof the modality engine generalises** beyond a
  form-shaped therapy.
- `PLAN.md` D1: a modality = *state machine + technique library + retrieval
  corpus + system prompt*, **not** "a model that read a book". Jungian is the
  hard case for that claim — its sessions are far less structured than CBT, so
  if the engine shape survives contact with Jungian practice it survives.
- Voice through-line: active imagination *is* spoken dialogue; the word
  association experiment *is* timed call-and-response. Jungian technique is
  unusually voice-native, which is why it is the right modality to pair with
  the voice spike.

---

## Deliverables

| File | Owner | Contents |
|---|---|---|
| `research/2026-09-02-jungian-session-structure.md` | **Fable 5.1** drafts, parent verifies | The clinical reference — 6 sections below |
| `docs/MODALITY-JUNGIAN.md` | **parent** | Maps the research onto `PLAN.md` D1: the phase state machine, the technique-library entries, what goes in the retrieval corpus, the system-prompt shape, and the safety gates specific to Jungian work |

### Research brief — required structure (mirror of the CBT brief + a voice section)

1. **Canonical structure of a single session** — phase list, with an explicit,
   honest note on how much looser this is than CBT's 8-phase agenda. Frequency
   (classical analysis 2–4×/week vs analytical psychotherapy 1×/week),
   setting, the role of the analytic frame.
2. **The arc across an analysis** — stages over time. Must include **Jung's own
   four stages** — confession / elucidation / education / transformation — with
   citation, plus the modern initial → reductive → synthetic/constructive →
   termination framing.
3. **Typed artefact schemas** — field name / type / constraint, as in CBT §3.
   ≥4 artefacts; **dream record** and **active-imagination log** are required.
   Candidates: dream record, active-imagination dialogue log, personal symbol
   lexicon, image/mandala metadata, anamnesis (life-history) structure, complex
   map, typology profile.
4. **Assessment instruments + licence status** — for each candidate (Word
   Association Experiment, MBTI, PMAI / Pearson-Marr, Singer-Loomis, IPIP Big
   Five as an open non-Jungian alternative): items, scale, and an explicit
   verdict — *public domain* / *proprietary — do not implement* / *open
   alternative*. Expected honest finding: **Jungian ships with no standardised
   client instrument**; structured qualitative artefacts do the work instead.
5. **Technique taxonomy** — ≥8 techniques (active imagination, dream analysis +
   amplification + the series method, word association experiment, transference
   / counter-transference work, complex work, shadow work, dialogue with inner
   figures, sandplay, expressive art / mandala, authentic movement, typological
   analysis, working with synchronicity, the transcendent function). Each:
   one-line definition, what the *client* does, and a **contraindication /
   caution** line where one exists — active imagination especially (weak ego,
   psychosis, acute dissociation, acute crisis).
6. **Voice-fit** — classify every technique in §5 as **voice-native / partial /
   not**, and sketch the "analyst voice" role for the voice-native ones
   (amplification prompts, association elicitation, holding silence, reading a
   reflection back).

Plus a short **"What is contested / thin"** note — the Jungian evidence base is
weak relative to CBT and the brief must say so.

---

## The loop

**Goal (X):** the draft passes every rubric check below.

**Judge:** the parent, against the rubric — not Fable grading itself
(`PLAN.md` §7.3). Checks are structural where possible.

**Ladder (one change per round):** each revision round addresses the specific
failing checks from the previous round, fed back to Fable with line references.

**Doors:**
| Door | Fires when | Then |
|---|---|---|
| Success | all rubric checks pass | write `docs/MODALITY-JUNGIAN.md`, commit |
| Budget | 3 Fable revision rounds used | resumable — parent decides whether to raise it |
| Plateau | 2 rounds, no net check improvement | parent finishes the brief by hand; the doc's "what broke" section records what Fable could not do |

### Rubric

| # | Check |
|---|---|
| R1 | All six sections present and non-empty; the "contested/thin" note present |
| R2 | Every technique in §5 has ≥1 specific citation (author + work, or a named modern clinical handbook) |
| R3 | §1 gives an explicit phase list **and** states plainly how loose the structure is vs CBT |
| R4 | §2 includes Jung's four-stage model with citation |
| R5 | §3: ≥4 typed artefact schemas (name / type / constraint); dream record + active-imagination log among them |
| R6 | §4: each instrument gets an explicit licence verdict and the section reaches a recommendation |
| R7 | §5: ≥8 techniques; each with a caution line where one genuinely exists (active imagination must have one) |
| R8 | §6: every §5 technique classified voice-native / partial / not; talk-back role sketched |
| R9 | No verbatim quotation >25 words from any in-copyright work; all quotes attributed (`PLAN.md` §7.6 — no corpus text in git) |
| R10 | No clinical claims ("treats / reduces X"); no deterministic archetype typing ("you are the Hero") |
| R11 | 150–320 lines; dense reference register matching the CBT brief |
| R12 | Sources are real and checkable — parent spot-verifies ≥6 citations |

---

## Model routing

| Step | Model | Note |
|---|---|---|
| Probe | Fable 5.1 (subagent, `model: "fable"`) | One small call: "8 core Jungian techniques — one-line definition + one citation each, plain list." Parent reads the **raw** output (`MODEL-ROUTING.md`: run one call by hand, print the bytes) and decides go / no-go. |
| Full draft + revisions | Fable 5.1 | Tight prompt carrying the §1–§6 template and the rubric so it needs no repo exploration. |
| Rubric judging, citation spot-checks, prose tightening | parent (Anthropic) | Unverifiable work stays with the parent. |
| `docs/MODALITY-JUNGIAN.md` | parent | Design synthesis, not research. |

`claude-fable-5` in `MODEL-ROUTING.md` is metered against a NZ$50/month wallet
(51% used by 1 Sept, resets 1 Oct). Keeping this to **one probe + one full
draft + ≤3 short revisions** is the budget discipline; if a round is cheap to
skip, the parent absorbs it.

---

## Run log

**2026-09-02 — Fable 5.1 unavailable through both paths.**

| Path | Result |
|---|---|
| Anthropic direct (`Agent`, `model: "fable"` → `claude-fable-5-1`) | HTTP 429 `rate_limit` — *"You've hit your monthly spend limit."* |
| `opencode run -m opencode/claude-fable-5-1` (Zen workspace) | *"Insufficient balance."* Same finding as PHASE-0 had for `claude-fable-5`. |

Both Fable wallets are dry until they reset. This matches, and now confirms,
the `MODEL-ROUTING.md` warning that the credit wallet — not the subscription —
is the bottleneck.

**Routing decision:** draft the brief with **`opencode-go/gpt-5.6-luna`** —
`MODEL-ROUTING.md`'s top bench model (100%, fastest) and its explicit pick for
"bulk docs". The routing doc already reserves Fable for "one architecture call
per phase"; a research brief was arguably never Fable's job. The parent still
judges every rubric check and writes `docs/MODALITY-JUNGIAN.md`. If a Fable
wallet is back before that doc is written, the design synthesis is the call
worth spending it on.

- Probe (`opencode-go/gpt-5.6-luna`): timed out once at 120s via a wrapped
  shell timeout; re-run unbounded in the background. (luna's 5.6s bench figure
  was on tiny structural tasks; a citation-heavy 8-item answer is a different
  load — this one ran web searches first.)
- **Probe verdict: pass.** 8 techniques, all central to Jungian practice, each
  with a specific CW volume or named modern text. Spot-checked citations:
  Word Association → CW 2, Complex Theory → CW 8 (1934), Practical Use of
  Dream-Analysis → CW 16 (1934), Psychology of the Transference → CW 16 (1946),
  Kalff *Sandplay* 1980 — all correct. "The Transcendent Function" is written
  1916 / published 1957 — luna gave 1916 and said "UNCERTAIN: none", slightly
  overconfident but not wrong. **Go: full brief routed to `gpt-5.6-luna`.**
- A parallel `glm-5.3` probe was started for comparison, then cancelled — the
  answered question was "probe then full run", not "probe + compare".

**2026-09-02 (later) — full draft run stalled.** `gpt-5.6-luna` on the full
6-section prompt produced no output in 30+ min and was killed. The probe had
returned in ~90s; the larger prompt appears to have sent it into a web-search
loop, or `opencode-go` degraded for the evening (a trivial free-model call also
would not return). **Brief is not yet drafted.** Options for the next attempt,
in order: (1) parent drafts it directly — the parent is not metered against the
`opencode-go` or Fable wallets, and a citation-heavy safety-relevant brief is
weak routing for a cheap model anyway; (2) retry `glm-5.3` (bench #2) with a
tighter, search-disabled prompt; (3) schedule a retry once the wallet window
resets. The rubric and the companion-doc plan are unchanged.

---

## Guardrails

- **Active imagination is not a universal technique.** It is contraindicated in
  psychosis, acute dissociation, fragile ego strength, and acute crisis. The
  brief must surface this, and `docs/MODALITY-JUNGIAN.md` must route it through
  the P4 safety layer — the app may not offer it unconditionally.
- The app **interprets nothing** as clinical fact. It elicits the user's own
  associations and amplifications; it does not tell them what their dream means.
- **No deterministic typing.** No "your archetype is X", no MBTI-style
  four-letter verdicts.
- **Copyright.** Jung's *Collected Works*, the *Red Book*, von Franz, Hillman,
  Kalsched are all in copyright. The brief paraphrases and cites; it does not
  reproduce.

---

## Related

- `research/2026-09-01-cbt-session-structure.md` — the structural template
- `docs/PLAN.md` §2 (how a modality works), D1, §8 Q2
- `docs/MODEL-ROUTING.md` — why Fable, and the wallet
- `docs/SPIKE-VOICE.md` — the voice ability this modality is meant to use
