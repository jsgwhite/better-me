/**
 * POST /api/transcribe — on-device speech-to-text.
 *
 * This is the server half of `LocalWhisperTranscriber`. It exists so the
 * browser can use the machine's local `whisper-cli` without shipping an
 * 800MB model into a WASM bundle. The whole path is loopback:
 *
 *   1. receive the recorded audio Blob (multipart field `audio`)
 *   2. write it to a 0600 file in an app-private temp dir
 *   3. ffmpeg → 16kHz mono WAV (whisper.cpp requires this)
 *   4. spawn `whisper-cli -oj` and read its JSON
 *   5. DELETE every temp file, always
 *   6. return `{ segments, audioDiscarded: true }`
 *
 * Privacy rules, enforced not just documented:
 *  - Refuses any request whose Host is not localhost (§ `assertLoopback`).
 *    A deploy behind a real domain gets 403, never a silent cloud upload.
 *  - The audio is deleted in a `finally`, so a whisper crash cannot leave a
 *    voice recording of someone's therapy on disk.
 *  - Nothing from the transcript or the audio is ever logged.
 *
 * Deliberate deviation from PLAN.md §8 Q3 (which pencils in a separate Python
 * FastAPI service): kept in-process and in TypeScript for now. The
 * `Transcriber` seam means the subprocess call can move to FastAPI later
 * without touching a single caller. See docs/SPIKE-VOICE.md.
 */

import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseWhisperJson, type WhisperCliJson } from "@/lib/transcription-local";

const run = promisify(execFile);

// This route shells out and touches the filesystem — it must never be
// statically analysed into the build or cached.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FFMPEG = process.env.BETTER_ME_FFMPEG ?? "/opt/homebrew/bin/ffmpeg";
const WHISPER = process.env.BETTER_ME_WHISPER ?? "/opt/homebrew/bin/whisper-cli";
const MODEL =
  process.env.BETTER_ME_WHISPER_MODEL ??
  join(process.env.HOME ?? "", "models", "ggml-large-v3-turbo-q5_0.bin");

/** 25 MB — roughly 90 minutes of 32kbps mono Opus. Longer than any reflection. */
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

/**
 * Only answer requests that arrived over loopback.
 *
 * `next start` sees the Host header the client sent. For localhost dev and the
 * Playwright harness (127.0.0.1) this is a local hostname; behind a deployed
 * domain it is that domain, and the request is refused. This is the mechanical
 * backstop for the "audio never leaves the device" promise.
 */
function assertLoopback(req: Request): void {
  const raw = (req.headers.get("host") ?? "").trim().toLowerCase();
  // strip the port: bracketed IPv6 `[::1]:3000` -> `::1`, host:port -> host
  const host = raw.startsWith("[")
    ? raw.slice(1, raw.indexOf("]"))
    : raw.split(":")[0];
  const ok = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!ok) {
    throw new HttpError(
      403,
      "Local transcription only runs on this machine. This host is not loopback.",
    );
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * OPTIONS is the availability probe. 200 => the binary and model are both
 * present and this is a loopback request, so the UI may offer the engine.
 * Anything else => the UI should fall back to sample data.
 */
export async function OPTIONS(req: Request): Promise<Response> {
  try {
    assertLoopback(req);
    await run(WHISPER, ["--help"], { timeout: 5000 });
    await access(MODEL); // throws if the model file is not present/readable
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 501 });
  }
}

export async function POST(req: Request): Promise<Response> {
  let workDir: string | null = null;
  try {
    assertLoopback(req);

    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob)) {
      throw new HttpError(400, "Expected a multipart field `audio`.");
    }
    if (audio.size === 0) {
      throw new HttpError(400, "The audio field is empty.");
    }
    if (audio.size > MAX_AUDIO_BYTES) {
      throw new HttpError(413, "Recording is larger than the 25 MB limit.");
    }

    const baseDir = join(tmpdir(), "better-me-transcribe");
    await mkdir(baseDir, { recursive: true, mode: 0o700 });
    workDir = await mkdtemp(join(baseDir, "job-"));

    const inPath = join(workDir, "in");
    const wavPath = join(workDir, "audio.wav");
    const outBase = join(workDir, "out");

    await writeFile(inPath, Buffer.from(await audio.arrayBuffer()), {
      mode: 0o600,
    });

    // whisper.cpp only accepts 16kHz mono PCM WAV.
    await run(FFMPEG, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inPath,
      "-ar",
      "16000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      "-y",
      wavPath,
    ]);

    // -oj  JSON with millisecond offsets
    // -np  no progress prints    -nt  no timestamps in the text field
    await run(
      WHISPER,
      [
        "-m",
        MODEL,
        "-f",
        wavPath,
        "-l",
        "en",
        "-oj",
        "-np",
        "-nt",
        "-of",
        outBase,
      ],
      { timeout: 10 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 },
    );

    const json = JSON.parse(
      await readFile(`${outBase}.json`, "utf8"),
    ) as WhisperCliJson;
    const segments = parseWhisperJson(json);

    return Response.json({ segments, audioDiscarded: true });
  } catch (err) {
    if (err instanceof HttpError) {
      return new Response(err.message, { status: err.status });
    }
    // No error detail from ffmpeg/whisper is echoed back — it can contain file
    // paths. A generic message is enough for the UI's fallback decision.
    return new Response(
      "Local transcription could not run on this machine. The recording was not saved.",
      { status: 500 },
    );
  } finally {
    // The audio and every derived file go, whatever happened above.
    if (workDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
