# Jungian Session Structure — Engineering Reference

*Drafted by `opencode-go/gpt-5.6-luna` (2026-09-03) from the prompt in
`docs/SPIKE-JUNGIAN-RESEARCH.md`, after `claude-fable-5-1` (spend-limited) and
`opencode-go/glm-5.3` (stalled twice) could not. Parent-verified against the
12-check rubric in that spec — all pass; CW volume attributions spot-checked
against ~10 citations. `[verify]` marks the model's own low-confidence items.*

## 1. Canonical structure of a single session

| Phase | Purpose | Rough duration |
|---|---|---:|
| check-in and frame | Establish present state, consent, privacy, and the session boundary. | 5–10 min |
| material selection | Let the user choose a dream, image, event, affect, or recurring concern. | 5–10 min |
| association / description | Collect the user's own particulars before importing theory. | 10–20 min |
| exploration | Follow affect, metaphor, complexes, and possible compensations in the material. | 20–35 min |
| symbolic expansion | Offer parallel cultural or mythic associations as hypotheses, not verdicts. | 10–20 min |
| integration | Record a provisional question, tension, image, or experiment for reflection. | 5–10 min |
| close and safety check | Return attention to ordinary context; identify distress and stop conditions. | 5–10 min |

This is substantially looser than a CBT fixed agenda: Jungian work is generally non-directive and follows the material that emerges (Jung, “The Practical Use of Dream-Analysis,” CW 16; Stein, *Jung's Map of the Soul*). The table is an implementation scaffold, not a classical protocol; a session may remain with one image or dream. Classical analysis commonly uses 2–4 meetings per week, whereas analytical psychotherapy is often approximately weekly; frequency is a frame variable, not a self-help requirement (Jung, “The Psychology of the Transference,” CW 16; Samuels, *Jung and the Post-Jungians*). The analytic frame/container includes time, place, confidentiality, role limits, and regularity; dreams are a recurring entry point because Jung treated them as spontaneous symbolic material requiring the dreamer's associations (Jung, *The Practice of Psychotherapy*, CW 16).

## 2. The arc across an analysis

| Stage | Rough timeframe | Content | How the analyst's stance shifts |
|---|---|---|---|
| confession / catharsis | early weeks to months | Telling the life history; affective disclosure; recognition of a problem. | Witness and contain; do not rush to meaning. |
| elucidation / interpretation | months | Personal unconscious, complexes, projections, dreams, and shadow material. | Ask for associations; formulate tentatively. |
| education | months to years | Conscious adaptation, typological imbalance, values, relationships, and life tasks. | Become more reality- and development-oriented. |
| transformation | later phases; non-linear | Individuation, symbolic attitude, archetypal patterns, and relation to the Self. | Participate dialogically while preserving the user's agency. |
| initial / anamnesis | first weeks to months | Presenting concern, developmental and family history, recurring motifs, and current context. | Build a map without reducing the person to history. |
| reductive | early to middle work | Personal unconscious, complexes, shadow, defenses, and biographical causation. | Clarify personal meaning before archetypal amplification. |
| synthetic / constructive | middle to later work | New relation among conscious attitude, unconscious material, archetypal images, and the Self. | Support integration rather than explain everything. |
| termination | planned final phase | Review motifs, changes in self-observation, unfinished questions, and future supports. | Make the ending explicit; avoid indefinite dependency. |

Jung's four-stage formulation is confession/catharsis, elucidation/interpretation, education, and transformation (Jung, “Problems of Modern Psychotherapy,” CW 16 [verify]). Modern summaries commonly distinguish initial anamnesis, reductive work, synthetic or constructive work, and termination; these are overlapping tendencies, not a universal chronology (Stein, *Jung's Map of the Soul*; Samuels, *Jung and the Post-Jungians*). Months and years are orientation ranges only: depth, frequency, setting, and model differ across schools (Cambridge Companion to Jung, eds. Young-Eisendrath and Dawson).

## 3. Typed artefact schemas

All identifiers are local and versioned. A schema stores reflection data; it does not diagnose an unconscious structure.

### Dream record

