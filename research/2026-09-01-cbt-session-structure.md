# CBT Session Structure — Engineering Reference

> **Scope note for `better-me`:** everything below describes *clinical* practice. It is included so the app's structures are faithful in shape, not so the app performs therapy. §7 draws the line.

---

## 1. Canonical structure of a single session

Standard adult CBT session = **50 minutes**. The canonical sequence (J. Beck, *Cognitive Behavior Therapy: Basics and Beyond*; VA/DoD CBT-D manual; Beck Institute training) is a fixed ordered pipeline — a good state machine.

| # | Phase | Purpose | Typical duration |
|---|---|---|---|
| 1 | **Mood check** | Objective symptom tracking; makes progress explicit; surfaces risk (suicidality) before anything else | 2–5 min |
| 2 | **Bridge from last session** | Continuity: "what stood out from last week?" Recovers the thread and tests retention | 2–3 min |
| 3 | **Agenda setting** | Collaborative, *prioritised* list of 1–3 named items. Strategic, not open-ended venting | 3–5 min |
| 4 | **Homework review** | Non-negotiable; skipping it extinguishes homework compliance | 5–10 min |
| 5 | **Working the agenda items** | The core: guided discovery + one explicit technique (thought record, experiment, etc.) | 20–30 min |
| 6 | **Capsule (periodic) summaries** | Interleaved *throughout* phase 5, every ~10 min or at each topic transition; checks shared understanding, consolidates learning | 1–2 min each |
| 7 | **New homework** | Written down, rationale checked, likelihood-of-completion rated | 3–5 min |
| 8 | **Final summary + feedback** | "What was most helpful today? Anything that bothered you?" Repairs alliance ruptures early | 3–5 min |

State-machine notes: phases 1–4 and 7–8 are near-mandatory transitions; phase 5↔6 is a loop; a **risk detection at phase 1 pre-empts the entire agenda** and re-routes. Session 1 differs: it adds socialisation to the cognitive model, problem list, goal setting, and psychoeducation.

Sources: https://beckinstitute.org/ · https://mirecc.va.gov/MIRECC/docs/CBT-D_Manual_Depression.pdf · https://www.ncbi.nlm.nih.gov/books/NBK470241/

---

## 2. The arc across sessions

Typical course: **12–20 sessions**, weekly, tapering to fortnightly/monthly.

| Stage | Sessions | Content | How structure changes |
|---|---|---|---|
| Assessment & formulation | 1–2 (–4) | History, problem list, goals, measures baseline, shared longitudinal formulation (Beck's Cognitive Conceptualisation Diagram; Padesky's 5-Part / "hot cross bun" model) | Therapist-led; longer agenda-setting; heavy psychoeducation |
| Early / skill-building | 3–6 | Behavioural activation, activity scheduling, thought records, distortion labelling | Highly structured, didactic; therapist sets most of the agenda |
| Middle phase | 7–14 | Behavioural experiments, exposure, downward arrow → intermediate beliefs (rules/assumptions) and core beliefs; schema-level work | Client increasingly sets agenda; sessions shift from symptom-of-the-week to belief-level themes |
| Relapse prevention & ending | last 2–4 | Therapy blueprint, early-warning signs, "what would I do if…", self-therapy sessions | Sessions spaced out (fortnightly/monthly boosters); client runs the structure themselves |

The explicit goal is **the client becoming their own therapist** — structure is progressively handed over. That transfer is the design principle a self-help tool can honestly borrow.

---

## 3. Worksheet field specifications

### 3.1 Thought Record — 5-column (Beck) and 7-column (Padesky, 1983)

Padesky's 7-column record was the first to add evidence columns and an alternative/balanced-thought column (https://mindovermood.com/note-about-7-column-thought-record/). **Mind Over Mood worksheets are © Guilford Press — reproduce the *structure*, write your own labels and prompts.**

| Col | Official label (MOM 2e, Wksht 9.2) | Type | Scale / constraint |
|---|---|---|---|
| 1 | Situation | text | Who / what / when / where |
| 2 | Moods | array<{label, rating}> | Single word per mood; **0–100 %** |
| 3 | Automatic Thoughts (Images) | array<{text, is_hot}> | One flagged as the **hot thought** |
| 4 | Evidence That Supports the Hot Thought | text[] | Facts only, not interpretations |
| 5 | Evidence That Does Not Support the Hot Thought | text[] | |
| 6 | Alternative / Balanced Thoughts | {text, believability} | Believability **0–100 %** |
| 7 | Rate Moods Now | array<{label, rating}> | Re-rate cols-2 moods, **0–100 %** |

**5-column (Beck) variant:** Situation · Automatic Thought(s) *(+ belief % )* · Emotion(s) *(+ intensity 0–100)* · Adaptive/Alternative Response *(+ belief %)* · Outcome *(re-rate belief in AT %, re-rate emotion 0–100)*. Beck's DTR also has an optional **cognitive distortion** field on the AT.

