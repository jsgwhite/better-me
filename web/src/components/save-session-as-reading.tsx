"use client";

/**
 * "Save as a reading" — on the session detail page only, never the wrap-up
 * screen. The wrap-up already asks for mood and gists right after talking;
 * "was this worth keeping" in that moment invites a reflex yes. Coming back
 * to the session's own page later is a real retrospective act.
 *
 * Copies the session's own stored summary — never the raw transcript, which
 * stays in session history where it belongs.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSessionAsReading } from "@/app/reading-actions";

export function SaveSessionAsReading({
  sessionId,
  defaultTitle,
  summary,
}: {
  sessionId: string;
  defaultTitle: string;
  summary: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await saveSessionAsReading({ sessionId, title, body: summary });
      if (!result.saved) {
        setError(result.reason ?? "could not save that");
        return;
      }
      setSavedId(result.id ?? null);
    });
  }

  if (savedId) {
    return (
      <p className="text-sm text-neutral-400">
        Kept as a reading —{" "}
        <button
          type="button"
          onClick={() => router.push(`/readings/${savedId}`)}
          className="underline text-amber-500 hover:text-amber-400"
        >
          view it
        </button>
        .
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {editingTitle ? (
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full max-w-sm rounded-md border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-sm text-neutral-100 focus:border-neutral-600 focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditingTitle(true)}
          className="text-left text-sm text-neutral-300 underline decoration-neutral-700 hover:decoration-neutral-400"
        >
          {title}
        </button>
      )}
      <div>
        <button
          type="button"
          disabled={pending}
          onClick={submit}
          className="rounded bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save as a reading"}
        </button>
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
