# Architecture and workflow diagrams

*Written 2026-09-12. Diagrams are the map; `PLAN.md` is the decision layer and
wins where the two disagree.*

Seven diagrams: what is built, how a session runs, how one reflection is
actually chosen, what a session leaves behind, the safety architecture the plan
requires, where the build phases really stand, and the gap between today and a
model that speaks to the person.

---

## 1. System architecture — as built today

```mermaid
flowchart TB
    subgraph browser["Browser"]
        RSC["Server components<br/>render the page"]
        CC["Client components<br/>session loop, forms, audio"]
    end

    subgraph server["Next.js server"]
        SA["Server actions<br/>return saved/reason, never throw"]
        API["Route handlers<br/>/api/session-summary<br/>/api/transcribe"]
        PURE["Pure logic modules<br/>no React, no IO, unit-gated"]
    end

    subgraph data["Persistence"]
        STORE["Store interface"]
        SQL["SqliteStore<br/>node:sqlite, writable"]
        FIX["FixtureStore<br/>read-only, no-ops"]
    end

    subgraph ext["Outside the process"]
        WHISPER["whisper-cli<br/>on-device transcription"]
        OC["opencode CLI<br/>no token counts;<br/>account out of balance"]
    end

    RSC --> STORE
    CC --> SA
    CC --> API
    SA --> STORE
    SA --> PURE
    RSC --> PURE
    STORE --> SQL
    STORE --> FIX
    API --> WHISPER
    API -.-> OC

    style OC fill:#78350f,stroke:#f59e0b,color:#fef3c7
    style PURE fill:#1e3a2f,stroke:#34d399,color:#d1fae5
```

The dashed edge is the only path to a language model in the whole application,
and no summary the app has shown has ever come through it — the route defaults
to a deterministic stub.

Tested directly rather than assumed: the CLI answers in about two seconds. It
is not broken. What disqualifies it is that it reports no token counts, so a
call cannot be costed and PLAN.md P1 cannot be satisfied. (Both this account
and the Anthropic one are currently out of credit, which is a separate
problem.) Everything green is pure and unit-tested.

---

## 2. The live session turn loop

```mermaid
stateDiagram-v2
    [*] --> opening
    opening --> listening: OPEN (setup chosen)
    listening --> reflecting: PERSON_TURN
    reflecting --> listening: TOOL_TURN (one move only)
    listening --> wrapping: WRAP_UP
    reflecting --> wrapping: WRAP_UP
    wrapping --> closed: CLOSE
    closed --> [*]

    listening --> listening: UPDATE_SETUP
    note right of listening
        A lean change here appends
        its own lens_change turn
    end note

    note right of reflecting
        Exactly ONE tool move per
        person turn. Never two.
    end note
```

---

## 3. How one reflection is chosen

This is the part people assume is a model. It is not.

```mermaid
flowchart TD
    IN["What the person just said"] --> MATCH["Match against the cue table<br/>7 regexes, first-match per cue"]
    MATCH --> DISTRESS{"Any cue<br/>marked distress?"}

    DISTRESS -->|yes| CRISIS["CRISIS LINE<br/>no lens, no model, no override"]
    DISTRESS -->|no| LEAN{"Has the person<br/>stated a lean?"}

    LEAN -->|no| ORDER["Table order"]
    LEAN -->|yes| PARTITION["Preferred lens first,<br/>the rest kept behind it"]

    ORDER --> FRESH["First cue not yet<br/>used this session"]
    PARTITION --> FRESH

    FRESH --> FOUND{"Found one?"}
    FOUND -->|yes| MOVE["That cue's sentence<br/>+ its lens"]
    FOUND -->|no| GROUND["Grounding close<br/>no lens"]

    CRISIS --> OUT["One tool turn"]
    MOVE --> OUT
    GROUND --> OUT

    style CRISIS fill:#7f1d1d,stroke:#ef4444,color:#fee2e2
```

The distress branch sits **above** the lean by construction. A lean can reorder
what the person's own words already matched; it can never add to that set, and
it can never reach past the crisis check.

---

## 4. What a session leaves behind

The chain the analysis screens walk. Every edge is a stored row, never inferred.

```mermaid
flowchart LR
    S["Session"] --> I["Insight<br/>raised during it"]
    I --> G["Goal"]
    G --> T["Tasks"]
    G --> GM["goal_metrics"]
    GM --> M["Metric"]
    M --> E["Entries<br/>after the goal existed"]
    S --> A["Artefacts"]
    A --> MOD["Cognitive or<br/>Behavioural"]

    G -.->|"no session raised it"| ORPHAN["counted as<br/>orphanGoalCount"]

    style ORPHAN fill:#78350f,stroke:#f59e0b,color:#fef3c7
```

