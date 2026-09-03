# better-me — multi-metric session dashboard spec

## 1. Metric → visualisation map

| # | Metric | Chart type | X axis | Y axis | Primitive |
|---|---|---|---|---|---|
| 1 | Mood at end of session | Line + visible point markers, broken at gaps | Session end date (time) | Mood 1–10, fixed domain | `Cartesian` + `PathSeries` |
| 2 | Session length (minutes) | Bar (chronological); histogram as second view at n≥15 | Session date (ordinal) | Minutes, 0-based | `Cartesian` + `RectSeries` |
| 3 | New issues/themes per session | Lollipop | Session date (ordinal) | Count, integer ticks | `Cartesian` + `RectSeries`(1px) + `PointSeries` |
| 4 | Issues resolved vs open | Stacked bar per month; dumbbell for per-issue raised→resolved | Month / issue | Count / date | `Cartesian` + `RectSeries` / `PointSeries` |
| 5 | Session frequency & gaps | Calendar heatmap (primary) + strip plot of gap lengths | Week × weekday / gap in days | — | `CalendarGrid` (own) + `Cartesian`+`PointSeries` |
| 6 | Audio recording length | Dot/strip plot with median rule; histogram at n≥20 | Duration (minutes) | jitter only | `Cartesian` + `PointSeries` |
| 7 | Session 'weight'/seriousness | Step chart (step-after) | Session date (time) | Ordinal 1–5, fixed | `Cartesian` + `PathSeries` |

## 2. Per-metric justification

