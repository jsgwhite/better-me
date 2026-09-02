import { ENGINES, type TranscriptionEngineId } from "./transcription";

export interface EngineCost {
  engineId: TranscriptionEngineId;
  usdPerAudioMinute: number;
  realtimeFactor: string;
  costNote: string;
}

const PER_ENGINE: Record<
  TranscriptionEngineId,
  Omit<EngineCost, "engineId">
> = {
  "local-whisper": {
    usdPerAudioMinute: 0,
    realtimeFactor: "~8-15x on M-series",
    costNote:
      "No per-minute charge — it runs on this device's own compute. The price " +
      "is a one-time ~800MB model download, plus battery and setup.",
  },
  "browser-webspeech": {
    usdPerAudioMinute: 0,
    realtimeFactor: "~1x (streams while you speak)",
    costNote:
      "Free in dollars, but on Chrome/Edge audio is streamed to vendor " +
      "servers, so the price is paid in privacy instead.",
  },
  "cloud-optin": {
    usdPerAudioMinute: 0.005,
    realtimeFactor: "~5x",
    costNote:
      "Typical 2026 hosted-Whisper rate (about $0.004-0.006 per audio " +
      "minute), billed by the vendor while the audio is off this device.",
  },
  none: {
    usdPerAudioMinute: 0,
    realtimeFactor: "n/a",
    costNote:
      "No transcript is produced, so there is no per-minute transcription " +
      "charge.",
  },
};

export const ENGINE_COSTS: Record<TranscriptionEngineId, EngineCost> = (
  Object.keys(ENGINES) as TranscriptionEngineId[]
).reduce<Record<TranscriptionEngineId, EngineCost>>((costs, id) => {
  costs[id] = { engineId: id, ...PER_ENGINE[id] };
  return costs;
}, {} as Record<TranscriptionEngineId, EngineCost>);

export function estimateSessionCost(
  engineId: TranscriptionEngineId,
  audioMinutes: number,
): { usd: number; free: boolean } {
  const minutes = Math.max(0, audioMinutes);
  const perMinute = ENGINE_COSTS[engineId].usdPerAudioMinute;
  return { usd: perMinute * minutes, free: perMinute === 0 };
}

export function estimateMonthlyCost(
  engineId: TranscriptionEngineId,
  minutesPerSession: number,
  sessionsPerWeek: number,
): number {
  const weeksPerMonth = 4.345;
  const minutesPerMonth =
    Math.max(0, minutesPerSession) *
    Math.max(0, sessionsPerWeek) *
    weeksPerMonth;
  return ENGINE_COSTS[engineId].usdPerAudioMinute * minutesPerMonth;
}

export function formatUsd(n: number): string {
  if (n === 0) return "free";
  return `$${n.toFixed(2)}`;
}