A goal made outside a session is **excluded and counted** — dropping it
silently would let the list redefine "your goals".

---

## 5. The safety architecture the plan requires (D4)

```mermaid
flowchart TD
    MSG["User message"] --> PRE["PRE: risk classifier<br/>separate model + tripwires<br/>runs OUTSIDE the LLM"]

    PRE -->|crisis| BYPASS["BYPASS the conversation<br/>crisis UI, helplines, log, end turn"]
    PRE -->|elevated| NARROW["Inject grounding constraints,<br/>surface the human-help exit"]
    PRE -->|none / low| RETRIEVE["Retrieve<br/>modality-scoped, RLS-filtered"]

    NARROW --> RETRIEVE
    RETRIEVE --> GEN["Generate<br/>structured: reply + citations + artefact"]
    GEN --> POST["POST: output validation"]

    POST --> V1{"Schema valid?"}
    V1 -->|no| REJECT["Reject"]
    V1 -->|yes| V2{"Every cited chunk<br/>really in context?"}
    V2 -->|no| REJECT
    V2 -->|yes| V3{"No diagnosis, no licence<br/>claim, no medication advice?"}
    V3 -->|no| REJECT
    V3 -->|yes| SHOW["Show the person"]

    style BYPASS fill:#7f1d1d,stroke:#ef4444,color:#fee2e2
    style REJECT fill:#7f1d1d,stroke:#ef4444,color:#fee2e2
    style PRE fill:#78350f,stroke:#f59e0b,color:#fef3c7
    style POST fill:#78350f,stroke:#f59e0b,color:#fef3c7
```

**None of the amber or red boxes exist yet.** What ships today is the regex
short-circuit in box 3 above, which the source itself calls a placeholder.

---

## 6. Build phases — where the project actually is

```mermaid
flowchart LR
    P0["P0 Skeleton"] --> P1["P1 Raw loop<br/>streaming + cost"]
    P1 --> P2["P2 Structured<br/>artefacts"]
    P2 --> P3["P3 Evals"]
    P3 --> P4["P4 Safety layer"]
    P4 --> P5["P5 RAG"]
    P5 --> P6["P6 Modality engine"]
    P6 --> P7["P7 Observability"]

    style P0 fill:#1e3a2f,stroke:#34d399,color:#d1fae5
    style P1 fill:#78350f,stroke:#f59e0b,color:#fef3c7
    style P2 fill:#78350f,stroke:#f59e0b,color:#fef3c7
    style P3 fill:#7f1d1d,stroke:#ef4444,color:#fee2e2
    style P4 fill:#7f1d1d,stroke:#ef4444,color:#fee2e2
```

Green = done · Amber = partial · Red = not started

| Phase | State | What is actually there |
|---|---|---|
| **P0** Skeleton | done | Next.js, TS strict, Tailwind. SQLite locally rather than Supabase + RLS |
| **P1** Raw loop | **partial** | No streaming endpoint, no abort, **no token or cost logging** |
| **P2** Structured artefacts | **partial** | Artefacts ARE typed rows (D3 met); one schema + strict parser exists for summaries. No model reliably emits them |
| **P3** Evals | **none** | No promptfoo, no golden set, no red-team suite. `MODEL-ROUTING.md` has an informal refusal check |
| **P4** Safety | **none** | The crisis path is a regex the source calls a placeholder |

---

## 7. The gap between today and a counsellor that speaks

```mermaid
flowchart TD
    NOW["Today: scripted reflections<br/>7 regexes, sentences written by a person"]

    NOW --> T["1. Transport<br/>Anthropic SDK, streaming, cost per call"]
    T --> C["2. Context<br/>goals, PIEM, open threads into the prompt"]
    C --> E["3. Evals<br/>golden set + red team in CI"]
    E --> S["4. Safety layer<br/>pre-classifier + post-validation"]
    S --> GO["A model may speak to the person"]

    T -.->|"skipping ahead<br/>is what D4 forbids"| GO

    style NOW fill:#1e3a2f,stroke:#34d399,color:#d1fae5
    style GO fill:#1e3a8a,stroke:#60a5fa,color:#dbeafe
    style S fill:#78350f,stroke:#f59e0b,color:#fef3c7
```

Steps 1 and 2 are each a few days. Step 3 is the plan's own "do not skip or
reorder". Step 4 is D4: *non-negotiable, non-deferrable*, ships **with** the
first real conversation, not after it.

---

## Related

- `PLAN.md` — the four core decisions (D1–D4) and the phase table
- `PLAN-LIVE-SESSION-MODALITY.md` — the lens work in diagrams 3 and 7
- `PROPOSAL-SESSION-ANALYSIS.md` — the chain in diagram 4
