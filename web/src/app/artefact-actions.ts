"use server";

/**
 * Persisting an artefact — a thought record and, later, its siblings.
 * SERVER ONLY.
 *
 * This exists because the thought-record form had no way to save. It set a
 * flag and told the person "Your thought record is stored", which was not
 * true: the store had no artefact write at all. The form now only shows that
 * screen when this returns { saved: true }.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import type { ThoughtRecord } from "@/lib/cbt";

export interface SaveResult {
  saved: boolean;
  reason?: string;
  id?: string;
}

export async function saveThoughtRecord(
  record: Omit<ThoughtRecord, "id" | "createdAt" | "kind">,
  sessionId?: string | null,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const createdAt = new Date().toISOString();
    const { id } = await store.createArtefact({
      kind: "thought_record",
      sessionId: sessionId ?? null,
      createdAt,
      // The store stamps the row's id into the body, so the artefact and its
      // row cannot disagree about which record this is.
      body: { ...record, kind: "thought_record", createdAt },
    });
    revalidatePath("/artefacts");
    revalidatePath("/sessions");
    if (sessionId) revalidatePath(`/sessions/${sessionId}`);
    return { saved: true, id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
