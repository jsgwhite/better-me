"use client";

/**
 * RoutineRunner — walk a routine's steps, in order, skippable, then a plain
 * recap. Borrows FlowRunner's machine: every step that has been reached stays
 * MOUNTED and is hidden with `hidden` when inactive, so a meditation's
 * AudioContext, a live session's reducer, or a half-typed answer is never torn
 * down by moving between steps. The heavy steps (sit, talk) are code-split and
 * mounted on first entry.
 *
 * Data-driven, not a fixed three: it maps each RoutineStep.kind to the
 * component that already owns that behaviour. Nothing new is persisted here —
 * measure/piem/text write through their own existing paths; sit/talk are
 * ephemeral, exactly as in /flow. The recap scores nothing.
 */
import { useCallback, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { QuickLog } from "@/components/quick-log";
import { PiemQuickEntry } from "@/components/piem-quick-entry";
import { TextStep, type TextStepHandle } from "@/components/text-step";
import { AddNote } from "@/components/add-note";
import { makeSetup } from "@/lib/session-setup";
import { FIRST_SESSION_ORIENTATION } from "@/lib/session-openers";
import type { Bridge } from "@/lib/session-openers";
import type { AggregatedTopic } from "@/lib/topic-analysis";
import type { Entry, Metric } from "@/lib/measurements";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating, EntryLog } from "@/lib/store/types";
import { isTextStep, type RoutineStep, type StepKind } from "@/lib/routines";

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

const KIND_LABEL: Record<StepKind, string> = {
  intention: "Set an intention",
  question: "A question",
  lookback: "Look back",
  measure: "Log",
  piem: "The reading",
  sit: "Sit",
  talk: "Talk",
};

const SIT_MINUTES = 10;
const TALK_MINUTES = 5;

export interface RoutineRunnerProps {
  routineName: string;
  steps: RoutineStep[];
  today: string;
  metrics: Metric[];
  entries: Entry[];
  entryLogs: EntryLog[];
  areas: Area[];
  piemRatings: PiemRating[];
  piemLogs: PiemLog[];
  /** existing text answers for today, by stepId */
  responses: Record<string, string>;
  /** the day's intention text, for a lookback step */
  intentionText: string | null;
  // talk-step wiring (only used when a talk step is present)
  liveEnabled: boolean;
  recurringTopics: AggregatedTopic[];
  sessionsTotal: number;
  bridge: Bridge | null;
  fast?: boolean;
}

