/**
 * The typed artefact views.
 *
 * Lifted out of `app/sessions/[id]/page.tsx` unchanged so the artefact library
 * at `/analysis?view=list` and the session page render the identical card
 * (docs/UI-ARTEFACTS.md §5). Server components — read-only rendering of stored
 * data, so none of it needs to reach the browser as JavaScript.
 *
 * The honesty rules that live in here are load-bearing, not decoration:
 *  - `intensityDelta` returning null means "not re-rated yet", and that is
 *    rendered as those words, never as a change of zero
 *  - an unrated emotion shows only its "before" mark rather than implying a
 *    flat line
 *  - empty lists say "None recorded" rather than rendering as nothing
 */

import { artefactTitle, intensityDelta, DISTORTION_LABEL } from "@/lib/cbt";
import type { CbtArtefact } from "@/lib/cbt";

export function ArtefactCard({ artefact }: { artefact: CbtArtefact }) {
  return (
    <article className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-widest text-amber-500">
          {artefact.kind.replace(/_/g, " ")}
        </span>
      </div>
      <h3 className="mb-3 text-[15px] font-medium">{artefactTitle(artefact)}</h3>
      <ArtefactBody artefact={artefact} />
    </article>
  );
}

function ArtefactBody({ artefact }: { artefact: CbtArtefact }) {
  switch (artefact.kind) {
    case "thought_record": {
      const delta = intensityDelta(artefact);
      return (
        <div className="space-y-3 text-sm">
          <Field label="Situation">{artefact.situation}</Field>
          <Field label="Automatic thought">
            <span className="italic">“{artefact.automaticThought}”</span>
          </Field>

          <div>
            <FieldLabel>Emotions</FieldLabel>
            <ul className="mt-1 space-y-1">
              {artefact.emotions.map((e, i) => (
                <li key={i} className="flex items-center gap-3 text-[13px]">
                  <span className="w-24 text-neutral-300">{e.label}</span>
                  <IntensityBar
                    before={e.intensityBefore}
                    after={e.intensityAfter}
                  />
                  <span className="tabular-nums text-neutral-400">
                    {e.intensityBefore}
                    {e.intensityAfter !== undefined && ` → ${e.intensityAfter}`}
                  </span>
                </li>
              ))}
            </ul>
            {/*
              null and 0 are different facts. "Not re-rated yet" must never be
              rendered as "no change" — that would assert something about the
              person's experience that they never said.
            */}
            <p className="mt-2 text-[11px] text-neutral-400">
              {delta === null
                ? "Not re-rated yet"
                : `Average change ${delta > 0 ? "+" : ""}${delta.toFixed(1)} points`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Evidence for">
              <List items={artefact.evidenceFor} />
            </Field>
            <Field label="Evidence against">
              <List items={artefact.evidenceAgainst} />
            </Field>
          </div>

          <Field label="Balanced thought">{artefact.balancedThought}</Field>

          {artefact.distortions.length > 0 && (
            <div>
              <FieldLabel>Thinking patterns noticed</FieldLabel>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {artefact.distortions.map((d) => (
                  <span
                    key={d}
                    title={DISTORTION_LABEL[d]?.description}
                    className="rounded border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300"
                  >
                    {DISTORTION_LABEL[d]?.label ?? d}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    case "behavioural_experiment":
      return (
        <div className="space-y-3 text-sm">
          <Field label="Prediction">
            {artefact.prediction}{" "}
            <span className="text-neutral-400">
              (believed {artefact.predictionBelief}%)
            </span>
          </Field>
          <Field label="Experiment">{artefact.experiment}</Field>
          <Field label="What happened">
            {artefact.outcome ?? <Pending>Not run yet</Pending>}
          </Field>
          <Field label="What I learned">
            {artefact.whatILearned ?? <Pending>Nothing recorded yet</Pending>}
          </Field>
        </div>
      );

    case "activity_log":
      return (
        <div className="space-y-3 text-sm">
          <Field label="Activity">
            {artefact.activity}{" "}
            <span className="text-neutral-400">({artefact.dayPart})</span>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Mastery">
              <Scale value={artefact.mastery} max={10} />
            </Field>
            <Field label="Pleasure">
              <Scale value={artefact.pleasure} max={10} />
            </Field>
          </div>
        </div>
      );

    case "downward_arrow":
      return (
        <div className="space-y-3 text-sm">
          <Field label="Starting thought">{artefact.startingThought}</Field>
          <ol className="space-y-2 border-l border-neutral-800 pl-4">
            {artefact.steps.map((s, i) => (
              <li key={i}>
                <div className="text-[12px] text-neutral-400">{s.question}</div>
                <div className="text-[13px]">{s.answer}</div>
              </li>
            ))}
          </ol>
          <Field label="Underlying belief">
            {artefact.coreBeliefReached ?? <Pending>Not reached yet</Pending>}
          </Field>
        </div>
      );

    case "cost_benefit":
      return (
        <div className="space-y-3 text-sm">
          <Field label="About">{artefact.subject}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Costs of changing">
              <List items={artefact.costsOfChanging} />
            </Field>
            <Field label="Benefits of changing">
              <List items={artefact.benefitsOfChanging} />
            </Field>
            <Field label="Costs of staying">
              <List items={artefact.costsOfStaying} />
            </Field>
            <Field label="Benefits of staying">
              <List items={artefact.benefitsOfStaying} />
            </Field>
          </div>
        </div>
      );
  }
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] uppercase tracking-widest text-neutral-400">
      {children}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="mt-0.5 text-[13px] leading-relaxed text-neutral-200">
        {children}
      </div>
    </div>
  );
}

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <Pending>None recorded</Pending>;
  return (
    <ul className="space-y-0.5">
      {items.map((t, i) => (
        <li key={i} className="flex gap-1.5">
          <span className="text-neutral-400">·</span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function Pending({ children }: { children: React.ReactNode }) {
  return <span className="italic text-neutral-400">{children}</span>;
}

function Scale({ value, max }: { value: number; max: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="tabular-nums">
        {value}
        <span className="text-neutral-400">/{max}</span>
      </span>
      <span className="flex gap-0.5" aria-hidden>
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={`h-3 w-1 rounded-sm ${
              i < value ? "bg-amber-600" : "bg-neutral-800"
            }`}
          />
        ))}
      </span>
    </span>
  );
}

/**
 * Before/after intensity as a slopegraph fragment.
 *
 * Never colour alone: the numeric values sit beside it, and the bar carries an
 * aria-label. An unrated emotion shows only its "before" mark rather than
 * implying a flat line.
 */
function IntensityBar({
  before,
  after,
}: {
  before: number;
  after?: number;
}) {
  const label =
    after === undefined
      ? `intensity ${before} of 100, not re-rated`
      : `intensity ${before} of 100, later ${after} of 100`;
  return (
    <span
      role="img"
      aria-label={label}
      className="relative h-2 w-32 shrink-0 rounded bg-neutral-800"
    >
      <span
        className="absolute inset-y-0 left-0 rounded bg-neutral-600"
        style={{ width: `${before}%` }}
      />
      {after !== undefined && (
        <span
          className="absolute inset-y-0 left-0 rounded bg-amber-600"
          style={{ width: `${after}%` }}
        />
      )}
    </span>
  );
}
