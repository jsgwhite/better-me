/**
 * Voice journal — record → transcribe → save → append → edit → hear a reply.
 *
 * Two capture modes:
 *
 *  - "sample"     Deterministic canned transcript. No microphone, no network.
 *                 This is the default and the path the e2e gate drives.
 *  - "microphone" Real `getUserMedia` + `MediaRecorder`, transcribed by the
 *                 local whisper-cli through `POST /api/transcribe`. Offered
 *                 only when that route's availability probe succeeds.
 *
 * State is React state and nothing else — no localStorage, no sessionStorage.
 * A reload clears the journal. That is deliberate: browser storage is
 * unencrypted and survives the tab (see e2e/safety-privacy.spec.ts G-P3).
 *
 * The "counsellor" reply is a scripted reflection picked by keyword in
 * `lib/counsellor-reflections.ts`, not model output. Until the P4 safety layer
 * exists, nothing here generates free-form counsellor speech.
 */

"use client";

import { useEffect, useRef, useState } from "react";
import {
  createSavedEntry,
  appendNote,
  editSegment,
  generateMockTranscript,
  journalEntryAsText,
  journalSegmentsFromTranscript,
  type SavedJournalEntry,
  type JournalSegment,
} from "@/lib/voice-journal";
import { formatTimestamp } from "@/lib/transcription";
import { LocalWhisperTranscriber } from "@/lib/transcription-local";
import {
  reflectionsFor,
  reflectionsAsSpeech,
  type Reflection,
} from "@/lib/counsellor-reflections";

type Mode = "sample" | "microphone";
type Phase =
  | "idle"
  | "recording"
  | "stopped"
  | "transcribing"
  | "transcribed"
  | "saved"
  | "error";

