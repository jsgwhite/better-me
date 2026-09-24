/**
 * /readings/new — Add content (design/goals — Readings, add screen).
 *
 * Just the fields the Opus design specified: Title, Source, Content or URL.
 * The write itself lives in reading-content-form.tsx's client island, via
 * the addReading server action.
 */
import Link from "next/link";
import { ReadingContentForm } from "@/components/reading-content-form";

export default function AddReadingPage() {
  return (
    <div className="mx-auto max-w-2xl p-8">
      <Link
        href="/readings"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Readings
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Add content</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Paste something you want to keep, or save a link to come back to.
      </p>
      <ReadingContentForm />
    </div>
  );
}
