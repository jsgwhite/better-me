"use client";

/**
 * The meditation player (docs/UI-MEDITATION.md).
 *
 * setup → running ⇄ paused → done. A guided-mindfulness timer that speaks a
 * sparse script (`meditation-script.ts`) through a chosen `speechSynthesis`
 * voice, over an optional synthesised sound bed (`meditation-audio.ts`), with
 * a bell at the start, each phase change, and the end.
 *
 * Also the voice-clarity bench — the voice picker, pace, and a "hear a sample"
 * button are first-class on the setup screen.
 *
 * No model, no network, no storage; options are re-chosen each visit.
 * `?fast=1` compresses the clock for the e2e gate.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { buildMeditation, type Meditation } from "@/lib/meditation-script";
import { MeditationAudio, SOUND_BEDS, type SoundBed } from "@/lib/meditation-audio";
import {
  groupVoices,
  preferredVoiceURI,
  readRecentVoices,
  rememberVoice,
} from "@/lib/meditation-voices";
import { SpeakButton } from "@/components/speak-button";
import { InsightCaptureFor } from "@/components/insight-capture-for";
import { MeditationUseful } from "@/components/meditation-useful";

type RunPhase = "setup" | "running" | "paused" | "done";

const LENGTH_CHIPS = [3, 5, 10, 15, 20];
const DEFAULT_MIN = 10;
// speechSynthesis time-stretches rather than re-voicing, so rates well below 1
// sound robotic. 0.95 is a hair slower than default without the artefacts; the
// calm comes from the script's silences, not from slurring the words.
const RATE_MIN = 0.7;
const RATE_MAX = 1.1;
const DEFAULT_RATE = 0.95;

const SAMPLE_LINE =
  "Rest your attention on the breath, wherever you feel it most clearly.";

/** The language to prefer voices in. Client-only; "en" on the server. */
function uiLang(): string {
  return typeof navigator === "undefined" ? "en" : navigator.language || "en";
}

/** "about 7 minutes left" — whole minutes, rounded up. */
function aboutMinutesLeft(sec: number): string {
  const m = Math.max(0, Math.ceil(sec / 60));
  return `about ${m} minute${m === 1 ? "" : "s"} left`;
}

/** "about 4 minutes" — a plain span, rounded to the nearest minute. */
function aboutMinutesElapsed(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  return `about ${m} minute${m === 1 ? "" : "s"}`;
}

export interface MeditationPlayerProps {
  /** compress the clock for the e2e gate */
  fast?: boolean;
  /** preselect a length (the flow passes this); the chips still work */
  initialMinutes?: number;
  /** when false, a running sit is paused — used to hide the player in the flow */
  active?: boolean;
  /** fired once when the sit reaches its end (or is stopped into "done") */
  onDone?: () => void;
}

