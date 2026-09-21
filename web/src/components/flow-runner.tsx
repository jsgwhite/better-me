"use client";

/**
 * The full-flow runner (docs/UI-HOME.md §3).
 *
 * One route, one island. Three steps of one machine — track → sit → talk —
 * then a plain recap. Every step stays MOUNTED for the life of the run and is
 * hidden with `hidden` when inactive: unmounting step 2 would close the
 * meditation's `AudioContext`, unmounting step 3 would drop the `LiveSession`
 * reducer, unmounting step 1 would throw away the day just logged.
 *
 * Steps 2 and 3 are code-split (`next/dynamic`, `ssr: false`) and mounted on
 * first entry, then kept alive.
 *
 * Nothing here is persisted. Refresh returns to step 1. There is no `?step=`.
 */

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { QuickLog } from "@/components/quick-log";
import { PiemQuickEntry } from "@/components/piem-quick-entry";
import { coverage, type Entry, type Goal, type Metric } from "@/lib/measurements";
import type { AggregatedTopic } from "@/lib/topic-analysis";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating } from "@/lib/store/types";
import {
  FIRST_SESSION_ORIENTATION,
  type Bridge,
  type CarriedNote,
} from "@/lib/session-openers";
import { makeSetup } from "@/lib/session-setup";

const Loading = () => (
  <p className="text-sm text-neutral-400">Loading this step…</p>
);

const MeditationPlayer = dynamic(
  () => import("@/components/meditation-player").then((m) => m.MeditationPlayer),
  { ssr: false, loading: Loading },
);
const SessionTurnLoop = dynamic(
  () => import("@/components/session-turn-loop").then((m) => m.SessionTurnLoop),
  { ssr: false, loading: Loading },
);

type Step = 1 | 2 | 3 | "recap";

type Carried =
  | { kind: "topic"; topic: AggregatedTopic }
  | { kind: "text"; text: string }
  | { kind: "none" };

const SIT_MINUTES = 10;
const TALK_MINUTES = 5;

export interface FlowRunnerProps {
  metrics: Metric[];
  entries: Entry[];
  goals: Goal[];
  areas: Area[];
  piemRatings: PiemRating[];
  piemLogs: PiemLog[];
  today: string;
  /** recurring topics offered as "carry into the talk" chips */
  recurringTopics: AggregatedTopic[];
  /** N sessions in the intervention — the honest denominator the talk loop's
   *  summary needs alongside each recurring topic */
  sessionsTotal: number;
  /** the standalone opening bridge, reused for steps that don't override it */
  bridge: Bridge | null;
  /** step 3's talk loop is behind a flag like /sessions/live */
  liveEnabled: boolean;
  fast?: boolean;
}

const STEP_META: { n: 1 | 2 | 3; name: string; blurb: string }[] = [
  { n: 1, name: "Track", blurb: "Log today, and pick something to carry" },
  { n: 2, name: "Sit", blurb: "Sit for ten minutes" },
  { n: 3, name: "Talk", blurb: "Say what came up, for about five" },
];

