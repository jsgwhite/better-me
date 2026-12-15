"use client";

/**
 * The interactive session turn loop (docs/PLAN-SESSION-WORKFLOW.md phase 1).
 *
 * opening → (person speaks → tool takes ONE move)* → wrapping → closed.
 * Open-ended; after ~6 person-turns a one-time "wrap up?" offer appears, and a
 * "Wrap up" control is always available.
 *
 * Phase 1 is a scaffold: NO model, NO topic extraction, NO real safety gate.
 * The tool's move comes from `oneReflectionFor` (scripted). State is React
 * only — a reload does not resume, and the audio buffer is gone.
 *
 * Input: type by default (the always-present draft box), with a mic button to
 * dictate — anything dictated lands in the draft to correct before sending. A
 * test-only "Sample input" toggle exposes deterministic canned turns (the path
 * the e2e gate drives). It renders only when the host passes `sampleInput`,
 * which the live page sets from the test-only SAMPLE_INPUT_ENABLED flag, so a
 * real user never sees it.
 */

import { NoticeBox } from "@/components/notice-box";
import { routineMayBeALot, routineSizeNote } from "@/lib/routine-size";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  advance,
  newLiveSession,
  shouldOfferWrap,
  isPersonsTurn,
  personTranscript,
} from "@/lib/live-session";
import { truncateWords } from "@/lib/timeline";
import {
  oneReflectionFor,
  type MoveModality,
} from "@/lib/counsellor-reflections";
import { elizaReflect, ELIZA_DISCLOSURE } from "@/lib/eliza";
import { sessionType, type Setup } from "@/lib/session-setup";
import { LocalWhisperTranscriber } from "@/lib/transcription-local";
import { journalSegmentsFromTranscript } from "@/lib/voice-journal";
import { getAutoSpeak, setAutoSpeak } from "@/lib/settings";
import { SessionOpening } from "@/components/session-opening";
import { SessionStrip } from "@/components/session-strip";
import { SpeakButton } from "@/components/speak-button";
import {
  SummaryReadyMarker,
  type SummaryJobStatus,
} from "@/components/summary-ready-marker";
import { SessionSummaryCard } from "@/components/session-summary-card";
import { InsightCaptureFor } from "@/components/insight-capture-for";
import { NewHabitForm } from "@/components/new-habit-form";
import { MoodPicker } from "@/components/mood-picker";
import type { Area } from "@/lib/piem";
import type { Evaluation, ValueKind } from "@/lib/measurements";
import {
  acceptHabitSuggestion,
  acceptRoutineSuggestion,
} from "@/app/session-suggestion-actions";
import { raiseIssue } from "@/app/insight-actions";

interface PendingSuggestion {
  kind: "goal" | "habit" | "routine";
  statement: string;
  rationale: string;
  items?: string[];
  measure?: {
    valueKind: ValueKind;
    evaluation: Evaluation;
    target?: number;
    unit?: string;
  };
}
import { startLiveSession, finishLiveSession, saveDraft } from "@/app/session-actions";
import type { SessionSummary } from "@/lib/session-summary";
import type { Bridge, CarriedNote } from "@/lib/session-openers";
import type { LiveSession } from "@/lib/live-session";
import { modalityById } from "@/lib/session-analysis";


const SAMPLE_TURNS = [
  "Last night was rough again. I kept going over the deadline on Thursday.",
  "I think the clock is the real problem — every time I check it the worry comes straight back.",
  "I feel like I should be handling this better than I am.",
  "I'm exhausted and I can't seem to switch off in the evenings.",
  "There's a lot arriving at once and none of it is getting a fair look.",
  "I ended up getting out of bed to read for a while, and that actually helped.",
  "I want to try leaving my phone in the kitchen tonight.",
  "I keep circling back to the same worry about work.",
];

const RECORDER_MIME = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return RECORDER_MIME.find((m) => MediaRecorder.isTypeSupported(m));
}

/**
 * A small inline spinner for a real wait — the reply from a live model call,
 * or local transcription finishing. `aria-hidden`: the status text next to it
 * (role="status"/"Reflecting…", "Transcribing…") already carries the meaning
 * for anyone using a screen reader; the spinner is a purely visual cue.
 */
