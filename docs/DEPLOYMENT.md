# Deployment

**Status:** reference. No deploy config exists in the repo yet (no Dockerfile,
`vercel.json`, or `fly.toml`); CI (`.github/workflows/gates.yml`) is test-only.

---

## 1. Local — everything for manual testing

### One-time

```bash
# Node 22+ (CI uses 22; 26 works locally).
cd web
npm install
```

That is the whole requirement for the **core demo** — no database, no keys, no
external services.

### Optional: the real microphone → Whisper path

Without these the "Microphone" button disables itself and "Sample input" still
works.

```bash
brew install ffmpeg whisper-cpp        # -> /opt/homebrew/bin/{ffmpeg,whisper-cli}
mkdir -p ~/models
curl -L -o ~/models/ggml-large-v3-turbo-q5_0.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
```

### Optional: a real (non-stub) session summary

```bash
# install the `opencode` CLI per its docs, then:
opencode auth login          # choose "OpenCode Go"
```

Without it the summary runs in **stub mode** (deterministic, no model).

### Run

```bash
cd web
npm run dev                                   # http://localhost:3000
BETTER_ME_SUMMARY_MODE=live npm run dev        # use the real summary model
npm run dev -- -p 3400                         # if localhost:3000 collides
```

### Test URLs

| URL | What |
|---|---|
| `/sessions/live` | the turn loop — **use localhost, not a LAN IP**, or the mic won't work |
| `/sessions/live?first=1` | first-session opening (orientation, no bridge) |
| `/sessions/live?summary=error` | the "notes didn't come back" path |
| `/sessions`, `/sessions/analysis` | list + chalk topic map / dashboard |
| `/sessions/sleep-session-5` | a fixture session with a real transcript |
| `/meditate` | the meditation feature |

### Gates

```bash
npm run gates      # tsc + honesty lint + vitest + playwright (builds a prod bundle)
npm run test:unit
npm run test:e2e
```

### Env vars (all optional, safe defaults)

```
BETTER_ME_LIVE_SESSION       on unless "off"
BETTER_ME_SUMMARY_MODE       "stub" (default) | "live"
BETTER_ME_PROSE_MODEL        opencode-go/glm-5.3
BETTER_ME_EXTRACT_MODEL      opencode-go/glm-5.3-flash
BETTER_ME_WHISPER            /opt/homebrew/bin/whisper-cli
BETTER_ME_WHISPER_MODEL      ~/models/ggml-large-v3-turbo-q5_0.bin
BETTER_ME_FFMPEG             /opt/homebrew/bin/ffmpeg
BETTER_ME_OPENCODE           opencode
```

---

## 2. Deploy — cheap testing host, current stack

**The app itself is trivial** — one Next.js app, no DB, no auth, no required
external service. The catch is two API routes that shell out to local binaries
(`whisper-cli` + `ffmpeg`; the `opencode` CLI) and carry a **loopback-only
guard** (they 403 any non-localhost Host). So there are two tiers.

### Tier A — demo only (recommended), ~$0

Mic disables itself, summary uses the stub, everything else works: setup step,
turn loop, scripted / ELIZA reflections, stub summary, all fixture screens,
`/meditate`.

1. Repo is on GitHub.
2. Vercel → Import Project → **root directory = `web/`**. Framework auto-detected.
3. Env vars: **none required** (optionally `BETTER_ME_LIVE_SESSION=off`).
4. Deploy. ~5 minutes.

Render / Netlify / Railway free tiers: root `web`, build `npm ci && npm run
build`, start `npm run start`.

### Tier B — with server-side Whisper + real summary, ~$5-7/mo

Needs a real container on a small VM (serverless can't hold a 600 MB binary +
model or run ffmpeg). **This does not exist yet — roughly half a day:**

1. `web/Dockerfile`: `node:22-slim` + `apt-get install -y ffmpeg` + build/install
   whisper.cpp + bake the ggml model + `npm ci && npm run build` +
   `CMD npm run start`. Image ~1 GB, needs >=1 GB RAM (model load).
2. Swap `session-summary/route.ts` from the `opencode` CLI shell-out to a plain
   `fetch` against an OpenAI-compatible endpoint with a key from env. (The CLI
   is not meant for headless servers.)
3. Relax `assertLoopback` in both routes — allow the deploy host, or gate with a
   `BETTER_ME_API_TOKEN` header.
4. Deploy the image to Fly.io (`fly launch` / `fly deploy`) or Render (Docker).
5. Env: `BETTER_ME_SUMMARY_MODE=live`, the LLM key, `BETTER_ME_WHISPER`,
   `BETTER_ME_WHISPER_MODEL`, the token. ~6 vars.

One Dockerfile, ~6 env vars, one small code change. Still a single service — no
DB, no orchestration.

---

## 3. Deploy — once Supabase is integrated (P0-real)

Spec: `docs/P0-SUPABASE.md`. The real step up.

| Adds | Detail |
|---|---|
| A Supabase project | Cloud-managed Postgres + Auth + Row-Level Security. Free tier fine for testing. You do not run or scale Postgres. |
| Schema migrations | SQL in `supabase/migrations/`, applied via `supabase db push`. Tables for users, interventions, sessions, turns, transcripts, summaries, longitudinal profiles — each with an RLS policy so account A can't read account B. |
| Auth | Supabase Auth (magic link or OAuth). Server routes verify the JWT; `@supabase/supabase-js` replaces the fixtures. |
| 3 env vars | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (safe in the client bundle), `SUPABASE_SERVICE_ROLE_KEY` (**server only** — G-P1 fails the build if it leaks). |

### Local dev with Supabase

```bash
brew install supabase/tap/supabase        # or: npm i -g supabase
supabase login

# Option A — cloud project: put URL + keys in web/.env.local
# Option B — local stack (needs Docker Desktop):
supabase start                            # Postgres + Auth + Studio in Docker
supabase db reset                         # migrations + seed

cd web && npm run dev
```

`web/.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co    # or http://localhost:54321 local
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

### Deploying with Supabase

1. Create the Supabase project (dashboard, free tier).
2. `supabase link --project-ref xxxx` then `supabase db push`.
3. Supabase → Auth settings → add the deploy domain to the redirect URLs.
4. Deploy the Next app as in Tier A/B, plus the 3 Supabase env vars.
5. CI: the gates need a test DB — a throwaway Supabase project or `supabase
   start` in the workflow.

Still one app service + one managed database. Supabase handles Postgres, auth,
and pooling.

---

## Complexity at a glance

| | Now (demo) | Now (full local-AI) | + Supabase |
|---|---|---|---|
| Services | 1 (Next) | 1 (Next in a container) | 1 (Next) + 1 managed (Supabase) |
| Docker needed | no | to build the image | only for *local* Supabase |
| Env vars | 0-1 | ~6 | ~4 |
| Persistent storage | none | none | managed Postgres |
| Auth | none | none | Supabase Auth |
| Cheapest host | Vercel free | Fly / Render ~$5 | Vercel free + Supabase free |
| Build-first | — | Dockerfile, opencode->HTTP swap, guard relax | migrations + RLS (a failing-test-first gate in the plan) |
