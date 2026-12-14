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

const HIDE_COPY_PASTE_EVENT = "betterme:hideCopyPaste";

/** Hide the Copy/Paste buttons on the day-log tables — a cosmetic
 *  preference, not a feature flag, so it lives here rather than in the
 *  server-backed Settings toggles. */
export function getHideCopyPaste(): boolean {
  return readBool("hideCopyPaste", false);
}

/**
 * Setting it also dispatches a same-tab event: `storage` only fires in
 * OTHER tabs, and the habits table and the daily reading are two separate
 * client islands on the same page that both need to react to one flip
 * without a full reload.
 */
export function setHideCopyPaste(on: boolean): void {
  writeBool("hideCopyPaste", on);
  try {
    window.dispatchEvent(new CustomEvent(HIDE_COPY_PASTE_EVENT, { detail: on }));
  } catch {
    /* no window (SSR) or dispatch failed — the setting itself still saved */
  }
}

/** Subscribe to same-tab changes made via `setHideCopyPaste`. Returns an
 *  unsubscribe function, for a useEffect cleanup. */
export function onHideCopyPasteChange(fn: (on: boolean) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<boolean>).detail);
  window.addEventListener(HIDE_COPY_PASTE_EVENT, handler);
  return () => window.removeEventListener(HIDE_COPY_PASTE_EVENT, handler);
}

/** Which view the PIEM page shows above the entry form (#92): the radar or
 *  the area score cards. A cosmetic preference, like hideCopyPaste. */
export type PiemView = "radar" | "scores";

/**
 * The choice made this session when storage refused it (blocked storage,
 * private mode), so the toggle still works until the page is left.
 */
let unsavedPiemView: PiemView | null = null;

export function getPiemView(): PiemView {
  if (unsavedPiemView) return unsavedPiemView;
  try {
    return localStorage.getItem(PREFIX + "piemView") === "scores" ? "scores" : "radar";
  } catch {
    return "radar";
  }
}

const PIEM_VIEW_EVENT = "betterme:piemView";

export function setPiemView(view: PiemView): void {
  try {
    localStorage.setItem(PREFIX + "piemView", view);
    unsavedPiemView = null;
  } catch {
    // Won't persist, which is not worth surfacing; keep it for this session.
    unsavedPiemView = view;
  }
  try {
    window.dispatchEvent(new Event(PIEM_VIEW_EVENT));
  } catch {
    /* no window (SSR) */
  }
}

/** Subscribe to changes of the PIEM view, for useSyncExternalStore. */
export function onPiemViewChange(fn: () => void): () => void {
  // A choice stored from another tab wins over one this tab could not save.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === PREFIX + "piemView") unsavedPiemView = null;
    fn();
  };
  window.addEventListener(PIEM_VIEW_EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PIEM_VIEW_EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}
