"use client";

/**
 * The three setup controls on the opening screen (docs/UI-SESSION-FLOW.md §2):
 * type, an optional goal, and a guessed length. Every field has a default, so
 * the person can ignore all of it and just start.
 *
 * Controlled: `setup` in, `onChange(patch)` out. No local state.
 */

import {
  LEAN_CHOICES,
  SESSION_TYPES,
  TIME_PRESETS,
  sessionType,
  type Setup,
  type SessionTarget,
} from "@/lib/session-setup";

function targetEq(a: SessionTarget, b: SessionTarget): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const chip = (on: boolean) =>
  `rounded border px-3 py-1.5 text-sm ${
    on
      ? "border-amber-600 bg-amber-950/40 text-amber-200"
      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
  }`;

export function SessionSetup({
  setup,
  onChange,
}: {
  setup: Setup;
  onChange: (patch: Partial<Setup>) => void;
}) {
  const activeType = sessionType(setup.type);

  return (
    <div className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
          Today is for
        </legend>
        <div role="radiogroup" aria-label="Today is for" className="flex flex-wrap gap-2">
          {SESSION_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={setup.type === t.id}
              onClick={() => onChange({ type: t.id })}
              className={chip(setup.type === t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-neutral-400">{activeType.blurb}</p>
      </fieldset>

      {/*
        ELIZA echoes grammar back and never consults the lean, so offering the
        control for "just listening" would be offering a choice that does
        nothing. Say that instead of showing a dead control.
      */}
      {activeType.responder === "eliza" ? (
        <p className="text-xs text-neutral-400">
          “{activeType.label}” echoes your words back; it does not work through
          a cognitive or behavioural approach, so there is nothing to choose here.
        </p>
      ) : (
      <>
      {/*
        Which approach to try first. "No preference" is the default and the
        first option: real CBT blends the two, and a session locked to one lens
        is a teaching exercise rather than therapy.

        The blurb below says what a lean does and does not do, so the control
        cannot be read as picking a treatment.
      */}
      <fieldset className="space-y-2">
        <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
          Approach to try first{" "}
          <span className="lowercase tracking-normal text-neutral-400">
            optional
          </span>
        </legend>
        <div
          role="radiogroup"
          aria-label="Approach to try first"
          className="flex flex-wrap gap-2"
        >
          {LEAN_CHOICES.map((c) => (
            <button
              key={c.label}
              type="button"
              role="radio"
              aria-checked={setup.lean === c.value}
              onClick={() => onChange({ lean: c.value })}
              className={chip(setup.lean === c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-neutral-400">
          {setup.lean
            ? "Reflections of this kind come first when more than one fits. The others are still used — this nudges the order, it does not rule anything out."
            : "Reflections are picked by what you say, with no approach preferred. Most sessions move between the two."}
        </p>
      </fieldset>
      </>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="session-goal"
          className="text-[11px] uppercase tracking-widest text-neutral-400"
        >
          What would make this worth your time?{" "}
          <span className="lowercase tracking-normal text-neutral-400">optional</span>
        </label>
        <input
          id="session-goal"
          type="text"
          maxLength={140}
          value={setup.goal ?? ""}
          onChange={(e) => onChange({ goal: e.target.value })}
          placeholder="in your words — left as written, never scored"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[11px] uppercase tracking-widest text-neutral-400">
          How long, roughly?{" "}
          <span className="lowercase tracking-normal text-neutral-400">your guess</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {TIME_PRESETS.map((m) => {
            const t: SessionTarget = { kind: "time", minutes: m };
            return (
              <button
                key={m}
                type="button"
                aria-pressed={targetEq(setup.target, t)}
                onClick={() => onChange({ target: t })}
                className={chip(targetEq(setup.target, t))}
              >
                {m} min
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={setup.target.kind === "none"}
            onClick={() => onChange({ target: { kind: "none" } })}
            className={chip(setup.target.kind === "none")}
          >
            No target
          </button>
        </div>
        <button
          type="button"
          onClick={() =>
            onChange({
              target:
                setup.target.kind === "turns"
                  ? { kind: "time", minutes: 10 }
                  : { kind: "turns", count: 6 },
            })
          }
          className="text-xs text-amber-500 hover:text-amber-400"
        >
          {setup.target.kind === "turns"
            ? "↳ back to minutes"
            : "↳ count turns instead"}
        </button>
        {setup.target.kind === "turns" && (
          <div className="flex flex-wrap gap-2 pt-1">
            {[3, 6, 10].map((c) => {
              const t: SessionTarget = { kind: "turns", count: c };
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={targetEq(setup.target, t)}
                  onClick={() => onChange({ target: t })}
                  className={chip(targetEq(setup.target, t))}
                >
                  {c} turns
                </button>
              );
            })}
          </div>
        )}
      </fieldset>
    </div>
  );
}
