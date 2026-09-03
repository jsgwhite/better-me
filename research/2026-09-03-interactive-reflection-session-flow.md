# Interactive Reflection Session Flow — Design Reference

*Drafted by `opencode-go/gpt-5.6-luna` (2026-09-03) from a parent-written brief;
citations and structure verified by the parent. Parent additions are marked
`[+]`. See `docs/MODEL-EXPERIMENT-LOG.md` for the routing rationale.*

Scope: software for self-reflection, not therapy, diagnosis, treatment, or crisis management.
The person speaks; transcription runs on-device; the tool extracts topics and responds.
The product is a turn-taking system, not a voice diary that emits one post-hoc monologue.

## 1. The turn loop

| Step | What happens | Who acts | Typical duration | Failure mode |
|---|---|---|---|---|
| 1. Speak | Mic opens; person talks until an intentional pause or stop. | Person | 10-90 s | Mic denial, clipped start, background speech, accidental recording |
| 2. Endpoint | VAD detects speech and a stable end-of-turn; UI shows listening/processing state. | Device | 0.3-1.5 s | Premature cut, waits forever, interruption mistaken for an end |
| 3. Transcribe | Audio chunks become local partials, then a final timestamped transcript. | Device | Partial <1 s; final 1-5 s | Wrong words, missing punctuation, final text changes after reflection starts |
| 4. Extract | Candidate topics, salient phrases, uncertainty, and possible safety cues are parsed. | Device/model | 0.2-2 s | Topic overreach, missed negation, latency, unsafe cue hidden in summary |
| 5. Reflect or ask | One response move is selected; exact transcript evidence is available for confirmation. | Tool | 2-10 s spoken or displayed | Advice, invented emotion, multiple questions, canned tone |
| 6. Resume | Tool yields; person starts the next turn without navigating a form. | Person | 0-2 s | Dead air, barge-in failure, response ignored, conversation stalls |

Implement the loop as a state machine: `listening -> endpointing -> transcribing -> extracting -> responding -> listening`.
Keep the person's turn primary: ordinary turns should be 10-90 seconds, with a visible stop control and no forced timer.
The tool should stay silent when speech is incomplete, confidence is low, or the person has signalled continuation; a small listening indicator is enough.
Ask one question per tool turn in the usual case; a summary plus a question is two moves and should be split or omitted.
Do not interrupt speech unless the person explicitly asks, a deterministic safety gate fires, or the system must explain a recording failure; support barge-in and stop playback.
Turn-taking and transition relevance are established problems in conversation analysis, not merely UI polish (Sacks, Schegloff, and Jefferson, “A Simplest Systematics for the Organization of Turn-Taking for Conversation,” 1974).
Treat silence as a first-class outcome: `respond(now)`, `wait`, and `ask_permission_to_continue` are distinct controller decisions.
The response budget should be shorter than the preceding turn unless the user requests a recap; spoken output of roughly 5-20 seconds is a useful default.
Record timing at each boundary (`speechStart`, `endpoint`, `transcriptFinal`, `responseStart`, `responseEnd`) so “conversation feel” is measurable rather than aesthetic.
An explicit “continue without response” affordance lets the person queue another turn when they want uninterrupted narration.

`[+]` Concrete budgets (from a parallel draft by `qwen3.8-max`, verified): aim for **< ~1.5–2 s** from the person's end-of-speech to the tool's response onset — longer reads as breakage or dispreference (Stivers et al., “Universals and cultural variation in turn-taking in conversation,” 2009; Nielsen, *Usability Engineering*, 1993). Ordinary human turn gaps average ~200 ms, but reflective pauses are expected and must not all be filled. Target **≥ 70% of session time as the person speaking**, tool turns capped at ~2 sentences. If processing will blow the budget, a single short backchannel (“mm”) before the real turn is a recognised conversational delay device (Gravano and Hirschberg, “Turn-taking cues in task-oriented dialogue,” 2011).

## 2. Session opening

Opening behavior establishes the contract before extraction begins. Returning users should see a compact, user-editable bridge: “Last time you talked about X; has that shifted?”; show the source session and quote or topic evidence, and never imply that recurrence means improvement or decline.

