import Link from "next/link";
import { notFound } from "next/navigation";
import { SESSION_PHASES, sessions, artefactsForSession } from "@/lib/cbt-fixtures";
import { artefactTitle, intensityDelta, DISTORTION_LABEL } from "@/lib/cbt";
import type { CbtArtefact } from "@/lib/cbt";
import {
  transcriptForSession,
  extractionForSession,
} from "@/lib/transcript-fixtures";
import { formatTimestamp } from "@/lib/transcription";

/**
 * /sessions/[id] — one CBT session.
 *
 * Server component. Everything here is read-only rendering of stored data, so
 * none of it needs to reach the browser as JavaScript.
 */
export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = sessions.find((s) => s.id === id);
  if (!session) notFound();

  const artefacts = artefactsForSession(session.id);
  const phaseIndex = SESSION_PHASES.findIndex((p) => p.id === session.phase);

  return (
    <div className="mx-auto max-w-4xl p-8">
      <Link
        href="/sessions"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← All sessions
      </Link>

      <div className="mb-1 flex items-baseline gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          Session {session.ordinal}
        </h1>
        <span className="text-sm text-neutral-400">{session.date.slice(0, 10)}</span>
        {session.status === "in_progress" && (
          <span className="rounded border border-amber-800 bg-amber-950/40 px-2 py-0.5 text-[11px] text-amber-300">
            in progress
          </span>
        )}
      </div>
      <p className="mb-7 text-sm text-neutral-400">Sleep anxiety · CBT</p>

      {/* Phase rail — the orchestrator drives this, not the model */}
      <section className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Session shape
        </h2>
        <ol className="flex flex-wrap gap-x-1 gap-y-2">
          {SESSION_PHASES.map((p, i) => {
            const done = i < phaseIndex;
            const now = i === phaseIndex;
            return (
              <li key={p.id} className="flex items-center gap-1">
                <span
                  title={p.purpose}
                  className={`rounded px-2 py-1 text-[11px] ${
                    now
                      ? "bg-amber-700 font-medium text-amber-50"
                      : done
                        ? "bg-neutral-800 text-neutral-300"
                        : "text-neutral-400"
                  }`}
                >
                  {p.label}
                </span>
                {i < SESSION_PHASES.length - 1 && (
                  <span className="text-neutral-700">·</span>
                )}
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[11px] text-neutral-400">
          Phases are advanced by the application, not by the model.
        </p>
      </section>

      {/* Mood — shown as two points, never as a claim about causation */}
      <section className="mb-8 grid grid-cols-2 gap-4">
        <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="text-[11px] uppercase tracking-widest text-neutral-400">
            Mood at start
          </div>
          <div className="mt-1 text-2xl tabular-nums">
            {session.moodBefore ?? "—"}
            <span className="ml-1 text-sm text-neutral-400">/ 10</span>
          </div>
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="text-[11px] uppercase tracking-widest text-neutral-400">
            Mood at end
          </div>
          <div className="mt-1 text-2xl tabular-nums">
            {session.moodAfter ?? "—"}
            <span className="ml-1 text-sm text-neutral-400">/ 10</span>
          </div>
        </div>
      </section>

      {session.agenda.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Agenda
          </h2>
          <ul className="space-y-1">
            {session.agenda.map((item, i) => (
              <li key={i} className="flex gap-2 text-sm">
                <span className="text-neutral-400">{i + 1}.</span>
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}

      {session.summary && (
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Summary
          </h2>
          <p className="max-w-prose text-sm leading-relaxed text-neutral-300">
            {session.summary}
          </p>
        </section>
      )}

      <TranscriptSection sessionId={session.id} />


      <section>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Artefacts from this session
        </h2>
        {artefacts.length === 0 ? (
          <p className="text-sm text-neutral-400">Nothing captured yet.</p>
        ) : (
          <ul className="space-y-3">
            {artefacts.map((a) => (
              <li key={a.id}>
                <ArtefactCard artefact={a} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Transcript + the topics extracted from it.
 *
 * `sleep-session-5` has a real whisper capture; its extraction was produced by
 * the parent model (opencode was down — see docs/SPIKE-TRANSCRIPT-ANALYSIS.md).
 * Other transcribed sessions carry a hand-authored sample extraction and say so.
 * The transcript is a <details> so the page isn't dominated by it.
 */
function TranscriptSection({ sessionId }: { sessionId: string }) {
  const transcript = transcriptForSession(sessionId);
  const extraction = extractionForSession(sessionId);
  if (!transcript && !extraction) return null;

  const isSample = !transcript;
  const fullText = transcript?.segments.map((s) => s.text.trim()).join(" ");

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Transcript &amp; topics
      </h2>

      {transcript ? (
        <details className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <summary className="cursor-pointer text-[13px] text-neutral-300 hover:text-neutral-100">
            Transcript · {formatTimestamp(transcript.segments.at(-1)?.to ?? 0)} ·
            on-device Whisper
          </summary>
          <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-neutral-300">
            {fullText}
          </p>
          <p className="mt-2 text-[11px] text-neutral-400">
            Recorded and transcribed on this device. The audio was discarded
            after transcription.
          </p>
        </details>
      ) : (
        <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-[13px] text-neutral-400">
          Transcript not captured in this scaffold. The topics below are a
          hand-authored sample, not a real analysis.
        </p>
      )}

      {extraction && (
        <div className="mt-3">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-[11px] uppercase tracking-widest text-neutral-400">
              Topics raised
            </h3>
            <span className="text-[10px] text-neutral-400">
              {isSample ? "sample" : "extracted by"} · {extraction.model}
            </span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {extraction.topics.map((t) => (
              <li
                key={t.label}
                title={`“${t.quote}” · first at ${formatTimestamp(t.firstMentionMs)} · ${t.mentions} mention${t.mentions === 1 ? "" : "s"}`}
                className="rounded border border-neutral-700 px-2 py-0.5 text-[12px] text-neutral-300"
              >
                {t.label}
                {t.mentions > 1 && (
                  <span className="ml-1 text-neutral-500 tabular-nums">
                    ×{t.mentions}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-neutral-400">
            <Link
              href="/sessions/analysis"
              className="text-amber-500 hover:text-amber-400"
            >
              See topics across all sessions →
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}

function ArtefactCard({ artefact }: { artefact: CbtArtefact }) {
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