function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`h-3.5 w-3.5 animate-spin ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface RecurringTopic {
  label: string;
  sessionOrdinals: number[];
  sessionsTotal: number;
}

export interface SessionTurnLoopProps {
  bridge: Bridge | null;
  isFirstSession: boolean;
  orientation: readonly string[];
  recurringTopics: RecurringTopic[];
  /** for the inline habit-suggestion form's own area picker — see
   *  NewHabitForm. Empty is fine; that picker just stays hidden. */
  areas?: Area[];
  /** the most recent COMPLETE real session's own summary, verbatim — sent to
   *  the opening-questions model call alongside recurringTopics, so it has
   *  something to actually ground on rather than repeating the same fixture
   *  topics every time. null when there is no real prior session yet. */
  lastSessionSummary?: string | null;
  /** "raise next session" notes still waiting to be shown — see
   *  next-session-note.tsx. Empty/omitted for hosts that don't have this
   *  concept (the ephemeral full flow). */
  pendingNotes?: { id: string; text: string }[];
  /** dev-only: force the "notes didn't come back" path */
  forceSummaryError?: boolean;
  /** preselect the setup — the full flow passes a shorter (5 min) target */
  initialSetup?: Setup;
  /** something carried in from an earlier step of the full flow */
  carried?: CarriedNote | null;
  /** when false the loop is hidden by its host — stop the mic and any speech */
  active?: boolean;
  /** fired once when the session reaches `closed` */
  onClosed?: () => void;
  /** persist the session on close so it shows in the sessions list (the live
   *  session sets this; the ephemeral full flow does not) */
  persist?: boolean;
  /** a saved, unfinished conversation to pick up instead of starting fresh */
  resumed?: LiveSession | null;
  /** the session row that draft belongs to, so saves patch it rather than
   *  opening a second row for the same conversation */
  resumedId?: string | null;
  /** test-only: show the "Sample input (test)" toggle for deterministic canned
   *  turns. Off unless a host passes SAMPLE_INPUT_ENABLED (see lib/flags.ts). */
  sampleInput?: boolean;
}

export function SessionTurnLoop({
  bridge,
  isFirstSession,
  orientation,
  recurringTopics,
  areas = [],
  lastSessionSummary = null,
  pendingNotes = [],
  forceSummaryError = false,
  initialSetup,
  carried = null,
  active = true,
  onClosed,
  persist = false,
  resumed = null,
  resumedId = null,
  sampleInput = false,
}: SessionTurnLoopProps) {
  // A resumed session starts from the saved state, not a blank one — the
  // lens, the turns taken, the wrap offer already dismissed. Anything less
  // and the conversation would quietly differ from the one that was left.
  const [session, dispatch] = useReducer(advance, undefined, () =>
    resumed ??
    newLiveSession(`live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
  );
  // Type is the default and always available. "Sample input" is a test-only
  // toggle (canned turns), rendered only when `sampleInput` is set.
  const [sampleMode, setSampleMode] = useState(false);
  const [micAvailable, setMicAvailable] = useState(false);
  const [autoSpeak, setAutoSpeakState] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /*
   * The id of the row this session was opened as, when `persist` is on.
   *
   * It exists from OPEN so that anything captured mid-session has something to
   * link to — at close time it would already be too late. Null means the open
   * write did not land, and the loop says so rather than quietly discarding the
   * session at the end.
   */
  const [storeId, setStoreId] = useState<string | null>(null);
  // The latest turn's suggestion, if any and not yet accepted or dismissed.
  // Cleared on accept, on dismiss, and whenever a new turn arrives (a
  // suggestion is about THAT turn — it does not linger once the talk moves
  // on). Never persisted: declining costs nothing and needs no record.
  const [suggestion, setSuggestion] = useState<PendingSuggestion | null>(null);
  const [suggestionState, setSuggestionState] = useState<
    "idle" | "adding" | "added" | "problem"
  >("idle");
  const [suggestionProblem, setSuggestionProblem] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<
    "idle" | "opening" | "open" | "saved" | "not_kept"
  >("idle");
  const [sampleIdx, setSampleIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  // Distinct from `busy`: recording has stopped but local transcription is
  // still running. Without this, the Stop button looked unresponsive - `busy`
  // stayed true (unchanged label) for the whole transcription pass, which
  // could take several real seconds, so a second click looked like "the fix"
  // when it was really just transcription finishing around the same time.
  const [transcribing, setTranscribing] = useState(false);
  // The turn being composed: typed from scratch, or a transcription handed
  // back for correction before it is sent. Dictation is never committed
  // silently — it lands here first so it can be read and fixed.
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLTextAreaElement | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  // the async summary job (docs/UI-SESSION-FLOW.md §4)
  const [summaryStatus, setSummaryStatus] = useState<SummaryJobStatus | "idle">(
    "idle",
  );
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  // Whether the server kept that summary with the session (#65), and why not.
  const [summaryKept, setSummaryKept] = useState<{ kept: boolean; reason?: string } | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [markerDismissed, setMarkerDismissed] = useState(false);
  const summaryRunId = useRef(0);

  // Short, per-turn labels for "Before you go" — see session-gist.ts. `null`
  // means "not back yet (or unconfigured/failed)"; the recap falls back to a
  // plain word-truncation of each turn in that case, never a blank line.
  const [gistLabels, setGistLabels] = useState<string[] | null>(null);
  const [gistRequested, setGistRequested] = useState(false);
  // The wrap-up mood reading — see mood-picker.tsx. Local state, not part of
  // the reducer: it's only ever read once, at CLOSE, and never affects the
  // turn loop itself the way setup.moodBefore's counterpart does.
  const [moodAfter, setMoodAfter] = useState<number | null>(null);
  // Clicking a gist label pre-fills the Issue/Habit chooser below — remount
  // it (via `key`) so a NEW pick actually replaces what's already typed
  // there, the same trick NewHabitForm's own `initial` relies on.
  const [pickedGist, setPickedGist] = useState<{ mode: "issue" | "habit"; text: string } | null>(
    null,
  );

  const usesEliza = sessionType(session.setup.type).responder === "eliza";
  const inLoop = session.phase === "listening" || session.phase === "reflecting";

  const usedMoveIds = useRef<Set<string>>(new Set());
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speakingRef = useRef(false);

  // mic availability + persisted auto-speak preference
  useEffect(() => {
    setAutoSpeakState(getAutoSpeak());
    let live = true;
    new LocalWhisperTranscriber()
      .isAvailable()
      .then((ok) => live && setMicAvailable(ok))
      .catch(() => live && setMicAvailable(false));
    return () => {
      live = false;
    };
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // release mic + stop any speech on unmount
  useEffect(
    () => () => {
      stopStream();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    },
    [stopStream],
  );

  // host hid us (flow moved to another step) — stop the mic and any speech,
  // but keep the reducer state so coming back resumes the conversation.
  useEffect(() => {
    if (!active) {
      stopStream();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    }
  }, [active, stopStream]);

  // A hotkey for the mic, mirroring the existing "type + ⌘/Ctrl+Enter to
  // send" pattern the person already relies on: one hand stays on the
  // keyboard through a whole turn instead of reaching for the mouse to
  // start/stop dictation each time. Window-level (not on the textarea alone)
  // so it works the instant a reply arrives and focus has moved elsewhere.
  // ⌘/Ctrl+Shift+M rather than the bare ⌘/Ctrl+M: on macOS, Cmd+M alone is
  // "minimize window" and the OS can claim it before the page ever sees the
  // keydown, so the toggle would silently fail there.
  useEffect(() => {
    if (!micAvailable) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.key.toLowerCase() !== "m") {
        return;
      }
      if (transcribing) return; // mid-transcription: nothing to toggle yet
      e.preventDefault();
      if (busy) stopRecording();
      else void startRecording();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [micAvailable, busy, transcribing]);

  // tell the host the session closed, once — and (only for a real live session,
  // not the ephemeral flow) wrap up the row that was opened when it started.
  const closedFiredRef = useRef(false);
  useEffect(() => {
    if (session.phase === "closed" && !closedFiredRef.current) {
      closedFiredRef.current = true;
      if (persist) {
        const id = storeId;
        // The write is awaited and its outcome shown. It used to be fire and
        // forget, so a failed save looked exactly like a successful one.
        void (async () => {
          if (!id) {
            setSaveState("not_kept");
            setNotice(
              "This session was not kept — it could not be opened in your list when it started.",
            );
            return;
          }
          const r = await finishLiveSession(id, personTranscript(session), moodAfter);
          if (r.saved) {
            setSaveState("saved");
          } else {
            setSaveState("not_kept");
            setNotice(`This session was not kept — ${r.reason}.`);
          }
        })();
      }
      onClosed?.();
    }
  }, [session.phase, onClosed, persist, session, storeId, moodAfter]);

  const speak = useCallback((text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    const local = window.speechSynthesis.getVoices().filter((v) => v.localService);
    if (local.length > 0) u.voice = local[0];
    u.onstart = () => (speakingRef.current = true);
    u.onend = () => (speakingRef.current = false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }, []);

  // elapsed clock while the loop is running — feeds the time-based wrap offer.
  // Not shown as a countdown (docs/UI-SESSION-FLOW.md §3).
  useEffect(() => {
    if (!inLoop) return;
    const tick = () => setElapsedMs(Date.now() - Date.parse(session.startedAt));
    tick();
    const t = setInterval(tick, 5_000);
    return () => clearInterval(t);
  }, [inLoop, session.startedAt]);

  // the tool's ONE move, once the person has finished a turn
  //
  // ELIZA never changes: it reflects grammar, not a therapeutic approach, and
  // has nothing to do with the model gateway.
  //
  // Otherwise: try /api/session-turn (counsellor-turn.ts's gate → prompt →
  // call → validate pipeline) FIRST. Its own fallback path (no key, a
  // refusal, a rejected answer) computes a scripted move server-side too —
  // but that server-side fallback has no memory of `usedMoveIds`, the ref
  // this component keeps so consecutive turns don't repeat the same cue. So
  // a fallback response is NOT trusted here: only a genuine model answer
  // (turn.model naming a real model, not "scripted" or the safety bypass) is
  // shown as-is. Every other outcome — network failure, no key, a rejected
  // turn, the crisis bypass — falls through to the exact same local
  // computation this effect always ran, so the demo/no-key/CI path is
  // provably unchanged and every existing gate keeps meaning what it meant.
  useEffect(() => {
    if (session.phase !== "reflecting") return;
    const lastPerson = [...session.turns]
      .reverse()
      .find((t) => t.speaker === "person");
    if (!lastPerson) return;

    // A new turn is under way — any suggestion from the last one is about
    // that turn, not this one.
    setSuggestion(null);
    setSuggestionState("idle");
    setSuggestionProblem(null);

    let cancelled = false;
    const toolTurns = session.turns.filter((t) => t.speaker === "tool").length;

    function localMove(): { id: string; text: string; modality: MoveModality } {
      const r = oneReflectionFor(
        lastPerson!.text,
        usedMoveIds.current,
        session.setup.lean,
      );
      return { id: r.id, text: r.text, modality: r.modality };
    }

    function show(move: { id: string; text: string; modality: MoveModality }) {
      if (cancelled) return;
      usedMoveIds.current.add(move.id);
      dispatch({
        type: "TOOL_TURN",
        text: move.text,
        moveKind: move.id,
        moveModality: move.modality,
      });
      if (autoSpeak) speak(move.text);
    }

    if (usesEliza) {
      const move = {
        id: "eliza",
        text: elizaReflect(lastPerson.text, toolTurns),
        // ELIZA reflects grammar back, not a therapeutic approach. It belongs
        // to neither lens and must not be labelled as one.
        modality: null as MoveModality,
      };
      const timer = setTimeout(() => show(move), 250);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }

    // A real AbortController, not just the `cancelled` flag: Strict Mode's
    // dev-only double-invoke means a second copy of this effect can start
    // before the first's fetch resolves. `cancelled` alone stopped the STALE
    // response from reaching the UI, but the request itself ran to completion
    // and was billed anyway — found live, as two logged model_calls rows for
    // one visible reply. Aborting here, and the route forwarding this same
    // signal into runModel, stops the stale call before it costs anything.
    const controller = new AbortController();

    (async () => {
      try {
        const res = await fetch("/api/session-turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session, personText: lastPerson.text }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`session-turn ${res.status}`);
        const data = (await res.json()) as {
          turn: {
            reflection: string;
            question: string;
            followUp: string | null;
            suggestion: {
              kind: "goal" | "habit" | "routine";
              statement: string;
              rationale: string;
              items?: string[];
              measure?: {
                valueKind: ValueKind;
                evaluation: Evaluation;
                target?: number;
                unit?: string;
              };
            } | null;
            modality: MoveModality;
            model: string;
          };
          gated?: boolean;
        };
        const t = data.turn;
        const genuine =
          !data.gated && t.model !== "scripted" && !t.model.startsWith("none");
        if (genuine) {
          const text = [t.reflection, t.question, t.followUp]
            .filter((s): s is string => Boolean(s))
            .join("\n\n");
          // Held separately from the turn text — a suggestion is a proposal
          // with its own Add/Dismiss, not a line the transcript just states.
          if (t.suggestion) setSuggestion(t.suggestion);
          show({ id: `model:${t.model}`, text, modality: t.modality });
          return;
        }
      } catch (e) {
        // An abort from our own cleanup is not a failure to fall back from —
        // this effect run is being discarded entirely, and computing (and
        // possibly showing) a local move here would race the copy that
        // superseded it.
        if (e instanceof DOMException && e.name === "AbortError") return;
        // network/server failure — fall through to the local computation.
      }
      if (!cancelled) show(localMove());
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    session.phase,
    session.turns,
    session.setup.lean,
    usesEliza,
    autoSpeak,
    speak,
  ]);

  // Keep the conversation on disk as it happens.
  //
  // Fire-and-forget on purpose: a draft is a safety net, not part of the turn
  // loop, so a failed write must never stall or interrupt the session. It
  // saves the WHOLE session state (lens, setup, turns, counters), because a
  // resume that restored only the turns would silently drop the rest.
  //
  // Only once there is a row to attach to (`storeId`), and never for the
  // ephemeral full-flow loop, which deliberately keeps nothing.
  useEffect(() => {
    if (!persist || !storeId) return;
    if (session.phase === "closed") return; // wrap-up drops the draft itself
    void saveDraft(storeId, session).catch(() => {});
  }, [persist, storeId, session]);

  // one-time wrap-up offer
  useEffect(() => {
    if (shouldOfferWrap(session, elapsedMs) && !session.nudgeShown) {
      dispatch({ type: "MARK_NUDGE_SHOWN" });
    }
  }, [session, elapsedMs]);

  // Grow the draft box to fit whatever it holds, and keep it in view.
  //
  // Fixed at 3 rows, a long dictated sentence appended after transcription
  // (stopRecording, below) left the new text hidden below the fold — the
  // box itself never grew, and nothing brought it back into view once the
  // conversation above it had scrolled the page down. Height is recomputed
  // from scrollHeight on every change (typing, dictation, Clear); the
  // scroll happens once, from stopRecording, when a real chunk of dictated
  // text just landed — not on every keystroke, which would fight a person
  // scrolling up to reread an earlier reflection.
  useEffect(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  function submitPersonTurn(text: string) {
    setNotice(null);
    // Open the row on the FIRST thing actually said, not when the loop opens.
    // Opening it at OPEN meant that merely landing on the page — or reloading
    // it — left an empty "in progress" session in the list forever. A session
    // with nothing said in it is not a session. The row still exists well
    // before the wrap-up capture, which is what needs an id to link to.
    if (persist && !storeId && saveState === "idle") {
      setSaveState("opening");
      void (async () => {
        // The action catches store errors, but the request itself can reject
        // (server stopped, network drop). Without this the state would stay
        // "opening" and the summary job, which waits on it, would never run.
        let r: Awaited<ReturnType<typeof startLiveSession>>;
        try {
          r = await startLiveSession(session.setup.moodBefore);
        } catch {
          r = { saved: false, reason: "the request did not complete" };
        }
        if (r.saved && r.id) {
          setStoreId(r.id);
          setSaveState("open");
        } else {
          setSaveState("not_kept");
          setNotice(
            `This session will not be kept — ${r.reason ?? "it could not be opened"}.`,
          );
        }
      })();
    }
    dispatch({ type: "PERSON_TURN", text });
  }

  function addSampleTurn() {
    submitPersonTurn(SAMPLE_TURNS[sampleIdx % SAMPLE_TURNS.length]);
    setSampleIdx((i) => i + 1);
  }

  function sendDraft() {
    const text = draft.trim();
    if (!text) return;
    submitPersonTurn(text);
    setDraft("");
  }

  async function startRecording() {
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      recorderRef.current = rec;
      rec.start();
      setBusy(true);
    } catch {
      stopStream();
      recorderRef.current = null;
      setNotice(
        "This machine did not grant microphone access. You can type your turn instead.",
      );
    }
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (!rec) return;
    // Flip the button's state the instant the click registers - rec.stop()
    // is asynchronous and `busy` alone does not change again until the
    // whole onstop handler (including transcription) finishes.
    setTranscribing(true);
    rec.onstop = async () => {
      stopStream();
      try {
        const blob = new Blob(chunksRef.current, {
          type: chunksRef.current[0]?.type || "audio/webm",
        });
        if (blob.size === 0) {
          setNotice("No audio was captured. Try again, or type your turn instead.");
          setBusy(false);
          return;
        }
        const t = await new LocalWhisperTranscriber().transcribe(blob);
        const text = journalSegmentsFromTranscript(t)
          .map((s) => s.text)
          .join(" ")
          .trim();
        if (!text) {
          setNotice("Nothing to transcribe there. The audio has been discarded.");
          setBusy(false);
          return;
        }
        // Hand the transcription to the draft for review — never send it
        // straight through. Append if a draft is already in progress.
        setDraft((d) => (d ? `${d} ${text}` : text));
        // The box just grew (the effect above resizes it) — bring the NEW
        // text into view and focus it, so a long dictated sentence doesn't
        // land unseen below a page that scrolled down over a long
        // conversation. requestAnimationFrame: after the resize effect has
        // actually run, not before.
        requestAnimationFrame(() => {
          const el = draftRef.current;
          if (!el) return;
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      } catch {
        setNotice(
          "Local transcription did not complete. The recording was not saved. Typing still works.",
        );
      } finally {
        setBusy(false);
        setTranscribing(false);
      }
    };
    rec.stop();
  }

  function toggleAutoSpeak() {
    const next = !autoSpeak;
    setAutoSpeakState(next);
    setAutoSpeak(next);
  }

  function toggleSuggestions() {
    dispatch({
      type: "UPDATE_SETUP",
      patch: { suggestionsOff: !session.setup.suggestionsOff },
    });
  }

  /**
   * Accept the pending suggestion: creates the goal, habit, or routine (and
   * its habits) and links it to this session, same as InsightCaptureFor
   * already does for a note. A "goal" suggestion goes through raiseIssue —
   * the same action a manually-raised issue already uses, since a suggested
   * goal is exactly that: a statement to resolve, linked to where it came
   * from. Needs `storeId` — the session must have actually been persisted,
   * same requirement InsightCaptureFor has, for the same reason: there is
   * nothing to link to otherwise.
   */
  function acceptSuggestion() {
    if (!suggestion || !storeId) return;
    setSuggestionState("adding");
    setSuggestionProblem(null);
    const accepted =
      suggestion.kind === "routine"
        ? acceptRoutineSuggestion(
            storeId,
            suggestion.statement,
            suggestion.items ?? [],
            suggestion.rationale,
          )
        : suggestion.kind === "goal"
          ? raiseIssue(suggestion.statement, "session", storeId)
          : acceptHabitSuggestion(storeId, suggestion.statement, suggestion.rationale);
    void accepted.then((r) => {
      if (r.saved) {
        setSuggestionState("added");
      } else {
        setSuggestionState("problem");
        setSuggestionProblem(r.reason ?? "it did not save");
      }
    });
  }

  function dismissSuggestion() {
    setSuggestion(null);
  }

  const runSummaryJob = useCallback(async () => {
    const runId = ++summaryRunId.current;
    setSummaryStatus("running");
    setSummary(null);
    setSummaryKept(null);
    if (forceSummaryError) {
      window.setTimeout(() => {
        if (summaryRunId.current === runId) setSummaryStatus("errored");
      }, 300);
      return;
    }
    try {
      const res = await fetch("/api/session-summary", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // The row to keep a model's summary against. Only a persisted session
        // has one; the ephemeral flow sends none, so nothing is kept.
        body: JSON.stringify({
          session,
          recurringTopics,
          storeId: persist ? storeId : null,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as {
        summary: SessionSummary;
        kept?: boolean;
        keptReason?: string;
      };
      if (summaryRunId.current !== runId) return;
      setSummary(body.summary);
      setSummaryKept({ kept: body.kept === true, reason: body.keptReason });
      setSummaryStatus("ready");
    } catch {
      if (summaryRunId.current === runId) setSummaryStatus("errored");
    }
  }, [session, recurringTopics, forceSummaryError, persist, storeId]);

  // start the job once, when the session enters "wrapping"
  //
  // A persisted session waits while its row is still being opened: the row
  // is opened on the first thing said, so a quick Wrap up can land before
  // that call returns. Starting then would send no row id, and the model's
  // summary would be shown as "not kept" and dropped although the session
  // is saved a moment later. Once the open call settles ("open" or
  // "not_kept"), the job starts with whatever it now knows.
  const waitingForRow = persist && saveState === "opening";
  useEffect(() => {
    if (session.phase === "wrapping" && summaryStatus === "idle" && !waitingForRow) {
      void runSummaryJob();
    }
  }, [session.phase, summaryStatus, runSummaryJob, waitingForRow]);

  // Fetch the per-turn gist labels once, the same way — fire-and-forget,
  // never blocking the wrap-up screen (which already shows a truncated
  // fallback for every turn from the moment it renders).
  useEffect(() => {
    if (session.phase !== "wrapping" || gistRequested) return;
    setGistRequested(true);
    const texts = session.turns.filter((t) => t.speaker === "person").map((t) => t.text);
    if (texts.length === 0) return;
    void (async () => {
      try {
        const res = await fetch("/api/session-gist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ turns: texts }),
        });
        const data = (await res.json()) as { labels?: string[]; rejected?: boolean };
        if (data.labels?.length === texts.length) setGistLabels(data.labels);
      } catch {
        // network failure — the fallback truncation is already showing
      }
    })();
  }, [session.phase, session.turns, gistRequested]);

  // A suggestion attaches to the reflection that raised it — rendered inline
  // in the transcript (right after that turn), not floating above the whole
  // conversation where it went unnoticed the moment someone scrolled down to
  // where the conversation actually is.
  const suggestionBanner =
    suggestion && suggestion.kind === "habit" && suggestionState !== "added" ? (
      // A habit suggestion gets the real create form, prefilled — not a
      // one-click Add — so a model-guessed measure (see counsellor-turn.ts's
      // TurnSuggestion.measure) is something to glance at and tweak, never
      // something that silently became true. Goal/routine suggestions below
      // keep the simpler one-click accept: neither carries a value-kind
      // guess to review.
      <div className="rounded border border-amber-700/60 bg-amber-950/20 p-3 text-sm">
        <p className="mb-1 text-neutral-100">
          A habit to track: <strong>{suggestion.statement}</strong>
        </p>
        <p className="mb-3 text-xs text-neutral-400">{suggestion.rationale}</p>
        <NewHabitForm
          areas={areas}
          hideExamples
          submitLabel="Add this habit"
          initial={{
            name: suggestion.statement,
            valueKind: suggestion.measure?.valueKind ?? "bool",
            evaluation: suggestion.measure?.evaluation ?? "none",
            target: suggestion.measure?.target,
            unit: suggestion.measure?.unit,
            areaIds: [],
          }}
          onSubmit={(input, areaIds) => {
            if (!storeId) {
              return Promise.resolve({
                saved: false,
                reason: "the session hasn't saved yet — try again in a moment",
              });
            }
            return acceptHabitSuggestion(storeId, input.name, suggestion.rationale, {
              valueKind: input.valueKind,
              evaluation: input.evaluation,
              target: input.target,
              unit: input.unit,
            });
          }}
          onCreated={() => setSuggestionState("added")}
        />
        <button
          type="button"
          onClick={dismissSuggestion}
          className="mt-2 text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          Dismiss
        </button>
      </div>
    ) : (
      suggestion && (
        <div
          role="status"
          className="rounded border border-amber-700/60 bg-amber-950/20 p-3 text-sm"
        >
          <p className="text-neutral-100">
            {suggestion.kind === "routine" ? (
              <>
                A routine: <strong>{suggestion.statement}</strong> —{" "}
                {(suggestion.items ?? []).join(", ")}
              </>
            ) : suggestion.kind === "goal" ? (
              <>
                A goal: <strong>{suggestion.statement}</strong>
              </>
            ) : (
              <>
                A habit to track: <strong>{suggestion.statement}</strong>
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-neutral-400">{suggestion.rationale}</p>
          {suggestion.kind === "routine" &&
            routineMayBeALot(suggestion.items?.length ?? 0) && (
              <NoticeBox tone="warning" className="mt-2 text-xs">
                {routineSizeNote(suggestion.items?.length ?? 0)}
              </NoticeBox>
            )}
          {suggestionState === "added" ? (
            <p className="mt-2 text-xs text-emerald-400">
              Added — you can rename or remove it any time from{" "}
              {suggestion.kind === "goal" ? "Goals" : "Habits"}.
            </p>
          ) : (
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={acceptSuggestion}
                disabled={!storeId || suggestionState === "adding"}
                className="rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
              >
                {suggestionState === "adding" ? "Adding…" : "Add"}
              </button>
              <button
                type="button"
                onClick={dismissSuggestion}
                className="text-xs text-neutral-400 underline hover:text-neutral-200"
              >
                Dismiss
              </button>
              {!storeId && (
                <span className="text-xs text-neutral-500">
                  Waiting for the session to save before this can link to it.
                </span>
              )}
            </div>
          )}
          {suggestionProblem && (
            <p className="mt-2 text-xs text-amber-400" role="status">
              Not added — {suggestionProblem}.
            </p>
          )}
        </div>
      )
    );

  const showWrapOffer = shouldOfferWrap(session, elapsedMs);
  const wrapPrompt =
    session.setup.target.kind === "time"
      ? `That's about the ${session.setup.target.minutes} minutes you planned. Keep going, or wrap up?`
      : session.setup.target.kind === "turns"
        ? `That's the ${session.setup.target.count} turns you planned. Keep going, or wrap up?`
        : "You've covered a fair bit — want to wrap up?";

  return (
    <section className="space-y-5 rounded-lg border border-neutral-800 bg-neutral-950 p-6">
      {!persist && (
        <p className="max-w-prose text-sm text-neutral-400">
          Nothing is saved beyond this page.
        </p>
      )}

      {inLoop && (
        <SessionStrip
          setup={session.setup}
          onChange={(patch) => dispatch({ type: "UPDATE_SETUP", patch })}
        />
      )}

      {inLoop && usesEliza && (
        <p
          role="note"
          className="rounded border border-neutral-700 bg-neutral-900/50 px-3 py-2 text-xs text-neutral-400"
        >
          {ELIZA_DISCLOSURE}
        </p>
      )}

      {/* controls */}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            checked={autoSpeak}
            onChange={toggleAutoSpeak}
            className="accent-amber-600"
          />
          Read replies aloud
        </label>
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            checked={!session.setup.suggestionsOff}
            onChange={toggleSuggestions}
            className="accent-amber-600"
          />
          Suggest habits and routines
        </label>
        {/* Test scaffolding — canned turns, only behind the test-only flag. */}
        {sampleInput && (
          <label className="ml-auto flex items-center gap-2 text-xs text-neutral-400">
            <input
              type="checkbox"
              checked={sampleMode}
              onChange={(e) => setSampleMode(e.target.checked)}
              className="accent-neutral-600"
            />
            Sample input (test)
          </label>
        )}
      </div>

      {/* transcript */}
      {session.turns.length > 0 && (
        <ol className="space-y-3" aria-label="Session so far">
          {/*
            The most recent turn gets a visibly stronger border. In a long
            session it is easy to lose track of where the conversation
            currently stands once several near-identical cards have scrolled
            by — this is a visual cue only, so the "current" text label below
            (not colour alone) is what actually carries the meaning.
          */}
          {(() => {
            const lastId = session.turns.at(-1)?.id;
            return session.turns.map((t) => {
              const isLatest = t.id === lastId;
              return (
            <li
              key={t.id}
              // A person's own turn sits right, the tool's reply sits left —
              // the same left/right convention every chat surface uses, so
              // "who said this" reads at a glance instead of only from the
              // border colour (easy to miss once you're actually reading
              // further down the page, where the conversation lives).
              className={`max-w-[88%] ${t.speaker === "person" ? "ml-auto" : "mr-auto"}`}
            >
            <div
              className={
                t.speaker === "person"
                  ? `rounded border p-3 ${isLatest ? "border-neutral-600 bg-neutral-900/60" : "border-neutral-800 bg-neutral-900/60"}`
                  : t.moveKind === "lens_change"
                    ? "rounded border border-dashed border-neutral-700 bg-transparent p-3"
                    : `rounded border p-3 ${isLatest ? "border-amber-700/70 bg-neutral-900/50" : "border-neutral-700 bg-neutral-900/30"}`
              }
            >
              <p className="text-[10px] uppercase tracking-widest text-neutral-400">
                {/*
                  A lens change is a note about the session, not a move in it.
                  Labelling it "Reflection" would count it as one — including
                  in the e2e gates that count reflections against person turns.
                */}
                {/* its own node so "Reflection" stays an exact-text match */}
                <span>
                  {t.speaker === "person"
                    ? "You"
                    : t.moveKind === "lens_change"
                      ? "Approach changed"
                      : "Reflection"}
                </span>
                {/*
                  Which lens this move worked through. The app was already
                  choosing one — by whichever cue matched first — and not
                  saying so. Naming it changes no behaviour; it just stops the
                  session taking a therapeutic direction the person cannot see.

                  Rendered only when the turn carries a lens. `null` (grounding,
                  psychoeducation, the crisis line) shows nothing rather than an
                  "Unclassified" chip, because those belong to neither lens and
                  a label would imply they were meant to have one.
                */}
                {t.speaker === "tool" && t.moveModality && (
                  <>
                    {" · "}
                    <span className="text-amber-500/90">
                      {modalityById(t.moveModality)?.label ?? t.moveModality}
                    </span>
                  </>
                )}
                {/*
                  Text, not just the border colour above, so this is not a
                  colour-only cue — matters for anyone who cannot see the
                  amber/grey difference, and it is the plainest way to answer
                  "where am I in this conversation" once it has scrolled.
                */}
                {isLatest && (
                  <span className="ml-1 text-neutral-400">· current</span>
                )}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-200">
                {t.text}
              </p>
              {t.speaker === "tool" && t.moveKind !== "lens_change" && (
                <div className="mt-2">
                  <SpeakButton
                    text={t.text}
                    label="Speak this"
                    className="text-xs text-amber-500 hover:text-amber-400"
                  />
                </div>
              )}
            </div>
            {/* A suggestion attaches to the reflection that raised it —
                right after that turn, not floating above the whole
                conversation (see suggestionBanner's own comment). */}
            {isLatest && t.speaker === "tool" && suggestionBanner && (
              <div className="mt-2">{suggestionBanner}</div>
            )}
            </li>
              );
            });
          })()}
        </ol>
      )}

      {/* phase-specific UI */}
      {session.phase === "opening" && (
        <SessionOpening
          bridge={bridge}
          isFirstSession={isFirstSession}
          orientation={orientation}
          recurringTopics={recurringTopics}
          lastSessionSummary={lastSessionSummary}
          pendingNotes={pendingNotes}
          initialSetup={initialSetup}
          carried={carried}
          onStart={(opener: string | null, setup: Setup) =>
            dispatch({ type: "OPEN", opener: opener ?? undefined, setup })
          }
        />
      )}

      {session.phase === "reflecting" && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-neutral-400"
        >
          <Spinner />
          Reflecting… a live model call can take a few seconds.
        </p>
      )}

      {isPersonsTurn(session) && (
        <div className="space-y-3">
          {showWrapOffer && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
            >
              <span>{wrapPrompt}</span>
              <button
                type="button"
                onClick={() => dispatch({ type: "REQUEST_WRAP" })}
                className="rounded border border-amber-500 px-2 py-1 text-xs hover:bg-amber-900/40"
              >
                Wrap up
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: "DISMISS_NUDGE" })}
                className="text-xs text-amber-300/80 hover:text-amber-200"
              >
                Keep going
              </button>
            </div>
          )}

          {/* One input: type by default, a mic button to dictate. Anything
              dictated lands in the draft to correct before it is sent. */}
          <div className="space-y-2">
            <label htmlFor="turn-draft" className="sr-only">
              Your turn
            </label>
            <textarea
              id="turn-draft"
              ref={draftRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  sendDraft();
                }
              }}
              rows={3}
              placeholder={
                busy
                  ? "Listening… stop the mic, then read it back and fix anything before you send."
                  : micAvailable
                    ? "Type here, or use the mic — you can fix any dictation before you send."
                    : "Type what you want to say."
              }
              className="w-full resize-y rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-amber-600 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={sendDraft}
                disabled={draft.trim().length === 0}
                className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send
              </button>

              {micAvailable && (
                <button
                  type="button"
                  onClick={busy ? stopRecording : startRecording}
                  disabled={transcribing}
                  aria-pressed={busy}
                  aria-label={
                    transcribing
                      ? "Transcribing"
                      : busy
                        ? "Stop recording"
                        : "Record with the microphone"
                  }
                  className={`flex items-center gap-1.5 rounded border px-3 py-2 text-sm disabled:cursor-wait ${
                    busy || transcribing
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {transcribing ? (
                    <Spinner />
                  ) : (
                    <span aria-hidden="true">{busy ? "■" : "🎤"}</span>
                  )}
                  {transcribing ? "Transcribing…" : busy ? "Stop" : "Record"}
                </button>
              )}

              {draft.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft("")}
                  className="text-xs text-neutral-400 hover:text-neutral-200"
                >
                  Clear
                </button>
              )}
              <span className="text-xs text-neutral-400">⌘/Ctrl + Enter</span>
              {micAvailable && (
                <span className="text-xs text-neutral-400">
                  ⌘/Ctrl + Shift + M to {busy ? "stop" : "record"}
                </span>
              )}

              {sampleInput && sampleMode && (
                <button
                  type="button"
                  onClick={addSampleTurn}
                  className="rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 hover:border-neutral-500"
                >
                  Add a sample turn
                </button>
              )}

              <button
                type="button"
                onClick={() => dispatch({ type: "REQUEST_WRAP" })}
                className="ml-auto rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
              >
                Wrap up
              </button>
            </div>
          </div>
        </div>
      )}

      {session.phase === "wrapping" && (
        <div className="space-y-4 rounded border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
              Before you go
            </h3>
            <p className="text-sm text-neutral-300">
              {session.personTurnCount} turn
              {session.personTurnCount === 1 ? "" : "s"} this session — the
              gist of each, not a repeat of what you already read as it
              happened:
            </p>
            {(() => {
              const personTurns = session.turns.filter((t) => t.speaker === "person");
              if (personTurns.length === 0) {
                return <p className="text-sm text-neutral-400">—</p>;
              }
              return (
                <ul className="space-y-1.5">
                  {personTurns.map((t, i) => {
                    const label = gistLabels?.[i] ?? truncateWords(t.text, 8);
                    return (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-neutral-300"
                      >
                        <span className="text-neutral-400">{i + 1}.</span>
                        <span className="flex-1">{label}</span>
                        <button
                          type="button"
                          onClick={() => setPickedGist({ mode: "issue", text: t.text })}
                          className="text-[11px] text-amber-500 underline hover:text-amber-400"
                        >
                          + issue
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickedGist({ mode: "habit", text: t.text })}
                          className="text-[11px] text-amber-500 underline hover:text-amber-400"
                        >
                          + habit
                        </button>
                      </li>
                    );
                  })}
                </ul>
              );
            })()}
            <details className="text-[13px] text-neutral-400">
              <summary className="cursor-pointer text-neutral-400 hover:text-neutral-300">
                Show what you actually said
              </summary>
              <p
                aria-label="Your words this session"
                className="mt-2 whitespace-pre-wrap leading-relaxed"
              >
                {personTranscript(session) || "—"}
              </p>
            </details>
          </div>

          <div className="border-t border-neutral-800 pt-3">
            <MoodPicker
              label="How are you feeling now, before you go? (0-10, optional)"
              value={moodAfter}
              onChange={setMoodAfter}
            />
          </div>

          {session.setup.goal && (
            <div className="space-y-2 border-t border-neutral-800 pt-3">
              <label
                htmlFor="closing-note"
                className="block text-sm text-neutral-300"
              >
                You said you wanted:{" "}
                <span className="text-neutral-100">“{session.setup.goal}”</span>.
                Anything to add about that now?{" "}
                <span className="text-neutral-400">optional</span>
              </label>
              <textarea
                id="closing-note"
                rows={2}
                defaultValue={session.closingNote ?? ""}
                onBlur={(e) =>
                  dispatch({ type: "ADD_CLOSING_NOTE", text: e.target.value })
                }
                className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-amber-600"
              />
            </div>
          )}

          <div className="border-t border-neutral-800 pt-3">
            {/* storeId exists from OPEN, so anything kept here attaches to
                this session rather than floating free. navigateAway=false +
                areas: "Habit" mode renders the real create-habit form inline
                instead of linking to /goals/new — the whole conversation up
                to this point only lives in this page's memory (see the
                "Session was left open" state), and there's now simply
                nowhere to send someone that wouldn't drop it. */}
            <InsightCaptureFor
              key={pickedGist?.text ?? "none"}
              source="session"
              sessionId={storeId}
              navigateAway={false}
              areas={areas}
              initialIssueText={pickedGist?.mode === "issue" ? pickedGist.text : undefined}
              initialHabitName={pickedGist?.mode === "habit" ? pickedGist.text : undefined}
            />
          </div>

          <p className="text-[11px] text-neutral-400">
            The notes below are being put together — you don&apos;t have to wait.
            The session itself is not stored.
          </p>
          <button
            type="button"
            onClick={() => dispatch({ type: "CLOSE" })}
            className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            End session
          </button>
        </div>
      )}

      {session.phase === "closed" && (
        <div className="rounded border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-sm text-neutral-200">
            Session ended{session.incomplete ? " — ended early" : ""}.
          </p>
          <p className="mt-1 text-[12px] text-neutral-400">
            Reload the page to start another.{" "}
            {!persist
              ? "Nothing from this session was saved."
              : saveState === "saved"
                ? "It is kept in your sessions list."
                : saveState === "not_kept"
                  ? "It was not kept — see the note below."
                  : "Keeping it in your list…"}
          </p>
        </div>
      )}

      {/* the async summary job's marker + the summary itself */}
      {(session.phase === "wrapping" || session.phase === "closed") &&
        summaryStatus !== "idle" &&
        !markerDismissed && (
          <SummaryReadyMarker
            status={summaryStatus}
            open={summaryOpen}
            onOpen={() => setSummaryOpen((o) => !o)}
            onDismiss={() => setMarkerDismissed(true)}
            onRetry={() => void runSummaryJob()}
          />
        )}
      {summaryOpen && summary && (
        <SessionSummaryCard
          summary={summary}
          kept={summaryKept?.kept ?? false}
          notKeptReason={summaryKept?.reason}
        />
      )}

      {notice && (
        <p
          role="alert"
          className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
        >
          {notice}
        </p>
      )}
    </section>
  );
}
