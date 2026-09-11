# The psych styles in a live session

How the cognitive / behavioural distinction shows up while a session is
running, and what it is allowed to change about the course of that session.

Companion to `PROPOSAL-SESSION-ANALYSIS.md`, which made the styles real
*after* the fact (`ARTEFACT_MODALITY`, `approachesUsed`). This is the same
distinction, moved forward into the loop.

## The defect this fixes

`counsellor-reflections.ts` is modality-blind, but its sentences are not.
Read the cue table as a therapist would:

| cue | what the text actually does | lens |
|---|---|---|
| `worry` | "What did the worry predict, and what actually happened?" | **behavioural** — that is a behavioural experiment in one sentence |
| `should` | "Whose rule is that…" | **cognitive** — restructuring a rule |
| `evidence` | holds feeling against fact | **cognitive** |
| `overwhelm` | "what is the one piece that…would give you the most room?" | **behavioural** — activation / scheduling |
| `isolation` | "one person you'd be willing to tell…" | **behavioural** |
| `tired` | "rest first, if you can" | neither — psychoeducation |

So a lens is **already being applied**, chosen by whichever regex happened to
match first, and never named. That is the honesty problem: the session takes a
therapeutic direction the person cannot see and did not pick.

## What a style is allowed to do

**It biases selection. It does not generate.** No model enters the loop; the
D4 safety gate still gates free-form counsellor speech. A style re-orders which
already-reviewed sentence wins when several cues match, and nothing else.

Three hard limits:

1. **Distress outranks style, always.** The crisis short-circuit in
   `oneReflectionFor` runs *before* any style ordering. A style must never be
   able to steer a turn away from the crisis line. This is the one rule in the
   whole feature that cannot be traded.
2. **A style never claims to be working.** No "behavioural is suiting you" —
   that is an outcome claim from n = 1 with no control.
3. **The app never infers the style from what was said.** Choosing the lens is
   the person's move, not a classification of them.

## How it changes the course

### 1. Each move is tagged and shown
Every `Cue` gains `modality: "cognitive" | "behavioural" | null` (null =
psychoeducation and grounding, which belong to neither and must not be
filed under one to tidy the table). The tool turn renders the lens next to
the move, the way `cue` is already shown.

That alone — with no selection change at all — is most of the value: the
session becomes legible.

### 2. A stated preference re-orders the table
`Setup` gains `lean?: "cognitive" | "behavioural" | null`, default **null**.
Null is the honest default because real CBT blends; a session locked to one
lens is a teaching exercise, not therapy.

With a lean set, `oneReflectionFor` partitions matched cues — preferred lens
first, then the rest, then grounding — instead of strict table order. Every
sentence is still one a person wrote and reviewed. The un-preferred cues stay
reachable, so a lean **shapes** the session rather than censoring it.

### 3. Same cue, both readings, where both are genuine
Some cues have an honest reading in each lens:

- `worry` — cognitive: "What is the worry predicting, and what would you need
  to see to believe it?" · behavioural: the existing "what actually happened?"
- `overwhelm` — cognitive: which piece is loudest vs which is largest ·
  behavioural: the existing "one piece that would give you most room".

Where a cue has only one honest reading (`tired`, `self-critical`) it keeps the
one it has. **Do not manufacture a second variant to make the table
symmetrical** — a fabricated lens is the exact failure mode the honesty gate
exists to catch.

### 4. The lens can change mid-session, and that is recorded
A person who starts cognitive and finds it is not landing should be able to
switch. The switch appends a `LiveTurn` of its own (`speaker: "tool"`,
`moveKind: "lens_change"`) so the transcript shows *when* the approach
changed — which is often the most interesting thing that happened in a
session, and is lost entirely if the lean is only a setting.

### 5. It feeds the analysis screen — as a separate count
`approachesUsed` currently counts **artefacts**: work the person did.
Session moves are not that — they are what the tool offered. Showing them
together would inflate the picture of what someone has practised.

So the analysis screen gets two lines with distinct wording, never summed:

- "You made 3 cognitive artefacts and 1 behavioural one." (unchanged)
- "In this session the tool made 5 cognitive moves and 2 behavioural."

## Build order

- **M1** `modality` on every `Cue` + a unit gate asserting each tag against a
  named sentence, and that `tired`/`grounding`/`crisis` are `null`.
- **M2** render the lens on tool turns. Gate: a driven sample session shows
  a lens label on a tool turn.
- **M3** `lean` in `Setup` + the opening-screen control, default "no
  preference". Gate: **a distress turn still yields the crisis line with a
  lean set** — the rule from §1, tested, not assumed.
- **M4** the second variants for `worry` and `overwhelm` only.
- **M5** mid-session switch + the `lens_change` turn.
- **M6** the session-moves line on the analysis screen, worded apart from the
  artefact line.

M1–M2 are worth doing even if the rest is dropped: they name what the app is
already doing.
