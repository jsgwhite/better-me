/**
 * /meditate — a standalone guided-mindfulness timer.
 *
 * SERVER component. The only interactive part is the <MeditationPlayer> island;
 * everything else is static server-rendered markup. Creating this file
 * registers the route — the rail links to it via src/lib/nav.ts.
 *
 * Design: docs/UI-MEDITATION.md. It is also the voice-clarity bench — the same
 * script read through whichever `speechSynthesis` voice you pick.
 *
 * Nothing on this page is recorded, saved, or sent anywhere.
 */
import { MeditationPlayer } from "@/components/meditation-player";
import { StepBackLink } from "@/components/step-tabs";

export default async function MeditatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // `?fast=1` compresses the clock so the e2e gate can watch a whole sit run
  // in a second. It has no effect on the real page.
  const fast = (await searchParams).fast === "1";

  return (
    <div className="mx-auto max-w-2xl p-8">
      <StepBackLink href="/meditate/landing" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Meditation</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A short guided sit. Pick a length, a background sound, and a voice, then
        begin. The script and the sound are generated in the browser — no audio
        files, nothing recorded. This is also where different speech voices can
        be compared on the same words.
      </p>
      <MeditationPlayer fast={fast} />
    </div>
  );
}
