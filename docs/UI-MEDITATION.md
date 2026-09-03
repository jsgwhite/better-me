# UI — Meditation (`/meditate`)

**Status:** design. Drafted by `claude-opus`; parent-reviewed. Companion to
`lib/meditation-script.ts` and `lib/meditation-audio.ts` (both pure, built
alongside).

A standalone guided-mindfulness page. It does two jobs, and the second is not a
side-effect:

1. A quick meditation timer with a spoken script and synthesised sound.
2. **The voice-clarity bench.** `speechSynthesis` voices vary enormously in
   clarity and how distracting they are. This page reads the same script
   through whichever voice you pick, so you can judge. That surface is on the
   setup screen, above the fold.

Constraints inherited: `PLAN.md` §0 — not therapy, not a medical device, no
engagement mechanics. `check-honesty.mjs` bans `streak` / `badge` / `reward` /
`well done` / `keep it up` / `fail*` as whole words in `web/src`. No count of
sittings, no calendar, no ring that fills. Nothing is saved. The rail's
`safety-disclaimer` + `crisis-link` block (G-S1) is never covered or dimmed.

---

## 1. Screen map

One route, one client island, three states of one machine. **Not three
routes** — a navigation would tear down the `AudioContext` and lose the run.

```
        Begin ─────────────►            Stop / time runs out
  ┌──────────┐          ┌───────────┐ ──────────────► ┌────────┐
  │  setup   │          │  running  │                 │  done  │
  └──────────┘          └───────────┘ ◄──┐            └────────┘
        ▲                   │  ▲         │                │  │
        │                   ▼  │ Resume  │                │  │
        │              ┌──────────┐──────┘                │  │
        │              │  paused  │  (a MODE of running)  │  │
        │              └──────────┘                       │  │
        └───────────── "Change settings" (kept) ──────────┘  │
                                        "Again" ─────────────┘
```

`paused` is a mode of `running`, same layout, breath held still, controls
swapped. `done` is a distinct state. Refresh returns to `setup`.

---

## 2. Setup screen

```
┌───────────────────────────────────────────────────────────────┐
│  HOW LONG?                                                    │
│  [ 3 ] [ 5 ] [ 10• ] [ 15 ] [ 20 ]   or [ __ ] min            │
│                                                               │
│  BACKGROUND SOUND                                             │
│  [ Silence ] [ White ] [ Pink ] [ Brown• ] [ Wind ]           │
│  Synthesised in the browser — no files. A bell marks the       │
│  start, each change, and the end regardless.                   │
│                                                               │
│  VOICE                                            ── bench ──  │
│  Voice  [ Samantha (en-US) — on this device      ▾ ]          │
│  ▸ Hear a sample   "Rest your attention on the breath…"        │
│  Pace   0.6 ──────●──────── 1.1      0.85×                    │
│                                                               │
│  VOLUME   Voice       ───────────●   1.00                     │
│           Background  ───●───────    0.25                     │
│                                                               │
│  ☐ Hide the time while I'm sitting                            │
│                                                               │
│  [ Begin ]        Nothing here is recorded or saved.          │
└───────────────────────────────────────────────────────────────┘
```

