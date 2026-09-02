"use client";

import { useEffect, useRef, useState } from "react";
import {
  ENGINES,
  formatTimestamp,
  type TranscriptionEngineId,
} from "@/lib/transcription";
import {
  estimateSessionCost,
  formatUsd,
} from "@/lib/transcription-cost";

type Phase = "idle" | "recording" | "paused" | "stopped";

interface StoppedSummary {
  durationMs: number;
  engineId: TranscriptionEngineId;
}

const TICK_MS = 250;

export function SessionRecorder() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [engineId, setEngineId] =
    useState<TranscriptionEngineId>("local-whisper");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [summary, setSummary] = useState<StoppedSummary | null>(null);
  const baseMsRef = useRef(0);
  const resumedAtRef = useRef(0);

  useEffect(() => {
    if (phase !== "recording") return;
    resumedAtRef.current = Date.now();
    const tick = () =>
      setElapsedMs(baseMsRef.current + (Date.now() - resumedAtRef.current));
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [phase]);

  const engine = ENGINES[engineId];

  function start() {
    baseMsRef.current = 0;
    setElapsedMs(0);
    setSummary(null);
    setPhase("recording");
  }

  function pause() {
    baseMsRef.current += Date.now() - resumedAtRef.current;
    setPhase("paused");
  }

  function stop() {
    if (phase === "recording") {
      baseMsRef.current += Date.now() - resumedAtRef.current;
    }
    const durationMs = baseMsRef.current;
    setElapsedMs(durationMs);
    setSummary({ durationMs, engineId });
    setPhase("stopped");
  }

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950">
      <header className="border-b border-neutral-800 px-4 py-3">
        <h2 className="text-sm font-medium">Session recorder</h2>
      </header>

      <div className="space-y-4 px-4 py-4">
        <p className="rounded border border-amber-500/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
          Simulated recorder — no audio is captured yet.
        </p>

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
          <span className="text-[10px] uppercase tracking-wide text-neutral-500">
            {phase}
          </span>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="session-recorder-engine"
            className="block text-xs text-neutral-400"
          >
            Transcription engine
          </label>
          <select
            id="session-recorder-engine"
            value={engineId}
            onChange={(e) =>
              setEngineId(e.target.value as TranscriptionEngineId)
            }
            className="w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
          >
            {Object.values(ENGINES).map((e) => (
              <option key={e.id} value={e.id}>
                {e.displayName}
              </option>
            ))}
          </select>

          {engine.audioLeavesDevice ? (
            <p className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-xs text-amber-300">
              {engine.displayName} sends audio off this device. Your voice
              will leave this machine during transcription, and explicit
              consent is required before recording with this engine.
            </p>
          ) : (
            <p className="text-xs text-neutral-400">
              Audio stays on this device — nothing is uploaded.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {phase === "idle" && (
            <button
              onClick={start}
              aria-label="Start recording"
              className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Record
            </button>
          )}
          {phase === "recording" && (
            <button
              onClick={pause}
              aria-label="Pause recording"
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500"
            >
              Pause
            </button>
          )}
          {phase === "paused" && (
            <button
              onClick={() => setPhase("recording")}
              aria-label="Resume recording"
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500"
            >
              Resume
            </button>
          )}
          {(phase === "recording" || phase === "paused") && (
            <button
              onClick={stop}
              aria-label="Stop recording"
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500"
            >
              Stop
            </button>
          )}
        </div>

        {phase === "stopped" && summary && (
          <div className="space-y-3 rounded border border-neutral-800 bg-neutral-900/50 px-4 py-3">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-neutral-400">Duration</dt>
                <dd className="tabular-nums text-neutral-100">
                  {formatTimestamp(summary.durationMs)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-neutral-400">Engine</dt>
                <dd className="text-neutral-100">
                  {ENGINES[summary.engineId].displayName}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-neutral-400">Estimated cost</dt>
                <dd className="text-neutral-100">
                  {formatUsd(
                    estimateSessionCost(
                      summary.engineId,
                      summary.durationMs / 60000,
                    ).usd,
                  )}
                </dd>
              </div>
            </dl>
            <button
              disabled
              title="Transcription lands in phase 4"
              aria-label="Transcribe recording"
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-500 disabled:cursor-not-allowed"
            >
              Transcribe
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
