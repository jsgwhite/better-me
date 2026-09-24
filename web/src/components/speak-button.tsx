"use client";

/**
 * Read aloud ⇄ Stop — the one place in the app that can start speech
 * (docs/UI-ARTEFACTS.md §3.4).
 *
 * The house rule this component exists to make structural: **anything that
 * starts audio must offer to stop it.** There is no way to put this button
 * into a speaking state without it also being the stop control, because it is
 * the same button.
 *
 * It is called "Read aloud", not "Play", on purpose. There is no recorded audio
 * anywhere in this app — every transcript's audio is discarded after on-device
 * transcription — so a play triangle would imply a recording that does not
 * exist. This is `speechSynthesis` reading text.
 *
 * Speaking state is tracked from the utterance's own START EVENT, never from
 * `speechSynthesis.speaking` — a wedged Chrome engine reports that flag true
 * forever while firing no events and playing nothing, which left this button
 * stuck on "Stop" over silence with no way to retry. A watchdog retries once
 * and then says plainly that the voice did not play.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { preferredVoiceURI, readRecentVoices } from "@/lib/meditation-voices";

export function SpeakButton({
  text,
  label = "Read aloud",
  className,
  voiceURI,
  rate,
  volume,
  onStart,
}: {
  text: string;
  /** the idle label; the stop label is always "Stop" */
  label?: string;
  className?: string;
  /** override the voice — the meditation bench passes the one being auditioned */
  voiceURI?: string;
  rate?: number;
  volume?: number;
  /** fired when speech is requested, before it starts */
  onStart?: () => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);
  /** the engine took the utterance but never started it — say so, don't pretend */
  const [didNotPlay, setDidNotPlay] = useState(false);
  /** the chosen voice was silent, so the browser's default spoke instead */
  const [fellBack, setFellBack] = useState(false);
  const pollRef = useRef<number | null>(null);
  // Keep the live utterance referenced: some engines drop an utterance that is
  // only reachable through their own queue, and it goes silent.
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  // True only while THIS button is the one speaking. cancel() is a global engine
  // operation, so cancelling on unmount unconditionally would silence anyone
  // else's speech — most damagingly the meditation cues, which start at the very
  // moment this button unmounts (the setup screen gives way to the running sit).
  const startedRef = useRef(false);

  // Resolved on the client only — reading `window` during render would make the
  // server and first client paint disagree (a hydration error).
  useEffect(() => {
    setSupported(typeof window !== "undefined" && "speechSynthesis" in window);
  }, []);

  const clearPoll = useCallback(() => {
    if (pollRef.current) window.clearTimeout(pollRef.current);
    pollRef.current = null;
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    utterRef.current = null; // invalidate any in-flight attempt's handlers
    startedRef.current = false;
    clearPoll();
    setSpeaking(false);
  }, [clearPoll]);

  /*
   * Clear a wedged engine once on mount.
   *
   * Chrome's speechSynthesis can be left in a state where it reports
   * `speaking: true` forever and fires NO events at all — not start, not end,
   * not error — so every later utterance queues behind a phantom and is never
   * heard. Observed directly in the field. A cancel() at mount clears anything
   * inherited from a previous page or tab before we ever queue our own.
   */
  useEffect(() => {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  // Never leave THIS button's voice running after it disappears — but only cancel
  // when it was actually the one speaking, or we cut off whatever started next
  // (e.g. the sit's opening cue as Begin unmounts us).
  useEffect(() => {
    return () => {
      clearPoll();
      if (startedRef.current && typeof window !== "undefined") {
        window.speechSynthesis?.cancel();
      }
    };
  }, [clearPoll]);

  /**
   * Speak once, watching for the `start` event.
   *
   * The watchdog is the load-bearing part. `synth.speaking` is NOT trustworthy:
   * a wedged Chrome engine reports true while firing no events and playing no
   * audio, which used to leave this button stuck on "Stop" over silence with no
   * way to retry. So we trust the START EVENT only. If it doesn't arrive, we
   * cancel and try once more (deferring the re-speak a tick, because cancel()
   * followed synchronously by speak() is itself a known Chrome dropped-utterance
   * bug). If the second attempt is also silent, we stop pretending and say so.
   */
  function attempt(synth: SpeechSynthesis, tryNumber: number) {
    const u = new SpeechSynthesisUtterance(text);
    /*
     * Only the utterance currently held in utterRef may touch state. Cancelling
     * attempt 0 to make way for attempt 1 fires a late `error: canceled` on the
     * dead utterance, and without this guard that stale handler tore down the
     * LIVE attempt's watchdog — which is why the honest not-played message never
     * appeared. stop() nulls the ref, invalidating everything.
     */
    const live = () => utterRef.current === u;
    if (tryNumber === 0) {
      const voices = synth.getVoices();
      // An explicit voice wins (the meditation bench is auditioning one);
      // otherwise reuse whatever this browser last chose there.
      const uri = voiceURI || preferredVoiceURI(voices, readRecentVoices());
      const v = voices.find((x) => x.voiceURI === uri);
      if (v) u.voice = v;
    }
    // The retry deliberately leaves `voice` UNSET, so the browser picks its own
    // default. macOS ships downloadable voices that enumerate happily but play
    // nothing until installed; when the chosen one is silent this is what
    // actually makes a sound — and it tells us the engine is fine and the voice
    // is not, which is the distinction the person needs.
    if (rate !== undefined) u.rate = rate;
    if (volume !== undefined) u.volume = volume;

    let began = false;
    u.onstart = () => {
      if (!live()) return;
      began = true;
      if (tryNumber === 1) setFellBack(true);
      clearPoll();
    };
    u.onend = () => {
      if (!live()) return;
      startedRef.current = false;
      clearPoll();
      setSpeaking(false);
    };
    u.onerror = () => {
      // A stale utterance cancelled by the retry must not clear the live run.
      if (!live()) return;
      startedRef.current = false;
      clearPoll();
      setSpeaking(false);
    };

    setSpeaking(true);
    startedRef.current = true;
    utterRef.current = u;

    /*
     * Cancel ALWAYS, then speak on a later tick — never in the same one.
     *
     * This is the sequence that was verified working in-browser. Chrome drops an
     * utterance spoken in the same tick as cancel(), and it parks the queue after
     * a cancel, so the order has to be: clear, let the queue drain, resume, speak.
     * An earlier "only cancel when busy" change (made without being able to
     * reproduce the audio) removed the unconditional clear and the delay, and the
     * voice went silent again.
     */
    synth.cancel();
    window.setTimeout(
      () => {
        synth.resume();
        synth.speak(u);
      },
      tryNumber === 0 ? 120 : 250,
    );

    clearPoll();
    pollRef.current = window.setTimeout(() => {
      if (began || !live()) return;
      if (tryNumber === 0) {
        attempt(synth, 1);
        return;
      }
      // Two attempts, no start event: this voice is not going to be heard.
      synth.cancel();
      startedRef.current = false;
      setSpeaking(false);
      setDidNotPlay(true);
    }, 2500);
  }

  function start() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    onStart?.();
    setDidNotPlay(false);
    setFellBack(false);
    attempt(synth, 0);
  }

  if (!supported) {
    return (
      <span className={`text-xs text-neutral-400 ${className ?? ""}`}>
        No speech synthesis in this browser
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={speaking ? stop : start}
        aria-pressed={speaking}
        aria-label={speaking ? "Stop reading aloud" : label}
        className={
          className ??
          "rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:border-neutral-500"
        }
      >
        <span aria-hidden="true">{speaking ? "■" : "▶"}</span>{" "}
        {speaking ? "Stop" : label}
      </button>
      {didNotPlay && (
        <span role="status" className="text-xs text-amber-400">
          No voice played — the browser&apos;s speech engine is not responding.{" "}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="underline hover:text-amber-300"
          >
            Reload the page
          </button>
          , or — if that doesn&apos;t clear it — open a new browser window.
          Some browsers wedge the speech engine at a level a same-window
          reload can&apos;t reach, but a fresh window starts a clean one.
        </span>
      )}
      {fellBack && (
        <span role="status" className="text-xs text-amber-400">
          That voice stayed silent, so the browser&apos;s default voice read it
          instead. On a Mac, some voices need downloading in System Settings →
          Accessibility → Spoken Content.
        </span>
      )}
    </span>
  );
}