| Field | Type | Constraint |
|---|---|---|
| id | text | Unique, opaque, local. |
| recorded_at | date | Required; date user recorded it. |
| dream_date | date | Optional; unknown dates allowed. |
| narrative | text | User's account; preserve uncertainty and sequence. |
| affect | text[] | User-supplied feeling words only. |
| associations | array<{fragment:text,association:text}> | Each association linked to a dream fragment. |
| waking_context | text | Events, concerns, and bodily state supplied by user. |
| motifs | text[] | Descriptive labels, not archetype assignments. |
| user_hypothesis | text | Provisional meaning in the user's words. |
| consent_to_reflect | bool | Required before generated prompts. |

### Active imagination log

| Field | Type | Constraint |
|---|---|---|
| id | text | Unique, opaque, local. |
| started_at | date | Required. |
| entry_point | text | Image, dream fragment, body sensation, or figure. |
| intention | text | User's stated question or purpose. |
| dialogue | array<{speaker:enum{self,figure,observer},text:text}> | Preserve turns; never relabel speakers automatically. |
| affect_before | text[] | User-reported only. |
| affect_after | text[] | User-reported only. |
| grounding | text | Concrete return-to-present action. |
| reality_check | enum{intact,uncertain,impaired,not_assessed} | Required; stop if impaired or uncertain with acute distress. |
| integration_note | text | What the user chooses to retain or question. |

### Personal symbol lexicon

| Field | Type | Constraint |
|---|---|---|
| symbol | text | User's label; no canonical meaning field. |
| variants | text[] | Images, words, people, or situations linked by user. |
| personal_associations | text[] | First-person associations required. |
| cultural_associations | text[] | Separate from personal material; cite source if imported. |
| affect_profile | text[] | Repeated affect descriptors. |
| contexts | text[] | Sessions or records where it occurs. |
| confidence | enum{tentative,recurring,well_attested} | Describes recurrence, not truth. |

### Image / mandala metadata

| Field | Type | Constraint |
|---|---|---|
| id | text | Unique, opaque, local. |
| created_at | date | Required. |
| medium | enum{drawing,collage,photo,generated_image,other} | Record provenance. |
| image_ref | text | Local reference; no hidden semantic extraction. |
| title | text | User-provided title. |
| formal_features | text[] | Shape, colour, boundary, symmetry, density; descriptive only. |
| maker_associations | text[] | User's associations. |
| context | text | Prompt and state at creation. |
| reflection | text | User's subsequent account. |

### Anamnesis outline

| Field | Type | Constraint |
|---|---|---|
| period | enum{early_childhood,school,adolescence,early_adult,midlife,later_life,current} | One life period. |
| events | text[] | User-selected events; omit unnecessary detail. |
| relationships | text[] | Roles and perceived patterns, not third-party diagnoses. |
| losses_and_transitions | text[] | User-described changes. |
| recurring_questions | text[] | Questions, conflicts, and values. |
| source_date | date | When the outline was entered or revised. |

### Complex map

| Field | Type | Constraint |
|---|---|---|
| label | text | User-facing descriptive name. |
| trigger_patterns | text[] | Situations the user identifies. |
| affect_signature | text[] | Reported affect and bodily cues. |
| associated_memories | text[] | Optional; never inferred as fact. |
| typical_action | text | User-observed response. |
| counter_position | text | Alternative response the user can imagine. |
| evidence_records | text[] | IDs of supporting artefacts. |
| status | enum{emerging,recurring,reframed,retired} | Workflow state, not diagnosis. |

### Typology profile

| Field | Type | Constraint |
|---|---|---|
| attitude_observations | text[] | Introversion/extraversion as observed preferences, not type verdicts. |
| function_observations | text[] | Thinking, feeling, sensation, intuition as reflection prompts. |
| contexts | text[] | Situations in which a preference appears. |
| counter_function_questions | text[] | Questions about neglected or difficult modes. |
| source | enum{self_report,conversation,inventory} | Provenance required. |
| confidence | enum{tentative,exploratory,not_set} | Never output a fixed four-letter type. |

## 4. Assessment instruments and licence status

