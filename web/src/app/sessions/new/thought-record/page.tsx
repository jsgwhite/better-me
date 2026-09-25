import Link from "next/link";
import { ThoughtRecordForm } from "@/components/thought-record-form";
import { NextSessionNote } from "@/components/next-session-note";

/**
 * /sessions/new/thought-record — capture a thought record.
 *
 * Server component shell; the form itself is the only client island.
 */
export default async function NewThoughtRecordPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const { sessionId } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link
        href="/sessions"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← All sessions
      </Link>

      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Thought record
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Six short steps. Skip anything you don&apos;t want to answer — a partial
        record is still worth keeping.
      </p>

      <NextSessionNote />
      <ThoughtRecordForm sessionId={sessionId ?? null} />
    </div>
  );
}