**1. Mood over time.** Shape: ordered observations on a bounded ordinal scale; the question is trend, not magnitude. Line encodes both value (position on a common scale — Cleveland/McGill's most accurate channel) and ordering. Y domain is pinned to 1–10 always: auto-scaling turns a 5→6 wobble into a cliff, which in a CBT context is actively harmful. Missing data: never interpolate. Break the path wherever a session has no mood, or where the date gap exceeds 2× the median interval; render orphaned points as unconnected dots. Caption states `n = 21 of 24 sessions have an end mood`.
aria-label: "Line chart. End-of-session mood on a 1 to 10 scale for 21 of 24 sessions, 4 March to 2 September 2026. Values range 3 to 8, median 6, with a gradual rise since June. 3 sessions have no mood recorded and appear as gaps in the line. Exact values are in the data table below."

**2. Session length.** Shape: a magnitude per discrete event. Bars are right because length is a count-like quantity with a meaningful zero, and bar length is judged by position/length — the two top-ranked channels. A line would imply a continuous quantity flowing between sessions, which it isn't. Y must start at zero (truncating a bar axis misstates ratios). Missing: a session with no recorded duration gets a hatched zero-height slot with a dashed outline, not a gap and not a zero — absence and 0 minutes are different claims. At n≥15 offer a toggled histogram (x = minutes bucketed in 10-min bins, y = session count) to answer "how long is a typical session".
aria-label: "Bar chart. Length in minutes of 24 sessions in date order, 4 March to 2 September 2026. Shortest 12 minutes, longest 58, median 34. 2 sessions have no duration recorded and are drawn as empty hatched slots."

**3. New issues/themes raised per session.** Shape: small integer counts, often 0–4, frequently zero. Lollipop over bar: with small counts, fat bars create huge ink for a value of 1 and make zeros ambiguous; the stem+dot reads the same position but keeps the zero row legible. Y has integer ticks only. Missing: a session whose themes were never coded shows an open (unfilled) circle at the axis with a footnote — visually distinct from a filled dot at 0.
aria-label: "Lollipop chart. Count of new issues or themes raised in each of 24 sessions. Most sessions raise 0 or 1; the maximum is 4, on 12 May. 1 session is uncoded and shown as a hollow marker."

**4. Issues resolved vs still open.** Two questions, two charts. Composition over time → stacked bar per month (x = month, y = issue count, segments resolved/open) because the part-to-whole and the total both matter and months are the natural cohort. Segments are distinguished by fill pattern (solid vs diagonal hatch) plus a direct text label on each segment, so colour is never the only signal. Per-issue duration → dumbbell (y = issue title, x = date; left dot = raised, right dot = resolved), which reads time-to-resolution as bar length. Open issues get an arrowhead running to "today" plus the literal word "open", never a phantom endpoint.
aria-label (stacked): "Stacked bar chart. Issues by month, split into resolved and still open, March to September 2026. 31 issues total: 18 resolved, 13 open. July has the most open issues, 5."

**5. Sessions over time / gaps.** Shape: event occurrences in calendar time, where absence is the signal. A calendar heatmap makes gaps physically visible as empty cells — no other form shows non-events. Use a 3-step luminance ramp *plus* a glyph (empty / single dot / double dot) so it survives greyscale and colour-blindness, and never let one intense week dominate the ramp. Pair it with a strip plot of inter-session gaps in days (x = gap length, one tick per interval, median rule drawn) which answers "am I drifting?" precisely. Missing data is not a concept here — a blank day means no session, and the caption says exactly that.
aria-label: "Calendar heatmap. 24 sessions across 26 weeks, 4 March to 2 September 2026. Longest gap without a session is 19 days, ending 8 June. Median gap 7 days. Empty squares are days with no session."

**6. Audio recording length.** Shape: a one-dimensional distribution, usually n<30. A dot/strip plot shows every observation — no binning decisions, no implied density the data can't support — with a median rule and quartile ticks. Only at n≥20 does a histogram (x = minutes, y = count) become honest. Never a box plot at low n: it hides that five points made the box. Recordings that failed to save appear in the caption as a count, not on the axis.
aria-label: "Strip plot. Duration of 19 audio recordings, one dot per recording. Range 2 to 41 minutes, median 11. 5 sessions have no recording. Values listed in the table below."

**7. Session weight/seriousness.** Shape: an ordinal 1–5 rating that persists between sessions rather than varying continuously. A step chart (step-after) states "this was the level from this session until the next", which is truthful about a discrete rating; a smooth line would invent intermediate seriousness. Y = the five named levels, drawn as labelled bands, not bare numbers. Missing: hold no value — break the step and shade the interval light grey with an "unrated" legend entry.
aria-label: "Step chart. Session weight rated 1 to 5, held between sessions, across 24 sessions. Most sessions rate 2 or 3; two sessions rate 5, on 12 May and 3 August. 1 unrated period is shown shaded."

## 3. (a) Metric registry types

```ts
export type ChartKind =
  | 'line' | 'step' | 'bar' | 'lollipop'
  | 'stackedBar' | 'dumbbell' | 'strip' | 'histogram' | 'calendar';

export interface Datum {
  t: Date;
  v: number | null;              // null = genuinely missing, never 0
  t2?: Date;                     // dumbbell endpoint
  parts?: Record<string, number>;// stacked segments
  label?: string;
}

export interface SeriesSummary {
  n: number; missing: number; min: number; max: number;
  median: number; first: Date; last: Date;
}

export interface MetricDef {
  id: string;                    // URL slug, e.g. 'mood'
  title: string;
  unit: string;
  kind: ChartKind;
  x: { scale: 'time' | 'ordinal' | 'linear'; format: (t: Date) => string };
  y: {
    domain: [number, number] | 'zeroToMax';  // never 'auto' for ratings
    integerTicks?: boolean;
    bandLabels?: readonly string[];
    format: (v: number) => string;
  };
  extract: (rows: SessionRow[]) => Datum[];
  minN: number;                              // below → table only
  ariaLabel: (s: SeriesSummary, d: Datum[]) => string;
  missingNote: (s: SeriesSummary) => string | null;
  table: { columns: readonly string[]; row: (d: Datum) => readonly string[] };
}

export const METRICS = {
  mood: moodMetric, length: lengthMetric, newThemes: newThemesMetric,
  resolution: resolutionMetric, frequency: frequencyMetric,
  audio: audioMetric, weight: weightMetric,
} as const satisfies Record<string, MetricDef>;

export type MetricId = keyof typeof METRICS;
export const isMetricId = (s: string | undefined): s is MetricId =>
  !!s && s in METRICS;
```

Adding a metric = one object literal + one registry key. `<MetricChart def={METRICS[id]} rows={rows} />` switches once on `def.kind`; caption, n-statement, aria-label and raw table are generated from the def, so the invariants (state n, expose table, non-colour signal) cannot be forgotten per-chart.

## 3. (b) Shared vs separate primitives

One `<Cartesian>` primitive owns the viewBox, margins, scale functions (`scaleLinear`, `scaleTime`, `scaleBand` — ~40 lines, no d3), gridlines, axes and the focus/`<title>` plumbing. On top of it, three tiny series components cover six of nine kinds:

- `PathSeries` (line, step — same points, different path command generator: `L` vs `H`/`V`)
- `RectSeries` (bar, histogram, stackedBar, lollipop stems — all are x/y/width/height from a band scale; stacking is just a running offset)
- `PointSeries` (strip, lollipop heads, dumbbell endpoints, mood markers)

Dumbbell = `PointSeries` twice plus a connector, so it is a 20-line composition, not a primitive. **Calendar heatmap is the one genuine outlier**: it is a 2-D grid keyed on ISO week × weekday, not a continuous scale, so it gets its own `CalendarGrid` component sharing only the legend, caption and table wrappers. Resist folding it into `Cartesian` — the abstraction would cost more than the duplication.

## 3. (c) Zero-library, server-rendered SVG + the dropdown

All charting math runs at request time in an RSC: query sessions, run `def.extract`, compute the summary, emit `<svg viewBox="0 0 640 240" role="img" aria-label={def.ariaLabel(summary, data)}>` with plain elements. Ship zero chart JS.

**Recommendation: URL search params, not a client island for state.** `/sessions?metric=mood` — `page.tsx` reads `searchParams`, validates with `isMetricId` (falling back to `'mood'`), and renders the matching chart server-side. The only client code is a ~15-line `<MetricPicker>` island: a real `<form method="GET">` containing a `<select name="metric">` with a `<noscript>`-friendly submit button, progressively enhanced with `useRouter().replace()` on `onChange`.

Trade-off in App Router terms: `searchParams` makes `page.tsx` dynamic, so each switch is a server round-trip (a partial RSC payload, not a full document — typically 5–20 KB and imperceptible on same-region data). In exchange the selected metric is shareable, bookmarkable, back-button-correct, and survives refresh; no chart data or scale code ever enters the bundle. The client-island alternative — fetch all seven metrics, hold `useState`, render client-side — makes switching instant but pulls every series plus all the SVG generation code into the ~459 KB budget and loses deep-linking. For a reflection app where the user changes metric a handful of times per visit, latency is the cheaper cost. Keep the chart region inside `<Suspense key={metric}>` with a fixed-height skeleton so the layout never jumps.

## 3. (d) Honest small-n

A line through two points is a claim about a trend that two points cannot support. Rules, enforced by `def.minN`:

- **n = 0:** no chart frame at all. "No sessions recorded yet."
- **n = 1:** a single labelled value in text plus the raw table. No axes.
- **n = 2:** **no connecting line, no trend language.** Render the two values as dots on the correct axes with their dates and the literal difference ("6 → 4, down 2, 11 days apart"), and the sentence "Two sessions is not a trend." A slopegraph is the only acceptable connected form here, because its semantics are explicitly "two states compared", not "a trajectory".
- **n = 3–5:** draw the chart, suppress any median/quartile/rolling-average annotation, and show the badge "Based on 5 sessions."
- **n ≥ 6:** full chart with summary statistics.

Across every state the raw `<table>` renders (visually collapsed under a `<details>` but always in the DOM), and every caption carries the literal n and the missing count. No streaks, no badges, no progress bars — the dashboard describes, it does not reward.

## Sources

- Cleveland & McGill, *Graphical Perception* (1984) — channel accuracy ranking: https://www.cs.ubc.ca/~tmm/courses/cpsc533c-04-spr/readings/cleveland.pdf
- Heer & Bostock, *Crowdsourcing Graphical Perception* (CHI 2010) — replication incl. luminance/area: https://vis.stanford.edu/files/2010-MTurk-CHI.pdf
- Munzner, *Visualization Analysis and Design* — task/data-shape → idiom: https://www.cs.ubc.ca/~tmm/vadbook/
- Few, *Save the Pies for Dessert* — encoding choice, part-to-whole: https://www.perceptualedge.com/articles/visual_business_intelligence/save_the_pies_for_dessert.pdf
- Wilke, *Fundamentals of Data Visualization* — small-n distributions, axis truncation: https://clauswilke.com/dataviz/
- W3C WAI, *Complex Images* — chart alt-text patterns: https://www.w3.org/WAI/tutorials/images/complex/
- Next.js, `searchParams` in `page.tsx`: https://nextjs.org/docs/app/api-reference/file-conventions/page