| Instrument | What it measures | Items/scale | Licence verdict |
|---|---|---|---|
| Word Association Experiment | Reaction-time, error, repetition, and affective disturbance around stimulus words; Jung used it to investigate complexes. | Jung's original list is commonly described as 100 stimulus words; administration and scoring vary (Jung, “Studies in Word Association,” CW 2). | public domain — usable, but do not present historical interpretation as diagnosis. |
| MBTI | Preference pairs derived from Jungian attitudes/functions, operationalised as four dichotomies. | Form M has 93 forced-choice items; forms and licensing terms vary (Myers, McCaulley, Quenk, and Hammer, *MBTI Manual*). | proprietary — do not implement. |
| Pearson-Marr Archetype Indicator (PMAI) | Self-report salience of 12 archetypal patterns in the PMAI model. | 72 items; published scoring and materials are controlled (Pearson and Marr, *What Story Are You Living?*). | proprietary — do not implement. |
| Singer-Loomis Type Deployment Inventory | Continuous deployment/preferences across Jungian psychological functions. | 20 paired-choice situations yielding function deployment scores (Singer and Loomis, *The Singer-Loomis Inventory* [verify]). | proprietary — do not implement. |
| IPIP / Big Five | Public-domain lexical personality item pools; Big Five traits are non-Jungian descriptive dimensions. | IPIP provides public-domain items and scoring keys; scales vary by selection (Goldberg, “A Broad-Bandwidth, Public Domain, Personality Inventory,” 1999). | open alternative. |

There is no single standardised, client-facing instrument that defines Jungian reflection. Ship qualitative artefacts from §3, user-owned associations, and transparent provenance; if a quantitative comparison is needed, use an IPIP scale with its non-Jungian label. Do not reproduce proprietary inventories or turn any score into an identity verdict (Cambridge Companion to Jung; Samuels, *Jung and the Post-Jungians*).

## 5. Technique taxonomy

| Key | Technique | One-line definition | What the client does | Contraindication/caution | Source |
|---|---|---|---|---|---|
| active_imagination | Active imagination | Deliberate encounter with an image or figure while maintaining observing consciousness. | Describe, draw, or dialogue; record affect and grounding. | Do not use with impaired reality testing, psychosis, or acute crisis; stop and seek human support (Jung, CW 8; Hannah, *Encounters with the Soul*). | Jung, “The Transcendent Function,” CW 8 |
| dream_analysis | Dream analysis | Explore a dream through narrative, affect, context, and associations. | Retell; associate to details; compare with waking life. | Do not state a dream's meaning as fact. | Jung, *The Practice of Psychotherapy*, CW 16 |
| amplification | Amplification | Add cross-cultural parallels to widen a symbol's possible field of meaning. | Compare prompted myths, images, and motifs with personal associations. | Cultural analogy must remain a hypothesis; personal context has priority. | Jung, “General Aspects of Dream Psychology,” CW 8 |
| dream_series | Dream-series method | Read recurring dreams longitudinally rather than isolate one report. | Tag motifs, changes, compensations, and unresolved tensions. | Avoid forced plot or progress narrative. | Jung, “The Practical Use of Dream-Analysis,” CW 16 |
| word_association | Word association experiment | Observe responses to stimulus words as possible indicators of emotionally charged material. | Respond rapidly, then reflect on pauses, errors, and affect. | Historical indicators are not diagnostic evidence in this product. | Jung, “Studies in Word Association,” CW 2 |
| transference_countertransference | Transference/countertransference work | Examine projections and reciprocal expectations in the analytic relationship. | Reflect on expectations of the voice and reactions to it. | A software voice has no unconscious countertransference; do not simulate clinical authority. | Jung, “The Psychology of the Transference,” CW 16 |
| complex_work | Complex work | Track an autonomous-feeling cluster of affect, memory, image, and habitual response. | Name triggers and compare the complex's position with alternatives. | Use descriptive language; do not diagnose a complex disorder. | Jung, “The Nature of the Psyche,” CW 8 |
| shadow_work | Shadow work | Examine disowned or unrecognised traits, wishes, and projections. | Identify reactions and test ownership cautiously. | Avoid moralising, forced disclosure, or assuming every disliked trait is “shadow.” | Jung, “The Relations Between the Ego and the Unconscious,” CW 7 |
| inner_figure_dialogue | Dialogue with inner figures | Give differentiated expression to an imagined figure or position. | Alternate voices in writing and retain an observing self. | Keep fiction/metaphor explicit; stop if voices feel externally imposed. | Jung, CW 8; von Franz, *Psychological Reflections* |
| sandplay | Sandplay | Arrange miniature objects in sand as an image-making process. | Select, place, observe, and describe the scene. | Requires trained human facilitation in clinical use; do not infer fixed symbols from objects. | Kalff, *Sandplay* |
| expressive_mandala | Expressive/mandala work | Make a bounded image to observe form, affect, and change over time. | Create without an aesthetic target; title and associate afterward. | Do not claim mandalas reveal a universal personal diagnosis. | Jung, “Concerning Mandala Symbolism,” CW 9i |
| authentic_movement | Authentic movement | Move with inward attention while a witness observes, followed by verbal reflection. | Set a boundary, move, pause, and describe experience. | Not suitable for unsupervised intense movement or acute dissociation; use a trained facilitator. | Chodorow, *Dance Therapy and Depth Psychology* |
| typological_analysis | Typological analysis | Reflect on attitudes and functions as preferences and compensations. | Compare thinking, feeling, sensation, and intuition across contexts. | No deterministic type or four-letter verdict. | Jung, *Psychological Types*, CW 6 |
| synchronicity | Attending to synchronicity | Notice meaningful coincidence without asserting causal connection. | Log event, subjective meaning, alternatives, and probability caveats. | Do not reinforce paranoia, magical certainty, or consequential decisions. | Jung, “Synchronicity,” CW 8 |
| transcendent_function | Transcendent function | Hold opposing conscious and unconscious positions until a new symbolic position emerges. | State both poles, stay with tension, and record any third image or action. | Not a promise of resolution; avoid escalation during acute crisis. | Jung, “The Transcendent Function,” CW 8 |

