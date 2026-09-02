import { VoiceJournal } from "@/components/voice-journal";

/**
 * /sessions/voice — the voice-journal spike.
 *
 * A static sibling of `/sessions/new` and `/sessions/[id]`. The page itself is
 * a server component and ships nothing; `<VoiceJournal>` is the one client
 * island. See docs/SPIKE-VOICE.md for why this exists ahead of PLAN.md's
 * "voice is deferred".
 */
export default function VoiceJournalPage() {
  return (
    <div className="mx-auto max-w-3xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Voice journal
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A spike: speak a reflection, transcribe it on this device with Whisper,
        then save, extend, and correct the text. Optionally hear a scripted
        reflection read back. Nothing is stored beyond this browser tab.
      </p>
      <VoiceJournal />
    </div>
  );
}
