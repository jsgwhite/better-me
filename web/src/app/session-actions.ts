"use server";

/**
 * Persisting a live session. SERVER ONLY.
 *
 * The row is created when the session OPENS, not when it closes. That ordering
 * is the whole point: anything captured during the session — a note, an issue
 * raised, a habit started — needs a session id to link to, and at close time it
 * is already too late. Closing then patches the same row rather than writing a
 * new one.
 *
 * Both calls return a result instead of throwing: the caller is a UI action and
 * a refused write has to be something the loop can show plainly.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";

export interface SaveResult {
  saved: boolean;
  reason?: string;
  id?: string;
}

function refresh(): void {
  revalidatePath("/sessions");
  revalidatePath("/sessions/landing");
  revalidatePath("/artefacts");
}

/**
 * Open a session and return its id. Status is `in_progress` — a true statement
 * while it is happening, and the state the list already knows how to render if
 * a session is abandoned.
 */
export async function startLiveSession(): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const s = await store.createSession({
      date: today(),
      summary: "",
      status: "in_progress",
      transcriptStatus: "none",
      startedAt: new Date().toISOString(),
    });
    refresh();
    return { saved: true, id: s.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/**
 * Close off a session that was left open.
 *
 * Marked `abandoned`, not `complete` — it was left, and saying otherwise would
 * dress up what happened. The end time is stamped now, which is the honest
 * reading: this is when it was closed, not when the talking stopped.
 */
export async function endOpenSession(id: string): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.updateSession(id, {
      status: "abandoned",
      endedAt: new Date().toISOString(),
    });
    refresh();
    return { saved: true, id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Discard an empty session — one opened and left with nothing in it. */
export async function discardSession(id: string): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.deleteSession(id);
    refresh();
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Wrap the open session up in place: its summary, its end time, its status. */
export async function finishLiveSession(
  id: string,
  summary: string,
): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.updateSession(id, {
      summary: summary.trim() || "Live session",
      status: "complete",
      endedAt: new Date().toISOString(),
    });
    refresh();
    return { saved: true, id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
