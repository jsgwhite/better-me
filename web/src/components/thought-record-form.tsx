/**
 * Thought record capture form.
 *
 * The 7-column CBT thought record, as a guided multi-step form rather than one
 * long page. Steps mirror the actual worksheet order, which is not arbitrary:
 * you rate the emotion BEFORE examining evidence, or the re-rating is
 * contaminated by having just argued yourself out of it.
 *
 * Client component — this is a form, so it needs state.
 */
"use client";

import { useState } from "react";
import { saveThoughtRecord } from "@/app/artefact-actions";
import { DISTORTION_LABEL, type CognitiveDistortion } from "@/lib/cbt";

type EmotionDraft = {
  label: string;
  intensityBefore: number;
  intensityAfter?: number;
};

const STEPS = [
  { id: "situation", label: "Situation" },
  { id: "thought", label: "Thought" },
  { id: "emotions", label: "Feelings" },
  { id: "evidence", label: "Evidence" },
  { id: "balanced", label: "Another view" },
  { id: "rerate", label: "Re-rate" },
] as const;

export function ThoughtRecordForm({
  sessionId = null,
}: {
  /** set when the record is being made from inside a session */
  sessionId?: string | null;
} = {}) {
  const [step, setStep] = useState(0);
  const [situation, setSituation] = useState("");
  const [automaticThought, setAutomaticThought] = useState("");
  const [emotions, setEmotions] = useState<EmotionDraft[]>([]);
  const [evidenceFor, setEvidenceFor] = useState<string[]>([]);
  const [evidenceAgainst, setEvidenceAgainst] = useState<string[]>([]);
  const [balancedThought, setBalancedThought] = useState("");
  const [distortions, setDistortions] = useState<CognitiveDistortion[]>([]);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  /**
   * Write it, and only then say it is stored.
   *
   * This used to be `setSaved(true)` with no write behind it, and the next
   * screen told the person their record was stored. On a refused write the
   * entered text stays on screen — it is not thrown away to make room for an
   * error.
   */
  async function save() {
    setProblem(null);
    setPending(true);
    const res = await saveThoughtRecord(
      {
        situation,
        automaticThought,
        emotions: emotions.map((e) => ({
          label: e.label,
          intensityBefore: e.intensityBefore,
          ...(e.intensityAfter === undefined
            ? {}
            : { intensityAfter: e.intensityAfter }),
        })),
        evidenceFor,
        evidenceAgainst,
        balancedThought,
        distortions,
      },
      sessionId,
    );
    setPending(false);
    if (res.saved) setSaved(true);
    else setProblem(res.reason ?? "the write did not complete");
  }

  const current = STEPS[step];

  function toggleDistortion(d: CognitiveDistortion) {
    setDistortions((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  }

  if (saved) {
    return (
      <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-6">
        <h2 className="mb-2 text-lg font-medium">Saved</h2>
        <p className="mb-4 max-w-prose text-sm text-neutral-400">
          Your thought record is stored. You can come back and re-rate the
          feelings later — leaving them unrated is fine, and the record will say
          so rather than assume nothing changed.
        </p>
        <button
          onClick={() => {
            setSaved(false);
            setStep(0);
            setSituation("");
            setAutomaticThought("");
            setEmotions([]);
            setEvidenceFor([]);
            setEvidenceAgainst([]);
            setBalancedThought("");
            setDistortions([]);
          }}
          className="rounded border border-neutral-700 px-3 py-1.5 text-sm hover:border-neutral-500"
        >
          Start another
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950">
      {/* Step rail. Progress through a form, deliberately NOT a score. */}
      <div className="flex flex-wrap items-center gap-1 border-b border-neutral-800 px-4 py-3">
        {STEPS.map((s, i) => (
          <span key={s.id} className="flex items-center gap-1">
            <span
              className={`rounded px-2 py-1 text-[11px] ${
                i === step
                  ? "bg-amber-700 font-medium text-amber-50"
                  : i < step
                    ? "bg-neutral-800 text-neutral-300"
                    : "text-neutral-400"
              }`}
            >
              {s.label}
            </span>
            {i < STEPS.length - 1 && <span className="text-neutral-700">·</span>}
          </span>
        ))}
        <span className="ml-auto text-[11px] text-neutral-400">
          Step {step + 1} of {STEPS.length}
        </span>
      </div>

      <div className="p-5">
        {current.id === "situation" && (
          <Step
            title="What was happening?"
            hint="Just the facts — where you were, who was there, what was said. Not what it meant yet."
          >
            <textarea
              aria-label="Situation"
              value={situation}
              onChange={(e) => setSituation(e.target.value)}
              rows={4}
              placeholder="Lying awake at 2am after checking work email…"
              className="w-full rounded border border-neutral-700 bg-neutral-900 p-3 text-sm outline-none focus:border-amber-600"
            />
          </Step>
        )}

        {current.id === "thought" && (
          <Step
            title="What went through your mind?"
            hint="The thought as it actually arrived, in your own words. It does not have to be reasonable."
          >
            <textarea
              aria-label="Automatic thought"
              value={automaticThought}
              onChange={(e) => setAutomaticThought(e.target.value)}
              rows={3}
              placeholder="I'm going to be useless tomorrow and everyone will notice"
              className="w-full rounded border border-neutral-700 bg-neutral-900 p-3 text-sm outline-none focus:border-amber-600"
            />
          </Step>
        )}

        {current.id === "emotions" && (
          <Step
            title="What did you feel, and how strongly?"
            hint="One word per feeling. Rate it as it was at the time, before thinking it through."
          >
            <EmotionEditor
              emotions={emotions}
              onChange={setEmotions}
              phase="before"
            />
          </Step>
        )}

        {current.id === "evidence" && (
          <Step
            title="What supports the thought, and what doesn't?"
            hint="Evidence, not opinions. Something another person could have observed."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <ListEditor
                label="Evidence for"
                items={evidenceFor}
                onChange={setEvidenceFor}
              />
              <ListEditor
                label="Evidence against"
                items={evidenceAgainst}
                onChange={setEvidenceAgainst}
              />
            </div>
          </Step>
        )}

        {current.id === "balanced" && (
          <Step
            title="Is there another way to see it?"
            hint="Not a positive spin — something that fits all the evidence, including the uncomfortable parts."
          >
            <textarea
              aria-label="Balanced thought"
              value={balancedThought}
              onChange={(e) => setBalancedThought(e.target.value)}
              rows={3}
              placeholder="I'll be tired, and I've worked tired before without anyone noticing…"
              className="mb-5 w-full rounded border border-neutral-700 bg-neutral-900 p-3 text-sm outline-none focus:border-amber-600"
            />

            <fieldset>
              <legend className="mb-1 text-[11px] uppercase tracking-widest text-neutral-400">
                Notice any of these patterns? (optional)
              </legend>
              {/*
                These name a THOUGHT, never a person. The labels are checked by
                a test that forbids diagnostic language, because "you are
                catastrophising" and "this thought looks like catastrophising"
                are different claims and only one is ours to make.
              */}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(Object.keys(DISTORTION_LABEL) as CognitiveDistortion[]).map(
                  (d) => {
                    const on = distortions.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        title={DISTORTION_LABEL[d].description}
                        onClick={() => toggleDistortion(d)}
                        className={`rounded border px-2 py-1 text-[11px] ${
                          on
                            ? "border-amber-600 bg-amber-950/50 text-amber-200"
                            : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                        }`}
                      >
                        {DISTORTION_LABEL[d].label}
                      </button>
                    );
                  },
                )}
              </div>
            </fieldset>
          </Step>
        )}

        {current.id === "rerate" && (
          <Step
            title="How strong is the feeling now?"
            hint="Leave any of them blank if you're not sure. Blank means blank — it will not be recorded as 'no change'."
          >
            {emotions.length === 0 ? (
              <p className="text-sm text-neutral-400">
                No feelings were recorded, so there is nothing to re-rate.
              </p>
            ) : (
              <EmotionEditor
                emotions={emotions}
                onChange={setEmotions}
                phase="after"
              />
            )}
          </Step>
        )}

        <div className="mt-6 flex items-center gap-3 border-t border-neutral-800 pt-4">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500 disabled:opacity-30"
          >
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
            >
              Next
            </button>
          ) : (
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save record"}
            </button>
          )}
          {problem && (
            <span role="alert" className="text-xs text-amber-300">
              Not saved — {problem}. What you wrote is still here.
            </span>
          )}
          {/* Every step is skippable. A half-finished record is still a record. */}
          <span className="ml-auto text-[11px] text-neutral-400">
            Nothing here is required
          </span>
        </div>
      </div>
    </div>
  );
}

