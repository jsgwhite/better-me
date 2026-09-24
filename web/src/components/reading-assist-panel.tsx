"use client";

/**
 * The LLM assist on a reading's detail page — summarise, or ask a question.
 * Calls /api/reading-assist directly (no server action; this is a stateless
 * model call, not a data write the rest of the page needs to react to,
 * except the summary which the route persists itself).
 *
 * Honest about rejection: reading-assist.ts's gates and the route's own
 * failure reasons are shown as-is, never smoothed over into a generic error.
 */

import { useState, useTransition } from "react";

const REASON_LABEL: Record<string, string> = {
  no_body: "There's no text saved here to work from.",
  too_short: "There's not enough text here to summarise or answer from.",
  no_question: "Type a question first.",
  no_key: "No model is configured for this app yet.",
  unrelated: "The model's answer didn't hold together — try again.",
  clinical: "The model's answer used language this app won't show — try again.",
  not_found: "This reading could not be found.",
};

function reasonText(reason: string): string {
  return REASON_LABEL[reason] ?? "That didn't work — try again.";
}

export function ReadingAssistPanel({
  readingId,
  initialSummary,
}: {
  readingId: string;
  initialSummary: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [summary, setSummary] = useState(initialSummary);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call(mode: "summarise" | "ask") {
    setError(null);
    const res = await fetch("/api/reading-assist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ readingId, mode, question: mode === "ask" ? question : undefined }),
    });
    const data = (await res.json()) as { text?: string; rejected?: boolean; reason?: string };
    if (data.rejected || !data.text) {
      setError(reasonText(data.reason ?? "unknown"));
      return;
    }
    if (mode === "summarise") setSummary(data.text);
    else setAnswer(data.text);
  }

  return (
    <div className="mt-6 space-y-4 rounded-lg border border-neutral-800 bg-neutral-950 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-neutral-400">
          Ask the model
        </h2>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(() => call("summarise"))}
          className="rounded bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
        >
          {pending ? "Working…" : summary ? "Re-summarise" : "Summarise"}
        </button>
      </div>

      {summary && (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-200">{summary}</p>
      )}

      <div className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question about it…"
          className="flex-1 rounded-md border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none"
        />
        <button
          type="button"
          disabled={pending || !question.trim()}
          onClick={() => startTransition(() => call("ask"))}
          className="rounded bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
        >
          Ask
        </button>
      </div>

      {answer && <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-200">{answer}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
