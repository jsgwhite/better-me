"use server";

/**
 * Keeping an insight — "anything worth keeping an eye on". SERVER ONLY.
 *
 * Called from the shared InsightCapture island wherever it is mounted (the
 * meditation pause, the end of a session, a note on the person's own volition).
 * The island owns the text and the trim rule; this owns writing it. It sets
 * the date/time itself so a client cannot backdate a note, and returns a
 * result rather than throwing.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import type { InsightSource } from "@/lib/store/types";

export interface SaveResult {
  saved: boolean;
  reason?: string;
}

export async function saveInsight(
  text: string,
  source: InsightSource,
  sessionId?: string | null,
): Promise<SaveResult> {
  const trimmed = text.trim();
  if (!trimmed) return { saved: false, reason: "nothing to keep yet" };

  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.createInsight({
      text: trimmed,
      source,
      sessionId: sessionId ?? null,
      createdAt: new Date().toISOString(),
      observedOn: today(),
    });
    revalidatePath("/");
    revalidatePath("/artefacts");
    revalidatePath("/meditate");
    revalidatePath("/sessions/live");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
