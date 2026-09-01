# Local On-Device Speech-to-Text for a Privacy-Sensitive Web App (2026)

Context: Next.js + Python FastAPI, 16GB Apple Silicon Mac, mental-health reflection audio. Audio must never leave the machine unless explicitly opted in.

## 1. whisper.cpp

GGML/GGUF C++ port of Whisper (MIT). On Apple Silicon it uses Metal (GPU) by default and can optionally use a Core ML encoder (ANE) plus Accelerate/BLAS. Core ML mainly speeds the encoder (roughly 2-3x on the encoder pass); Metal alone is already good, and Core ML adds a one-off model-conversion step plus a slow first run while the ANE compiles the model.

Repo: https://github.com/ggml-org/whisper.cpp
Models: https://huggingface.co/ggerganov/whisper.cpp

### Model sizes on a 16GB M-series Mac

| Model | Disk (q5/f16) | RAM in use | Realtime factor (M2/M3, batch file) | Accuracy (English WER, relative) | Verdict on 16GB |
|---|---|---|---|---|---|
| tiny(.en) | 40-75MB | ~150MB | 30-60x | poor; drops names, mangles clinical terms | only for VAD/keyword |
| base(.en) | 60-140MB | ~250MB | 20-40x | usable but error-prone | draft only |
| small(.en) | 250-490MB | ~600MB | 10-18x | decent; good punctuation | fine for live/streaming |
| medium(.en) | 0.8-1.5GB | ~2GB | 4-8x | strong | good batch option |
| large-v3 | 1.1GB q5 / 3.1GB f16 | ~3.5GB | 1.5-3x | best | works, but slow |
| large-v3-turbo | 0.6GB q5 / 1.6GB f16 | ~2GB | 8-15x | ~large-v3 quality, weaker on rare words/timestamps | RECOMMENDED default |

large-v3-turbo is the sweet spot: near-large accuracy at roughly medium speed and ~2GB resident. A 60-minute session transcribes in roughly 4-8 minutes on an M2/M3 with Metal. All of these fit comfortably in 16GB; only f16 large-v3 plus a browser plus Node dev server starts to feel tight.

Realtime factor caveat: numbers above are batch on a warm machine. Streaming mode (whisper-stream) with small.en runs comfortably faster than realtime; turbo streaming is borderline on a base M1.

### Install and run (M-series, today)

```bash
brew install cmake ffmpeg
git clone https://github.com/ggml-org/whisper.cpp
cd whisper.cpp
sh ./models/download-ggml-model.sh large-v3-turbo-q5_0
cmake -B build -DGGML_METAL=1
cmake --build build -j --config Release

# audio must be 16kHz mono wav
ffmpeg -i session.webm -ar 16000 -ac 1 -c:a pcm_s16le session.wav

./build/bin/whisper-cli \
  -m models/ggml-large-v3-turbo-q5_0.bin \
  -f session.wav -l en -t 8 -oj -otxt -pp
```

Optional Core ML encoder:

```bash
pip install ane_transformers openai-whisper coremltools
./models/generate-coreml-model.sh large-v3-turbo
cmake -B build -DWHISPER_COREML=1 -DGGML_METAL=1 && cmake --build build -j
```

### Calling it from the backend

Simplest and most robust: FastAPI shells out to whisper-cli with `-oj` (JSON output) via `asyncio.create_subprocess_exec`, streaming stdout lines to parse progress. Avoids GIL and process-crash blast radius.