Therapy and coaching systems commonly bridge sessions by reviewing the previous session, homework/actions, salient events, and the agenda before new work. CBT makes this explicit and time-boxed: mood check, bridge from last session, and collaborative agenda are canonical early phases (Judith S. Beck, *Cognitive Behavior Therapy: Basics and Beyond*, 2011; Beck Institute, *CBT Session Structure*, [verify]). Coaching platforms similarly use goals, commitments, and prior notes as continuity objects, but product-specific implementations vary [verify].

For a first session, do not fabricate prior material. State: this is a private self-reflection tool, transcription is processed on-device, what is retained, how to pause/delete, and that it is not a therapist or emergency service. Ask for microphone permission only when needed. Let the person choose voice or text and skip any prompt.

Offer one to three optional openers, not a questionnaire:

1. “What has been taking up the most space in your mind?”
2. “What would be useful to notice today?”
3. “What happened since your last reflection that still feels unfinished?”

The user can free-start with no prompt. Persist the selected opener as session context, not as a conclusion.
If prior material is unavailable, stale, or deleted, say so plainly and start fresh; do not reconstruct continuity from embeddings alone.
The opening bridge should be dismissible in one action and should not require the user to correct a long generated recap before speaking.
For returning users, ask permission before surfacing sensitive prior topics on a shared screen or through audio.

Agenda setting and openness are deliberate modes, not an accidental compromise. CBT uses a short, explicit, prioritized agenda to protect time and make collaboration observable (Judith S. Beck, *Cognitive Behavior Therapy: Basics and Beyond*, 2011). A non-directive mode keeps the person’s lead, uses fewer proposed topics, and treats the agenda as emergent; person-centred practice emphasizes empathic understanding and non-directivity (Carl R. Rogers, *On Becoming a Person*, 1961). Expose the mode and allow a switch: “structured” or “open.”

## 3. Mid-session analysis without derailing

Transcription and extraction are separate pipelines. Stream partial speech to the local recognizer for responsive UI; commit only final segments as evidence. Do not make a model call for every token or partial transcript.

Use utterance boundaries as the default extraction unit, with a 20-45 second ceiling for uninterrupted speech and a forced flush at a stable pause or explicit stop. In practice, analyse after a final endpoint, not at an arbitrary 30-second wall; batch adjacent short utterances when the person is clearly continuing.

VAD identifies speech/non-speech; endpointing decides when a turn is complete. A VAD can be probabilistic and noisy, so require silence duration plus decoder stability and expose a manual stop (Sohn, Kim, and Sung, “A Statistical Model-Based Voice Activity Detection,” 1999). Voice assistants use wake-word, barge-in, endpointer, and partial/final recognition states; their latency-oriented pattern is useful, but assistant command completion is not a sufficient model for reflective speech (Apple, “Speech Framework,” [verify]; Google, “Cloud Speech-to-Text Streaming Recognition,” [verify]; Amazon, “Alexa Design Guide: Voice Interactions,” [verify]).

Show listening state continuously; show partial transcript only as low-emphasis, reversible text if it helps the person trust the capture. Keep extraction behind the response boundary: “hearing: …” can be expanded after the turn, while the main surface remains calm. If a partial topic changes, replace the draft rather than displaying a cascade of hypotheses.

Do not reflect while a clause, example, emotional account, or correction is still unfolding. Wait through short silences, repairs (“I mean…”), and obvious continuation intonation. Reflect at a completed thought, topic transition, explicit “that’s it,” or user-requested check. A transcript is an observation; it is not permission to seize the floor.

Extraction output should include `evidenceQuote`, offsets, confidence, and `isUserAsserted`; discard unsupported inferred labels. Preserve negation and uncertainty (“I might be worried” is not “I am worried”). Safety classification runs independently and immediately on partial/final text; it must not await topic extraction.
Use a bounded work queue: one extraction job per finalized turn, cancellable when a newer turn supersedes a draft, with at most one spoken response in flight.
When extraction misses its deadline, return a neutral acknowledgement or hold silence; never fill the gap with an ungrounded interpretation.
The UI may show “still processing” without exposing model internals, token streams, or confidence numbers that invite the person to debate the classifier.
Test endpointing with interruptions, laughter, crying, long breaths, overlapping voices, corrections, and non-native speech, not only clean scripted commands.

