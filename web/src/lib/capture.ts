/**
 * The one validator every insight capture shares.
 *
 * Meditation, self talk and routines all end with the same moment: something
 * came up, and the person decides whether to keep it. The decision is UI; the
 * rule — trim, refuse emptiness with a reason — is shared, so it lives here
 * as a pure function and every capture island calls it.
 *
 * Pure by design: no React, no store, no IO. The component owns what the
 * verdict looks like; this owns what is true.
 */

export type CaptureVerdict =
  | { ok: true; text: string }
  | { ok: false; reason: string };

/**
 * Trims, then judges. A refusal carries a reason the UI can show verbatim —
 * "not saved" with no explanation reads like a bug rather than a choice.
 */
export function captureText(text: string): CaptureVerdict {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: false, reason: "Nothing to keep yet — write something first." };
  }
  return { ok: true, text: trimmed };
}
