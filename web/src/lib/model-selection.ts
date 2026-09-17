// Server-only: reads secrets from the store.
import "server-only";
import { getStore } from "./store";
import {
  providerKeySetting,
  resolveSelectedModel,
} from "./settings-schema";
import { modelDef, modelConfiguredWith } from "./model";

/**
 * What one route needs to make a call: which model, and the key that should
 * be used for it — resolved once, from Settings, so the session-turn and
 * session-summary routes cannot drift into checking configuration two
 * different ways.
 *
 * Precedence, deliberately in this order: a key stored in Settings (what a
 * real user sets through the UI) beats the environment variable (what this
 * dev machine has been using). A person who configures the app through its
 * own screen should not be silently overridden by whatever is in
 * `.env.local` — that file is the operator's convenience, not the last word.
 */
export interface ModelChoice {
  model: string;
  /** the key to pass as `runModel({ apiKey })`; null = use the environment */
  apiKey: string | null;
  configured: boolean;
}

export async function resolveModelChoice(): Promise<ModelChoice> {
  const store = getStore();
  const settings = await store.listSettings();
  const model = resolveSelectedModel(settings);
  const def = modelDef(model);

  if (!def) {
    // The stored id fell out of the registry (a model was retired) and
    // resolveSelectedModel already guards this, but a second, independent
    // check costs nothing and a silent fallback to nothing is worse than a
    // loud "not configured".
    return { model, apiKey: null, configured: false };
  }

  const storedKey = await store.readSecret(providerKeySetting(def.provider));
  return {
    model,
    apiKey: storedKey,
    configured: modelConfiguredWith(model, storedKey),
  };
}
