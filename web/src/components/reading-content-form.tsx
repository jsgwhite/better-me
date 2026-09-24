"use client";

/**
 * Add Content — the whole form the Opus design asked for: Title, a Paste
 * text / Link source choice, and the matching Content or URL field. That's
 * it — no other fields in this first slice.
 *
 * A URL is never fetched. Server-side extraction fails silently-partially on
 * paywalls, JS-rendered pages, and bot walls, and the failure mode — a
 * nav-bar-and-cookie-banner "article" presented as the real thing — is
 * exactly the class of fabrication this app's honesty rules exist to catch,
 * with no cheap way to detect it happened. So a Link submission stores the
 * URL only, and says so plainly.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addReading } from "@/app/reading-actions";

type Source = "pasted" | "url";

export function ReadingContentForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [source, setSource] = useState<Source>("pasted");
  const [content, setContent] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await addReading({
        title,
        origin: source,
        content: source === "url" ? url : content,
      });
      if (!result.saved) {
        setError(result.reason ?? "could not save that");
        return;
      }
      router.push(`/readings/${result.id}`);
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <label className="mb-1 block text-xs font-medium text-neutral-400">Title</label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What is it called?"
          className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none"
        />
      </div>

      <div>
        <span className="mb-1 block text-xs font-medium text-neutral-400">Source</span>
        <div className="flex gap-2">
          {(
            [
              { id: "pasted", label: "Paste text" },
              { id: "url", label: "Link" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSource(opt.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                source === opt.id
                  ? "bg-amber-700 text-amber-50"
                  : "border border-neutral-800 text-neutral-400 hover:border-neutral-600"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {source === "pasted" ? (
        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-400">Content</label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={12}
            placeholder="Paste the text here."
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none"
          />
        </div>
      ) : (
        <div>
          <label className="mb-1 block text-xs font-medium text-neutral-400">URL</label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none"
          />
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            Saved as a link. This app does not open pages — paste the text
            below instead if you want it kept in full, summarised, or asked
            about.
          </p>
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}

      <button
        type="button"
        onClick={submit}
        disabled={pending}
        className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