function Step({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h2 className="text-[15px] font-medium">{title}</h2>
      <p className="mb-4 mt-1 max-w-prose text-[13px] text-neutral-400">{hint}</p>
      {children}
    </div>
  );
}

function EmotionEditor({
  emotions,
  onChange,
  phase,
}: {
  emotions: EmotionDraft[];
  onChange: (e: EmotionDraft[]) => void;
  phase: "before" | "after";
}) {
  const [draft, setDraft] = useState("");

  function add() {
    const label = draft.trim();
    if (!label) return;
    onChange([...emotions, { label, intensityBefore: 50 }]);
    setDraft("");
  }

  function setIntensity(i: number, value: number) {
    onChange(
      emotions.map((e, idx) =>
        idx === i
          ? phase === "before"
            ? { ...e, intensityBefore: value }
            : { ...e, intensityAfter: value }
          : e,
      ),
    );
  }

  return (
    <div className="space-y-3">
      {emotions.map((e, i) => {
        const value = phase === "before" ? e.intensityBefore : e.intensityAfter;
        return (
          <div key={i} className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-sm">{e.label}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={`${e.label} intensity ${phase}`}
              /*
               * A range input must sit somewhere, so an untouched "after"
               * slider parks at 50. The visible readout shows a dash, but
               * assistive tech reads the VALUE — so a screen-reader user was
               * told "50" for a rating the person never gave.
               *
               * aria-valuetext overrides what is announced without moving the
               * thumb. Found by a Playwright probe: the visible text was
               * honest and the accessibility tree was not.
               */
              aria-valuetext={value === undefined ? "not rated" : String(value)}
              data-rated={value === undefined ? "false" : "true"}
              value={value ?? 50}
              onChange={(ev) => setIntensity(i, Number(ev.target.value))}
              className="flex-1 accent-amber-600"
            />
            <span className="w-14 shrink-0 text-right text-sm tabular-nums text-neutral-300">
              {/*
                A slider must render somewhere, so an untouched "after" shows a
                dash rather than its position. Same null-vs-zero rule as the
                metric logger: the UI must not report a number the user never
                gave.
              */}
              {value === undefined ? "—" : value}
            </span>
            {phase === "after" && value !== undefined && (
              <button
                type="button"
                onClick={() =>
                  onChange(
                    emotions.map((x, idx) =>
                      idx === i ? { ...x, intensityAfter: undefined } : x,
                    ),
                  )
                }
                aria-label={`Clear ${e.label} re-rating`}
                className="text-[11px] text-neutral-400 hover:text-neutral-200"
              >
                clear
              </button>
            )}
          </div>
        );
      })}

      {phase === "before" && (
        <div className="flex gap-2">
          <input
            aria-label="Add a feeling"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            placeholder="anxious, ashamed, angry…"
            className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-amber-600"
          />
          <button
            type="button"
            onClick={add}
            className="rounded border border-neutral-700 px-3 text-sm hover:border-neutral-500"
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

function ListEditor({
  label,
  items,
  onChange,
}: {
  label: string;
  items: string[];
  onChange: (v: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  function add() {
    const t = draft.trim();
    if (!t) return;
    onChange([...items, t]);
    setDraft("");
  }

  return (
    <div>
      <div className="mb-1 text-[11px] uppercase tracking-widest text-neutral-400">
        {label}
      </div>
      <ul className="mb-2 space-y-1">
        {items.map((t, i) => (
          <li key={i} className="flex items-start gap-2 text-[13px]">
            <span className="text-neutral-600">·</span>
            <span className="flex-1">{t}</span>
            <button
              type="button"
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              aria-label={`Remove "${t}"`}
              className="text-[11px] text-neutral-400 hover:text-neutral-200"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          aria-label={`Add to ${label}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-[13px] outline-none focus:border-amber-600"
        />
        <button
          type="button"
          onClick={add}
          className="rounded border border-neutral-700 px-2 text-[13px] hover:border-neutral-500"
        >
          Add
        </button>
      </div>
    </div>
  );
}
