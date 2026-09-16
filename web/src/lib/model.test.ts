/**
 * Tests for the model gateway's cost arithmetic.
 *
 * Only the pure half is tested here: what a call costs, and what happens when
 * the app is asked to cost something it has no price for. The network half is
 * not mocked — a test that asserts a hand-written fake returns what the fake
 * was told to return proves nothing about the API, and this project has
 * already been bitten once by confident conclusions drawn from a rig rather
 * than from the thing itself.
 */
import { describe, expect, it } from "vitest";
import {
  costOf,
  MODEL_PRICES,
  ModelError,
  DEFAULT_MODEL,
  MODELS,
  modelDef,
  modelsFor,
} from "./model-pricing";

const zero = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
};

describe("costOf", () => {
  it("prices input and output at the published per-1M rates", () => {
    // 1M in + 1M out on Opus 5 = $5 + $25
    const cost = costOf("claude-opus-5", {
      ...zero,
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(30, 6);
  });

  it("bills a cache read at a tenth of an input token", () => {
    const cost = costOf("claude-opus-5", {
      ...zero,
      cacheReadTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.5, 6);
  });

  it("bills a cache write above a plain input token", () => {
    const written = costOf("claude-opus-5", {
      ...zero,
      cacheCreationTokens: 1_000_000,
    });
    const plain = costOf("claude-opus-5", { ...zero, inputTokens: 1_000_000 });
    expect(written).toBeGreaterThan(plain);
    expect(written).toBeCloseTo(6.25, 6);
  });

  it("charges more for output than input on every priced model", () => {
    // The asymmetry is what makes a long answer expensive; if a price table
    // edit ever inverts it, the cost estimates stop meaning anything.
    for (const [model, price] of Object.entries(MODEL_PRICES)) {
      expect(price.outPerM).toBeGreaterThan(price.inPerM);
      expect(costOf(model, { ...zero, outputTokens: 1000 })).toBeGreaterThan(
        costOf(model, { ...zero, inputTokens: 1000 }),
      );
    }
  });

  it("a call that used nothing costs nothing", () => {
    expect(costOf("claude-opus-5", zero)).toBe(0);
  });

  it("REFUSES to cost an unpriced model rather than reporting zero", () => {
    // A silent 0 would read as "this call was free" — the exact kind of
    // comfortable wrong number this project does not publish.
    expect(() => costOf("some-model-we-never-priced", zero)).toThrow(ModelError);
    try {
      costOf("some-model-we-never-priced", zero);
    } catch (e) {
      expect((e as ModelError).kind).toBe("unknown_model");
    }
  });

  it("the default model is one we can actually price", () => {
    expect(MODEL_PRICES[DEFAULT_MODEL]).toBeDefined();
  });
});

describe("the model registry", () => {
  it("every model resolves to exactly one provider", () => {
    for (const m of MODELS) {
      expect(modelDef(m.id)?.provider).toBe(m.provider);
    }
  });

  it("modelsFor only returns models of the requested provider", () => {
    for (const g of modelsFor("google")) expect(g.provider).toBe("google");
    for (const a of modelsFor("anthropic")) expect(a.provider).toBe("anthropic");
  });

  it("every priced model carries where its price came from", () => {
    // A number with no source is a number nobody can re-check when it drifts.
    for (const m of MODELS) {
      expect(m.pricedOn).toBeTruthy();
      expect(m.source).toBeTruthy();
    }
  });

  it("MODEL_PRICES stays derived from MODELS, not a second hand-kept table", () => {
    for (const m of MODELS) {
      expect(MODEL_PRICES[m.id]).toEqual({ inPerM: m.inPerM, outPerM: m.outPerM });
    }
  });

  it("costOf still throws on a model absent from the registry", () => {
    expect(() => costOf("not-a-real-model", zero)).toThrow(ModelError);
  });
});
