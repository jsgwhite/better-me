/**
 * The helper's decision flow with the model call injected, so the order of
 * checks is testable: gate first (a distress text never reaches a model), then
 * prompt, then strict parse. The route supplies the real model call.
 */
import {
  buildEntityProposalPrompt,
  entityProposalGateFor,
  parseEntityProposal,
  EntityProposalRejected,
  type EntityProposal,
  type EntityProposalGate,
  type KnownGoal,
  type KnownHabit,
} from "./entity-proposal";

export type ProposeOutcome =
  | { ok: true; proposal: EntityProposal; model: string; usage?: unknown; ms?: number; costUsd?: number }
  | { ok: false; reason: EntityProposalGate | string; model?: string };

export async function proposeEntities(deps: {
  text: string;
  goals: KnownGoal[];
  habits: KnownHabit[];
  todayIso: string;
  callModel: (prompt: string) => Promise<{ text: string; model: string; usage?: unknown; ms?: number; costUsd?: number }>;
}): Promise<ProposeOutcome> {
  const gate = entityProposalGateFor(deps.text);
  if (gate) return { ok: false, reason: gate };

  const prompt = buildEntityProposalPrompt({
    text: deps.text,
    goals: deps.goals,
    habits: deps.habits,
    todayIso: deps.todayIso,
  });
  const result = await deps.callModel(prompt);
  try {
    const proposal = parseEntityProposal(result.text, {
      text: deps.text,
      todayIso: deps.todayIso,
      goals: deps.goals,
      habits: deps.habits,
    });
    return { ok: true, proposal, model: result.model, usage: result.usage, ms: result.ms, costUsd: result.costUsd };
  } catch (e) {
    if (e instanceof EntityProposalRejected) return { ok: false, reason: e.rule, model: result.model };
    throw e;
  }
}
