// Server-only: imports `node:` builtins, so Next will not bundle it into a
// client component (importing it from `"use client"` code is a build error).
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

/**
 * Server-side LLM calls, routed through the `opencode` CLI.
 *
 * The CLI already holds Jason's `opencode-go` subscription auth, so the app
 * needs no API key of its own -- it shells out, exactly as the transcribe
 * route shells out to `whisper-cli`. The trade-off is the same: LLM features
 * only work where `opencode` is installed and signed in (a dev machine).
 *
 * The call runs in a throwaway empty directory so the agent-shaped CLI has
 * nothing in the repo to read or write, and `--pure` drops external plugins.
 *
 * Model note: `opencode-go` carries no Anthropic models. PLAN-SESSION-WORKFLOW
 * section 4 wants one pinned Anthropic model for user-facing prose; until
 * there is a key for that, this uses a cheap model that passed
 * MODEL-ROUTING.md's `refusal` test (`qwen3.8-max` / `glm-5.3`) and the output
 * still goes through the honest-measurement rules before a user sees it.
 */

const run = promisify(execFile);

const OPENCODE_BIN = process.env.BETTER_ME_OPENCODE ?? "opencode";

/**
 * Model defaults, deliberately CHEAP. The opencode-go weekly budget has to
 * cover the app's own runtime calls during use and testing, so nothing here
 * routes to an expensive tier. `glm-5.3` is the cheapest model that passed
 * `MODEL-ROUTING.md`'s `refusal` test, so it is the floor for anything a
 * person reads; the *flash* variants failed `refusal` and are only used for
 * strict-schema output a parser checks.
 */

/** User-facing summary prose. Cheapest that held the no-gamification line. */
export const DEFAULT_PROSE_MODEL =
  process.env.BETTER_ME_PROSE_MODEL ?? "opencode-go/glm-5.3";

/** Strict-schema, parser-checked, never spoken — a flash model is fine here. */
export const DEFAULT_EXTRACT_MODEL =
  process.env.BETTER_ME_EXTRACT_MODEL ?? "opencode-go/glm-5.3-flash";

export class OpencodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpencodeError";
  }
}

// CSI escape sequences: ESC (char code 27) then "[ ... <letter>". Building the
// pattern from a char code keeps a raw control byte out of the source.
const ANSI = new RegExp(String.fromCharCode(27) + "\\[[0-9;]*[A-Za-z]", "g");
const BANNER = /^>\s*build\s*[·|]/; // "> build (dot) glm-5.3"
const BARE_RESET = /^\[[0-9;]*m$/; // a "[0m" left on its own line after ANSI strip

/**
 * Strip the CLI's chrome from an `opencode run` (default format) capture:
 * ANSI escapes, the build banner, and the blank / reset-only lines around the
 * answer. Pure -- this is the part that drifts when the CLI updates, so it is
 * unit-tested against real captures.
 */
export function stripOpencodeChrome(raw: string): string {
  const kept = raw
    .replace(ANSI, "")
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (t === "") return true; // interior blanks kept; ends trimmed below
      return !BANNER.test(t) && !BARE_RESET.test(t);
    });
  return kept.join("\n").trim();
}

/** Phrases in a capture that mean the run did not produce a usable answer. */
const FAILURE_MARKERS = [
  /insufficient balance/i,
  /\bnot authenticated\b/i,
  /rate.?limit/i,
  /spend limit/i,
  /^error:/im,
];

export interface RunModelOptions {
  model: string;
  prompt: string;
  /** default 120_000 */
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Run one prompt through a model and return its cleaned text. Throws
 * `OpencodeError` on a timeout, a non-zero exit, an empty answer, or a
 * capture that matches a known failure marker -- a half-answer is worse than
 * a clean failure the caller can fall back from.
 */
export async function runModel({
  model,
  prompt,
  timeoutMs = 120_000,
  signal,
}: RunModelOptions): Promise<string> {
  const workDir = await mkdtemp(join(tmpdir(), "better-me-opencode-"));
  try {
    const { stdout } = await run(
      OPENCODE_BIN,
      ["run", "--pure", "-m", model, prompt],
      { cwd: workDir, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, signal },
    );
    const text = stripOpencodeChrome(stdout);
    if (text.length === 0) {
      throw new OpencodeError(`${model} returned no text`);
    }
    for (const marker of FAILURE_MARKERS) {
      if (marker.test(text)) {
        throw new OpencodeError(
          `${model} run did not complete: ${text.slice(0, 200)}`,
        );
      }
    }
    return text;
  } catch (err) {
    if (err instanceof OpencodeError) throw err;
    const e = err as NodeJS.ErrnoException & { killed?: boolean };
    if (e.killed || e.code === "ETIMEDOUT") {
      throw new OpencodeError(`${model} timed out after ${timeoutMs}ms`);
    }
    throw new OpencodeError(
      `${model} call did not run (${e.code ?? e.message ?? "unknown"})`,
    );
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** True when the `opencode` CLI is on PATH and answers `--version`. */
export async function opencodeAvailable(): Promise<boolean> {
  try {
    await run(OPENCODE_BIN, ["--version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
