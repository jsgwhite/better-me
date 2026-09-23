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

export interface RaiseResult extends SaveResult {
  /** the created goal's id, for an "add a measure" link */
  id?: string;
}

/**
 * Raise an issue from a capture point — an issue IS a goal (a statement to
 * resolve or reduce, not yet measured). Creates the goal, then leaves a linked
 * `insights` breadcrumb (source records where it was raised, goalId points at
 * it) so a meditation/session can show what was attached. Attaching a habit is
 * a deliberate later act on the goal, not forced here.
 */
export async function raiseIssue(
  statement: string,
  source: InsightSource,
  sessionId?: string | null,
): Promise<RaiseResult> {
  const s = statement.trim();
  if (!s) return { saved: false, reason: "an issue needs a statement" };

  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const goal = await store.createGoal({ statement: s, metricId: null });
    await store.createInsight({
      text: s,
      source,
      // Where it was raised. Null when the session could not be opened — the
      // issue is still kept, just unattached; never dropped for want of a link.
      sessionId: sessionId ?? null,
      goalId: goal.id,
      metricId: null,
      createdAt: new Date().toISOString(),
      observedOn: today(),
    });
    revalidatePath("/");
    revalidatePath("/goals");
    revalidatePath("/meditate/analysis");
    revalidatePath("/sessions");
    if (sessionId) revalidatePath(`/sessions/${sessionId}`);
    return { saved: true, id: goal.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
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

/**
 * Something to bring up next time you talk — written down outside any
 * session (the thought record, or anywhere else this gets wired in later),
 * kept until the live-session opening screen shows it once and marks it
 * consumed. Independent of the structured thought record: this is the
 * lightweight alternative the thought record's own page now offers
 * alongside it, not a replacement for it.
 */
export async function saveNoteForNextSession(text: string): Promise<SaveResult> {
  const trimmed = text.trim();
  if (!trimmed) return { saved: false, reason: "nothing to keep yet" };

  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.createInsight({
      text: trimmed,
      source: "self",
      createdAt: new Date().toISOString(),
      observedOn: today(),
      raiseNextSession: true,
      consumedAt: null,
    });
    revalidatePath("/sessions/new/thought-record");
    revalidatePath("/sessions/live");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Mark a "raise next session" note as shown — called once the session it
 *  was raised for actually starts, not merely when it renders on screen, so
 *  navigating away from the opening screen without starting doesn't burn it. */
export async function consumeNextSessionNote(id: string): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.consumeInsight(id, new Date().toISOString());
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
