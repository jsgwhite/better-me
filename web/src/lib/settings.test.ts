/**
 * Tests for local settings. Hand-written.
 *
 * vitest's default environment has no `localStorage`, which is exactly the
 * "storage throws" path the module must survive — so the no-op branch is
 * covered for free. A stub exercises the happy path.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAutoSpeak, setAutoSpeak } from "./settings";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getAutoSpeak / setAutoSpeak", () => {
  it("defaults to false when storage is unavailable (throws)", () => {
    expect(getAutoSpeak()).toBe(false);
  });

  it("round-trips through a working localStorage", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    });

    expect(getAutoSpeak()).toBe(false); // unset -> default
    setAutoSpeak(true);
    expect(getAutoSpeak()).toBe(true);
    setAutoSpeak(false);
    expect(getAutoSpeak()).toBe(false);

    // stored under a namespaced key, not a bare one
    expect([...store.keys()][0]).toMatch(/^betterme\.settings\./);
  });

  it("swallows a setItem that throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    });
    expect(() => setAutoSpeak(true)).not.toThrow();
  });
});