export function MeditationPlayer({
  fast = false,
  initialMinutes = DEFAULT_MIN,
  active = true,
  onDone,
}: MeditationPlayerProps) {
  const tickMs = fast ? 50 : 1000;

  const [phase, setPhase] = useState<RunPhase>("setup");
  const [minutes, setMinutes] = useState(initialMinutes);
  const [bed, setBed] = useState<SoundBed>("brown");
  const [rate, setRate] = useState(DEFAULT_RATE);
  // Per-channel base levels, chosen on the setup screen (two sliders).
  const [voiceVol, setVoiceVol] = useState(1);
  const [bedVol, setBedVol] = useState(0.25);
  // The running sit gets ONE master multiplier plus a toggle each for voice and
  // background, so either can be silenced without leaving the sit. Master
  // defaults to full — it only ever attenuates the setup mix.
  const [masterVol, setMasterVol] = useState(1);
  const [voiceOn, setVoiceOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const bedLevel = soundOn ? bedVol * masterVol : 0;
  const [hideTime, setHideTime] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  // voiceURIs this browser has picked before, most-recent first (localStorage).
  const [recentVoices, setRecentVoices] = useState<string[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [curCue, setCurCue] = useState("");

  // Resolved on the client only — reading `window` during render would make the
  // server and first client paint disagree (a hydration error).
  const [hasSpeech, setHasSpeech] = useState(false);

  const audioRef = useRef<MeditationAudio | null>(null);
  const medRef = useRef<Meditation | null>(null);
  const cueIdxRef = useRef(0);
  const phaseIdxRef = useRef(0);
  const elapsedRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const wakeRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    setHasSpeech(
      typeof window !== "undefined" && "speechSynthesis" in window,
    );
    setRecentVoices(readRecentVoices());
    // Clear an engine left wedged by a previous page/tab (Chrome can report
    // speaking:true forever while firing no events and playing nothing, which
    // would queue every cue of this sit behind a phantom).
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    if (!hasSpeech) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      setVoiceURI(
        (cur) => cur || preferredVoiceURI(list, readRecentVoices(), uiLang()),
      );
    };
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () =>
      window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [hasSpeech]);

  /** Select a voice and move it to the front of the remembered list. */
  const pickVoice = useCallback((uri: string) => {
    setVoiceURI(uri);
    setRecentVoices((r) => rememberVoice(uri, r));
  }, []);

  const voiceGroups = groupVoices(voices, recentVoices, uiLang());

  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  /*
   * Once the chosen voice has proved silent, stop asking for it.
   *
   * macOS ships downloadable voices that enumerate but never play a sound —
   * they fire no start, no end, no error, so nothing in the API reports the
   * problem. If a cue never starts we fall back to the browser's own default
   * voice for the rest of the sit and say so on screen, rather than letting the
   * whole meditation run in silence.
   */
  const useDefaultVoiceRef = useRef(false);
  const cueWatchRef = useRef<number | null>(null);
  const [voiceFellBack, setVoiceFellBack] = useState(false);

  const speak = useCallback(
    (text: string) => {
      if (!hasSpeech || !voiceOn) return;
      const synth = window.speechSynthesis;

      const say = (withChosenVoice: boolean) => {
        const u = new SpeechSynthesisUtterance(text);
        if (withChosenVoice) {
          const v = voices.find((x) => x.voiceURI === voiceURI);
          if (v) u.voice = v;
        }
        u.rate = rate;
        u.volume = voiceVol * masterVol;
        utterRef.current = u;

        let began = false;
        u.onstart = () => {
          began = true;
          if (cueWatchRef.current) window.clearTimeout(cueWatchRef.current);
          cueWatchRef.current = null;
        };

        // Same verified sequence as the sample button: cancel ALWAYS, then let
        // the queue drain before resume()+speak(). Chrome drops an utterance
        // spoken in the same tick as cancel() and parks the queue afterwards.
        synth.cancel();
        window.setTimeout(() => {
          synth.resume();
          synth.speak(u);
        }, 120);

        // Only the chosen voice gets a watchdog; if the default is silent too
        // the engine itself is gone and there is nothing left to fall back to.
        if (!withChosenVoice) return;
        if (cueWatchRef.current) window.clearTimeout(cueWatchRef.current);
        cueWatchRef.current = window.setTimeout(() => {
          if (began || utterRef.current !== u) return;
          useDefaultVoiceRef.current = true;
          setVoiceFellBack(true);
          synth.cancel();
          window.setTimeout(() => say(false), 150);
        }, 2500);
      };

      say(!useDefaultVoiceRef.current);
    },
    [hasSpeech, voiceOn, voices, voiceURI, rate, voiceVol, masterVol],
  );

  // Unlock speechSynthesis from inside a user gesture. Chrome only lets
  // speak() run from a timer once the engine has been started at least once
  // during a real click; begin()/resumeSit() await audio + wake-lock before the
  // clock starts, so by the time the first cue fires there is no activation left
  // and every cue is silently dropped (the "Hear a sample" button works only
  // because it speaks straight from its own onClick). Speaking one inaudible
  // utterance synchronously, before any await, warms and unlocks the engine.
  const primeSpeech = useCallback(() => {
    if (!hasSpeech || !voiceOn) return;
    const synth = window.speechSynthesis;
    try {
      // No cancel() here: cancel-then-speak in the same tick is the very bug
      // that drops the utterance, and the mount effect already cleared any
      // inherited wedge. Real (short) text rather than whitespace, which can
      // stick in Chrome's queue as permanently "speaking"; volume 0 keeps the
      // warm-up silent while it unlocks the engine inside the click.
      synth.resume();
      const warm = new SpeechSynthesisUtterance("ok");
      warm.volume = 0;
      synth.speak(warm);
    } catch {
      /* engine unavailable — the sit still runs with bell + bed */
    }
  }, [hasSpeech, voiceOn]);

  // The clock reads the current speak() through a ref, so moving the pace or
  // volume slider takes effect on the next cue without tearing down the timer,
  // and there is no stale-closure "it kept the old settings" bug.
  const speakRef = useRef(speak);
  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  // Master volume or the sound toggle changing mid-sit glides the bed now.
  useEffect(() => {
    audioRef.current?.setBedVolume(bedLevel);
  }, [bedLevel]);

  const releaseWake = useCallback(() => {
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }, []);

  const acquireWake = useCallback(async () => {
    try {
      wakeRef.current = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      /* unsupported / denied — the sit still runs */
    }
  }, []);

  const teardown = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (cueWatchRef.current) window.clearTimeout(cueWatchRef.current);
    cueWatchRef.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    void audioRef.current?.close();
    audioRef.current = null;
    releaseWake();
  }, [releaseWake]);

  // Pause when the tab is hidden. This listener depends on `phase`, so it
  // re-subscribes on every phase change — which is exactly why teardown must
  // NOT live here (see below).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && phase === "running") {
        setPhase("paused");
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [phase]);

  /*
   * Teardown runs on UNMOUNT ONLY, and this separation is load-bearing.
   *
   * It used to share the effect above, whose deps include `phase`. React runs a
   * cleanup before every re-run, so each phase change closed the AudioContext —
   * and `begin()` ends by setting phase to "running". The sound bed was
   * therefore destroyed a few milliseconds after Begin, mid fade-in, along with
   * the opening bell and every later bell (`audioRef.current` was null by
   * then). Speech kept working because it goes through `window.speechSynthesis`
   * rather than the context, which is why the symptom read as "the voice works
   * but there is no background noise".
   *
   * The ref keeps this effect's dep array empty while still calling the current
   * implementation.
   */
  const teardownRef = useRef(teardown);
  useEffect(() => {
    teardownRef.current = teardown;
  }, [teardown]);
  useEffect(() => () => teardownRef.current(), []);

  // Side-effects of entering `paused`: silence the voice and the bed, drop the
  // wake lock. The AudioContext itself stays alive so the autoplay unlock holds.
  useEffect(() => {
    if (phase !== "paused") return;
    window.speechSynthesis?.cancel();
    audioRef.current?.stopBed();
    releaseWake();
  }, [phase, releaseWake]);

  // Host (the flow) hid us mid-sit — pause exactly as the Pause button would,
  // so nothing keeps speaking from an off-screen div.
  useEffect(() => {
    if (!active && phase === "running") setPhase("paused");
  }, [active, phase]);

  // Tell the host the sit ended, once per sit.
  const doneFiredRef = useRef(false);
  useEffect(() => {
    if (phase === "done" && !doneFiredRef.current) {
      doneFiredRef.current = true;
      onDone?.();
    }
    if (phase === "setup" || phase === "running") doneFiredRef.current = false;
  }, [phase, onDone]);

  // The clock. Depends only on phase + tick length, so it is never rebuilt
  // mid-sit by an unrelated state change.
  useEffect(() => {
    if (phase !== "running") return;
    const med = medRef.current;
    if (!med) return;

    const id = window.setInterval(() => {
      const t = elapsedRef.current + 1;
      elapsedRef.current = t;
      setElapsedSec(t);

      while (
        cueIdxRef.current < med.cues.length &&
        med.cues[cueIdxRef.current].atSec <= t
      ) {
        const cue = med.cues[cueIdxRef.current];
        if (!document.hidden) speakRef.current(cue.text);
        setCurCue(cue.text);
        cueIdxRef.current += 1;
      }
      while (
        phaseIdxRef.current < med.phaseStarts.length &&
        med.phaseStarts[phaseIdxRef.current].atSec <= t
      ) {
        if (t > 0) audioRef.current?.bell(196);
        phaseIdxRef.current += 1;
      }
      if (t >= med.totalSec) {
        audioRef.current?.bell(174);
        audioRef.current?.stopBed();
        setPhase("done");
      }
    }, tickMs);
    timerRef.current = id;

    return () => window.clearInterval(id);
  }, [phase, tickMs]);

  async function begin() {
    primeSpeech(); // synchronous, inside the click — unlocks speech for the sit
    const med = buildMeditation(minutes * 60);
    medRef.current = med;
    cueIdxRef.current = 0;
    phaseIdxRef.current = 0;
    elapsedRef.current = 0;
    setElapsedSec(0);
    setCurCue("");
    setRecentVoices((r) => rememberVoice(voiceURI, r));
    const audio = new MeditationAudio();
    audio.setBedVolume(bedLevel);
    audioRef.current = audio;
    await audio.start(bed); // user gesture unlocks audio
    audio.bell(220);
    await acquireWake();
    setPhase("running");
  }

  async function resumeSit() {
    primeSpeech(); // re-unlock speech after a pause, same reason as begin()
    await audioRef.current?.resume();
    await audioRef.current?.start(bed);
    audioRef.current?.setBedVolume(bedLevel);
    await acquireWake();
    setPhase("running");
  }

  function stop() {
    teardown();
    medRef.current = null;
    setPhase("setup");
  }

  const remaining = medRef.current
    ? medRef.current.totalSec - elapsedSec
    : minutes * 60;

  return (
    <section className="space-y-6 rounded-lg border border-neutral-800 bg-neutral-950 p-6">
      {phase === "setup" && (
        <div className="space-y-6">
          <fieldset className="space-y-2">
            <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
              How long?
            </legend>
            <div className="flex flex-wrap items-center gap-2">
              {LENGTH_CHIPS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={minutes === m}
                  onClick={() => setMinutes(m)}
                  className={`rounded border px-3 py-1.5 text-sm ${
                    minutes === m
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {m} min
                </button>
              ))}
              <label className="flex items-center gap-2 text-sm text-neutral-400">
                or
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  value={minutes}
                  onChange={(e) =>
                    setMinutes(
                      Math.max(1, Math.min(60, Number(e.target.value) || 1)),
                    )
                  }
                  aria-label="Custom length in minutes"
                  className="w-16 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-200 outline-none focus:border-amber-600"
                />
                min
              </label>
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
              Background sound
            </legend>
            <div className="flex flex-wrap gap-2">
              {SOUND_BEDS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={bed === s.id}
                  onClick={() => setBed(s.id)}
                  className={`rounded border px-3 py-1.5 text-sm ${
                    bed === s.id
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-400">
              Synthesised in the browser — no audio files. A bell marks the
              start, each change, and the end regardless.
            </p>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
              Voice
            </legend>
            {hasSpeech && voices.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Voice"
                    value={voiceURI}
                    onChange={(e) => pickVoice(e.target.value)}
                    className="max-w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
                  >
                    {voiceGroups.map((g) => (
                      <optgroup key={g.id} label={g.label}>
                        {g.voices.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <SpeakButton
                    text={SAMPLE_LINE}
                    label="Hear a sample"
                    voiceURI={voiceURI}
                    rate={rate}
                    volume={voiceVol}
                    // NO onStart here. It used to call pickVoice(), firing
                    // setState *during* SpeakButton.start() — the re-render
                    // raced cancel()->speak() and Chrome reported 'interrupted',
                    // i.e. silence. The voice already arrives as the voiceURI
                    // prop, so this was redundant as well as harmful. The select
                    // remembers the voice on change; auditioning need not.
                    className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
                  />
                </div>
                <p className="text-xs italic text-neutral-400">“{SAMPLE_LINE}”</p>

                {/*
                  The bench needs to show its own working. Browsers disagree
                  wildly here: Safari appends "(Enhanced)" to the downloadable
                  high-quality voices, Chrome reports the same voice as a bare
                  name, and a Mac can expose ~190 voices of which a handful are
                  in your language. Without this panel "I can't find the good
                  voices" is unanswerable.
                */}
                <details className="text-xs text-neutral-400">
                  <summary className="cursor-pointer hover:text-neutral-200">
                    What this browser reports · {voices.length} voice
                    {voices.length === 1 ? "" : "s"}
                    {voiceGroups.length > 0 &&
                      ` in ${voiceGroups.length} group${voiceGroups.length === 1 ? "" : "s"}`}
                  </summary>
                  <div className="mt-2 space-y-2">
                    {!voiceGroups.some((g) => g.id === "enhanced") && (
                      <p className="leading-relaxed">
                        No voice here is labelled “Enhanced” or “Premium”. That
                        usually means the browser reports plain names rather
                        than that the good voices are missing — Safari adds the
                        label, Chrome does not. Download them under System
                        Settings → Accessibility → Spoken Content → System
                        Voice → Manage Voices, then quit and reopen the browser
                        (a reload is not enough — the voice list is cached for
                        the life of the process). Meanwhile the{" "}
                        <span className="text-neutral-300">Recommended</span>{" "}
                        group is our own pick of the natural-sounding ones.
                      </p>
                    )}
                    <ul className="max-h-40 space-y-0.5 overflow-y-auto">
                      {voiceGroups.map((g) => (
                        <li key={g.id}>
                          <span className="text-neutral-300">{g.label}</span> ·{" "}
                          {g.voices.length}
                          <span className="text-neutral-400">
                            {" "}
                            — {g.voices
                              .slice(0, 6)
                              .map((v) => v.name)
                              .join(", ")}
                            {g.voices.length > 6 && ", …"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
                <label className="flex items-center gap-3 text-sm text-neutral-400">
                  Pace
                  <input
                    type="range"
                    min={RATE_MIN}
                    max={RATE_MAX}
                    step={0.05}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    aria-label="Speaking pace"
                    className="w-40 accent-amber-600"
                  />
                  <span className="tabular-nums">{rate.toFixed(2)}×</span>
                </label>
              </>
            ) : (
              <p className="text-sm text-neutral-400">
                {hasSpeech
                  ? "Finding voices…"
                  : "This browser has no speech synthesis — the meditation runs with the bell and background sound, and the cues show on screen."}
              </p>
            )}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
              Volume
            </legend>
            <label className="flex items-center gap-3 text-sm text-neutral-400">
              <span className="w-24">Voice</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={voiceVol}
                onChange={(e) => setVoiceVol(Number(e.target.value))}
                aria-label="Voice volume"
                className="w-40 accent-amber-600"
              />
              <span className="tabular-nums">{voiceVol.toFixed(2)}</span>
            </label>
            <label className="flex items-center gap-3 text-sm text-neutral-400">
              <span className="w-24">Background</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={bedVol}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBedVol(v);
                  audioRef.current?.setBedVolume(soundOn ? v * masterVol : 0);
                }}
                aria-label="Background volume"
                className="w-40 accent-amber-600"
              />
              <span className="tabular-nums">{bedVol.toFixed(2)}</span>
            </label>
            <p className="text-xs text-neutral-400">
              A master volume and voice/sound toggles appear while you sit.
            </p>
          </fieldset>

          <label className="flex items-center gap-2 text-sm text-neutral-300">
            <input
              type="checkbox"
              checked={hideTime}
              onChange={(e) => setHideTime(e.target.checked)}
              className="accent-amber-600"
            />
            Hide the time while I&apos;m sitting
          </label>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={begin}
              className="rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Begin
            </button>
            <span className="text-xs text-neutral-400">
              Nothing here is recorded or saved.
            </span>
          </div>
        </div>
      )}

      {(phase === "running" || phase === "paused") && (
        <div className="flex flex-col items-center gap-6 py-6 text-center">
          <div
            aria-hidden="true"
            className={`h-40 w-40 rounded-full border border-amber-700/50 bg-amber-950/20 ${
              phase === "running"
                ? "motion-safe:animate-[breathe_10s_ease-in-out_infinite] motion-reduce:animate-[breathe-fade_10s_ease-in-out_infinite]"
                : ""
            }`}
          />
          {phase === "paused" && (
            <p className="text-[11px] uppercase tracking-widest text-neutral-400">
              Paused
            </p>
          )}
          <p
            aria-live="polite"
            className="min-h-[3rem] max-w-sm text-sm leading-relaxed text-neutral-200"
          >
            {phase === "paused" ? "Take your time." : curCue}
          </p>
          {!hideTime && (
            <p className="text-xs tabular-nums text-neutral-400">
              {aboutMinutesLeft(remaining)}
            </p>
          )}
          {voiceFellBack && (
            <p role="status" className="max-w-sm text-xs text-amber-400">
              The voice you chose stayed silent, so the browser&apos;s default
              voice is reading the cues.
            </p>
          )}
          <div className="flex gap-2">
            {phase === "running" ? (
              <button
                type="button"
                onClick={() => setPhase("paused")}
                className="rounded border border-neutral-700 px-4 py-1.5 text-sm text-neutral-200 hover:border-neutral-500"
              >
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeSit}
                className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
              >
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={stop}
              className="rounded border border-neutral-700 px-4 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
            >
              Stop
            </button>
          </div>

          {/* Adjust the sound without leaving the sit. */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-neutral-400">
              <span aria-hidden="true">🔊</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={masterVol}
                onChange={(e) => setMasterVol(Number(e.target.value))}
                aria-label="Volume"
                className="w-28 accent-amber-600"
              />
            </label>
            <button
              type="button"
              onClick={() => setVoiceOn((v) => !v)}
              aria-pressed={voiceOn}
              className={`rounded border px-2.5 py-1 text-xs ${
                voiceOn
                  ? "border-amber-600 bg-amber-950/40 text-amber-200"
                  : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
              }`}
            >
              Voice {voiceOn ? "on" : "off"}
            </button>
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              aria-pressed={soundOn}
              className={`rounded border px-2.5 py-1 text-xs ${
                soundOn
                  ? "border-amber-600 bg-amber-950/40 text-amber-200"
                  : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
              }`}
            >
              Sound {soundOn ? "on" : "off"}
            </button>
          </div>

          {phase === "paused" && (
            <div className="w-full max-w-sm text-left">
              <InsightCaptureFor source="meditation" />
            </div>
          )}
        </div>
      )}

      {phase === "done" && (
        <div className="space-y-3 py-6 text-center">
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            Done
          </p>
          <p className="text-sm text-neutral-300">
            {elapsedSec < (medRef.current?.totalSec ?? minutes * 60) - 2
              ? `You stopped after ${aboutMinutesElapsed(elapsedSec)}.`
              : `That is the end of the ${minutes} minutes. Take a moment before moving on.`}
          </p>

          <div className="mx-auto max-w-sm border-y border-neutral-800 py-4">
            <MeditationUseful />
          </div>

          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={begin}
              className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Again
            </button>
            <button
              type="button"
              onClick={stop}
              className="rounded border border-neutral-700 px-4 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
            >
              Change settings
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
