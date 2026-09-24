"use server";

/**
 * Add-content actions for the reading library. SERVER ONLY.
 *
 * A URL is never fetched — see reading-content-form.tsx's own comment for
 * why: server-side extraction fails silently on paywalls, JS-rendered pages,
 * and bot walls, and the failure mode (a nav-bar-and-cookie-banner "article")
 * is exactly the kind of fabrication this app's honesty rules exist to
 * catch. Saving a URL stores the link only; the person pastes the text
 * themselves if they want it kept or summarised.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import type { Reading } from "@/lib/store/types";

export interface SaveResult {
  saved: boolean;
  reason?: string;
  id?: string;
}

export async function addReading(input: {
  title: string;
  origin: "pasted" | "url";
  content: string;
}): Promise<SaveResult> {
  const title = input.title.trim();
  if (!title) return { saved: false, reason: "give it a title first" };
  const content = input.content.trim();
  if (!content) {
    return {
      saved: false,
      reason: input.origin === "url" ? "paste the URL first" : "paste some text first",
    };
  }

  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const r = await store.createReading(
      input.origin === "url"
        ? {
            title,
            origin: "url",
            sourceRef: content,
            body: null,
            bodyOrigin: null,
            excerpt: null,
            note: null,
            threadInsightId: null,
          }
        : {
            title,
            origin: "pasted",
            sourceRef: null,
            body: content,
            bodyOrigin: "pasted",
            excerpt: null,
            note: null,
            threadInsightId: null,
          },
    );
    revalidatePath("/readings");
    return { saved: true, id: r.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

export async function deleteReading(id: string): Promise<SaveResult> {
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    await store.deleteReading(id);
    revalidatePath("/readings");
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}

/** Save a completed live session's own summary as a reading — see
 *  session-detail's own "Save as a reading" button. Never the raw
 *  transcript, which stays in session history where it belongs; never a
 *  stub summary, which isn't worth keeping as a reading. */
export async function saveSessionAsReading(input: {
  sessionId: string;
  title: string;
  body: string;
}): Promise<SaveResult> {
  const title = input.title.trim();
  if (!title) return { saved: false, reason: "give it a title first" };
  const store = getStore();
  if (!store.writable) {
    return { saved: false, reason: "this copy is running read-only" };
  }
  try {
    const r: Reading = await store.createReading({
      title,
      origin: "session",
      sourceRef: input.sessionId,
      body: input.body,
      bodyOrigin: "session-summary",
      excerpt: null,
      note: null,
      threadInsightId: null,
    });
    revalidatePath("/readings");
    return { saved: true, id: r.id };
  } catch (err) {
    return {
      saved: false,
      reason: err instanceof Error ? err.message : "the write did not complete",
    };
  }
}
