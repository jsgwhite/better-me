"use server";

/**
 * Recording a sit's usefulness read. SERVER ONLY.
 *
 * The meditation player saves nothing about a sit EXCEPT this, and only when
 * the person gives it — a skipped read writes no row (a missing sit is absence,
 * never 0/10). The value is a self-report position 1–10, never a score the app
 * assigns and never rendered as a percentage. Mirrors savePiem.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";

export interface SaveResult {
  saved: boolean;
  reason?: string;
}

export async function saveSit(useful: number): Promise<SaveResult> {
  if (!Number.isInteger(useful) || useful < 1 || useful > 10) {
    return { saved: false, reason: "a read is 1 to 10" };
  }
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.createSit({
      observedOn: today(),
      useful,
      createdAt: new Date().toISOString(),
    });
    revalidatePath("/meditate/landing");
    revalidatePath("/meditate/analysis");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