Bindings if you want in-process: `pip install pywhispercpp` (https://github.com/absadiki/pywhispercpp) or Node `npm i smart-whisper` / `nodejs-whisper`. For Python, faster-whisper is usually the nicer in-process option (below).

## 2. Alternatives

| Engine | Speed (M-series) | Accuracy | Memory | Licence | Integration ease | Notes |
|---|---|---|---|---|---|---|
| whisper.cpp | turbo ~8-15x RT | Whisper-class | 0.5-3.5GB | MIT | Easy (CLI/binding) | Metal + optional Core ML; broadest platform reach |
| faster-whisper (CTranslate2) | 4-10x RT on CPU; no Metal GPU on Mac | Whisper-class, best-in-class word timestamps | ~1-2GB (int8) | MIT (models MIT/Apache) | Easiest in Python | https://github.com/SYSTRAN/faster-whisper - CPU-only on macOS, so slower than whisper.cpp here |
| WhisperKit (Argmax) | Fastest native; large-v3-turbo ~10-20x RT using ANE+GPU | Whisper-class | ~1-2GB | MIT (open source; paid Pro tier) | Swift only - needs a helper binary/XPC | https://github.com/argmaxinc/WhisperKit - best raw Apple performance, worst fit for a Python backend |
| MLX Whisper | ~5-12x RT, unified memory | Whisper-class | 1-3GB | MIT | Very easy in Python | `pip install mlx-whisper` - Apple-Silicon-only, https://github.com/ml-explore/mlx-examples |
| Apple SFSpeechRecognizer / SpeechAnalyzer | Realtime | Below Whisper on long-form and jargon; good on clean dictation | Low | System framework | Swift helper required; on-device flag must be set | Free, zero download, but macOS-only and quality ceiling is lower |
| Vosk | 10-30x RT, tiny | Noticeably worse WER, no punctuation | 50-500MB | Apache-2.0 | Easy (Python/Node) | https://alphacephei.com/vosk - great for low-power/streaming keyword work, not for reflective prose |
| Moonshine | 3-5x faster than Whisper tiny/base at similar WER | Good for short utterances, weak long-form | <200MB | MIT | Moderate | https://github.com/moonshine-ai/moonshine - built for edge/live captions |

Short version for this project: whisper.cpp (turbo) for batch, MLX Whisper as a pure-Python fallback, WhisperKit only if you ever ship a native macOS app.

## 3. Fully in-browser

| Option | Reality in 2026 | Model download | Where it fails |
|---|---|---|---|
| transformers.js v3 + WebGPU (whisper-web) | Genuinely works in Chrome/Edge; Safari WebGPU shipped but flakier. whisper-base/small at roughly realtime to 5x RT | tiny ~40MB, base ~80MB, small ~250MB, large-v3-turbo ~800MB+ (ONNX q4) | First-load download, memory pressure, tab suspension on long jobs, no ANE access, Safari inconsistency |
| Web Speech API | Chrome routes audio to GOOGLE SERVERS by default. Chrome 138+ exposes on-device modes but support is uneven | 0 | Disqualified for this app unless on-device availability is verified per-session; silently cloud otherwise |

https://huggingface.co/docs/transformers.js , https://github.com/xenova/whisper-web

For a locally-run Mac app, in-browser inference buys nothing over a local backend that already has Metal and the ANE. Keep it only as a portable fallback.

## 4. Engineering the record-and-transcribe feature

- Capture: `navigator.mediaDevices.getUserMedia({audio:{channelCount:1, echoCancellation:true, noiseSuppression:true, sampleRate:48000}})` into `MediaRecorder`. Use `audio/webm;codecs=opus` (Chrome) with `audio/mp4` fallback (Safari). 32kbps mono Opus is plenty for ASR and yields ~15MB/hour.
- Chunking: call `recorder.start(5000)` so ondataavailable fires every 5s. IMPORTANT: only the first WebM blob has the header, so later blobs are not independently decodable. Either (a) accumulate and POST the full blob at stop, or (b) POST each chunk and always concatenate the header chunk server-side before decoding, or (c) use separate recorder sessions per chunk.
- Long sessions (60 min): do not hold an hour of audio only in memory. Append each chunk to IndexedDB or POST it immediately to a local temp file. Server-side, split on silence with VAD (Silero VAD, shipped in faster-whisper and available for whisper.cpp) into 30-120s segments; transcribe segments sequentially and store partial results after each. This gives resumability and progress for free.
- Streaming vs batch: use batch. Streaming Whisper needs overlapping windows and re-decoding, hurts accuracy, and a reflection app has no latency requirement. Offer optional live small.en captions as a comfort feature only.
- Progress: derive percentage from segments completed vs total audio duration; stream over SSE from FastAPI. whisper-cli prints timestamps per segment, so parse those.
- Failure halfway: persist a job record (id, source file path, segment list, per-segment status, partial text) in SQLite. On crash or restart, resume from the first incomplete segment. Always show the user the partial transcript rather than discarding it. Cap retries at 2, then surface the raw audio and let them retry manually.

## 5. Storage and privacy of the audio

Default: DISCARD the audio once the transcript is written and the user has seen it. Voice is biometric data; a recording of someone describing their mental health is the single most sensitive artifact this app can hold, and after transcription it has almost no incremental value. Text is searchable, editable, small, and far less identifying.

Recommendations:
- Write audio to a temp directory (`~/Library/Application Support/<app>/tmp`) with 0600 permissions, delete on successful transcription, and sweep orphans older than 24h at startup.
- Never write audio into the repo, into /tmp shared space, or anywhere iCloud Drive/Time Machine syncs by default.
- If a user opts in to keeping audio, encrypt at rest: per-recording AES-256-GCM key, key stored in the macOS Keychain, or rely on a dedicated encrypted APFS volume/FileVault plus explicit disclosure. Keep retention finite (e.g. 30 days) and offer one-click purge.
- Log no transcript content. Redact file paths in error reports. No telemetry on this path at all.
- Cloud fallback (if ever added) must be a per-recording explicit opt-in with a visible indicator, never a silent retry.

## 6. Diarisation

| Option | Notes |
|---|---|
| pyannote.audio 3.x | Best open accuracy; requires HF token and licence acceptance; runs locally on CPU/MPS; adds ~1-2x audio duration |
| whisperX | Whisper + pyannote + forced alignment; good word timestamps; heavier dependency stack |
| sherpa-onnx speaker diarisation | Lighter, ONNX, fully offline, decent for 2 speakers |
| Two microphones / push-to-talk | Zero ML, perfect labels, if the second speaker is a therapist or partner using the same machine |

Worth it? For a solo reflection app, no - skip it in v1. If two-person sessions become a real use case, the cheapest correct answer is separate channels or a manual speaker toggle in the UI; only reach for pyannote when you truly have a single mixed mic and need automatic labels.

## 7. Recommended architecture and phased path

Architecture: Next.js records with MediaRecorder (Opus/WebM, 5s chunks) -> POSTs to FastAPI on localhost -> FastAPI writes a 0600 temp file, ffmpeg-converts to 16kHz mono WAV, VAD-splits, runs whisper.cpp large-v3-turbo-q5_0 via subprocess per segment -> streams progress over SSE -> writes transcript to SQLite -> deletes audio. Everything binds to 127.0.0.1 only.

| Phase | Scope |
|---|---|
| 1 (days) | whisper.cpp CLI + ffmpeg + FastAPI subprocess, whole-file batch, base.en for fast iteration. Prove the loop. |
| 2 | Switch to large-v3-turbo-q5_0, add VAD segmentation, SQLite job table, SSE progress, resume-on-failure. |
| 3 | Audio lifecycle: temp-only by default, opt-in retention with Keychain-backed AES-GCM, purge UI, startup sweep. |
| 4 | Nice-to-haves: optional live small.en captions, MLX Whisper fallback if whisper.cpp build breaks, model picker in settings. |
| 5 (only if needed) | Diarisation via sherpa-onnx or pyannote; transformers.js WebGPU path for non-Mac portability. |

Sources: https://github.com/ggml-org/whisper.cpp | https://github.com/SYSTRAN/faster-whisper | https://github.com/argmaxinc/WhisperKit | https://github.com/ml-explore/mlx-examples/tree/main/whisper | https://developer.apple.com/documentation/speech | https://alphacephei.com/vosk | https://github.com/moonshine-ai/moonshine | https://huggingface.co/docs/transformers.js | https://github.com/pyannote/pyannote-audio | https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
