export type CognitiveDistortion =
  | "all_or_nothing"
  | "catastrophising"
  | "mind_reading"
  | "fortune_telling"
  | "emotional_reasoning"
  | "should_statements"
  | "labelling"
  | "mental_filter"
  | "disqualifying_positive"
  | "personalisation"
  | "magnification"
  | "overgeneralisation";

export const DISTORTION_LABEL: Record<
  CognitiveDistortion,
  { label: string; description: string }
> = {
  all_or_nothing: {
    label: "All-or-nothing thinking",
    description: "Seeing things as completely good or bad, with no middle ground.",
  },
  catastrophising: {
    label: "Catastrophising",
    description: "Expecting the worst possible outcome to happen.",
  },
  mind_reading: {
    label: "Mind reading",
    description: "Assuming you know what someone else is thinking.",
  },
  fortune_telling: {
    label: "Fortune telling",
    description: "Treating a prediction about the future as certain.",
  },
  emotional_reasoning: {
    label: "Emotional reasoning",
    description: "Assuming that feeling something makes it factually true.",
  },
  should_statements: {
    label: "Should statements",
    description: "Using rigid rules about how you or others must behave.",
  },
  labelling: {
    label: "Labelling",
    description: "Reducing yourself or someone else to a fixed negative label.",
  },
  mental_filter: {
    label: "Mental filter",
    description: "Focusing on one negative detail while overlooking the rest.",
  },
  disqualifying_positive: {
    label: "Disqualifying the positive",
    description: "Dismissing positive experiences as if they do not count.",
  },
  personalisation: {
    label: "Personalisation",
    description: "Taking excessive personal responsibility for an outcome.",
  },
  magnification: {
    label: "Magnification",
    description: "Blowing the importance of a problem or mistake out of proportion.",
  },
  overgeneralisation: {
    label: "Overgeneralisation",
    description: "Drawing a broad conclusion from one or a few events.",
  },
};

export interface ThoughtRecord {
  id: string;
  kind: "thought_record";
  situation: string;
  automaticThought: string;
  emotions: Array<{
    label: string;
    intensityBefore: number;
    intensityAfter?: number;
  }>;
  evidenceFor: string[];
  evidenceAgainst: string[];
  balancedThought: string;
  distortions: CognitiveDistortion[];
  createdAt: string;
}

export interface BehaviouralExperiment {
  id: string;
  kind: "behavioural_experiment";
  prediction: string;
  predictionBelief: number;
  experiment: string;
  outcome: string | null;
  whatILearned: string | null;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  kind: "activity_log";
  activity: string;
  dayPart: "morning" | "afternoon" | "evening";
  mastery: number;
  pleasure: number;
  createdAt: string;
}

export interface DownwardArrow {
  id: string;
  kind: "downward_arrow";
  startingThought: string;
  steps: Array<{ question: string; answer: string }>;
  coreBeliefReached: string | null;
  createdAt: string;
}

export interface CostBenefit {
  id: string;
  kind: "cost_benefit";
  subject: string;
  costsOfChanging: string[];
  benefitsOfChanging: string[];
  costsOfStaying: string[];
  benefitsOfStaying: string[];
  createdAt: string;
}

export type CbtArtefact =
  | ThoughtRecord
  | BehaviouralExperiment
  | ActivityLog
  | DownwardArrow
  | CostBenefit;

export function intensityDelta(r: ThoughtRecord): number | null {
  let totalChange = 0;
  let matchedEmotions = 0;

  for (const emotion of r.emotions) {
    // An incomplete before/after pair must not imply that intensity changed by zero.
    if (emotion.intensityAfter === undefined) continue;
    totalChange += emotion.intensityAfter - emotion.intensityBefore;
    matchedEmotions += 1;
  }

  // Null distinguishes "not enough follow-up data" from a genuine zero average change.
  return matchedEmotions === 0 ? null : totalChange / matchedEmotions;
}

export function artefactTitle(a: CbtArtefact): string {
  switch (a.kind) {
    case "thought_record":
      return "Thought record";
    case "behavioural_experiment":
      return "Behavioural experiment";
    case "activity_log":
      return "Activity log";
    case "downward_arrow":
      return "Downward arrow";
    case "cost_benefit":
      return "Cost-benefit analysis";
    default: {
      // Keep new artefact kinds from silently receiving a missing title.
      const exhaustive: never = a;
      return exhaustive;
    }
  }
}
