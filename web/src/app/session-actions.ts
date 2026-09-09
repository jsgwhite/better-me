"use server";

/**
 * Persisting a finished live session. SERVER ONLY.
 *
 * The live loop is otherwise ephemeral; when a session wraps and closes, this
 * writes a row so it shows up in the sessions list. The store assigns the
 * ordinal and id; we pass the day and a short summary (the person's own words).
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";

export interface SaveResult {
  saved: boolean;
  reason?: string;
  id?: string;
}

export async function saveLiveSession(summary: string): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const s = await store.createSession({
      date: today(),
      summary: summary.trim() || "Live session",
      status: "complete",
      transcriptStatus: "none",
    });
    revalidatePath("/sessions");
    revalidatePath("/artefacts");
    return { saved: true, id: s.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
