# Visual Summaries for a CBT Reflection App — Design + Technical Brief

## 1. Which visual formats actually help reflection

The test for every artefact: **does it show the person something they could not hold in their head, in a form they can check against their own memory?** If it only decorates, cut it.

| Format | Verdict | Why |
|---|---|---|
| **Mood timeline** (ratings over time, with session markers) | **Build first** | Cheap, honest, directly answers "am I different than a month ago?". Must show sparse/missing data as gaps, never interpolate. |
| **Thought-record before/after intensity delta** (slopegraph / dumbbell) | **Build** | The single most CBT-native visual. Belief-in-thought and emotion intensity pre/post restructuring is exactly what the thought record already captures. One line per record; no aggregation lies. |
| **Cognitive-distortion frequency** (horizontal bar, counts) | **Build, carefully** | Genuinely useful for pattern insight ("catastrophising is 40% of my records"). Risk: labels feel like diagnosis. Frame as "labels you or the assistant tagged", allow edit/removal, show n. |
| **Five-areas / "hot cross bun" formulation** (situation → thought / emotion / body / behaviour) | **Build** | Fixed 4–5 node layout, no layout algorithm needed. The core CBT teaching diagram; per-record instance is more useful than a generic one. See [Padesky & Mooney five-areas](https://www.psychologytools.com/resource/cross-sectional-formulation/). |
| **Beck's cognitive model as a diagram** (core belief → assumptions → automatic thoughts → reactions) | **Build later** | Valuable but requires longitudinal data and inference the app should be humble about. Ship only when user has authored/confirmed the belief content themselves. |
| **Longitudinal formulation / case conceptualisation** | **Defer** | Clinically powerful, but generating it from LLM inference edges toward formulation-as-clinical-act. Offer as a user-authored canvas, not an auto-generated claim. |
| **Sankey: trigger → thought → emotion → behaviour** | **Skeptical** | Looks impressive, reads poorly. Sankey needs high-volume, cleanly-categorised flows; therapy data is low-n and free-text. With 12 records it's noise with a nice gradient. Revisit at n>100 with a controlled taxonomy. |
| **Emotion wheel** (Plutchik/Geneva) | **Input widget, not summary** | Excellent as a *picker* to improve labelling granularity. As an output visual it's mostly decorative — radial encodings are hard to compare. |
| **Session-theme word clouds** | **Do not build** | Area encodes nothing reliable, font metrics distort size, no ordering, no accessibility story, and frequency ≠ importance. A ranked bar list of themes is strictly better and honest. Well-documented critique: [Harris, "Word clouds considered harmful"](https://www.niemanlab.org/2011/10/word-clouds-considered-harmful/). |

Honesty constraints that follow from the product's no-gamification rule: no streaks, no "progress" framing on a mood line, no trend arrows without confidence, no celebratory colour on a downward mood. Show n and date range on every chart. Prefer "here is what you recorded" over "here is how you're doing".

## 2. Getting an LLM to emit a reliable diagram

| Approach | Failure modes | Robustness |
|---|---|---|
| **Mermaid text** | Invalid syntax on quotes/parens/newlines in user text; silent parse failure; no layout control; long labels overlap | Low–medium. Fine for internal/dev, risky user-facing |
| **Raw SVG** | Hallucinated coordinates, overlapping text, unescaped content, XSS surface, non-deterministic between runs | Low. Avoid |
| **D3 config / JS** | Executing model-authored code = unacceptable | Reject |
| **Vega-Lite spec** | Actually decent: declarative, schema-validated, model has seen lots of it — but the model can still pick bad encodings and you inherit a large runtime | Medium–high for exploratory charts |
| **Validated structured JSON → your renderer** | Model can emit wrong *content*; but never wrong *layout* | **High — recommended** |

**Argue for: model emits validated JSON, deterministic code renders.** The reason is separation of responsibility. The LLM is good at *semantic extraction* ("which of these five slots does this sentence fill?") and bad at *spatial reasoning* (where does this box go so nothing overlaps?). Give it only the first job.

Concretely:

1. Define a Zod schema per artefact (`FiveAreasFormulation`, `ThoughtRecordDelta`, `ThemeRanking`).
2. Use structured outputs / tool-calling so the provider constrains generation to the schema ([OpenAI structured outputs](https://platform.openai.com/docs/guides/structured-outputs), [Anthropic tool use](https://docs.anthropic.com/en/docs/build-with-claude/tool-use)).
3. Validate server-side with Zod anyway — schema-conformance ≠ semantic validity. Check enum membership against your distortion taxonomy, string lengths (truncate labels at render-safe lengths), numeric ranges (0–100), and referential integrity (every edge references an existing node id).
4. On validation failure: one repair round-trip with the error text, then fall back to a text list. Never render partial garbage.
5. Render with React components you wrote. Layout is fixed, tested, and identical every run — which also makes the output *diffable* and screenshot-testable.

The secondary win: this is the pattern the developer wants to learn. "LLM as typed function returning a domain object" generalises far beyond charts.

Allow one exception: for *free-form exploratory* charts during development, Vega-Lite is a reasonable middle ground because the spec is JSON-schema-validated ([vega-lite.github.io](https://vega-lite.github.io/)).

## 3. Rendering libraries for Next.js/React (2026)

| Library | Approx. bundle | SSR / RSC | A11y | Control | Verdict here |
|---|---|---|---|---|---|
| **Recharts** | ~90–110 kB gz | Renders SVG, works in client components; RSC-hostile | Basic; needs manual ARIA | Medium — fights you on custom layouts | Fine for the mood line if you want speed |
| **visx** (Airbnb) | ~15–40 kB gz (pick-your-primitives) | Excellent — pure SVG, easy to render server-side | You own it, so you can do it right | High | **Recommended** for bespoke CBT visuals |
| **Nivo** | Heavy (~150 kB+) | Has server-side story but bulky | Decent defaults | Medium | Overkill |
| **Observable Plot** | ~60–90 kB gz | Needs DOM; awkward in RSC | Limited | Medium–high | Great for prototyping, not shipping |
| **D3 direct** (d3-scale, d3-shape only) | ~5–15 kB gz | Perfect — scales/paths are pure functions | Full control | Maximum | **Recommended** paired with hand-written SVG |
| **Mermaid** | ~500 kB+ | Client-heavy | Poor | Low | No |
| **Server-side SVG, zero client JS** | 0 kB | Native RSC | Full control | Maximum | **Recommended for formulation diagrams** |

**Recommendation:** `d3-scale` + `d3-shape` (or visx primitives) emitting SVG from React Server Components. Charts become static SVG in the HTML payload — no hydration, no layout shift, instant print/PDF export, and trivially screenshot-testable. Add interactivity only where it earns its place (tooltip on the mood timeline).

## 4. Accessibility

- **Never colour alone.** Encode with position, shape, direct labels, and text. Colour is the redundant channel, not the primary one.
- **Colour-blind-safe palettes**: Okabe–Ito 8-colour ([jfly.uni-koeln.de/color](https://jfly.uni-koeln.de/color/)), ColorBrewer ([colorbrewer2.org](https://colorbrewer2.org/)). Avoid red/green for worse/better — in this domain avoid valenced colour entirely; use neutral blues/greys so the chart doesn't editorialise.
- **Contrast**: WCAG 2.2 requires 3:1 for non-text graphical objects ([W3C SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)).
- **Screen-reader meaningfulness**: an SVG `<title>` alone is not enough. Ship (a) `role="img"` + concise `aria-label`, (b) a `<figcaption>` giving the actual takeaway in words ("7 mood ratings, 2 Mar–14 Apr, range 3–7, no clear trend"), and (c) a **visually-available data table** behind a `<details>` toggle — the table *is* the accessible alternative and also helps everyone. See [WAI complex images tutorial](https://www.w3.org/WAI/tutorials/images/complex/) and [Highcharts a11y guidance](https://www.highcharts.com/docs/accessibility/accessibility-module).
- **Motion**: respect `prefers-reduced-motion`; no entrance animations on emotional data.
- Because a deterministic renderer produces the SVG, you can *generate the alt text and the data table from the same validated JSON* — the accessible version is guaranteed consistent with the picture.

## 5. Multimodal: what vision LLMs can and cannot do (2026)

| Task | Reliability | Guidance |
|---|---|---|
| Printed/scanned handout → text | High (~95%+ clean scans) | Good use case. Still show extracted text for user correction |
| Photographed **hand-written** worksheet | Medium; highly variable by handwriting, lighting, skew | Never auto-commit. Treat as a draft: extract → present editable form → user confirms before it becomes an artefact |
| Reading numbers/checkboxes from a form grid | Medium-low; column/row misalignment is a classic failure | Ask for structured JSON with per-field confidence; flag low-confidence fields for review |
| Describing a user-shared image of personal significance | Good at literal description; **unreliable at emotional inference** | Describe what is visible, never assert what it means to the user. Ask, don't diagnose |
| Reading a chart image back | Mediocre | Don't build round-trips through images; keep the JSON |

Honest limits to state in-product: OCR of handwriting is assistive, not authoritative; the app should never silently create a mood rating or thought record from a photo. Failure is often *confident* — the model returns plausible wrong numbers rather than an error, so per-field confidence plus mandatory human confirmation is the only safe pattern. Also: images of worksheets are sensitive personal data — decide explicitly whether they're stored in Supabase Storage, retained, or discarded after extraction.

## 6. Concrete recommendation — build order

| # | Artefact | Data needed | Rendering |
|---|---|---|---|
| **1** | **Thought-record before/after slopegraph** | Per record: emotion label, intensity pre (0–100), intensity post, belief-in-thought pre/post, timestamp | RSC → static SVG via `d3-scale`. No LLM in the render path — this data is already typed. Ships the fastest and is the most clinically meaningful |
| **2** | **Mood timeline with session markers** | Mood ratings (value, timestamp, optional note), session dates | RSC → static SVG, `d3-scale` + `d3-shape`. Gaps rendered as gaps. Client tooltip only |
| **3** | **Five-areas formulation diagram (per record/session)** | Validated JSON: `{situation, thoughts[], emotions[{label,intensity}], physical[], behaviours[]}` | **LLM emits Zod-validated JSON → fixed-layout React SVG component.** This is the flagship learning exercise: structured output, validation, repair loop, deterministic render |
| **4** | **Ranked theme + distortion frequency bars** | Counts of user-confirmed distortion tags and themes over a date range, with n | Plain SVG/HTML bars, server-rendered. Explicitly *not* a word cloud |

Deferred: sankey, longitudinal Beck conceptualisation, emotion-wheel summaries. Revisit when data volume and a controlled taxonomy justify them.

Cross-cutting rules: every artefact carries n, date range, and a `<details>` data table; palettes are neutral and Okabe–Ito-derived; no trend claims without stating the method; every LLM-derived element is labelled as such and user-editable.