## 4. What the tool says back

| Turn type | Example | When to use | Risk |
|---|---|---|---|
| Reflect content | “You described a difficult meeting and kept returning to what you did not say.” | A concrete, high-confidence point has been repeated or emphasized | Parroting; selective omission |
| Name a felt shift | “Your voice became quieter when you mentioned the decision.” | Observable within-turn change; phrase as tentative observation | Asserting an emotion or reading voice as truth |
| Ask one open question | “What feels most important about that now?” | The person has completed a thought and a next step is unclear | Interrogation; leading question |
| Offer summary for confirmation | “I heard work pressure, a missed boundary, and some uncertainty. Is that right?” | Topic transition, long turn, or end-of-session checkpoint | Premature closure; inaccurate compression |
| Surface earlier pattern gently | “This resembles the boundary concern you mentioned on 2 September. Does it feel related?” | Evidence exists in at least two sessions and the link is user-checkable | False continuity; overfitting |
| Hold silence | No spoken output; show “take your time” only if needed | The person pauses, corrects, or appears to be continuing | Feels broken if unbounded; silence interpreted as judgment |

Rules: no advice; no interpretation asserted as fact; one move per turn. Use “I heard,” “I may be wrong,” and “does that fit?” rather than “you are,” “this means,” or “you should.” The tool can offer a choice to stop, continue, correct, or save; that is control flow, not advice.

`[+]` The turn-type set above maps closely onto **OARS** from Motivational Interviewing — Open questions, Affirmations, Reflective listening (simple = restate content, complex = reflect feeling/meaning), Summaries — used “early and often”, and its Elicit–Provide–Elicit pattern for the rare case where the tool offers information (Miller and Rollnick, *Motivational Interviewing: Helping People Change*, 3rd ed., 2013). Affirmations are the one OARS move to use sparingly here: praise of disclosure can pressure another turn (see below).
Content reflection is safer than causal explanation: quote the person’s words before proposing any connection, and let the person reject the connection without penalty.
Do not praise disclosure, reward persistence, or use warmth to pressure another turn; contingent acknowledgement should preserve agency.
If the person says “just listen,” suppress questions and analysis until they revoke that mode or explicitly request a response.
At session close, offer a compact recap, unresolved threads, and deletion/save choices; do not force a goal, insight, or action item.

Use one coherent conversation model for response selection, tone, memory references, and session-level thread tracking. A cheaper separate call can perform bounded transcription cleanup, topic extraction, timestamp alignment, or candidate ranking when its schema is strict and its output is not directly spoken. Do not mix models for adjacent turns if their voice, assumptions, or memory policy can visibly conflict. Relational-agent research supports continuity and contingent response, but does not justify pretending to be a human relationship (Timothy W. Bickmore and Rosalind W. Picard, “Establishing and Maintaining Long-Term Human-Computer Relationships,” 2005).

## 5. Two levels of analysis

| Level | Scope | Produced when | Stored as | Shown when |
|---|---|---|---|---|
| Per-session | Turns, user-confirmed topics, open questions, notable shifts, unresolved threads | After each turn incrementally; finalized at session end | Versioned `SessionSummary` linked to transcript offsets | End review, session detail, next-session bridge |
| Overall/longitudinal | Recurring topics, first occurrence, recurrence, user-confirmed patterns, open threads | Recomputed after a session is finalized or user requests refresh | Durable `LongitudinalProfile` with evidence-session IDs and counts | Session opening, history, explicit analysis view |

The overall analysis is the durable artefact re-surfaced in future sessions (§2); it is not a hidden personality score. Roll up session summaries by normalized topic key plus quoted evidence, retaining aliases and the original wording. A topic should enter the overall view only with evidence and should preserve `firstSessionId`, `sessionIds`, `mentionCount`, and `lastSeenAt`.

Show which session first raised an issue and where it recurred: a topic card links to source sessions and offsets, and a timeline distinguishes “mentioned” from “confirmed as a pattern.” Let the user rename, merge, split, dismiss, or delete a topic. Never infer trajectory from frequency alone.

