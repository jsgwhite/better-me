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

/** One lens. `id` is a plain string so adding an approach is a data change. */
export interface Modality {
  id: string;
  label: string;
  /** one honest line on what this lens does, and what it does not do */
  blurb: string;
}

export const MODALITIES: readonly Modality[] = [
  {
    id: "cbt",
    label: "Cognitive–behavioural",
    blurb:
      "Looks at the link between a situation, the thought that followed, and what you did next. It cannot tell you whether a thought is true.",
  },
] as const;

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
