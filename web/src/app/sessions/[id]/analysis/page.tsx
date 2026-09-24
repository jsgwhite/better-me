/**
 * /sessions/[id]/analysis — one session, read back.
 *
 * Distinct from /sessions/analysis, which reads ACROSS sessions. Everything
 * here is derived from what that session actually produced: what was said, what
 * was raised, what was made, the topics — plus one clearly-marked slot for a
 * model's reading, which nothing writes yet and which says so.
 *
 * Every section states where its content came from, and an empty one says it in
 * a sentence rather than showing a zero.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { ArtefactCard } from "@/components/artefact-card";
import { RaisedDuringSession } from "@/components/raised-during-session";
import { ModalitySlot } from "@/components/modality-slot";
import { ApproachesUsed } from "@/components/approaches-used";
import { ThreadList } from "@/components/thread-list";
import { TopicTimeline } from "@/components/topic-timeline";
import { sessionThreads } from "@/lib/session-threads";
import { today } from "@/lib/today";
import {
  transcriptForSession,
  extractionForSession,
} from "@/lib/transcript-fixtures";
import { formatTimestamp } from "@/lib/transcription";

export const dynamic = "force-dynamic";

/** A stored timestamp as a clock time. Only ever called on a real one. */
function clockTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export default async function SessionAnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snap = await getStore().read();
  const session = snap.sessions.find((s) => s.id === id);
  if (!session) notFound();

  const raised = (snap.insights ?? []).filter((i) => i.sessionId === id);
  const artefacts = snap.artefacts.filter((a) =>
    session.artefactIds.includes(a.id),
  );
  const analyses =
    (snap.sessionAnalyses ?? []).find((a) => a.sessionId === id)?.modalities ??
    [];

  // What came of what this session raised: the chain as recorded, nothing inferred.
  const { threads } = sessionThreads(
    {
      insights: snap.insights ?? [],
      goals: snap.goals,
      tasks: snap.tasks,
      metrics: snap.metrics,
      entries: snap.entries,
      sessions: snap.sessions,
      goalMetrics: snap.goalMetrics ?? [],
    },
    { today: today(), sessionId: id },
  );

  // A real, stored transcript (an on-device whisper capture) first; the
  // fixture only ever matches the one seeded demo session's fixture id,
  // which cannot collide with a real session's id.
  const transcript = snap.transcripts.find((t) => t.sessionId === id) ?? transcriptForSession(id);
  const extraction = extractionForSession(id);

  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href={`/sessions/${id}`}
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Session {session.ordinal}
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Session {session.ordinal} — what it left behind
      </h1>
      <p className="mb-2 max-w-prose text-sm text-neutral-400">
        {/* Was an unconditional claim: true when nothing on the page was
            model-written, false the moment a reading exists — reordering
            the analysis to the top of the page (right below this line)
            made that gap impossible to miss rather than a technicality. */}
        {analyses.length === 0
          ? "Everything below is what this session actually produced. Nothing here is interpreted or scored."
          : "Everything from “What you said” down is what this session actually produced, uninterpreted. Only the reading above it is a model's own words."}
      </p>
      {/* One line of series context, and only one. This screen's denominator is
          ONE session; anything more would be a comparison drawn from n = 1. */}
      <p className="mb-8 text-sm text-neutral-400">
        Session {session.ordinal} of {snap.sessions.length}.{" "}
        <Link
          href="/sessions/analysis"
          className="text-amber-500 underline hover:text-amber-400"
        >
          What recurs across the series →
        </Link>
      </p>

      {/* 1. the session itself */}
      <section className="mb-8" aria-labelledby="about-h">
        <h2
          id="about-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          This session
        </h2>
        <dl className="space-y-1 text-sm">
          <Row label="Day" value={session.date.slice(0, 10)} />
          {/* the times are shown only when both are real; never a placeholder */}
          {session.startedAt && session.endedAt && (
            <Row
              label="Time"
              value={`${clockTime(session.startedAt)} – ${clockTime(session.endedAt)}`}
            />
          )}
          <Row label="Status" value={session.status.replace("_", " ")} />
        </dl>
      </section>

      {/* 2. the model's reading, if any — moved up here from the bottom of
          the page: it's the reason most people open this page a second
          time, and it was previously buried below the raw transcript, the
          artefacts, and the topic list. */}
      <ModalitySlot sessionId={id} analyses={analyses} />

      {/* 3. what was said */}
      <section className="mb-8" aria-labelledby="said-h">
        <h2
          id="said-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          What you said
        </h2>
        {session.summary ? (
          <p className="max-w-prose whitespace-pre-wrap text-[15px] leading-relaxed text-neutral-200">
            {session.summary}
          </p>
        ) : (
          <p className="text-sm text-neutral-400">
            No transcript was kept for this session.
          </p>
        )}
        {transcript && (
          <details className="mt-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
            <summary className="cursor-pointer text-[13px] text-neutral-300 hover:text-neutral-100">
              Full transcript ·{" "}
              {formatTimestamp(transcript.segments.at(-1)?.to ?? 0)} · on-device
            </summary>
            <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-neutral-300">
              {transcript.segments.map((s) => s.text.trim()).join(" ")}
            </p>
          </details>
        )}
      </section>

      {/* 4. what was raised */}
      <RaisedDuringSession raised={raised} />

      {/* 4b. what came of what was raised */}
      <section className="mb-8" aria-labelledby="came-h">
        <h2
          id="came-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          What came of it
        </h2>
        {threads.length === 0 ? (
          <p className="text-sm text-neutral-400">
            {raised.length === 0
              ? "Nothing was captured during this session."
              : "Notes were kept, but nothing from this session became a goal."}
          </p>
        ) : (
          <ThreadList threads={threads} />
        )}
      </section>

      {/* 5. what was made */}
      <section className="mb-8" aria-labelledby="made-h">
        <h2
          id="made-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          Made in this session
        </h2>
        {artefacts.length === 0 ? (
          <p className="text-sm text-neutral-400">No artefacts were made.</p>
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

      {/* 5b. which approaches this session actually practised */}
      <ApproachesUsed artefacts={artefacts} scope="this session" />

      {/* 6. topics, with their provenance stated */}
      <section className="mb-8" aria-labelledby="topics-h">
        <h2
          id="topics-h"
          className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
        >
          Topics raised
        </h2>
        {extraction ? (
          <>
            <ul className="flex flex-wrap gap-1.5">
              {extraction.topics.map((t) => (
                <li
                  key={t.label}
                  className="rounded border border-neutral-700 px-2 py-0.5 text-[12px] text-neutral-300"
                >
                  {t.label}
                </li>
              ))}
            </ul>
            {/* where each first came up — a placement of facts, not a reading */}
            {transcript && (
              <div className="mt-3">
                <TopicTimeline
                  topics={extraction.topics}
                  durationMs={transcript.segments.at(-1)?.to ?? 0}
                />
              </div>
            )}
            <p className="mt-2 text-[11px] text-neutral-400">
              {/* The extraction names its own provenance — this reads THAT,
                  not whether a transcript happens to exist alongside it,
                  which coincided for exactly one fixture session and would
                  otherwise mislabel any other pairing. */}
              {extraction.model.startsWith("sample")
                ? "A hand-authored sample, not a real analysis ·"
                : "Extracted by"}{" "}
              {extraction.model}
            </p>
          </>
        ) : (
          <p className="text-sm text-neutral-400">
            No topics have been extracted from this session.
          </p>
        )}
      </section>

    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4">
      <dt className="w-24 shrink-0 text-neutral-400">{label}</dt>
      <dd className="text-neutral-200">{value}</dd>
    </div>
  );
}
