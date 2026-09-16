/**
 * What is configurable, as data.
 *
 * Kept out of the page so the Settings screen is a renderer rather than a list
 * of hard-coded checkboxes, and so a toggle's meaning lives next to its key.
 * Pure — safe to import from anywhere. Imports `MODELS`/`ProviderId` from
 * `model-pricing.ts`, which is equally pure (no `server-only`, no secrets) —
 * only the two provider adapters and `model.ts` itself touch a key or a socket.
 */

import { MODELS, DEFAULT_MODEL, type ProviderId } from "./model-pricing";

/**
 * The Anthropic key, kept under its original name for storage compatibility
 * with every row already written before a second provider existed. A newer
 * provider's key lives at `model.apiKey.<provider>` — see `providerKeySetting`.
 */
export const MODEL_KEY_SETTING = "model.apiKey";

/** Where provider `id`'s secret key is stored. Anthropic keeps its legacy path. */
export function providerKeySetting(id: ProviderId): string {
  return id === "anthropic" ? MODEL_KEY_SETTING : `model.apiKey.${id}`;
}

/** Which model a call should use. Not a secret — just an id from the registry. */
export const SELECTED_MODEL_SETTING = "model.selected";

/** The chosen model, or the app's cost-conscious default if none is stored
 *  or the stored id no longer exists in the registry (a model can be retired). */
export function resolveSelectedModel(
  stored: { key: string; value: string | null }[],
): string {
  const row = stored.find((s) => s.key === SELECTED_MODEL_SETTING)?.value;
  return row && MODELS.some((m) => m.id === row) ? row : DEFAULT_MODEL;
}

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