### 3.2 Behavioural Experiment Record (Bennett-Levy et al., *Oxford Guide to Behavioural Experiments in CBT*, 2004)

| Field | Type | Notes |
|---|---|---|
| `target_cognition` | text | Belief to be tested |
| `belief_rating_before` | int 0–100 | |
| `alternative_belief` | text + int 0–100 | Optional B-vs-B design |
| `experiment` | text | What, where, when, with whom |
| `prediction` | text | Must be **specific and falsifiable** |
| `safety_behaviours_to_drop` | text[] | |
| `problems_anticipated` / `strategies` | text | |
| `outcome` | text | What *actually* happened |
| `belief_rating_after` | int 0–100 | |
| `what_i_learned` | text | The reflective step — the point of the record |
| `follow_up` | text | Next experiment |

### 3.3 Activity Schedule / Weekly Activity Record

Grid: 7 days × hourly or 3 blocks (morning/afternoon/evening). Per cell: `activity` (text), **`M` = Mastery 0–10**, **`P` = Pleasure 0–10** (Beck's original used 0–5; 0–10 is now common). Prospective variant adds `planned` vs `actual` and `mood_rating`.

### 3.4 Exposure Hierarchy / SUDS Ladder

`items[]`: `{ description, suds_anticipated: 0–100, rank }` — Wolpe's **Subjective Units of Distress Scale, 0–100** (0 = complete calm, 100 = worst imaginable). Exposure trial log: `{ item_id, date, suds_start, suds_peak, suds_end, duration_min, safety_behaviours_used[], learning }`. Inhibitory-learning variants replace habituation targets with `expectancy_before` / `outcome`.

### 3.5 Downward Arrow

Recursive: `{ thought, question: "If that were true, what would it mean about you/others/the future?" , child }` — repeat 3–6 levels until a **core belief** ("I'm unlovable", "I'm a failure", "the world is dangerous") is reached; terminate when answers stop changing.

### 3.6 Cost-Benefit Analysis

2×2: `advantages_of_believing` / `disadvantages_of_believing` / `advantages_of_alternative` / `disadvantages_of_alternative`; optional 0–100 weighting per row; `conclusion` text.

### 3.7 Core Belief Worksheet (J. Beck)

`old_core_belief` + `belief_now %` + `belief_most/least_this_week %`; `new_belief` + `belief_now %`; `evidence_contradicting_old_belief[]`; `evidence_supporting_old_belief_with_reframe[]` (two-column: evidence + reframe). Companion **Positive Data Log**: daily entries of evidence for the new belief.

### 3.8 Safety-Behaviour Log

`{ situation, feared_outcome, safety_behaviour, in_situation_anxiety 0–100, what_it_prevented_me_learning, dropped? (bool), result_when_dropped }`

---

## 4. Measures

| Instrument | Items | Item scale | Range | Cutoffs | Licence |
|---|---|---|---|---|---|
| **PHQ-9** (depression, last 2 weeks) | 9 + 1 unscored functional-impairment item | 0–3 (not at all → nearly every day) | 0–27 | 5 / 10 / 15 / 20 = mild / moderate / moderately severe / severe | **Public domain.** "No permission required to reproduce, translate, display or distribute" (Pfizer, released 2010) |
| **GAD-7** (anxiety) | 7 | 0–3 | 0–21 | 5 / 10 / 15 = mild / moderate / severe; ≥10 = clinical threshold | Public domain, same statement |
| **PHQ-2** | 2 | 0–3 | 0–6 | ≥3 → administer PHQ-9 | Public domain |
| **SRS** (Session Rating Scale, Duncan & Miller 2003) — alliance | 4 visual-analog 10 cm lines | 0–10 each | 0–40 | **≤36 = alliance concern** | **Licensed.** Free paper-and-pencil licence for individuals; *"NO ELECTRONIC OR DIGITAL USE OF THE SCALES IS PERMITTED"* without an authorised vendor agreement — **do not implement** |
| **ORS** (Outcome Rating Scale) | 4 VAS | 0–10 | 0–40 | <25 clinical range | Same restriction as SRS |
| **CTRS** (Cognitive Therapy Rating Scale) — *therapist* competence, not client-facing | 11 | 0–6 | 0–66 | ≥40 = competence threshold | Beck Institute, free for training use |

**⚠ PHQ-9 item 9** — *"Thoughts that you would be better off dead, or of hurting yourself in some way"* — is a suicidality item. **Any response ≥1 must trigger escalation**, independent of total score. In `better-me`: hard-wire this into the deterministic risk classifier outside the LLM; a non-zero item 9 should short-circuit the session flow to signposting (crisis lines, GP/emergency), never to an LLM-generated response. Given that, seriously consider **omitting PHQ-9 item 9 entirely** or not administering PHQ-9 at all — administering a depression *screener* edges a self-reflection tool toward a diagnostic claim.

Sources: https://www.phqscreeners.com · https://www.scottdmiller.com/downloadmeasures · https://beckinstitute.org/

---

## 5. Cognitive distortion taxonomy

(Beck's "cognitive errors"; Burns, *Feeling Good*, popularised the 10-item list.)

| Key | Distortion | One-line definition |
|---|---|---|
| `all_or_nothing` | All-or-nothing / black-and-white | Seeing things in two categories with no middle ground |
| `overgeneralisation` | Overgeneralisation | Treating one event as a never-ending pattern ("always", "never") |
| `mental_filter` | Mental filter | Dwelling on one negative detail so the whole picture darkens |
| `disqualifying_positive` | Discounting the positive | Insisting positives "don't count" |
| `jumping_conclusions` | Jumping to conclusions | Concluding without evidence — includes the next two |
| `mind_reading` | Mind reading | Assuming you know what others think of you |
| `fortune_telling` | Fortune telling | Predicting the future negatively as established fact |
| `catastrophising` | Catastrophising / magnification | Assuming the worst outcome and that you couldn't cope |
| `minimisation` | Minimisation | Shrinking your own strengths or good outcomes |
| `emotional_reasoning` | Emotional reasoning | "I feel it, therefore it's true" |
| `should_statements` | Should statements | Rigid rules for self/others; produces guilt or resentment |
| `labelling` | Labelling | Attaching a fixed global label to self or others |
| `personalisation` | Personalisation & blame | Taking responsibility for things not wholly in your control |
| `tunnel_vision` | Tunnel vision | Seeing only the negative aspects of a situation |

---

## 6. Socratic questioning — prompt library

Padesky's **four-stage model of guided discovery** ("Socratic Questioning: Changing Minds or Guiding Discovery?", 1993, https://padesky.com/newpad/wp-content/uploads/2012/11/socquest.pdf):

1. **Informational questions** — surface facts outside current awareness
2. **Empathic listening** — reflect accurately
3. **Summarising** — collect what's emerged
4. **Synthesising/analytical questions** — apply the new information to the original belief

Stage-4 is the step most tools skip; without it, questioning becomes interrogation.

**Question sequence for examining a thought** (Beck's standard evaluation questions):

1. What went through your mind just then? What's the image?
2. How much do you believe that, 0–100?
3. What emotion does that bring, and how strong, 0–100?
4. What's the evidence *for* this thought? What are the actual facts?
5. What's the evidence *against* it — what facts don't fit?
6. Is there an alternative explanation for what happened?
7. What's the worst that could realistically happen — and how would you cope? What's the best? What's the most realistic?
8. What's the effect of believing this thought? What would change if I believed something different?
9. What would I tell a friend who told me this about themselves?
10. Has this happened before? What actually happened then?
11. Am I confusing a thought with a fact? Am I judging with hindsight I didn't have?
12. Now — what's a more balanced way to put it? Re-rate belief and mood, 0–100.

**Downward arrow (belief-level):** "Suppose that were true — what would that mean to you? … And if that were so, what would that say about you?" Repeat until it bottoms out.

**Behavioural-experiment framing:** "How could we find out whether that's true? What would you predict? What exactly would we see if you're right — and what if you're wrong?"

---

## 7. Non-clinical tool: what's legitimate vs what needs a therapist

**Legitimate for `better-me`:**
- Structured self-reflection using CBT *shapes* — thought-record-style prompts, activity logs, values/goal setting, Socratic prompt sequences
- Psychoeducation on the cognitive model, framed as general information
- Self-tracking of mood on a plain 0–100 self-rating (not a validated screener)
- Capsule summaries, homework-style intentions, blueprints — the self-management transfer that late-phase CBT aims at anyway
- Explicit signposting to professional help and crisis services

**Requires a licensed clinician — build hard refusals:**
- Diagnosis, differential diagnosis, or interpreting a screener score as a condition
- Any claim to treat, cure, or reduce symptoms of a disorder
- Exposure therapy, trauma processing, imagery rescripting, schema-level restructuring — these are the interventions most likely to harm unsupervised
- Risk assessment and safety planning; management of suicidality, self-harm, psychosis, eating disorders, substance dependence
- Medication advice

**Design consequences:** deterministic risk classifier outside the LLM as a hard gate on every turn (already your architecture); no gamification (streaks/rewards distort honest self-report and can shame relapse); label all outputs as reflection, never assessment; avoid clinical framing in copy ("session" is fine; "treatment", "therapy", "symptoms improved" are not); no clinical claims in marketing. Regulatory note: in the UK (MHRA) and EU (MDR), software claiming to *treat or diagnose* a condition can be a medical device; software offering general wellbeing reflection is not — the copy is what determines which side you land on. Get real regulatory advice before shipping publicly.

**Key sources:** https://beckinstitute.org/cbt-resources/ · https://padesky.com/clinical-corner/publications/ · https://mindovermood.com/worksheets/ · https://mirecc.va.gov/MIRECC/docs/CBT-D_Manual_Depression.pdf · https://www.psychologytools.com/ · https://www.getselfhelp.co.uk/