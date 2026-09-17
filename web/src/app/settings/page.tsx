/**
 * /settings — what is configurable, and where the data actually lives.
 *
 * Server component. The three jobs, in order of how much they matter:
 *
 * 1. Say honestly whether anything is being saved. If the store fell back to
 *    fixtures (a read-only host), every "save" in this app is a no-op, and the
 *    person deserves to be told that on a screen rather than discover it.
 * 2. Feature toggles, each stating what it does AND what happens while it is
 *    off — because "off" is the default for everything that costs money.
 * 3. The model API key, write-only. It is stored server-side and this page
 *    never receives its value: `listSettings()` redacts secrets by
 *    construction, so there is no path that could leak it into the bundle.
 */
import { getStore } from "@/lib/store";
import {
  TOGGLE_KEYS,
  resolveToggles,
  providerKeySetting,
  resolveSelectedModel,
} from "@/lib/settings-schema";
import { MODELS, type ProviderId } from "@/lib/model-pricing";
import {
  saveProviderKey,
  clearProviderKey,
  selectModel,
  setToggle,
} from "./actions";

const PROVIDER_LABEL: Record<ProviderId, string> = {
  anthropic: "Anthropic",
  google: "Google (Gemini)",
};

/** Where to get a key for each provider — a real link, not a vague pointer. */
const PROVIDER_KEY_HELP: Record<ProviderId, { url: string; label: string }> = {
  anthropic: { url: "https://console.anthropic.com", label: "console.anthropic.com" },
  google: { url: "https://aistudio.google.com/apikey", label: "aistudio.google.com" },
};