| Control | Type | Options | Default | Copy intent |
|---|---|---|---|---|
| **Length** | chip row + inline number (1–60) | 3 / 5 / 10 / 15 / 20 min | **10 min** | Bare numbers. Below ~8 min the breath-anchor bulk collapses to two cues; 10 keeps the arc, 3 is there for the genuinely quick case. The number field sits inline after the chips — one fewer tap than a "Custom" chip. |
| **Background sound** | chip row, single-select | Silence / White / Pink / Brown / Wind | **Brown** | Brown is the least fatiguing over 10 min. Plain nouns — no "ambience", no "soundscape". Bells are always on (start / phase / end), independent of the bed. |
| **Voice** | `<select>`, two `<optgroup>`s | see below | first local voice matching `navigator.language`, else first local, else none | Grouped **"On this device"** (`voice.localService`) then **"Sent to a network service"**. Label `${name} (${lang})`. The group heading carries the privacy fact — no separate warning. |
| **Hear a sample** | button, next to the picker | — | — | Speaks one fixed line, shown as text beneath so you read along and judge *clarity*, not content. Same line every time → honest A/B. Also warms up the speech engine (gesture requirement). |
| **Pace** | range 0.6–1.1, step 0.05, live readout | — | **0.85** | `speechSynthesis` default 1.0 is brisk here. "Pace", not "rate". |
| **Voice volume** | range 0–1 | — | **1.0** | |
| **Background volume** | range 0–1 | — | **0.25** | Two sliders, not one: judging voice clarity *against* a bed is the point, and a master fader can't rescue a wind bed that swallows the words. |
| **Hide the time** | checkbox | on/off | **off** | The user's phrasing, not a feature name. |

**Room to grow without a redesign.** Both chip rows render from registries
(`SOUND_BEDS` in `meditation-audio.ts`; a future `STYLES`). Adding rain or a
drone is one array entry + one synth case. A **Type of meditation** row
(breath / body scan / open awareness / loving-kindness) slots in above Length
as the same component and rides through as `buildMeditation(sec, { style })`.
The row stays hidden while there is one style.

---

## 3. Running screen

**On it:** the breath visual; the current cue as large, quiet text; time
remaining; Pause; Stop. That is all.

- **Breath visual** — one ring, scaling ~0.72 → 1.0 over a 10 s cycle. Ambient,
  not an instruction — no "breathe in / out" labels, so nobody feels out of
  step. `prefers-reduced-motion` → a slow opacity fade on the same cycle
  instead of scaling (CSS media query, correct on first paint).
- **Cue text** — appears when spoken and *stays* until the next cue replaces it.
  The long gaps are the design; the screen holds the last thing said.
- **Time remaining** — shown as whole minutes, "about 7 minutes left", rounded
  up, `text-neutral-400`. No seconds, no bar, no percentage, no count-up.
  Hidden entirely if the setup checkbox was ticked.
- **Phase** — **not shown.** A stepper turns a sit into progress through a list.
  The phase lives in the data and only there.

**Deliberately absent:** progress ring/bar, elapsed timer, cue counter,
"halfway", any "N% done" / "N of M" wording, anything saved.

**Pause** → `speechSynthesis.cancel()` (not `.pause()`, unreliable across
engines); background gain ramps to 0 but the graph + `AudioContext` stay alive
(keeps the autoplay unlock); the clock stops; cue offsets freeze. The last cue
text stays, the ring holds, controls become `[ Resume ] [ Stop ]`. Resume: no
re-speak of the interrupted cue, no catch-up bell.

---

## 4. Done screen

- *"That is the end of the ten minutes. Take a moment before moving on."*
- Ended early: *"You stopped after about four minutes."* — a neutral fact, not
  "incomplete", not "cut short".
- **No praise, no count, no return nudge.** `[ Again ]` → straight back to
  `running` with identical options (re-arms audio in the click). `[ Change
  settings ]` → `setup`, options kept. Leaving is the rail.
- A closing bell plays on entry.

---

## 5. Behaviour details