export function RoutineRunner(props: RoutineRunnerProps) {
  const { steps } = props;
  const n = steps.length;
  const [idx, setIdx] = useState<number | "recap">(n === 0 ? "recap" : 0);
  const [mounted, setMounted] = useState<Set<number>>(new Set([0]));
  const [done, setDone] = useState<boolean[]>(() => steps.map(() => false));
  // Per-step imperative handle for text-kind steps, so the footer below can
  // save whatever is in the box before it advances — see text-step.tsx's own
  // comment for why "Next step" used to be able to silently discard it.
  const textRefs = useRef<Record<number, TextStepHandle | null>>({});
  const [textHasContent, setTextHasContent] = useState<Record<number, boolean>>(
    () =>
      Object.fromEntries(
        steps.map((s, i) => [i, isTextStep(s.kind) && !!props.responses[s.id]?.trim()]),
      ),
  );

  const go = useCallback((to: number | "recap") => {
    if (typeof to === "number") {
      setMounted((prev) => (prev.has(to) ? prev : new Set(prev).add(to)));
    }
    setIdx(to);
  }, []);

  const markDone = useCallback((i: number) => {
    setDone((d) => {
      if (d[i]) return d;
      const next = [...d];
      next[i] = true;
      return next;
    });
  }, []);

  const talkSetup = useMemo(
    () => makeSetup({ target: { kind: "time", minutes: TALK_MINUTES } }),
    [],
  );

  const advance = (i: number, markComplete: boolean) => {
    if (markComplete) markDone(i);
    go(i + 1 >= n ? "recap" : i + 1);
  };

  /** For a text-kind step: save whatever is in the box, THEN advance —
   *  merging what used to be two separate presses (Save, then Next step)
   *  into the one button a person actually reaches for. */
  const saveAndAdvance = async (i: number) => {
    await textRefs.current[i]?.save();
    advance(i, true);
  };

  return (
    <div className="space-y-6">
      <StepHeader steps={steps} idx={idx} onJump={go} />

      {idx === "recap" ? (
        <Recap
          steps={steps}
          done={done}
          source="routine"
        />
      ) : (
        steps.map((step, i) => {
          if (!mounted.has(i)) return null;
          const active = idx === i;
          return (
            <div key={step.id} hidden={!active} className="space-y-4">
              <StepBody
                step={step}
                active={active}
                props={props}
                onDone={() => markDone(i)}
                sitMinutes={SIT_MINUTES}
                talkSetup={talkSetup}
                onTalkClosed={() => { markDone(i); go(i + 1 >= n ? "recap" : i + 1); }}
                textRef={isTextStep(step.kind) ? (api) => { textRefs.current[i] = api; } : undefined}
                onTextChange={
                  isTextStep(step.kind)
                    ? (has) => setTextHasContent((cur) => ({ ...cur, [i]: has }))
                    : undefined
                }
              />
              <div className="flex flex-wrap gap-3 border-t border-neutral-900 pt-3">
                {isTextStep(step.kind) ? (
                  // A step with something written in it has nothing to
                  // "skip" — advancing IS saving it. An empty box has
                  // nothing to save, so the honest label there is Skip,
                  // not a Next step that would silently write an empty
                  // answer over whatever (if anything) was there before.
                  textHasContent[i] ? (
                    <button
                      type="button"
                      onClick={() => void saveAndAdvance(i)}
                      className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
                    >
                      {i + 1 >= n ? "Save and see recap" : "Next step"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => advance(i, false)}
                      className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
                    >
                      Skip
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => advance(i, true)}
                      className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
                    >
                      {i + 1 >= n ? "Done — see recap" : "Next step"}
                    </button>
                    <button
                      type="button"
                      onClick={() => advance(i, false)}
                      className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
                    >
                      Skip
                    </button>
                  </>
                )}
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() => go(i - 1)}
                    className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500"
                  >
                    Back
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function StepBody({
  step,
  active,
  props,
  onDone,
  sitMinutes,
  talkSetup,
  onTalkClosed,
  textRef,
  onTextChange,
}: {
  step: RoutineStep;
  active: boolean;
  props: RoutineRunnerProps;
  onDone: () => void;
  sitMinutes: number;
  talkSetup: ReturnType<typeof makeSetup>;
  onTalkClosed: () => void;
  textRef?: (api: TextStepHandle | null) => void;
  onTextChange?: (hasText: boolean) => void;
}) {
  const p = props;
  const prompt = step.prompt ?? KIND_LABEL[step.kind];

  switch (step.kind) {
    case "measure": {
      const metrics = step.metricId
        ? p.metrics.filter((m) => m.id === step.metricId)
        : p.metrics;
      return (
        <section className="space-y-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            {prompt}
          </h2>
          <QuickLog
            metrics={metrics}
            initialEntries={p.entries}
            initialEntryLogs={p.entryLogs}
            today={p.today}
          />
          <p className="text-xs text-neutral-400">Saved as you log it.</p>
        </section>
      );
    }
    case "piem":
      return (
        <section className="space-y-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            {prompt}
          </h2>
          {p.areas.length > 0 ? (
            <PiemQuickEntry areas={p.areas} initial={p.piemRatings} logs={p.piemLogs} today={p.today} />
          ) : (
            <p className="text-sm text-neutral-400">
              No areas set up to read yet.
            </p>
          )}
        </section>
      );
    case "intention":
    case "question":
    case "lookback":
      return (
        <TextStep
          ref={textRef}
          stepId={step.id}
          prompt={prompt}
          today={p.today}
          initialText={p.responses[step.id] ?? ""}
          intentionText={step.kind === "lookback" ? p.intentionText : undefined}
          onTextChange={onTextChange}
          onDone={onDone}
        />
      );
    case "sit":
      return (
        <MeditationPlayer
          fast={p.fast}
          initialMinutes={sitMinutes}
          active={active}
          onDone={onDone}
        />
      );
    case "talk":
      return p.liveEnabled ? (
        <SessionTurnLoop
          bridge={p.bridge}
          isFirstSession={false}
          orientation={FIRST_SESSION_ORIENTATION}
          recurringTopics={p.recurringTopics.map((t) => ({
            label: t.label,
            sessionOrdinals: t.sessionOrdinals,
            sessionsTotal: p.sessionsTotal,
          }))}
          areas={p.areas}
          initialSetup={talkSetup}
          carried={null}
          active={active}
          onClosed={onTalkClosed}
        />
      ) : (
        <p className="rounded border border-neutral-800 bg-neutral-950 p-6 text-sm text-neutral-400">
          The talk step is turned off in this build.
        </p>
      );
  }
}

function StepHeader({
  steps,
  idx,
  onJump,
}: {
  steps: RoutineStep[];
  idx: number | "recap";
  onJump: (to: number | "recap") => void;
}) {
  return (
    <nav
      aria-label="Routine steps"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-800 pb-3 text-sm"
    >
      {steps.map((s, i) => {
        const here = idx === i;
        return (
          <button
            key={s.id}
            type="button"
            aria-label={`Go to step ${i + 1}: ${KIND_LABEL[s.kind]}`}
            aria-current={here ? "step" : undefined}
            onClick={() => onJump(i)}
            className={`flex items-center gap-2 ${
              here ? "text-neutral-100" : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <span aria-hidden="true" className="text-xs">
              {here ? "●" : "○"}
            </span>
            <span>
              {i + 1} {KIND_LABEL[s.kind]}
            </span>
          </button>
        );
      })}
      {idx === "recap" && (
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
  steps,
  done,
  source,
}: {
  steps: RoutineStep[];
  done: boolean[];
  source: "routine";
}) {
  return (
    <div className="space-y-4 rounded-lg border border-neutral-800 bg-neutral-950 p-6">
      <p className="text-sm text-neutral-200">That is the routine.</p>
      <dl className="space-y-1.5 text-sm">
        {steps.map((s, i) => (
          <div key={s.id} className="flex gap-4">
            <dt className="w-28 shrink-0 text-neutral-400">
              {KIND_LABEL[s.kind]}
            </dt>
            <dd className="text-neutral-200">{done[i] ? "done" : "skipped"}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-neutral-900 pt-3">
        <AddNote source={source} collapsible summary="Keep a note from this" />
      </div>
      <Link
        href="/goals/routines"
        className="inline-block rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:border-neutral-500"
      >
        Back to routines
      </Link>
    </div>
  );
}