## 6. Voice-fit

| Technique from §5 | Voice-native / partial / not | Why |
|---|---|---|
| active_imagination | partial | Text can hold a dialogue and prompt observation, but cannot ensure reality testing or embodied containment. |
| dream_analysis | voice-native | A voice can elicit narrative, associations, context, and a provisional reflection. |
| amplification | voice-native | Retrieval and comparison of cited motifs fit a prompt-driven interface. |
| dream_series | voice-native | Software can track motifs and chronology without claiming progress. |
| word_association | voice-native | Timed prompts and user-visible response logs are implementable. |
| transference/countertransference | not | The system can invite reflection on the interaction but has no human countertransference. |
| complex work | voice-native | Structured trigger/affect/action records support descriptive pattern review. |
| shadow work | partial | Prompts can explore projections; a voice cannot safely judge readiness. |
| inner-figure dialogue | partial | Text supports role differentiation, but externality and crisis risks require caution. |
| sandplay | not | A voice can discuss a user-made scene but cannot provide the material or witness relation. |
| expressive/mandala work | partial | Image upload and description work; interpretation must remain user-led. |
| authentic movement | not | The core medium is embodied movement and witnessing, not speech alone. |
| typological analysis | voice-native | Comparative questions fit, provided outputs remain provisional. |
| synchronicity | voice-native | Logging and alternative explanations fit; safety filtering is mandatory. |
| transcendent function | partial | Text can hold a polarity; it cannot guarantee integration or stability. |

### The analyst voice

For voice-native techniques, the spoken counterpart asks amplification prompts (“What else does this image remind you of?”), elicits associations before offering parallels, holds silence, and reads a reflection back for correction. It must not interpret the user's dream as fact, push archetypal meaning, claim access to the unconscious, impersonate an analyst, or continue an exercise after a stop condition. These interaction rules follow Jung's priority to work from the individual's associations and the later emphasis on the analytic relationship as dialogical (Jung, CW 8 and CW 16; Samuels, *Jung and the Post-Jungians*).

## 7. What is contested or thin

