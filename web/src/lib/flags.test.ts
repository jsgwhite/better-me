import { afterEach, describe, expect, it, vi } from "vitest";

async function sampleInputFlag(): Promise<boolean> {
  vi.resetModules();
  return (await import("./flags")).SAMPLE_INPUT_ENABLED;
}

describe("SAMPLE_INPUT_ENABLED (test-only scaffolding)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is off when the env var is unset, so real users never see sample input", async () => {
    vi.stubEnv("BETTER_ME_SAMPLE_INPUT", undefined);
    expect(await sampleInputFlag()).toBe(false);
  });

  it("is off for any value other than exactly \"on\"", async () => {
    for (const v of ["", "true", "1", "ON", "off"]) {
      vi.stubEnv("BETTER_ME_SAMPLE_INPUT", v);
      expect(await sampleInputFlag()).toBe(false);
    }
  });

  it("is on only when the e2e harness sets it to \"on\"", async () => {
    vi.stubEnv("BETTER_ME_SAMPLE_INPUT", "on");
    expect(await sampleInputFlag()).toBe(true);
  });
});
