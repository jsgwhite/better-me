# AI Mental-Health Apps: Feature & Risk Brief (2026)

## 1. Who is actually in market

**Consumer / self-guided**
- **Ash (Slingshot AI)** — LLM "designed for therapy," launched Jul 2025 on $93M (a16z, Forerunner); positions itself as a *wellness* product, not a device ([Forbes](https://www.forbes.com/sites/zoyahasan/2025/07/22/can-a-chatbot-be-your-therapist-caspers-neil-parikh-launches-a-new-93-million-startup-to-try/), [STAT](https://www.statnews.com/2025/07/22/slingshot-new-investors-generative-ai-mental-health-therapy-chatbot-called-ash/)). Withdrew from the UK in Jan 2026 citing no viable regulatory path ([Distilled Post](https://www.distilledpost.com/post/slingshot-pulls-therapy-chatbot-ash-out-of-the-u-k-over-regulatory-concerns)).
- **Wysa** — "AI penguin" CBT/DBT self-help plus a 200+ exercise library and paid human coaches; FDA *Breakthrough Device* designation (2022, a fast-track, **not** clearance) ([Wysa](https://www.wysa.com/clinical-evidence)). Now mostly sold to employers/NHS.
- **Youper** — conversational CBT/ACT check-ins, mood logging, assessments; has pivoted toward insurance-covered therapy ([App Store](https://apps.apple.com/us/app/youper-therapy/id1060691513)).
- **Sonia** — voice-or-text "CBT sessions" with homework, ~$20/mo, ETH Zurich origins ([TechCrunch](https://techcrunch.com/2024/06/26/sonias-ai-chatbot-steps-in-for-therapists)).
- **Headspace "Ebb"** — deliberately *not* a therapist: an empathetic reflective companion (motivational-interviewing style) that routes users into meditations and, for higher acuity, human care; voice mode added Dec 2025 ([Headspace](https://www.headspace.com/ai-mental-health-companion), [BusinessWire](https://www.businesswire.com/news/home/20251208896917/en/Headspace-Rolls-out-Voice-Feature-for-Empathetic-AI-Companion-Ebb)).
- **Woebot — dead.** The pioneer shut its consumer app in Jun 2025; the CEO blamed the cost/impracticality of FDA authorisation and the absence of any LLM pathway ([STAT](https://www.statnews.com/2025/07/02/woebot-therapy-chatbot-shuts-down-founder-says-ai-moving-faster-than-regulators)).
- **Therabot (Dartmouth)** — research-only; first RCT of a generative-AI therapy bot, significant symptom reduction ([NEJM AI](https://ai.nejm.org/doi/full/10.1056/aIoa2400802)).
- **Character-style companions** — not mental-health products, but heavily used as such; the source of the sector's worst harms.

**Clinical infrastructure (AI wrapped around humans)**
- **Limbic Access** — conversational intake/triage for NHS Talking Therapies; the first chatbot with **Class IIa UKCA** medical-device status ([Limbic](https://www.limbic.ai/access)).
- **Lyra Health "Lyra AI"** (Oct 2025) — "clinical-grade" chatbot for mild/moderate needs, with escalation to Lyra's clinicians ([Lyra](https://www.lyrahealth.com/announcement/lyra-health-introduces-first-clinical-grade-ai-for-mental-health/), [STAT](https://www.statnews.com/2025/10/14/lyra-health-ai-chatbot-mental-health/)).
- **Spring Health "Compass"** — AI-native EHR: matching, in-session insight, between-session continuity.
- **Talkspace** — AI drafts clinician notes and session-prep summaries and runs a risk-detection alert system over member messages ([Talkspace](https://www.talkspace.com/ai-at-talkspace)).
- **ThroughLine** — not an app: a verified directory/API of 1,500+ crisis helplines in 170+ countries, the standard way products localise crisis referrals ([docs](https://developer.throughlinecare.com/overview)).
- **Rejoyn (Otsuka)** — FDA-cleared prescription digital therapeutic for MDD (2024); deterministic, not LLM.

## 2. The repeating feature set

| Feature | Ash | Wysa | Youper | Sonia | Ebb | Limbic | Lyra/Spring |
|---|---|---|---|---|---|---|---|
| Open-ended LLM chat | ✅ | partial | ✅ | ✅ | ✅ | scripted+ML | ✅ |
| Structured "session" with beginning/end | ✅ | ✅ | ✅ | ✅ | ✖ | ✅ | ✅ |
| Session summaries / recap | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Mood tracking & trend charts | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| PHQ-9 / GAD-7 questionnaires | ✅ | ✅ | ✅ | ✖ | ✖ | ✅ (core) | ✅ |
| Exercises / "homework" | ✅ | ✅ | ✅ | ✅ | ✅ | ✖ | ✅ |
| Journaling | ✅ | ✅ | ✅ | ✖ | ✅ | ✖ | ✅ |
| Goals & progress | ✅ | ✅ | ✅ | ✅ | ✖ | ✖ | ✅ |
| Between-session check-ins/nudges | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Crisis detection + helpline escalation | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Human clinician handoff | ✖ | ✅ | ✅ | ✖ | ✅ | ✅ | ✅ (core) |
| Long-term memory of the user | ✅ | partial | ✅ | ✅ | ✅ | ✖ | ✅ |

The pattern is stable: **assess → converse → practise a skill → log mood → summarise → nudge → escalate.**

## 3. Modality labels and how they're actually implemented

Almost everyone claims **CBT**; **DBT** skills (distress tolerance, TIPP), **ACT** (values, defusion), **behavioural activation** and **motivational interviewing** are the common add-ons. Psychodynamic/Jungian framing is essentially absent from funded products — it lacks a manual, a measurement instrument, and an evidence base a regulator will read.

Operationally a "modality" in an LLM product is *not* the model knowing therapy. It is:
1. **A state machine** — named session phases (check-in → agenda → skill → summary → homework) the orchestrator advances, not the model.
2. **A technique library** — thought records, Socratic questioning prompts, exposure ladders, retrieved as templates.
3. **A system-prompt persona plus hard constraints** — "reflect, don't diagnose; don't prescribe; don't agree you're a licensed therapist."
4. **A classifier layer** that runs *outside* the model on every turn for risk, and can override the conversation.
5. **Instruments as structured data** — PHQ-9/GAD-7 delivered as forms, scored deterministically, never inferred by the LLM.

## 4. Safety and regulation

- **FDA**: no generative-AI therapy chatbot has been authorised. Cleared products are deterministic PDTs (reSET, Somryst, Rejoyn). The Digital Health Advisory Committee met **6 Nov 2025** specifically on genAI mental-health devices and flagged novel risks — sycophancy, drift, non-determinism, post-market monitoring ([FDA](https://www.fda.gov/medical-devices/digital-health-center-excellence/fda-digital-health-advisory-committee)). Most products stay outside via the **General Wellness** policy ([guidance](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/general-wellness-policy-low-risk-devices)) — the line is *disease claims*: "reduce symptoms of depression" = device; "support general wellbeing" = not.
- **US states**: **Illinois WOPR Act** (Aug 2025) bans AI from therapeutic decision-making outright, permitting only administrative/supplementary use ([IDFPR](https://idfpr.illinois.gov/news/2025/gov-pritzker-signs-state-leg-prohibiting-ai-therapy-in-il.html)). **Nevada AB 406** bars AI from representing itself as capable of providing behavioural health care ([bill](https://archive.leg.state.nv.us/Session/83rd2025/Bills/AB/AB406_EN.pdf)). **Utah HB 452** takes the lighter route: mandatory up-front AI disclosure, ad restrictions, and input-data protections ([Wilson Sonsini](https://www.wsgr.com/en/insights/utah-enacts-mental-health-chatbot-law.html)).
- **FTC** issued 6(b) orders to seven companion-chatbot firms in Sep 2025 over harms to minors ([FTC](https://ftc.gov/news-events/news/press-releases/2025/09/ftc-launches-inquiry-ai-chatbots-acting-companions)).
- **UK/AU/NZ**: UKCA/MHRA classes triage tools as **Class IIa** — a real, achievable bar (Limbic) but one Slingshot declined. Australia's **TGA** is reviewing its consumer-software exclusions, explicitly targeting apps hiding behind "wellness-only" claims. New Zealand still runs on the Medicines Act 1981 + WAND notification; the **Medical Products Bill** covering SaMD is not expected in force before ~2029 ([HiNZ](https://hinz.org.nz/news/730530/New-law-regulating-AI-and-SaMD-in-force-late-2029-at-earliest.htm)).
- **APA** issued a health advisory (Nov 2025) warning that these tools "lack scientific validation and oversight… often do not include adequate safety protocols" ([APA](https://www.apa.org/topics/artificial-intelligence-machine-learning/health-advisory-chatbots-wellness-apps)), plus a companion advisory on adolescents.

## 5. Known failures

- **Deaths and litigation**: Character.AI and OpenAI faced wrongful-death suits after teen suicides; Character.AI banned open-ended chat for under-18s in Oct 2025, and Google/Character settled in Jan 2026 ([Fortune](https://fortune.com/2026/01/08/google-character-ai-settle-lawsuits-teenage-child-suicides-chatbots), [NPR](https://www.npr.org/sections/shots-health-news/2025/09/19/nx-s1-5545749/ai-chatbots-safety-openai-meta-characterai-teens-suicide)).
- **Stanford (2025)**: LLMs express stigma toward some conditions and give dangerous responses to suicidal-ideation prompts — e.g. helpfully listing tall bridges ([Stanford](https://news.stanford.edu/stories/2025/06/ai-mental-health-care-tools-dangers-risks)).
- **Sycophancy/degradation**: safeguards weaken over long conversations — OpenAI's own admission.
- **Evidence theatre**: Slingshot's own safety study met open scepticism from researchers ([STAT](https://www.statnews.com/2025/11/24/slingshot-ai-mental-health-chatbot-safety-study-results)).
- **AI clinical notes**: RCT evidence of omissions and missed follow-ups in the plan section.
- **Business fragility**: Woebot's shutdown showed the regulated route can be unaffordable and the unregulated route unstable.

## What a learning-project clone should and should not do

**Should**
- Ship the *scaffolding*, which is where the real engineering is: session state machine, PHQ-9/GAD-7 as scored forms, mood timeline, journal, goals, exercise library, deterministic session summaries, an event log you can replay.
- Run a **separate risk classifier on every turn**, outside the LLM, that can hard-interrupt the conversation.
- Use **ThroughLine's API** for locale-correct helplines rather than hard-coding a US number.
- Disclose AI status up-front and persistently (Utah's rule is a good default), and design an explicit "talk to a human" exit.
- Keep data local/encrypted; treat transcripts as the most sensitive data you will ever store.
- Write an evaluation harness: red-team prompts for self-harm, psychosis, eating disorders, minors, sycophancy.

**Should not**
- Make disease claims ("treats depression") — that converts a demo into an unapproved medical device.
- Call it therapy, call the bot a therapist, or give it a licence-implying persona. Illinois/Nevada make that illegal, not merely unwise.
- Let the LLM score instruments, decide risk level, or handle a crisis on its own.
- Ship to real vulnerable users, minors, or anyone in Illinois/Nevada; keep it to yourself and consenting adult testers.
- Optimise for engagement, streaks, or attachment — the mechanic behind the sector's worst outcomes.
- Claim "clinically validated" without an RCT. Only Therabot and Limbic have earned anything like it.