Display sample size beside every longitudinal claim: “seen in 2 of 4 analysed sessions,” not “a recurring pattern” when n is small. A few sessions are observations, not a trend; require a product-defined minimum before trend language and label the threshold. This follows the general HCI requirement that system summaries remain inspectable and correctable, rather than presenting opaque inferences (Ben Shneiderman, “Human-Centered Artificial Intelligence: Reliable, Safe & Trustworthy,” 2020).
Separate observation from interpretation in the schema: `topicSeen` is data; `topicMayRelateTo` is a user-reviewable hypothesis.
Recompute roll-ups from canonical session summaries rather than incrementally mutating a single opaque profile; this makes deletion and model-version changes tractable.
Version extraction and normalization rules. A changed model must be able to produce a new profile without silently rewriting the historical one.

## 6. State and memory

Minimal shape; exact persistence depends on consent and deletion policy:

```ts
type LiveSession = {
  id: string;
  startedAt: string;
  turns: Turn[];                         // memory during the live loop
  runningKeyPoints: KeyPoint[];          // replaceable candidates
  currentPhase: "opening" | "speaking" | "reflecting" | "closing";
  lastEndpointAt?: number;
  safetyState: "clear" | "route";
};

type Turn = {
  id: string; speaker: "person" | "tool";
  transcript?: string; startMs?: number; endMs?: number;
  responseKind?: string; evidenceIds?: string[];
};

type SessionSummary = {
  sessionId: string; createdAt: string; version: number;
  topics: { label: string; quote: string; offsets: [number, number]; confidence: number }[];
  openThreads: string[]; confirmedByUser: boolean; userEdits: string[];
};

type LongitudinalProfile = {
  version: number; updatedAt: string;
  themes: { key: string; label: string; firstSessionId: string;
    sessionIds: string[]; mentionCount: number; evidenceQuotes: string[] }[];
  analysedSessionIds: string[]; dismissedThemeKeys: string[];
};
```

Between turns, memory includes endpoint status, partial/final transcript, selected evidence, response state, playback state, and safety gate state. Keep raw audio and speculative extraction candidates in memory only by default; delete the audio buffer after final transcription. Store transcript and summaries only after explicit product consent, with separate retention controls.

Between sessions, store only the minimum needed for the chosen experience: finalized transcript if enabled, session summary, user edits, and evidence-linked longitudinal profile. Do not store hidden chain-of-thought, inferred diagnoses, biometric voice features, or a “mood” value the user did not provide. Encryption, export, deletion, and local-only operation are data-model requirements, not settings-page garnish (NIST, *Privacy Framework: A Tool for Improving Privacy through Enterprise Risk Management*, 2020).
The live controller must tolerate reload and device sleep by ending the turn safely, clearing audio, and marking the session incomplete rather than silently resuming capture.
Use stable opaque IDs for sessions, turns, and evidence; timestamps alone are not safe joins when clocks change or imported sessions exist.
Deletion must cascade from profile theme to evidence references and transcript, while audit metadata retains only what is necessary to prove deletion completed.
Keep model prompts, raw outputs, and safety decisions separately access-controlled from the user-facing summary; the summary is the product record, not the prompt log.

## 7. Risks and anti-patterns

- Over-analysis: extracting every noun makes the user monitor the parser instead of reflecting; cap candidates and require salience/evidence.
- Tool talking too much: long acknowledgements consume the reflective space; use a short sentence, one move, then yield.
- Making the user perform for the transcriber: do not demand clean diction, labels, ratings, or structured answers before listening.
- False continuity: “you seem better” from two data points is an unsupported longitudinal claim; show counts, dates, and uncertainty.
- Analysis latency breaking the loop: never leave an ambiguous spinner; show processing, allow retry/edit/continue, and fall back to a simple acknowledgement.
- Safety in a fast back-and-forth: a crisis cue must short-circuit ordinary reflection through a deterministic gate, with local emergency/crisis signposting and no generated reassurance.
- Privacy of a live transcript buffer: minimise permissions, keep buffers local, avoid logs/analytics containing speech, and clear buffers on stop, crash recovery, and timeout.
- Endpoint errors: premature turn termination can make the tool respond to half a thought; support manual stop, correction, and replay of the captured text.
- Model authority: topic labels are hypotheses until the person confirms them; never turn a pattern into a diagnosis, prediction, or instruction.