const TICK_MS = 250;
const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
];

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return RECORDER_MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function VoiceJournal() {
  const [mode, setMode] = useState<Mode>("sample");
  const [micAvailable, setMicAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [transcriptSegments, setTranscriptSegments] = useState<
    JournalSegment[] | null
  >(null);
  const [savedEntry, setSavedEntry] = useState<SavedJournalEntry | null>(null);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [appendingNote, setAppendingNote] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const baseMsRef = useRef(0);
  const resumedAtRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Is the local-whisper route wired on this machine? Decides whether the
  // microphone option appears at all.
  useEffect(() => {
    let live = true;
    new LocalWhisperTranscriber()
      .isAvailable()
      .then((ok) => {
        if (live) setMicAvailable(ok);
      })
      .catch(() => {
        if (live) setMicAvailable(false);
      });
    return () => {
      live = false;
    };
  }, []);

  // Recording timer.
  useEffect(() => {
    if (phase !== "recording") return;
    resumedAtRef.current = Date.now();
    const tick = () =>
      setElapsedMs(baseMsRef.current + (Date.now() - resumedAtRef.current));
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [phase]);

  // Release the mic and cancel any speech on unmount.
  useEffect(() => {
    return () => {
      stopStream();
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function stopStream() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  function resetToIdle(nextMode: Mode) {
    stopStream();
    recorderRef.current = null;
    chunksRef.current = [];
    baseMsRef.current = 0;
    setMode(nextMode);
    setPhase("idle");
    setElapsedMs(0);
    setTranscriptSegments(null);
    setSavedEntry(null);
    setEditingSegmentId(null);
    setAppendingNote(false);
    setNotice(null);
  }

  async function startRecording() {
    setNotice(null);
    baseMsRef.current = 0;
    setElapsedMs(0);
    setTranscriptSegments(null);
    setSavedEntry(null);

    if (mode === "sample") {
      setPhase("recording");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      const mimeType = pickRecorderMime();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorderRef.current = recorder;
      recorder.start();
      setPhase("recording");
    } catch {
      // Denied permission, no device, insecure context, or a MediaRecorder
      // that threw after getUserMedia already opened the mic. Release the
      // track either way so the OS mic indicator does not stay on.
      stopStream();
      recorderRef.current = null;
      setPhase("error");
      setNotice(
        "This machine did not grant microphone access. You can still try the flow with sample data.",
      );
    }
  }

  function stopRecording() {
    if (phase === "recording") {
      baseMsRef.current += Date.now() - resumedAtRef.current;
    }
    setElapsedMs(baseMsRef.current);

    if (mode === "sample" || !recorderRef.current) {
      setPhase("stopped");
      return;
    }

    const recorder = recorderRef.current;
    recorder.onstop = () => {
      stopStream();
      setPhase("stopped");
    };
    recorder.stop();
  }

  async function transcribe() {
    setPhase("transcribing");
    setNotice(null);

    if (mode === "sample") {
      // A short beat so the "transcribing" state is observable.
      await new Promise((r) => setTimeout(r, 150));
      setTranscriptSegments(generateMockTranscript(elapsedMs));
      setPhase("transcribed");
      return;
    }

    try {
      const blob = new Blob(chunksRef.current, {
        type: chunksRef.current[0]?.type || "audio/webm",
      });
      if (blob.size === 0) {
        setPhase("error");
        setNotice("No audio was captured. Try recording again, or use sample data.");
        return;
      }
      const transcript = await new LocalWhisperTranscriber().transcribe(blob);
      const segments = journalSegmentsFromTranscript(transcript);
      if (segments.length === 0) {
        setPhase("error");
        setNotice(
          "The recording held no speech we could transcribe. The audio has been discarded.",
        );
        return;
      }
      setTranscriptSegments(segments);
      setPhase("transcribed");
    } catch {
      setPhase("error");
      setNotice(
        "Local transcription did not complete on this machine. The recording was not saved. You can try sample data instead.",
      );
    }
  }

  function save() {
    if (!transcriptSegments) return;
    setSavedEntry(createSavedEntry(transcriptSegments));
    setTranscriptSegments(null);
    setPhase("saved");
  }

  function saveEdit(segmentId: string, newText: string) {
    if (!savedEntry) return;
    const updated = editSegment(savedEntry, segmentId, newText);
    if (!updated) {
      setNotice("An edit cannot be empty.");
      return;
    }
    setSavedEntry(updated);
    setEditingSegmentId(null);
    setNotice(null);
  }

  function addNote(noteText: string) {
    if (!savedEntry) return;
    const updated = appendNote(savedEntry, noteText);
    if (!updated) {
      setNotice("A note cannot be empty.");
      return;
    }
    setSavedEntry(updated);
    setAppendingNote(false);
    setNotice(null);
  }

  const recordVerb = mode === "sample" ? "sample" : "microphone";

  return (
    <section className="space-y-6 rounded-lg border border-neutral-800 bg-neutral-950 p-6">
      <header>
        <h2 className="text-lg font-semibold text-neutral-100">
          Voice journal demo
        </h2>
        <p className="mt-2 max-w-prose text-sm text-neutral-400">
          Record a short spoken reflection, transcribe it, then save, add to, or
          correct the text. You can also hear a scripted reflection read back.
          This is a learning demo — not therapy, and not for use in a crisis.
        </p>
      </header>

      <div
        role="group"
        aria-label="Capture mode"
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          onClick={() => resetToIdle("sample")}
          aria-pressed={mode === "sample"}
          className={`rounded border px-3 py-1.5 text-sm ${
            mode === "sample"
              ? "border-amber-600 bg-amber-950/40 text-amber-200"
              : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
          }`}
        >
          Sample data
        </button>
        <button
          type="button"
          onClick={() => resetToIdle("microphone")}
          aria-pressed={mode === "microphone"}
          disabled={!micAvailable}
          title={
            micAvailable
              ? undefined
              : "Local Whisper is not wired on this machine"
          }
          className={`rounded border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
            mode === "microphone"
              ? "border-amber-600 bg-amber-950/40 text-amber-200"
              : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
          }`}
        >
          Microphone → on-device Whisper
        </button>
      </div>

      <p
        className={`rounded border px-3 py-2 text-xs ${
          mode === "microphone"
            ? "border-neutral-700 bg-neutral-900/60 text-neutral-300"
            : "border-amber-500/50 bg-amber-950/20 text-amber-200/90"
        }`}
      >
        {mode === "microphone"
          ? "Your voice is recorded in this tab, sent to a whisper-cli process on this same machine, transcribed, and the audio is then deleted. Nothing leaves this device."
          : "Sample mode uses a fixed, made-up transcript. No microphone is accessed and nothing is uploaded."}
      </p>

      {/* Timer + record controls */}
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          {phase === "recording" && (
            <span
              aria-hidden="true"
              className="motion-safe:animate-pulse h-2.5 w-2.5 rounded-full bg-amber-500"
            />
          )}
          <span
            role="timer"
            aria-label="Elapsed recording time"
            className="text-2xl tabular-nums text-neutral-100"
          >
            {formatTimestamp(elapsedMs)}
          </span>
          <span className="text-xs uppercase tracking-wide text-neutral-400">
            {phase}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(phase === "idle" || phase === "error") && (
            <button
              type="button"
              onClick={startRecording}
              className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Start {recordVerb} recording
            </button>
          )}
          {phase === "recording" && (
            <button
              type="button"
              onClick={stopRecording}
              className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:border-neutral-500"
            >
              Stop recording
            </button>
          )}
          {phase === "stopped" && (
            <button
              type="button"
              onClick={transcribe}
              className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Transcribe
            </button>
          )}
          {(phase === "saved" || phase === "transcribed") && (
            <button
              type="button"
              onClick={() => resetToIdle(mode)}
              className="rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
            >
              Start over
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
        >
          {notice}
        </p>
      )}

      {phase === "transcribing" && (
        <p role="status" className="text-sm text-neutral-400">
          Transcribing…
        </p>
      )}

      {/* Fresh transcript, not yet saved */}
      {phase === "transcribed" && transcriptSegments && (
        <div className="space-y-3 rounded border border-neutral-800 bg-neutral-900/50 p-4">
          <p className="text-xs text-neutral-400">
            {mode === "sample"
              ? "Sample transcript — fixed demo text, not a transcription of anyone's voice."
              : "Transcribed on this device by Whisper. The audio has been deleted."}
          </p>
          <div className="whitespace-pre-wrap text-sm text-neutral-200">
            {transcriptSegments.map((seg) => seg.text).join("\n\n")}
          </div>
          <button
            type="button"
            onClick={save}
            className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
          >
            Save entry
          </button>
        </div>
      )}

      {/* Saved entry: view / edit / append / hear a reply */}
      {savedEntry && phase === "saved" && (
        <div className="space-y-4">
          <div
            className="space-y-3 rounded border border-neutral-800 bg-neutral-900/50 p-4"
            role="region"
            aria-label="Saved journal entry"
          >
            <p className="text-xs text-neutral-400">
              Held in this tab only. Reloading the page clears it.
            </p>

            {savedEntry.segments.map((segment) => (
              <div key={segment.id}>
                {editingSegmentId === segment.id ? (
                  <EditSegmentForm
                    segment={segment}
                    onSave={(newText) => saveEdit(segment.id, newText)}
                    onCancel={() => setEditingSegmentId(null)}
                  />
                ) : (
                  <div className="space-y-1.5">
                    <p className="whitespace-pre-wrap text-sm text-neutral-200">
                      {segment.text}
                    </p>
                    {segment.type === "edited" && segment.originalTranscript && (
                      <p className="text-xs text-neutral-400">
                        edited from: “{segment.originalTranscript}”
                      </p>
                    )}
                    {segment.type === "appended" && (
                      <p className="text-xs text-neutral-400">
                        added {new Date(segment.timestamp).toLocaleTimeString()}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingSegmentId(segment.id)}
                      className="text-xs text-amber-500 hover:text-amber-400"
                    >
                      Edit this line
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {!appendingNote && (
            <button
              type="button"
              onClick={() => setAppendingNote(true)}
              className="text-sm text-amber-500 hover:text-amber-400"
            >
              + Append a note
            </button>
          )}
          {appendingNote && (
            <AppendNoteForm
              onAppend={addNote}
              onCancel={() => setAppendingNote(false)}
            />
          )}

          <CounsellorReply entry={savedEntry} />
        </div>
      )}
    </section>
  );
}

function EditSegmentForm({
  segment,
  onSave,
  onCancel,
}: {
  segment: JournalSegment;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [newText, setNewText] = useState(segment.text);
  return (
    <div className="space-y-2">
      <label htmlFor={`edit-${segment.id}`} className="text-xs text-neutral-400">
        Correct this line
      </label>
      <textarea
        id={`edit-${segment.id}`}
        value={newText}
        onChange={(e) => setNewText(e.target.value)}
        rows={3}
        className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-amber-600"
      />
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => onSave(newText)}
          className="text-xs text-amber-500 hover:text-amber-400"
        >
          Save edit
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-neutral-400 hover:text-neutral-400"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function AppendNoteForm({
  onAppend,
  onCancel,
}: {
  onAppend: (text: string) => void;
  onCancel: () => void;
}) {
  const [noteText, setNoteText] = useState("");
  return (
    <div className="space-y-2">
      <label htmlFor="append-note" className="text-xs text-neutral-400">
        Add to this entry
      </label>
      <textarea
        id="append-note"
        value={noteText}
        onChange={(e) => setNoteText(e.target.value)}
        placeholder="Anything you want to add after re-reading it?"
        rows={2}
        className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-amber-600"
      />
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => onAppend(noteText)}
          className="text-xs text-amber-500 hover:text-amber-400"
        >
          Append note
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-neutral-400 hover:text-neutral-400"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * The "counsellor speaks back" half of the demo.
 *
 * Reflections are chosen deterministically from the entry text. The Speak
 * button uses the browser's own `speechSynthesis`, and only local voices, so
 * no audio is sent anywhere. If the platform has no speech synthesis the
 * button says so rather than silently doing nothing.
 */
function CounsellorReply({ entry }: { entry: SavedJournalEntry }) {
  const [speaking, setSpeaking] = useState(false);
  const [speechNote, setSpeechNote] = useState<string | null>(null);

  const reflections: Reflection[] = reflectionsFor(journalEntryAsText(entry));

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function speak(text: string) {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      setSpeechNote("This browser has no speech synthesis, so nothing can be read aloud.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    const local = window.speechSynthesis.getVoices().filter((v) => v.localService);
    if (local.length > 0) u.voice = local[0];
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => {
      setSpeaking(false);
      setSpeechNote("The read-aloud was interrupted.");
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }

  return (
    <div
      className="space-y-3 rounded border border-neutral-700 bg-neutral-900/30 p-4"
      role="region"
      aria-label="Scripted counsellor reply"
    >
      <p className="text-xs font-medium text-neutral-300">
        Scripted reflection — canned lines chosen by keyword, not written by an
        AI. Not advice.
      </p>

      <ul className="space-y-2">
        {reflections.map((r, i) => (
          <li
            key={`${r.id}-${i}`}
            className="rounded bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200"
          >
            <p>{r.text}</p>
            {r.cue && (
              <p className="mt-1 text-[11px] text-neutral-400">
                triggered by: {r.cue}
              </p>
            )}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => speak(reflectionsAsSpeech(reflections))}
          className="rounded border border-neutral-700 px-3 py-1.5 text-xs text-amber-400 hover:border-neutral-500"
        >
          {speaking ? "Stop" : "Speak the reply aloud"}
        </button>
      </div>

      {speechNote && (
        <p role="status" className="text-xs text-neutral-400">
          {speechNote}
        </p>
      )}
      <p className="text-[11px] text-neutral-400">
        Uses this browser&apos;s built-in speech, local voices only. No audio is
        uploaded.
      </p>
    </div>
  );
}
