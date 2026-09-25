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
 *
 * Two real, documented Chromium bugs this now works around directly (traced
 * with an Opus research pass after "reload the page" kept not being enough):
 *  - crbug 41346274 / 41294170 — a NETWORK voice (server-rendered TTS, not
 *    Apple's on-device "Enhanced" set, which reports `localService: true`
 *    even when downloaded) can silently fail to start, wedging the engine
 *    for the rest of the page's life. `preferredVoiceURI` now restricts its
 *    automatic pick to `localService` voices for exactly this reason.
 *  - the same bug reports "speech fails for LONG text" — long utterances cut
 *    out and leave the engine unusable. `text` is split into sentence-sized
 *    chunks and spoken as a queue of shorter utterances instead of one long
 *    one.
 * A visibilitychange-triggered cancel() lived here briefly; it was removed —
 * nothing in the actual bug reports points at tab-backgrounding as a cause,
 * and because this component mounts fresh per reflection turn, it was
 * cancelling whatever an EARLIER turn's button was still reading whenever a
 * new turn's button mounted. The mount-time wedge-clear below is now
 * page-lifetime-once for the same reason.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { preferredVoiceURI, readRecentVoices } from "@/lib/meditation-voices";

/** Split into sentence-sized pieces, never mid-sentence unless one sentence
 *  alone exceeds `maxLen` (then a hard word-boundary split). Guards the
 *  "long text" Chrome bug without ever cutting a sentence oddly in the
 *  common case. */
export function splitIntoSpeechChunks(text: string, maxLen = 200): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [text];
  const chunks: string[] = [];
  let cur = "";
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > maxLen) {
      if (cur) {
        chunks.push(cur);
        cur = "";
      }
      let rest = s;
      while (rest.length > maxLen) {
        let cut = rest.lastIndexOf(" ", maxLen);
        if (cut <= 0) cut = maxLen;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) chunks.push(rest);
      continue;
    }
    const joined = cur ? `${cur} ${s}` : s;
    if (joined.length > maxLen) {
      if (cur) chunks.push(cur);
      cur = s;
    } else {
      cur = joined;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length > 0 ? chunks : [text];
}

/** Cleared once per page load, not once per SpeakButton mount — this
 *  component mounts fresh for every reflection turn, and cancel() is a
 *  GLOBAL engine operation: doing it on every mount silenced whatever an
 *  earlier turn's button was still reading aloud. */
let clearedWedgeOnMount = false;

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
  const chunksRef = useRef<string[]>([]);
  const chunkIdxRef = useRef(0);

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
   * Clear a wedged engine once — the first time ANY SpeakButton mounts on
   * this page, not every time one does (see the module comment above).
   *
   * Chrome's speechSynthesis can be left in a state where it reports
   * `speaking: true` forever and fires NO events at all — not start, not end,
   * not error — so every later utterance queues behind a phantom and is never
   * heard. Observed directly in the field. A cancel() clears anything
   * inherited from a previous page or tab before this page ever queues its
   * own first utterance.
   */
  useEffect(() => {
    if (typeof window === "undefined" || clearedWedgeOnMount) return;
    clearedWedgeOnMount = true;
    window.speechSynthesis?.cancel();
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
    const u = new SpeechSynthesisUtterance(chunksRef.current[chunkIdxRef.current] ?? text);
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
      clearPoll();
      // More chunks queued (the "long text" bug guard) — keep going as the
      // same continuous read, not a fresh Start.
      const next = chunkIdxRef.current + 1;
      if (next < chunksRef.current.length) {
        chunkIdxRef.current = next;
        attempt(synth, 0);
        return;
      }
      startedRef.current = false;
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
    chunksRef.current = splitIntoSpeechChunks(text);
    chunkIdxRef.current = 0;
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
