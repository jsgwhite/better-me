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
  MODEL_KEY_SETTING,
  TOGGLE_KEYS,
  resolveToggles,
} from "@/lib/settings-schema";
import { saveModelKey, clearModelKey, setToggle } from "./actions";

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
  const keyIsSet =
    settings.find((s) => s.key === MODEL_KEY_SETTING)?.isSet ?? false;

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

      {/* ---- the key ---- */}
      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Model access
        </h2>
        <div className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm text-neutral-100">API key</span>
            <span className="rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-300">
              {keyIsSet ? "set" : "not set"}
            </span>
          </div>
          <p className="max-w-prose text-xs leading-relaxed text-neutral-400">
            Stored on this machine and used only by the server. This page never
            receives it back — once saved there is no way to read it out of the
            app, only to replace or clear it. Nothing is sent anywhere until a
            feature above is turned on.
          </p>
          <form action={saveModelKey} className="flex flex-wrap gap-2">
            <input
              type="password"
              name="key"
              autoComplete="off"
              placeholder={keyIsSet ? "replace the stored key" : "paste a key"}
              aria-label="Model API key"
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
          {keyIsSet && (
            <form action={clearModelKey}>
              <button
                type="submit"
                className="text-xs text-neutral-400 underline hover:text-neutral-200"
              >
                Remove the stored key
              </button>
            </form>
          )}
          {/*
            This used to claim the app worked with no key via the opencode CLI.
            It did not: that path never once returned successfully, so every
            summary shown came from the deterministic stub. Say what is true.
          */}
          <p className="max-w-prose text-[11px] leading-relaxed text-neutral-400">
            Without a key the app still runs, and anything a model would have
            written is replaced by a deterministic stand-in that says so. It is
            never presented as a model&rsquo;s reading.
          </p>
          <p className="max-w-prose text-[11px] leading-relaxed text-neutral-400">
            Set <code className="text-neutral-300">ANTHROPIC_API_KEY</code> in{" "}
            <code className="text-neutral-300">web/.env.local</code> to use one.
            That file is not committed.
          </p>
        </div>
      </section>
    </div>
  );
}
