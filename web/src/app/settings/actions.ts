"use server";

/**
 * Settings mutations. SERVER ONLY — these run on the server even though the
 * form that calls them is rendered on the client, which is the whole reason the
 * API key can be handled at all.
 *
 * The key is written straight into the store and never read back out to
 * anything that renders. `listSettings()` redacts secrets by construction, so
 * there is no code path that could put it in the client bundle by accident.
 * Gate G-P1 walks every loaded script for key-shaped strings.
 */

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { MODEL_KEY_SETTING, TOGGLE_KEYS } from "@/lib/settings-schema";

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

export async function clearModelKey(): Promise<void> {
  await getStore().clearSetting(MODEL_KEY_SETTING);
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
