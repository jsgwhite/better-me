"use server";

/**
 * Settings mutations. SERVER ONLY — these run on the server even though the
 * form that calls them is rendered on the client, which is the whole reason
 * an API key can be handled at all.
 *
 * A key is written straight into the store and never read back out to
 * anything that renders. `listSettings()` redacts secrets by construction, so
 * there is no code path that could put one in the client bundle by accident.
 * Gate G-P1 walks every loaded script for key-shaped strings.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import {
  MODEL_KEY_SETTING,
  SELECTED_MODEL_SETTING,
  TOGGLE_KEYS,
  providerKeySetting,
} from "@/lib/settings-schema";
import { MODELS, type ProviderId } from "@/lib/model-pricing";

const PROVIDER_IDS: readonly ProviderId[] = ["anthropic", "google"];

function isProviderId(v: string): v is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(v);
}

/** Save (or, if blank, clear) the key for one named provider. */
export async function saveProviderKey(formData: FormData): Promise<void> {
  const providerRaw = String(formData.get("provider") ?? "");
  if (!isProviderId(providerRaw)) return; // never trust the form
  const raw = String(formData.get("key") ?? "").trim();
  const setting = providerKeySetting(providerRaw);
  const store = getStore();
  if (raw.length === 0) {
    await store.clearSetting(setting);
  } else {
    await store.putSetting(setting, raw, { secret: true });
  }
  revalidatePath("/settings");
}

export async function clearProviderKey(formData: FormData): Promise<void> {
  const providerRaw = String(formData.get("provider") ?? "");
  if (!isProviderId(providerRaw)) return;
  await getStore().clearSetting(providerKeySetting(providerRaw));
  revalidatePath("/settings");
}

/** @deprecated use saveProviderKey with provider "anthropic" — kept only so
 *  nothing importing the old name breaks mid-refactor. */
export async function saveModelKey(formData: FormData): Promise<void> {
  const raw = String(formData.get("key") ?? "").trim();
  const store = getStore();
  if (raw.length === 0) {
    await store.clearSetting(MODEL_KEY_SETTING);
  } else {
    await store.putSetting(MODEL_KEY_SETTING, raw, { secret: true });
  }
  revalidatePath("/settings");
}

/** @deprecated use clearProviderKey with provider "anthropic" */
export async function clearModelKey(): Promise<void> {
  await getStore().clearSetting(MODEL_KEY_SETTING);
  revalidatePath("/settings");
}

/** Which model every call should use, chosen from the registry. */
export async function selectModel(formData: FormData): Promise<void> {
  const id = String(formData.get("model") ?? "");
  if (!MODELS.some((m) => m.id === id)) return; // never trust the form
  await getStore().putSetting(SELECTED_MODEL_SETTING, id);
  revalidatePath("/settings");
}

export async function setToggle(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  if (!TOGGLE_KEYS.some((t) => t.key === key)) return; // never trust the form
  const on = String(formData.get("on") ?? "") === "1";
  await getStore().putSetting(key, on ? "1" : "0");
  revalidatePath("/settings");
  revalidatePath("/artefacts");
}
