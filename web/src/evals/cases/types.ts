/**
 * Shapes shared by the prompt eval cases.
 *
 * A case is one prompt input plus one model output, and what the strict parser
 * must make of that output. `source` says where the output came from, so no
 * one mistakes a hand-written stand-in for something a model actually said:
 *  - "hand-written": written by a person (or an agent) to pin a behaviour.
 *  - "recorded": copied verbatim from a real model reply to this exact prompt.
 */
export type CaseSource = "hand-written" | "recorded";

export type Expect<T> =
  /** the parser accepts the output and returns exactly this */
  | { accept: T }
  /** the parser refuses the output with this rule */
  | { reject: string };

export interface EvalCase<Input, Parsed> {
  /** unique within its suite; also the prompt snapshot's file name */
  name: string;
  /** what this case pins, in one line */
  why: string;
  source: CaseSource;
  input: Input;
  /** the model's raw text, exactly as the provider would return it */
  output: string;
  expect: Expect<Parsed>;
}
