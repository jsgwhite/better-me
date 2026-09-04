# Voice Architecture & Full-Stack AI Engineering Learning

**Date:** 2026-09-02  
**Context:** `spike/voice-journal` POC completion  
**Subagent ref:** Task 1 (architecture review, deleg_a327105d)

---

## Why This Matters

Building a voice journal forced explicit choices about:
- Where computation happens (browser vs. local service vs. cloud)
- How data moves (across trust boundaries, through temporary storage, into durable history)
- What privacy means in practice (not just "encrypt" but "where does audio go")
- How failure modes differ when you add async I/O, subprocesses, and external binaries

This document captures the design thinking, not just the code. It is the "dream job" half of the spike — what a full-stack AI engineer needs to think about when audio, models, and user consent meet.

---

## Part 1: Browser Recording to Local Transcription

### The Architecture

```
┌─ Browser ─────────────────────────┐
│ MediaRecorder (getUserMedia)      │
│ Audio → WebM blob                 │
│ POST /api/transcribe              │
└──────────────────────┬────────────┘
                       ↓ multipart/form-data
┌─ Next.js Route Handler ───────────┐
│ 1. Write blob → 0600 temp file    │
│ 2. Call ffmpeg subprocess         │
│ 3. Call whisper-cli subprocess    │
│ 4. Parse JSON → Transcript type   │
│ 5. DELETE temp audio in finally() │
│ 6. Return {segments, audioDiscarded: true} │
└───────────────────────────────────┘
```

### Key Design Decisions

**1. Browser cannot invoke local binaries directly**

- Browser JavaScript runs in a sandbox for good reason.
- It cannot safely call `whisper-cli` or `ffmpeg` on the user's machine.
- **Solution:** Narrow capability bridge — a localhost service that *only* handles audio.
- The Next.js route handler in this POC is a working shortcut; production would use a separate FastAPI service for platform-agnostic safety.

**2. Complete blob before uploading (not streaming chunks)**

- Initial instinct: "stream 5-second WebM chunks to save latency."
- **Problem:** Individual WebM chunks may not have a valid container header and cannot be decoded independently.
- **Decision:** Upload the complete recording, then transcribe. Add chunking only with a deliberate concatenation strategy.
- Trade-off: Higher latency on upload, but deterministic decoding.

**3. Audio normalization — ffmpeg is not optional**

- Whisper.cpp expects 16 kHz mono PCM WAV.
- Browsers produce variable-MIME audio (opus-webm, aac-m4a, raw-pcm, depending on OS and browser).
- **ffmpeg is the adapter** — one-size-fits-most conversion.
- Command: `ffmpeg -i input.webm -ar 16000 -ac 1 -c:a pcm_s16le output.wav`
- This is **not** a nice-to-have; it is load-bearing for reliability.

**4. Subprocess safety (asyncio, not shell)**

```python
# Wrong (shell injection vector):
os.system(f"whisper-cli -m {model_path} {audio_file}")

# Right (arg array, no shell, timeout, error capture):
await asyncio.create_subprocess_exec(
    "whisper-cli", "-m", model_path, "-f", audio_file,
    "-l", "en", "-oj",
    stdout=asyncio.subprocess.PIPE,
    stderr=asyncio.subprocess.PIPE,
    timeout=30
)
```

- Always use `create_subprocess_exec` with an array, never `shell=True`.
- Capture stderr separately; never log audio or transcript in error messages.
- Exit-code checking; timeouts; JSON schema validation on output.
- Model path configured server-side, never accepted from the browser.

**5. Temporary audio must be deleted after success**

```ts
// In the route handler:
const audioPath = `/tmp/voice-${uuid}.webm`;
try {
  fs.writeFileSync(audioPath, blob, { mode: 0o600 });
  const transcript = await runWhisper(audioPath);
  return { segments: transcript.segments, audioDiscarded: true };
} finally {
  // Delete even if transcription fails
  if (fs.existsSync(audioPath)) {
    fs.unlinkSync(audioPath);
  }
}
```