export function FlowRunner({
  metrics,
  entries,
  goals,
  areas,
  piemRatings,
  piemLogs,
  today,
  recurringTopics,
  sessionsTotal,
  bridge,
  liveEnabled,
  fast = false,
}: FlowRunnerProps) {
  const [step, setStep] = useState<Step>(1);
  const [mounted, setMounted] = useState<Set<1 | 2 | 3>>(new Set([1]));
  const [carried, setCarried] = useState<Carried>({ kind: "none" });
  const [customCarry, setCustomCarry] = useState("");
  const [did, setDid] = useState({ track: false, sit: false, talk: false });

  const go = useCallback((s: Step) => {
    if (s === 2 || s === 3) {
      setMounted((prev) => (prev.has(s) ? prev : new Set(prev).add(s)));
    }
    setStep(s);
  }, []);

  const carriedNote: CarriedNote | null = useMemo(() => {
    if (carried.kind === "topic") {
      return { label: carried.topic.label, source: "kept coming up" };
    }
    if (carried.kind === "text" && carried.text.trim()) {
      return { label: carried.text.trim(), source: "you wrote it" };
    }
    return null;
  }, [carried]);

  // A free-typed carry asserts no history, so it also drops the bridge.
  const talkBridge = carried.kind === "text" ? null : bridge;
  const talkSetup = useMemo(
    () => makeSetup({ target: { kind: "time", minutes: TALK_MINUTES } }),
    [],
  );

  return (
    <div className="space-y-6">
      <StepHeader step={step} onJump={go} />

      {step === "recap" ? (
        <Recap did={did} sitMinutes={SIT_MINUTES} />
      ) : (
        <>
          {/* ---- step 1: track ---- */}
          <div hidden={step !== 1} className="space-y-6">
            <p className="max-w-prose text-sm text-neutral-400">
              Three steps, about twenty minutes. You can skip any of them and
              stop at any point. What you log in this first step is saved; the
              sit and the talk are not.
            </p>

            {areas.length > 0 && (
              <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={today} />
            )}

            <section className="space-y-3">
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
                Log for a day
              </h2>
              <QuickLog
                metrics={metrics}
                initialEntries={entries}
                initialEntryLogs={[]}
                today={today}
              />
              <p className="text-xs text-neutral-400">Saved as you log it.</p>
            </section>

            <section className="space-y-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
                Goals
              </h2>
              <ul className="space-y-1.5 text-sm">
                {goals.map((g) => (
                  <li
                    key={g.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-neutral-900 pb-1.5"
                  >
                    <span className="text-neutral-200">{g.statement}</span>
                    <span className="text-xs text-neutral-400">
                      {g.metricId
                        ? `logged ${coverage(entries, g.metricId, 30, today)} of last 30 days`
                        : "not measured"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
                Carry something into the talk
              </h2>
              <div className="flex flex-wrap gap-2">
                {recurringTopics.slice(0, 3).map((t) => {
                  const on =
                    carried.kind === "topic" && carried.topic.label === t.label;
                  return (
                    <button
                      key={t.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setCarried({ kind: "topic", topic: t })}
                      className={`rounded border px-3 py-1.5 text-sm ${
                        on
                          ? "border-amber-600 bg-amber-950/40 text-amber-200"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      “{t.label}”
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={carried.kind === "text"}
                  onClick={() =>
                    setCarried({ kind: "text", text: customCarry })
                  }
                  className={`rounded border px-3 py-1.5 text-sm ${
                    carried.kind === "text"
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  Something else…
                </button>
                <button
                  type="button"
                  aria-pressed={carried.kind === "none"}
                  onClick={() => setCarried({ kind: "none" })}
                  className={`rounded border px-3 py-1.5 text-sm ${
                    carried.kind === "none"
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  Nothing
                </button>
              </div>
              {carried.kind === "text" && (
                <input
                  type="text"
                  value={customCarry}
                  autoFocus
                  onChange={(e) => {
                    setCustomCarry(e.target.value);
                    setCarried({ kind: "text", text: e.target.value });
                  }}
                  placeholder="in a few words"
                  aria-label="Something to carry into the talk"
                  className="w-full max-w-sm rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
                />
              )}
            </section>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  setDid((d) => ({ ...d, track: true }));
                  go(2);
                }}
                className="rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
              >
                Next: sit for ten minutes
              </button>
              <button
                type="button"
                onClick={() => go(3)}
                className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:border-neutral-500"
              >
                Skip to the talk
              </button>
            </div>
          </div>

          {/* ---- step 2: sit ---- */}
          {mounted.has(2) && (
            <div hidden={step !== 2} className="space-y-4">
              <MeditationPlayer
                fast={fast}
                initialMinutes={SIT_MINUTES}
                active={step === 2}
                onDone={() => setDid((d) => ({ ...d, sit: true }))}
              />
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => go(3)}
                  className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
                >
                  {did.sit ? "Go on to the talk" : "Skip the meditation"}
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  className="rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
                >
                  Back to step 1
                </button>
              </div>
            </div>
          )}

          {/* ---- step 3: talk ---- */}
          {mounted.has(3) && (
            <div hidden={step !== 3} className="space-y-4">
              <p className="text-sm text-neutral-400">
                Anything that came up while you were sitting, or a broader thing
                you want to put into words.
              </p>
              {liveEnabled ? (
                <SessionTurnLoop
                  bridge={talkBridge}
                  isFirstSession={false}
                  orientation={FIRST_SESSION_ORIENTATION}
                  recurringTopics={recurringTopics.map((t) => ({
                    label: t.label,
                    sessionOrdinals: t.sessionOrdinals,
                    sessionsTotal,
                  }))}
                  initialSetup={talkSetup}
                  carried={carriedNote}
                  active={step === 3}
                  onClosed={() => {
                    setDid((d) => ({ ...d, talk: true }));
                    go("recap");
                  }}
                />
              ) : (
                <p className="rounded border border-neutral-800 bg-neutral-950 p-6 text-sm text-neutral-400">
                  The talk step is turned off in this build.
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => go("recap")}
                  className="rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
                >
                  {did.talk ? "See the recap" : "Skip the talk"}
                </button>
                <button
                  type="button"
                  onClick={() => go(2)}
                  className="rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-500"
                >
                  Back to the sit
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StepHeader({
  step,
  onJump,
}: {
  step: Step;
  onJump: (s: Step) => void;
}) {
  return (
    <nav
      aria-label="Flow steps"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-800 pb-3 text-sm"
    >
      {STEP_META.map(({ n, name }) => {
        const here = step === n;
        return (
          <button
            key={n}
            type="button"
            aria-label={`Go to step ${n}: ${name}`}
            aria-current={here ? "step" : undefined}
            onClick={() => onJump(n)}
            className={`flex items-center gap-2 ${
              here ? "text-neutral-100" : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <span aria-hidden="true" className="text-xs">
              {here ? "●" : "○"}
            </span>
            <span>
              {n} {name}
            </span>
          </button>
        );
      })}
      {step === "recap" && (
        <span className="flex items-center gap-2 text-neutral-100">
          <span aria-hidden="true" className="text-xs">
            ✓
          </span>
          <span>recap</span>
        </span>
      )}
    </nav>
  );
}

function Recap({
  did,
  sitMinutes,
}: {
  did: { track: boolean; sit: boolean; talk: boolean };
  sitMinutes: number;
}) {
  const rows: [string, string][] = [
    ["Tracked", did.track ? "logged for today" : "skipped"],
    ["Sat", did.sit ? `about ${sitMinutes} minutes` : "skipped"],
    ["Talked", did.talk ? "reached the end of the talk" : "skipped"],
  ];
  return (
    <div className="space-y-4 rounded-lg border border-neutral-800 bg-neutral-950 p-6">
      <p className="text-sm text-neutral-200">That is the three steps.</p>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4">
            <dt className="w-20 shrink-0 text-neutral-400">{k}</dt>
            <dd className="text-neutral-200">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="max-w-prose text-xs text-neutral-400">
        None of it was saved. When there is a database, this screen will list
        what gets stored — before you start, not after.
      </p>
      <Link
        href="/"
        className="inline-block rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:border-neutral-500"
      >
        Back to home
      </Link>
    </div>
  );
}
