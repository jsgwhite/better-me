import Link from "next/link";
import { notFound } from "next/navigation";
import { SESSION_PHASES } from "@/lib/cbt-fixtures";
import { ArtefactCard } from "@/components/artefact-card";
import {
  transcriptForSession,
  extractionForSession,
} from "@/lib/transcript-fixtures";
import { formatTimestamp } from "@/lib/transcription";
import { getStore } from "@/lib/store";
import { RaisedDuringSession } from "@/components/raised-during-session";
import { UnfinishedSession } from "@/components/unfinished-session";
import { SaveSessionAsReading } from "@/components/save-session-as-reading";
import { SessionSummaryCard } from "@/components/session-summary-card";
import { storedSessionSummary } from "@/lib/session-summary";

/**
 * /sessions/[id] — one session, read from the store.
 *
 * There used to be two pages in this one function: a fixture-first render, and
 * a four-line fallback for anything the fixtures did not know about (i.e. every
 * session the person actually had). The SQLite seed already writes the fixture
 * sessions, artefacts and transcripts into the database, so the store is the
 * single source and the fixture branch was redundant — and it meant a real
 * session got a visibly poorer page than a demo one.
 *
 * One shell now. Sections that honestly do not apply to a session are ABSENT
 * rather than stubbed: a live session has no CBT phase rubric and never asked
 * for a mood, so it shows neither — not an empty rail or a "—/10" card.
 *
 * force-dynamic: it reads mutable data.
 */
export const dynamic = "force-dynamic";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snap = await getStore().read();
  // Is there a conversation saved for this one? Only an unfinished session can
  // have a draft, and only then is "pick it up" an honest thing to offer.
  const draft = await getStore().readSessionDraft(id);
  // The summary a model wrote at wrap-up, when one was kept (#65). Checked on
  // the way out: anything that is not a model's reading shows as nothing.
  const kept = await getStore().readSessionSummary(id);
  const modelSummary = kept ? storedSessionSummary(kept.summary) : null;
  // Everything captured while this session was open. The link exists because
  // the session row is created when the session OPENS, not when it closes.
  const raised = (snap.insights ?? []).filter((i) => i.sessionId === id);
  const session = snap.sessions.find((s) => s.id === id);
  if (!session) notFound();

  const artefacts = snap.artefacts.filter((a) =>
    session.artefactIds.includes(a.id),
  );
  // Only a seeded CBT session has a phase from the rubric; a live one is just
  // "open"/"closed", which the rail would misrepresent as a stage of treatment.
  const phaseIndex = SESSION_PHASES.findIndex((p) => p.id === session.phase);
  const hasPhaseRail = phaseIndex >= 0;
  const hasMood = session.moodBefore != null || session.moodAfter != null;
  const agenda = session.agenda ?? [];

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
      {/* "Sleep anxiety · CBT" describes the seeded intervention. Saying it of
          a live session would label it as something it never was. */}
      <p className="mb-7 text-sm text-neutral-400">
        {hasPhaseRail ? (
          "Sleep anxiety · CBT"
        ) : (
          <>
            A live session.{" "}
            {session.startedAt && session.endedAt
              ? `${clockTime(session.startedAt)} – ${clockTime(session.endedAt)}.`
              : "No start or end time was recorded."}
          </>
        )}
      </p>

      {/* Phase rail — the orchestrator drives this, not the model */}
      {hasPhaseRail && (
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
      )}

      {/* Mood — shown as two points, never as a claim about causation. Absent
          entirely when the session never asked, rather than two "—/10" cards
          implying a question that was skipped. */}
      {hasMood && (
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
      )}

      {agenda.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Agenda
          </h2>
          <ul className="space-y-1">
            {agenda.map((item, i) => (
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
          {/* A live session stores the person's own words here (the wrap-up
              passes their turns), not a written summary, so say that. Seeded
              CBT sessions carry a real summary. */}
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            {hasPhaseRail ? "Summary" : "What you said"}
          </h2>
          <p className="mb-3 max-w-prose text-sm leading-relaxed text-neutral-300">
            {session.summary}
          </p>
          {/* "Live session" is the placeholder finishLiveSession writes when
              no real summary was ever recorded — not worth keeping as a
              reading, so the option is absent rather than offered and
              rejected. */}
          {session.status === "complete" && session.summary.trim() !== "Live session" && (
            <SaveSessionAsReading
              sessionId={session.id}
              defaultTitle={`Session ${session.ordinal} · ${session.date.slice(0, 10)}`}
              summary={session.summary}
            />
          )}
        </section>
      )}

      {/* Only present when a model actually wrote one and it was kept. The
          person's own words above stay separate: this is a reading of them. */}
      {modelSummary && (
        <section className="mb-8" aria-labelledby="model-reading">
          <h2
            id="model-reading"
            className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-neutral-400"
          >
            The model&rsquo;s reading
          </h2>
          <p className="mb-3 max-w-prose text-xs text-neutral-400">
            Written by {modelSummary.model} when the session wrapped up. It
            describes what you said; it is not your words and not an assessment.
          </p>
          <SessionSummaryCard summary={modelSummary} kept />
        </section>
      )}

      {session.status === "in_progress" && (
        <UnfinishedSession
          id={session.id}
          isEmpty={
            raised.length === 0 &&
            artefacts.length === 0 &&
            !session.summary.trim() &&
            // A saved conversation is not nothing. Without this, a session
            // with real turns in it would still offer "Remove it" as though
            // discarding lost nothing.
            !draft
          }
          hasDraft={Boolean(draft)}
        />
      )}

      <RaisedDuringSession raised={raised} />

      <p className="mb-8 text-sm">
        <Link
          href={`/sessions/${session.id}/analysis`}
          className="text-amber-500 underline hover:text-amber-400"
        >
          Read this session back →
        </Link>
      </p>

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

/** A stored timestamp as a clock time. Only ever called on a real one. */
function clockTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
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
              className="underline text-amber-500 hover:text-amber-400"
            >
              See topics across all sessions →
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}
