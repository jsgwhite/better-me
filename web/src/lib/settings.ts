/**
 * Local per-viewer settings — lightweight UI preferences only.
 *
 * This is the ONE thing this app puts in `localStorage`: booleans like
 * "read reflections aloud automatically". No session content ever goes here
 * (the G-P3 gate walks storage for transcript words and must stay clean).
 *
 * Every read and write is wrapped: a private window, cleared site data, or a
 * thumbnail/preview context can make `localStorage` throw on access, so the
 * caller always gets a usable default.
 */

const PREFIX = "betterme.settings.";

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v === null ? fallback : v === "true";
  } catch {
    return fallback;
  }
}

function writeBool(key: string, value: boolean): void {
  try {
    localStorage.setItem(PREFIX + key, value ? "true" : "false");
  } catch {
    /* preference just won't persist — not worth surfacing */
  }
}

/** Read the reflection aloud automatically when the tool takes its turn. */
export function getAutoSpeak(): boolean {
  return readBool("autoSpeak", false);
}

export function setAutoSpeak(on: boolean): void {
  writeBool("autoSpeak", on);
}