- Jungian constructs have heterogeneous definitions across classical, developmental, archetypal, and relational schools; a single ontology would misrepresent the field (Samuels, *Jung and the Post-Jungians*).
- Samuels distinguishes classical, developmental, and archetypal groupings; they disagree about development, the analytic relationship, and the status of archetypes (Samuels, *Jung and the Post-Jungians*).
- The archetype concept is difficult to operationalise consistently; implementation should store observed motifs, not assert archetypes as entities (Cambridge Companion to Jung).
- Evidence for Jungian analysis is smaller and less standardised than the evidence base for manualised CBT; comparative outcome claims require specific studies, not school reputation [verify] (Cambray and Carter, eds., *Analytical Psychology*).
- Dream interpretation has no generally accepted mapping from image to meaning; personal associations and waking context should outrank symbol dictionaries (Jung, CW 16; Stein, *Jung's Map of the Soul*).
- Synchronicity is a meaning framework, not a demonstrated causal mechanism; never convert coincidence into external threat or instruction (Jung, CW 8).
- Typology instruments do not justify deterministic identity labels, and Jung's typology is not equivalent to MBTI scores (Jung, CW 6; Myers et al., *MBTI Manual*).
- Active imagination and evocative image work can destabilise some users; a consumer tool needs screening, grounding, stop controls, and referral language rather than escalation (Jung, CW 8; Kalsched, *The Inner World of Trauma*).
- Trauma models differ over whether archetypal imagery is primary, defensive, relational, or developmental; do not infer trauma from an image or complex (Kalsched, *The Inner World of Trauma*; Cambray and Carter, eds., *Analytical Psychology*).
- A cautious implementation should assert only what the user reported, what the system prompted, and what remains a hypothesis; it should not claim treatment, diagnosis, cure, or psychological measurement validity.

## Sources

Carl Gustav Jung, *Psychological Types*, 1921 (CW 6).
Carl Gustav Jung, *The Relations Between the Ego and the Unconscious*, 1928 (CW 7).
Carl Gustav Jung, *The Transcendent Function*, 1916/1957 (CW 8).
Carl Gustav Jung, *The Nature of the Psyche*, 1946 (CW 8).
Carl Gustav Jung, *General Aspects of Dream Psychology*, 1948 (CW 8).
Carl Gustav Jung, *Synchronicity: An Acausal Connecting Principle*, 1952 (CW 8).
Carl Gustav Jung, *Concerning Mandala Symbolism*, 1950 (CW 9i).
Carl Gustav Jung, *Studies in Word Association*, 1904–1907 (CW 2).
Carl Gustav Jung, *The Practice of Psychotherapy*, 1954 (CW 16).
Carl Gustav Jung, *The Psychology of the Transference*, 1946 (CW 16).
Carl Gustav Jung, *Problems of Modern Psychotherapy*, 1931 (CW 16) [verify].
Polly Young-Eisendrath and Terence Dawson, eds., *The Cambridge Companion to Jung*, 2008.
Murray Stein, *Jung's Map of the Soul: An Introduction*, 1998.
Andrew Samuels, *Jung and the Post-Jungians*, 1985.
Joseph Cambray and Linda Carter, eds., *Analytical Psychology: Contemporary Perspectives in Jungian Analysis*, 2004.
Dora M. Kalff, *Sandplay: A Psychotherapeutic Approach to the Psyche*, 1980.
Barbara Hannah, *Encounters with the Soul: Active Imagination as Developed by C. G. Jung*, 1981.
Marie-Louise von Franz, *Psychological Reflections: An Anthology of the Writings of Marie-Louise von Franz*, 1981.
Donald Kalsched, *The Inner World of Trauma: Archetypal Defences of the Personal Spirit*, 1996.
Joan Chodorow, *Dance Therapy and Depth Psychology: The Moving Imagination*, 1991.
Isabel Briggs Myers, Mary H. McCaulley, Naomi L. Quenk, and Allen L. Hammer, *MBTI Manual*, 3rd ed., 1998.
Carol S. Pearson and Hugh K. Marr, *What Story Are You Living? A Workbook and Guide for the Pearson-Marr Archetype Indicator*, 2003 [verify].
June Singer and Mary Loomis, *The Singer-Loomis Type Deployment Inventory*, 1996 [verify].
Lewis R. Goldberg, “A Broad-Bandwidth, Public Domain, Personality Inventory Measuring the Lower-Level Facets of Several Five-Factor Models,” 1999.
