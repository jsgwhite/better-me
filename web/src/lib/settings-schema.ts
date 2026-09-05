/**
 * What is configurable, as data.
 *
 * Kept out of the page so the Settings screen is a renderer rather than a list
 * of hard-coded checkboxes, and so a toggle's meaning lives next to its key.
 * Pure — safe to import from anywhere.
 */

/** The one secret. Its value is never returned by `listSettings()`. */
export const MODEL_KEY_SETTING = "model.apiKey";

export interface ToggleDef {
  key: string;
  label: string;
  /** what turning it on actually does — no marketing */
  blurb: string;
  /** what happens while it is off */
  whenOff: string;
  defaultOn: boolean;
}

export const TOGGLE_KEYS: readonly ToggleDef[] = [
  {
    key: "analysis.prose",
    label: "Let a model write the analysis prose",
    blurb:
      "The findings and every number are still computed on this machine. The model is handed those findings — never your raw entries — and only rewrites the wording.",
    whenOff:
      "The analysis reads exactly the same facts in sentences written by hand. This is the default, and nothing is sent anywhere.",
    defaultOn: false,
  },
  {
    key: "analysis.followups",
    label: "Allow follow-up questions on a finding",
    blurb:
      "Adds a box to ask about a specific finding, or to ask what else would be worth tracking. Each question is one request; nothing runs in the background.",
    whenOff: "Findings are read-only.",
    defaultOn: false,
  },
  {
    key: "session.live",
    label: "Live session turn loop",
    blurb: "The back-and-forth on /sessions/live and step 3 of the full flow.",
    whenOff: "That step says it is turned off.",
    defaultOn: true,
  },
] as const;

export function toggleDef(key: string): ToggleDef | undefined {
  return TOGGLE_KEYS.find((t) => t.key === key);
}

/** Resolve stored strings against the defaults. Pure. */
export function resolveToggles(
  stored: { key: string; value: string | null }[],
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const t of TOGGLE_KEYS) {
    const row = stored.find((s) => s.key === t.key);
    out[t.key] = row?.value == null ? t.defaultOn : row.value === "1";
  }
  return out;
}
