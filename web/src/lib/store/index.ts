/**
 * Store selection. SERVER ONLY.
 *
 * Tries SQLite; falls back to the fixtures if the filesystem will not take it
 * (a Tier-A deploy is read-only). Either way the caller gets the same
 * interface and can ask `store.kind` what actually answered.
 *
 * The instance is cached on `globalThis` because Next's dev server re-evaluates
 * modules on hot reload, and a fresh `DatabaseSync` per reload would leak file
 * handles and re-run the seed check on every keystroke.
 */

import path from "node:path";
import fs from "node:fs";
import type { Store } from "./types";
import { FixtureStore, fixtureSnapshot } from "./fixture-store";

export type { Store, Snapshot } from "./types";

const KEY = Symbol.for("better-me.store");
type Holder = { [KEY]?: Store };

/** `.data/better-me.db` unless BETTER_ME_DB_PATH says otherwise. */
export function dbPath(): string {
  return (
    process.env.BETTER_ME_DB_PATH ||
    path.join(process.cwd(), ".data", "better-me.db")
  );
}

/** Set BETTER_ME_STORE=fixtures to force the read-only path (the e2e gates do). */
function forced(): "fixtures" | null {
  return process.env.BETTER_ME_STORE === "fixtures" ? "fixtures" : null;
}

export function getStore(): Store {
  const g = globalThis as unknown as Holder;
  if (g[KEY]) return g[KEY];

  let store: Store;
  if (forced() === "fixtures") {
    store = new FixtureStore();
  } else {
    try {
      const file = dbPath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Imported lazily so a bundler that walks this module in a non-Node
      // context does not have to resolve node:sqlite.
      const { SqliteStore } = require("./sqlite-store") as typeof import("./sqlite-store");
      const s = new SqliteStore(file);
      // Seed the demo fixtures ONLY in demo mode. By default a fresh database
      // starts genuinely blank, which is what a real tester needs and what the
      // first-run screens fill. BETTER_ME_SEED=demo restores the old behaviour
      // (and the e2e gates set it, so their fixture numbers are unchanged).
      if (s.isEmpty() && process.env.BETTER_ME_SEED === "demo") {
        s.seed(fixtureSnapshot());
      }
      store = s;
    } catch (err) {
      // Read-only filesystem, an old Node without node:sqlite, a corrupt file:
      // all the same answer. Say so once, then serve the fixtures.
      console.warn(
        "[store] SQLite unavailable, serving fixtures read-only:",
        err instanceof Error ? err.message : err,
      );
      store = new FixtureStore();
    }
  }

  g[KEY] = store;
  return store;
}
