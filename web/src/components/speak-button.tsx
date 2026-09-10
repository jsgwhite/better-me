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
 * Speaking state is tracked from the utterance's own events AND a poll of
 * `speechSynthesis.speaking`: Chrome sometimes never fires `onstart`, and a
 * button stuck showing "Stop" over silence is worse than one that flickers.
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
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = null;
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    startedRef.current = false;
    clearPoll();
    setSpeaking(false);
  }, [clearPoll]);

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

  function start() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    onStart?.();
    // Only cancel when something is actually speaking. Calling cancel() on a
    // COLD engine and then speak() immediately is a known Chrome bug that
    // silently drops that first utterance — which is exactly the sample voice,
    // the first speech on the setup screen (by the time a sit begins the engine
    // is warm, so that path was fine).
    if (synth.speaking || synth.pending) synth.cancel();
    synth.resume(); // Chrome parks the queue after a cancel()

    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    // An explicit voice wins (the meditation bench is auditioning one);
    // otherwise reuse whatever this browser last chose there.
    const uri = voiceURI || preferredVoiceURI(voices, readRecentVoices());
    const v = voices.find((x) => x.voiceURI === uri);
    if (v) u.voice = v;
    if (rate !== undefined) u.rate = rate;
    if (volume !== undefined) u.volume = volume;

    u.onend = () => {
      startedRef.current = false;
      clearPoll();
      setSpeaking(false);
    };
    u.onerror = () => {
      startedRef.current = false;
      clearPoll();
      setSpeaking(false);
    };

    setSpeaking(true);
    startedRef.current = true;
    utterRef.current = u;
    synth.speak(u);

    // Belt and braces: if the engine never actually starts (no voices, blocked,
    // an engine that drops the utterance), fall back to idle rather than
    // showing Stop over silence.
    clearPoll();
    let ticks = 0;
    pollRef.current = window.setInterval(() => {
      ticks += 1;
      const live = window.speechSynthesis?.speaking ?? false;
      // give it ~1s to get going before believing "not speaking"
      if (!live && ticks > 4) {
        clearPoll();
        setSpeaking(false);
      }
    }, 250);
  }

  if (!supported) {
    return (
      <span className={`text-xs text-neutral-400 ${className ?? ""}`}>
        No speech synthesis in this browser
      </span>
    );
  }

  return (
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
  );
}