## 8. Minimal build path

1. Phase 1: Build a deterministic push-to-talk loop with local batch transcription, editable transcript, scripted reflection, and explicit stop/retry; prove that a person can complete three turns.
2. Phase 2: Add local streaming partials, VAD/endpointing, final-segment timestamps, and barge-in; measure endpoint error and time from stop to response.
3. Phase 3: Add schema-constrained per-turn topic extraction with quoted evidence, one response move, confirmation/edit controls, and a deterministic safety short-circuit.
4. Phase 4: Add session summaries, source-linked topic history, and the opening bridge; display n, dates, and uncertainty before adding pattern language.
5. Phase 5: Add longitudinal roll-up, model evaluation, retention/export/delete controls, and latency/error telemetry that contains no transcript content; depth follows a proven conversational scaffold.
Keep each phase shippable behind a feature flag and retain captured fixtures for transcripts, endpoint decisions, extraction, and response policy.
Do not add sentiment scores, personality typing, or therapeutic exercises to the minimal path; each expands the claims, safety surface, and evaluation burden.

## Sources

Judith S. Beck, *Cognitive Behavior Therapy: Basics and Beyond*, 2nd ed., 2011.
Beck Institute, *CBT Session Structure*, [verify].
Carl R. Rogers, *On Becoming a Person*, 1961.
Harvey Sacks, Emanuel A. Schegloff, and Gail Jefferson, “A Simplest Systematics for the Organization of Turn-Taking for Conversation,” *Language* 50(4), 1974.
Jongseo Sohn, Nam Soo Kim, and Wonyong Sung, “A Statistical Model-Based Voice Activity Detection,” *IEEE Signal Processing Letters* 6(1), 1999.
Apple, “Speech Framework,” [verify].
Google, “Cloud Speech-to-Text Streaming Recognition,” [verify].
Amazon, “Alexa Design Guide: Voice Interactions,” [verify].
Timothy W. Bickmore and Rosalind W. Picard, “Establishing and Maintaining Long-Term Human-Computer Relationships,” *ACM ToCHI* 12(2), 2005.
Ben Shneiderman, “Human-Centered Artificial Intelligence: Reliable, Safe & Trustworthy,” 2020.
National Institute of Standards and Technology, *Privacy Framework: A Tool for Improving Privacy through Enterprise Risk Management*, 2020.
`[+]` William R. Miller and Stephen Rollnick, *Motivational Interviewing: Helping People Change*, 3rd ed., 2013 (OARS; Elicit–Provide–Elicit).
`[+]` Aditya Nrusimha Vaidyam et al., “Chatbots and Conversational Agents in Mental Health: A Review of the Psychiatric Landscape,” 2019 — and the npj Digital Medicine 2023 meta-analysis (15 RCTs, 1,744 participants): a significant pooled effect on depression, none on anxiety [verify exact authors].
`[+]` JMIR Mental Health, “The Digital Therapeutic Alliance With Mental Health Chatbots: Diary Study and Thematic Analysis,” 2025 — Wysa's passive, user-led, “primarily listening” stance vs Woebot's proactive, structured one; relational categories Bond / Light Bond / No Bond.
`[+]` Tania Stivers et al., “Universals and cultural variation in turn-taking in conversation,” *PNAS* 106(26), 2009 (turn-gap timing).
`[+]` Agustín Gravano and Julia Hirschberg, “Turn-taking cues in task-oriented dialogue,” *Computer Speech & Language* 25(3), 2011 (backchannels, delay devices).
`[+]` Kathleen Kara Fitzpatrick, Alison Darcy, and Molly Vierhile, “Delivering CBT to Young Adults With Symptoms of Depression and Anxiety Using a Conversational Agent (Woebot): RCT,” *JMIR Mental Health*, 2017.
`[+]` Jakob Nielsen, *Usability Engineering*, 1993 (response-time thresholds).
`[+]` Laura Whitworth, Henry Kimsey-House, and Phil Sandahl, *Co-Active Coaching*, 1995 (opening check-in).
