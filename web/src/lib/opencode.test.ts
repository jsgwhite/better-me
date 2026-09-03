/**
 * Tests for the opencode capture cleaner. Hand-written.
 *
 * `runModel` itself shells out and is covered by a manual smoke, not here.
 * `stripOpencodeChrome` is the fragile part — it is tested against the real
 * byte shape `opencode run` (default format) produced on 2026-09-03.
 */
import { describe, expect, it } from "vitest";
import { stripOpencodeChrome, DEFAULT_PROSE_MODEL } from "./opencode";

const ESC = String.fromCharCode(27);
const MIDDOT = "·";

describe("stripOpencodeChrome", () => {
  it("removes the ANSI resets, the build banner, and surrounding blanks", () => {
    const raw =
      `${ESC}[0m\n` +
      `> build ${MIDDOT} glm-5.3\n` +
      `${ESC}[0m\n` +
      `hello there\n`;
    expect(stripOpencodeChrome(raw)).toBe("hello there");
  });

  it("keeps blank lines inside the answer body", () => {
    const raw =
      `${ESC}[0m\n> build ${MIDDOT} qwen3.8-max\n${ESC}[0m\n` +
      `line one\n\nline two\n`;
    expect(stripOpencodeChrome(raw)).toBe("line one\n\nline two");
  });

  it("leaves a clean answer untouched", () => {
    expect(stripOpencodeChrome('{"ok": true}')).toBe('{"ok": true}');
  });

  it("drops a bare [0m left on its own line", () => {
    expect(stripOpencodeChrome("[0m\nreal answer\n[0m")).toBe("real answer");
  });

  it("does not eat a JSON object that legitimately contains a > or [", () => {
    const raw = `${ESC}[0m\n> build ${MIDDOT} glm-5.3\n{"note": "a > b", "arr": [1,2]}`;
    expect(stripOpencodeChrome(raw)).toBe('{"note": "a > b", "arr": [1,2]}');
  });
});

describe("defaults", () => {
  it("routes prose to an opencode-go model that passed refusal", () => {
    expect(DEFAULT_PROSE_MODEL).toMatch(/^opencode-go\//);
  });
});
