/**
 * Where the existing fixture metrics and goals sit in the four areas.
 *
 * Seed data only — once the store is written these live in `goal_areas` and
 * `metric_areas` and the person can change them. Kept beside the fixtures
 * rather than inside them because the mapping is a judgement, not a fact:
 * caffeine is filed under Physical because of how it lands on sleep, and
 * screen time sits in two areas because it plausibly belongs to both.
 *
 * Note what is NOT here: nothing maps to Meaning except the one deliberately
 * unmeasured goal. That gap is the point — it is what a run of sessions fills.
 */

export const DEFAULT_METRIC_AREAS: { metricId: string; areaId: string }[] = [
  { metricId: "m_sleep", areaId: "physical" },
  { metricId: "m_gym", areaId: "physical" },
  { metricId: "m_coffee", areaId: "physical" },
  { metricId: "m_deep", areaId: "intellectual" },
  { metricId: "m_screen", areaId: "intellectual" },
  { metricId: "m_screen", areaId: "emotional" },
  { metricId: "m_mood", areaId: "emotional" },
  { metricId: "m_meds", areaId: "emotional" },
];

export const DEFAULT_GOAL_AREAS: { goalId: string; areaId: string }[] = [
  { goalId: "g_sleep", areaId: "physical" },
  { goalId: "g_move", areaId: "physical" },
  { goalId: "g_scroll", areaId: "intellectual" },
  { goalId: "g_scroll", areaId: "emotional" },
  { goalId: "g_father", areaId: "meaning" },
];