| Situation | Behaviour |
|---|---|
| **Autoplay policy** | `AudioContext` is created in the `Begin` click handler, never on mount, and `resume()`d there if suspended. "Hear a sample" and "Again" do the same. |
| **`getVoices()` is async** | Chrome returns `[]` first. Subscribe to `voiceschanged`; render the select with a "finding voices" state until it fires. Unsubscribe on unmount. |
| **No usable voice** | The page stays fully usable — bed, bells, on-screen cues all work. The voice block collapses to one line saying cues will show on screen. `Begin` is never blocked. |
| **Speech cuts out mid-run** | `utterance.onerror` → drop that cue, keep the clock, no retry, no alert. |
| **Tab hidden** | Clock and bed keep running; cues that fall due while `document.hidden` are **dropped, not queued** (background tabs throttle speech and would burst on return). |
| **Navigate away / unmount** | Full teardown: `speechSynthesis.cancel()`, gain to 0, `ctx.close()`. Nothing speaks after you leave. |
| **Screen sleep** | Best-effort `navigator.wakeLock.request("screen")` while running; released on pause / stop / unmount. Silent no-op where unsupported. |
| **Contrast** | Secondary text `text-neutral-400` minimum. `text-neutral-500` on `bg-neutral-950` is 4.17 → fails AA (the voice-spike regression). |

---

## 6. Component + data inventory

| Path | What |
|---|---|
| `web/src/app/meditate/page.tsx` | Server component: `<h1>`, a short intro, one client island. |
| `web/src/components/meditation-player.tsx` | `"use client"`. Owns the state machine, the clock, the audio graph, the utterances. (First pass keeps it one file; a `meditation-setup` / `meditation-runner` / `voice-picker` split is a later tidy — `voice-journal` and `session-turn-loop` could then adopt the shared picker.) |
| `web/src/lib/meditation-script.ts` | `buildMeditation(sec, opts)` → phases + sparse cues. Pure, tested. |
| `web/src/lib/meditation-audio.ts` | `fillNoise`, `bellPartials`, `SOUND_BEDS`, `MeditationAudio`. Pure maths tested; the class smoke-tested in-browser. |
| `web/src/app/globals.css` | `@keyframes breathe` + a reduced-motion variant. |
| `web/src/lib/nav.ts` | `{ href: "/meditate", label: "Meditation", glyph: "◌" }` in its own group above Library — it is not a session. |
| `web/e2e/meditation.spec.ts` | New. `/meditate` added to `ROUTES` in `safety-privacy.spec.ts`. |

```ts
type SoundBed       = "none" | "white" | "pink" | "brown" | "wind";
type MeditationPhase = "arrival" | "body" | "breath" | "open" | "closing";
type RunPhase        = "setup" | "running" | "paused" | "done";
// options are NOT persisted in the first pass — re-chosen each visit.
```

---

## 7. Copy principles

1. Plain nouns and verbs. "Background sound", not "ambience". "Pace", not "rate".
2. Second person, present tense, unhurried. No exclamation marks.
3. Never promise an outcome. No "this will calm you" — a disease claim (§0) and
   a lie.
4. No spiritual vocabulary in the default script (no presence, energy, journey,
   sacred, surrender).
5. Give permission, not instruction. "There is nothing to get right here."
6. Nothing is scored, counted, or congratulated.
7. Say what the machine did. "Nothing was recorded" is copy, not a footnote.

---

## 8. Open questions for Jason (parent picked a default for the first pass)

1. **Ring sets a pace, or stays ambient?** A 4-in/6-out entrained visual is a
   real intervention with real contraindications. **First pass: ambient** — a
   slow shape you may ignore. Pacing would need its own opt-in + caution.
2. **Allow network voices?** The rest of the app is local-only. Here the text
   is a fixed script, so the privacy cost is lower, and remote voices are the
   clearest — the point of the bench. **First pass: allowed, in a labelled
   optgroup.**
3. **Does `done` bridge anywhere** (e.g. a "note one thing?" line into
   `/sessions/voice`)? Tempting, but exactly the gentle next-step nudge §0
   refuses. **First pass: dead end.**
4. **Persist the options?** Needs `settings.ts` widened past booleans. **First
   pass: not persisted; default 10 min.**

---

## Related

- `docs/PLAN.md` §0 (non-goals), §5 (navigation)
- `docs/SPIKE-VOICE.md` — TTS, local-voice filtering, the contrast regression
- `web/scripts/check-honesty.mjs` — G8, the gate this design is written against