- Permissions: `0o600` (owner read/write only, no group/other).
- Delete in `finally` block, not after success — guarantees cleanup on error.
- Record `audioDiscarded: true` so consumers know the audio is gone forever.
- Temp files belong in an app-specific directory, not `/tmp` shared with the OS (so crashes don't litter the filesystem).

---

## Part 2: Persistence & Append-Only History

### Why Append-Only?

Transcript editing is a common UX: *"I said the wrong word; let me fix it."*

**Naive approach:** Update the `transcript` field in place.
```sql
UPDATE turns SET content = 'corrected text' WHERE id = turn_id;
-- Problem: Original transcript is lost forever. If the user was wrong about what they said, you can't prove it.
```

**Better approach:** Keep original, record edits as revisions.
```sql
INSERT INTO turn_revisions (turn_id, edited_content, edited_at, editor_role) 
VALUES (turn_id, 'corrected text', now(), 'user');

-- Query the current state:
SELECT COALESCE(
  (SELECT edited_content FROM turn_revisions 
   WHERE turn_id = ? 
   ORDER BY edited_at DESC LIMIT 1),
  original_transcript
) AS current_content;
```

- Original transcript preserved.
- Edits are timestamped and attributed.
- Audit trail intact for safety/risk review.
- If a counsellor response was based on the original (wrong) transcript, the application can detect and regenerate.

### Schema for the POC

```sql
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at DATETIME,
  risk_level TEXT  -- escalation hint, set by app logic, not model
);

CREATE TABLE turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  role TEXT NOT NULL,  -- 'user' or 'assistant'
  source TEXT,         -- 'voice' or 'text' (for future text input)
  content TEXT NOT NULL,  -- current best-guess text
  original_transcript TEXT,  -- if voice, the raw whisper output
  transcript_id TEXT REFERENCES transcriptions(id),
  created_at DATETIME,
  FOREIGN KEY(session_id) REFERENCES sessions(id)
);

CREATE TABLE turn_revisions (
  id TEXT PRIMARY KEY,
  turn_id TEXT NOT NULL REFERENCES turns(id),
  edited_content TEXT NOT NULL,
  edited_at DATETIME,
  editor_role TEXT,  -- 'user' or 'system'
  PRIMARY KEY(turn_id, edited_at)
);

CREATE TABLE transcriptions (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  engine_id TEXT,  -- 'local-whisper', 'hosted-whisper', etc.
  json_output TEXT,  -- raw whisper.cpp JSON
  audio_duration_ms INT,
  created_at DATETIME
);
```

### The Binding: Transcript → Turn

When Whisper returns segments, the handler:
1. Joins segments into a single text: `transcript = segments.map(s => s.text).join(' ')`.
2. Inserts a new `turn` with `role='user'`, `source='voice'`, `content=transcript`.
3. Records `original_transcript = transcript` (initial assumption: Whisper is correct).
4. Stores the raw `transcriptions` row for audit.
5. Returns the turn to the UI, which renders it as editable.

When the user edits and saves:
- Insert a `turn_revisions` row (not an update).
- The UI re-queries and shows the edited content.
- The original is still retrievable for audits.

---

## Part 3: Deployment Changes (Local → Cloud)

### Problem: The Assumption Breaks

The POC assumes:
```
Browser → 127.0.0.1:5000 → my-machine:whisper-cli → transcript
```

When deployed to a production web server (AWS, Vercel, a data center), that localhost service does not exist. The server **cannot** invoke the user's Mac-local `whisper-cli`.

### Three Paths Forward

#### Path 1: Hosted Whisper Service

```
Browser → HTTPS web server → worker/GPU transcription service → transcript
```

**Pros:**
- Centralized; easy to version and scale.
- Works from any device (phone, public WiFi).

**Cons:**
- Audio leaves the user's device.
- Requires explicit consent UI ("Your audio will be sent to [provider] for transcription").
- Retention/deletion policy must be documented and enforced.
- Vendor dependency (pricing, uptime, terms changes).
- Regulatory: HIPAA, GDPR, or other consent requirements.
- Cost: $0.006–$0.03 per minute (Whisper API, AWS Transcribe, Google Cloud Speech, etc.).

**Implementation:**
- Create a new `Transcriber` implementation: `HostedWhisperTranscriber`.
- Add a manifest flag: `audioLeavesDevice: true`.
- Gate the engine selection: "Hosted transcription" checkbox only appears with a consent acknowledgment.
- **Never silently retry from local failure to cloud.** If local fails, fail. Retrying to cloud without telling the user violates the privacy contract.

#### Path 2: Installable Local Companion

```
Browser (any device) → HTTPS web server → local companion service → local whisper-cli
```

**Pros:**
- Audio stays on the user's device.
- Works offline (after initial model download).
- No per-minute vendor bill.

**Cons:**
- Installation burden (each user must install and keep a helper running).
- Platform-specific (Windows, Mac, Linux — each needs a build).
- Authentication: how does the browser prove it is talking to *this* user's local service and not another machine on the network?
- Updates: pushing a new Whisper model requires re-running an installer.
- Browser permissions: requires granting localhost access (mixed-content violations, CORS).

**Implementation:**
- Deploy a standalone Python/Go service (not bundled with the web app).
- Use a capability token or local IP check (not foolproof, but better than none).
- Add UI: "Set up local voice transcription" → download + install → verify connectivity.
- The web server detects "companion installed" and routes to localhost; otherwise falls back to hosted.

#### Path 3: In-Browser Inference (WebGPU/WASM)

```
Browser (WebGPU worker) → small Whisper model → transcript (all local, all client-side)
```

**Pros:**
- Fully offline and private.
- No external dependencies.
- Works on supported devices.

**Cons:**
- Large model download (100–500 MB for base to large Whisper).
- Slow inference on CPU (60–120 seconds for a 2-minute recording).
- Battery and memory hit.
- Browser compatibility: WebGPU is still experimental; fallback to WASM is slower.
- Requires user patience (progress UI, "this will take a while").

**Implementation:**
- Use `whisper.js` or similar Transformers.js port.
- Download model on first use (cache in IndexedDB).
- Show progress bar and estimated time.
- Graceful degradation: if the device is too slow, suggest hosted option.

---

## Part 4: Cost & Privacy Tradeoffs

| **Option** | **Per-Minute Cost** | **Privacy** | **Latency** | **Setup** |
|---|---:|---|---|---|
| **Mac-local whisper.cpp (POC)** | ~$0 (user's CPU) | ⭐⭐⭐⭐⭐ Best — audio never leaves | 15–60s | Requires model download |
| **Browser WebGPU** | ~$0 (user's GPU) | ⭐⭐⭐⭐⭐ Best — fully local | 30–120s | Model download, browser support |
| **Hosted CPU Whisper** | $0.006–$0.015/min | ⭐ Poor — leaves device | 5–10s | Simple, but audio upload required |
| **Hosted GPU Whisper** | $0.015–$0.05/min | ⭐ Poor — leaves device | 2–5s | Most expensive, fastest |
| **Paid transcription API** | Varies ($0.01–$0.10/min) | ⭐ Poor — vendor lock-in | Variable | Dependency on external vendor |

**For this project:** The POC default is **Mac-local whisper.cpp** — good quality, no per-minute bill, and consistent with the privacy-first design. Hosted Whisper only becomes necessary if you expect users on devices without a local helper or in environments (mobile apps, public terminals) where a companion service is not feasible.

---

## Part 5: Explicit Privacy Boundaries

These are not aspirational; they are load-bearing constraints:

### During Recording & Upload
- Audio is sent **only** to `127.0.0.1`; never to Supabase, analytics, Sentry, or monitoring.
- Temporary files have restrictive permissions (`0o600`, owner only).
- Request size limits prevent accidental uploads of large audio (max 30 MB, configurable).
- Localhost endpoints need origin checking and a per-install random token (not true auth, but prevents naive CSRF).

### During Transcription
- ffmpeg and whisper.cpp are invoked with `create_subprocess_exec`, not shell commands.
- Stderr is captured but never logged if it contains file paths or user content.
- Timeout is enforced (e.g., 30 seconds; audio longer than 1 hour fails with a clear message).

### After Transcription
- Audio file is deleted in a `finally` block, **not after success only**.
- The response includes `audioDiscarded: true` so the client knows the audio is gone forever.
- The transcript (text) is durable and stored in SQLite; the audio is not.
- If the user later edits the transcript, the original is preserved in `turn_revisions`, but the audio is still gone.

### For Counsellor Replies
- Counsellor text generation does **not** happen automatically after the user speaks.
- The user must explicitly request a reply (button: "Get counsellor response").
- Crisis detection runs **before** text generation (deterministic safety gate, not a model guardrail).
- If crisis indicators are detected, the reply is escalated to human resources instead of sent to the user.
- No trending or analysis is done on the session data without explicit consent.

### If Hosted Transcription is Added Later
- A new engine flag: `audioLeavesDevice: true`.
- A consent checkpoint: "You are about to send your audio to [provider]. [Read policy]."
- **Never silently retry from local failure to cloud.** If local fails, show the error and let the user choose.

### Transcript Storage Security
- Even with audio deleted, the transcript is sensitive mental-health data.
- SQLite file should have restrictive permissions (`0o600` on the server).
- Consider encryption at rest for future deployment (SQLCipher, or encrypted columns).
- Access logs and audit trails for any human review of session data.

---

## Part 6: Failure Modes & Boundaries

The system should distinguish these failure cases (not lump them together):

1. **Microphone permission denied** → "Grant microphone access in your browser settings"
2. **Unsupported recording MIME type** → "Your browser does not support WebM recording; try Chrome or Firefox"
3. **Recording interrupted or empty** (e.g., user stops after 0.1 seconds) → "Please record at least 2 seconds"
4. **Localhost service unavailable** → "Voice transcription is not set up. [Install guide]"
5. **Invalid or oversized audio** → "The audio file is too large (max 30 MB)"
6. **ffmpeg conversion failure** → "Audio format not supported; try a different browser"
7. **Model missing or incompatible** → "The Whisper model is missing; run `whisper download`"
8. **Whisper timeout or crash** → "Transcription took too long; please try again or split into shorter recordings"
9. **Whisper invalid JSON output** → "Unexpected format from transcription service (internal error)"
10. **Persistence failure** → "Could not save the transcript; please refresh and try again"
11. **Counsellor generation failure** → "Could not generate a response; try rewording your message"
12. **Browser TTS unavailable** → "Your browser does not support text-to-speech; transcript will be displayed instead"

**Rule:** Never return an empty transcript as success. Always preserve the raw audio as a recovery option if explicitly offered ("Download raw audio for troubleshooting"), but do not silently keep it on disk.

---

## Part 7: Full-Stack AI Engineer Learning Concepts

This spike is a compact exercise in:

### **1. Browser Media APIs & State Machines**
- `getUserMedia()` permission lifecycle.
- `MediaRecorder` MIME type negotiation.
- Blob assembly from recording events.
- Asynchronous state transitions (recording → uploading → transcribing → complete/failed).

### **2. Typed Frontend/Backend Contracts**
- JSON schema for Whisper output (segment array with `startMs`, `endMs`, `text`, `confidence`).
- API response shape: `{ segments: [...], audioDiscarded: true }`.
- The `Transcriber` interface as a seam (pluggable implementations: local, hosted, browser, mock).

### **3. Process Isolation & Safe Subprocess Execution**
- `asyncio.create_subprocess_exec` vs. shell (`os.system`).
- Argument arrays, not string interpolation.
- Timeout and signal handling.
- Capturing stderr independently (never log audio).

### **4. Model Serving vs. Model Invocation**
- **Serving:** A persistent service (API, model loaded once, multiple requests).
- **Invocation:** Spawn a process for each request (whisper.cpp batch mode).
- POC uses invocation (simpler, scales naturally with request count).
- Serving is needed when latency or throughput demands it.

### **5. Audio Normalization & Data Lifecycle**
- Audio is format-agnostic at input (WebM, AAC, etc.).
- ffmpeg is the normalization adapter.
- Temporary files have explicit lifecycle (creation → use → deletion).
- Permissions are restrictive at creation.

### **6. Append-Only Event & Versioned Data Models**
- Edits create new rows, not updates.
- Original data is preserved for audit.
- Timestamps and editor attribution.
- Queries select the latest version on read.

### **7. Privacy-by-Design & Consent-Aware Routing**
- Privacy is encoded in the data flow (localhost-only), not just claimed in a policy.
- Flags like `audioLeavesDevice` are part of the API contract.
- Consent checkpoints are in the UI, not hidden in settings.
- The default path is the private one; cloud is opt-in.

### **8. Failure Handling, Resumable Jobs & Observability**
- Failures are categorized (which step broke?).
- User-facing messages are distinct from logs.
- Logs do not include audio or transcript.
- Metrics (latency, size, model version) are recorded without content.

### **9. Safety Gates Outside the LLM**
- Crisis detection runs before text generation.
- Deterministic rules (keyword matching, intent classification) gate the model.
- The model cannot "jailbreak" the gate; it runs upstream.

### **10. Latency/Cost/Capability Tradeoffs**
- Local = free, private, slow, setup cost.
- Hosted = per-minute bill, faster, privacy cost, vendor dependency.
- Browser = free, private, slow on CPU, model download, limited compatibility.
- Routing tables choose the right tool for the user's constraints.

### **11. Evals for Counsellor Behavior (Not Subjective Demos)**
- An eval set of user transcripts (real or synthetic) with expected counsellor responses.
- Scored on: empathy (does it address the user's feeling?), refusal (does it escalate crisis?), hallucination (claims not supported by context?).
- A model can be fast and cheap but fail an empathy eval; the number reveals it.
- Shipping the model without evals means shipping a feature you do not understand.

---

## Part 8: The Bridge from POC to Phase 2

The POC is a vertical slice: recording → transcription → editing → speaking the reply.

**Phase 2 (durable voice sessions) adds:**
- Session/turn/revision schema (done in this POC for completeness).
- Timeout and orphan cleanup (if transcription hangs, detect and recover).
- Automated tests for each failure boundary (malformed audio, missing model, subprocess crash).
- Counsellor response gating (crisis detection deterministic rules before generation).
- Evals on the first few counsellor replies (do they sound like a reflection, not advice?).

**Phase 3 (deployment decision):**
- Choose hosted Whisper, local companion, or browser WebGPU.
- Build the installer and consent UI for the chosen path.
- Add cost accounting if hosted (track per-user spending, alert on overage).

---

## Closing: Why This Matters

Building voice-to-text feels simple: "record, send, get text back." But the simplicity hides:

- **Trust boundaries** (where is audio safe?).
- **Model operations** (when do you run compute, and on whose machine?).
- **Data lifecycle** (when is data deleted, and who can see it?).
- **Failure modes** (what breaks, and what do you tell the user?).
- **Regulatory reality** (audio is sensitive; treating it casually is a legal risk).

A full-stack AI engineer is one who sees all of these and makes them visible in the code and the UI, not hidden behind "we'll figure it out later."

The POC does that. It is not production code, but it is production-grade thinking.
