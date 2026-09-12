/**
 * A model's reading of one session, through one therapeutic approach.
 *
 * Nothing writes this yet. It exists so the shape is settled before anything
 * fills it, and so the analysis screen has something real to read (an empty
 * list) rather than a placeholder that reads like a finding.
 *
 * The rules the shape enforces:
 *  - `model` is required. An observation the app cannot attribute is not shown.
 *  - every observation carries a `quote` — an exact span of what the person
 *    actually said — so a reader can always check the claim against their own
 *    words, the same rule the session summary already follows.
 *  - `limits` is required, not optional: an approach that cannot say what it is
 *    blind to has no business presenting conclusions.
 *  - observations describe what was SAID, never what the person IS. No
 *    diagnosis, no labels (the S6 gate enforces this on the rendered page).
 */

/**
 * The lenses this app knows about, as a closed union.
 *
 * Closed rather than `string` because a second consumer now depends on it:
 * the live session's cue table tags each move with one of these, and a typo
 * there would silently produce a move that belongs to no lens. Adding an
 * approach is still a small change — this type, the registry below, and
 * whatever tags itself with it.
 */
export type ModalityId = "cognitive" | "behavioural";

/** One lens. */
export interface Modality {
  id: ModalityId;
  label: string;
  /** one honest line on what this lens does, and what it does not do */
  blurb: string;
}

export const MODALITIES: readonly Modality[] = [
  {
    id: "cognitive",
    label: "Cognitive",
    blurb:
      "Works on the thought: what you said to yourself, what backs it up, what does not, and what a fairer reading would be. It cannot tell you whether a thought is true — only help you look at it.",
  },
  {
    id: "behavioural",
    label: "Behavioural",
    blurb:
      "Works on what you did: testing a prediction by trying it, or noticing what you actually spent the day doing. It says nothing about why — only what happened when.",
  },
] as const;

/**
 * Which approach each artefact belongs to.
 *
 * This is the honest, model-free half of the modality picture: the app's
 * artefacts ARE the interventions, so what a person has actually practised can
 * be read straight off what they made. No inference, no model.
 *
 * CBT is deliberately not one entry here. It is the family these two belong to,
 * and collapsing them would hide the distinction the owner cares about — a
 * thought record and a behavioural experiment are different work.
 */
export const ARTEFACT_MODALITY: Record<string, ModalityId> = {
  thought_record: "cognitive",
  downward_arrow: "cognitive",
  cost_benefit: "cognitive",
  behavioural_experiment: "behavioural",
  activity_log: "behavioural",
};

/** What each artefact kind is called in the person's own screens. */
export const ARTEFACT_LABEL: Record<string, string> = {
  thought_record: "Thought record",
  downward_arrow: "Downward arrow",
  cost_benefit: "Cost and benefit",
  behavioural_experiment: "Behavioural experiment",
  activity_log: "Activity log",
};

export interface ApproachUse {
  modality: Modality;
  /** how many artefacts of this approach — a count, never a rate */
  count: number;
  /** the kinds actually used, so the screen can name them */
  kinds: { kind: string; label: string; count: number }[];
}

/**
 * Which approaches have actually been practised, from artefacts that exist.
 *
 * Returns every modality in the registry, including those with a count of 0 —
 * "you have not used this one" is as true and as useful as the counts, and
 * dropping it would quietly imply the list is of things you do.
 */
export function approachesUsed(
  artefacts: { kind: string }[],
): ApproachUse[] {
  return MODALITIES.map((modality) => {
    const mine = artefacts.filter(
      (a) => ARTEFACT_MODALITY[a.kind] === modality.id,
    );
    const byKind = new Map<string, number>();
    for (const a of mine) byKind.set(a.kind, (byKind.get(a.kind) ?? 0) + 1);
    return {
      modality,
      count: mine.length,
      kinds: [...byKind.entries()]
        .map(([kind, count]) => ({
          kind,
          label: ARTEFACT_LABEL[kind] ?? kind,
          count,
        }))
        .sort((a, b) => b.count - a.count),
    };
  });
}

export function modalityById(id: string): Modality | undefined {
  return MODALITIES.find((m) => m.id === id);
}

export interface ModalityObservation {
  /** about what was said, never about the person */
  text: string;
  /** an exact span from the person's own turns */
  quote: string;
}

export interface ModalityAnalysis {
  modalityId: string;
  /** required — never blank; there is no anonymous analysis */
  model: string;
  version: number;
  createdAt: string;
  observations: ModalityObservation[];
  /** open threads, phrased as questions rather than conclusions */
  questions: string[];
  /** what this lens cannot see — required */
  limits: string;
}

/** All of one session's analyses. An empty `modalities` is the normal state. */
export interface SessionAnalysis {
  id: string;
  sessionId: string;
  createdAt: string;
  modalities: ModalityAnalysis[];
}
