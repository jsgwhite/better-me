/**
 * /readings/[id] — one reading, in full.
 *
 * Server shell. Body or excerpt, whichever this reading actually has — never
 * both standing in for each other. The LLM assist (summarise / ask) is a
 * later slice; this one is read-only.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const ORIGIN_LABEL: Record<string, string> = {
  research: "From this app's own research",
  session: "Saved from a session",
  pasted: "Pasted in",
  url: "A link",
};

export default async function ReadingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { readings } = await getStore().read();
  const reading = readings.find((r) => r.id === id);
  if (!reading) notFound();

  return (
    <div className="mx-auto max-w-2xl p-8">
      <Link
        href="/readings"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← Readings
      </Link>

      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{reading.title}</h1>
      <p className="mb-7 text-xs text-neutral-400">
        {ORIGIN_LABEL[reading.origin] ?? reading.origin}
        {reading.sourceRef && reading.origin !== "session" ? ` · ${reading.sourceRef}` : ""}
      </p>

      {reading.note && (
        <p className="mb-6 border-l-2 border-neutral-800 pl-3 text-sm text-neutral-300">
          {reading.note}
        </p>
      )}

      {reading.body ? (
        <div className="whitespace-pre-wrap rounded-lg border border-neutral-800 bg-neutral-950 p-5 text-[14px] leading-relaxed text-neutral-200">
          {reading.body}
        </div>
      ) : reading.excerpt ? (
        <div className="whitespace-pre-wrap rounded-lg border border-neutral-800 bg-neutral-950 p-5 text-[14px] leading-relaxed text-neutral-200">
          {reading.excerpt}
        </div>
      ) : reading.origin === "url" ? (
        <p className="rounded-lg border border-neutral-800 bg-neutral-950 p-5 text-sm text-neutral-400">
          Saved as a link. This app does not open pages —{" "}
          <a
            href={reading.sourceRef ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-amber-500 hover:text-amber-400"
          >
            {reading.sourceRef}
          </a>
          . Paste the text in later if you want it kept here in full.
        </p>
      ) : (
        <p className="text-sm text-neutral-400">Nothing kept for this reading yet.</p>
      )}
    </div>
  );
}