/**
 * Reads mutable data, so it must never be statically prerendered.
 *
 * Without this, `next build` renders the page once against the database as it
 * was AT BUILD TIME and serves that forever -- which made the store look
 * broken: a value saved through QuickLog was really in SQLite, but the page
 * kept showing the build-time snapshot. Caught by the persistence gate.
 */
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const store = getStore();
  const settings = await store.listSettings();
  const toggles = resolveToggles(settings);
  const selectedModel = resolveSelectedModel(settings);
  const keySetFor = (p: ProviderId) =>
    settings.find((s) => s.key === providerKeySetting(p))?.isSet ?? false;

  return (
    <div className="mx-auto max-w-2xl space-y-8 p-8">
      <header>
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-neutral-400">
          What is turned on, and where your data is kept.
        </p>
      </header>

      {/* ---- where the data lives ---- */}
      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Storage
        </h2>
        <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm font-medium text-neutral-100">
              {store.kind === "sqlite"
                ? "A SQLite file on this machine"
                : "Built-in sample data"}
            </span>
            <span
              className={`rounded border px-1.5 text-[10px] ${
                store.writable
                  ? "border-neutral-700 text-neutral-300"
                  : "border-amber-700 text-amber-300"
              }`}
            >
              {store.writable ? "saving" : "read-only"}
            </span>
          </div>
          {store.location && (
            <p className="mt-1 break-all font-mono text-[11px] text-neutral-400">
              {store.location}
            </p>
          )}
          <p className="mt-2 max-w-prose text-xs leading-relaxed text-neutral-400">
            {store.writable
              ? "Anything you log is written here and survives a restart. It is a plain file — copy it to back it up, delete it to start over. It is seeded from the sample data the first time it is created."
              : "This host has no writable disk, so the app is serving the built-in sample data and nothing you enter will be kept. That is a property of where it is running, not a setting."}
          </p>
        </div>
      </section>

      {/* ---- features ---- */}
      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Features
        </h2>
        <ul className="space-y-3">
          {TOGGLE_KEYS.map((t) => {
            const on = toggles[t.key];
            return (
              <li
                key={t.key}
                className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-100">
                      {t.label}
                    </p>
                    <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
                      {t.blurb}
                    </p>
                    <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
                      While off: {t.whenOff}
                    </p>
                  </div>
                  <form action={setToggle} className="shrink-0">
                    <input type="hidden" name="key" value={t.key} />
                    <input type="hidden" name="on" value={on ? "0" : "1"} />
                    <button
                      type="submit"
                      disabled={!store.writable}
                      aria-label={`${on ? "Turn off" : "Turn on"} ${t.label}`}
                      className={`rounded border px-3 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
                        on
                          ? "border-amber-600 bg-amber-950/40 text-amber-200"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      {on ? "On" : "Off"}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- provider keys ---- */}
      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Model access
        </h2>
        <p className="max-w-prose text-xs leading-relaxed text-neutral-400">
          A key is stored on this machine and used only by the server. This
          page never receives one back — once saved there is no way to read it
          out of the app, only to replace or clear it. Nothing is sent
          anywhere until a feature below is turned on. A stored key here
          always wins over an environment variable of the same name.
        </p>
        <ul className="space-y-3">
          {(["anthropic", "google"] as const).map((p) => {
            const set = keySetFor(p);
            const help = PROVIDER_KEY_HELP[p];
            return (
              <li
                key={p}
                className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
              >
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-sm text-neutral-100">
                    {PROVIDER_LABEL[p]}
                  </span>
                  <span className="rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-300">
                    {set ? "set" : "not set"}
                  </span>
                </div>
                <form action={saveProviderKey} className="flex flex-wrap gap-2">
                  <input type="hidden" name="provider" value={p} />
                  <input
                    type="password"
                    name="key"
                    autoComplete="off"
                    placeholder={set ? "replace the stored key" : "paste a key"}
                    aria-label={`${PROVIDER_LABEL[p]} API key`}
                    disabled={!store.writable}
                    className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600 disabled:opacity-40"
                  />
                  <button
                    type="submit"
                    disabled={!store.writable}
                    className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Save
                  </button>
                </form>
                {set && (
                  <form action={clearProviderKey}>
                    <input type="hidden" name="provider" value={p} />
                    <button
                      type="submit"
                      className="text-xs text-neutral-400 underline hover:text-neutral-200"
                    >
                      Remove the stored key
                    </button>
                  </form>
                )}
                <p className="max-w-prose text-[11px] leading-relaxed text-neutral-400">
                  Get one at{" "}
                  <a
                    href={help.url}
                    className="text-amber-500 underline hover:text-amber-400"
                  >
                    {help.label}
                  </a>
                  . Or set{" "}
                  <code className="text-neutral-300">
                    {p === "anthropic" ? "ANTHROPIC_API_KEY" : "GOOGLE_API_KEY"}
                  </code>{" "}
                  in <code className="text-neutral-300">web/.env.local</code>{" "}
                  (not committed) instead of using this form.
                </p>
              </li>
            );
          })}
        </ul>
        {/*
          This used to claim the app worked with no key via the opencode CLI.
          It did not: that path never once returned successfully, so every
          summary shown came from the deterministic stub. Say what is true.
        */}
        <p className="max-w-prose text-[11px] leading-relaxed text-neutral-400">
          Without a key for the selected model&rsquo;s provider, the app still
          runs, and anything a model would have written is replaced by a
          deterministic stand-in that says so. It is never presented as a
          model&rsquo;s reading.
        </p>
      </section>

      {/* ---- which model ---- */}
      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Which model
        </h2>
        <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <p className="mb-3 max-w-prose text-xs leading-relaxed text-neutral-400">
            Every feature above routes through this one choice — the session
            turn loop and the session summary both call whichever model is
            selected here, through whichever provider it belongs to. Prices
            are per million tokens, published by the provider and re-checked
            by hand rather than typed from memory; hover an option to see when
            and where its price came from.
          </p>
          <form action={selectModel} className="flex flex-wrap items-center gap-2">
            <select
              name="model"
              defaultValue={selectedModel}
              disabled={!store.writable}
              aria-label="Model"
              className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600 disabled:opacity-40"
            >
              {(["anthropic", "google"] as const).map((p) => (
                <optgroup key={p} label={PROVIDER_LABEL[p]}>
                  {MODELS.filter((m) => m.provider === p).map((m) => (
                    <option
                      key={m.id}
                      value={m.id}
                      title={`priced ${m.pricedOn}, from ${m.source}`}
                    >
                      {m.label} — ${m.inPerM.toFixed(2)} / ${m.outPerM.toFixed(2)} per 1M
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button
              type="submit"
              disabled={!store.writable}
              className="shrink-0 rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Use this model
            </button>
          </form>
          <p className="mt-2 max-w-prose text-[11px] leading-relaxed text-neutral-400">
            Currently:{" "}
            <span className="text-neutral-200">
              {MODELS.find((m) => m.id === selectedModel)?.label ?? selectedModel}
            </span>
            {!keySetFor(
              MODELS.find((m) => m.id === selectedModel)?.provider ?? "anthropic",
            ) && (
              <>
                {" "}— no{" "}
                {
                  PROVIDER_LABEL[
                    MODELS.find((m) => m.id === selectedModel)?.provider ?? "anthropic"
                  ]
                }{" "}
                key stored above, so calls fall back to the environment or,
                failing that, the scripted answer.
              </>
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
