// Scenario: a fixed path through a playbook. Each step names a decision node and the outcome
// that is revealed once the move was right, so the chain stays deterministic.
import { compact, required, str } from "./fields.js";
import { cardError } from "../errors.js";
import { decisionExercise } from "./decision.js";

/** Scenarios are studied only once every node they use is past the recognition stage. */
export const UNLOCK_PHASE = 3;
const MAX_STEPS = 30;

export function parseScenario(raw) {
  const steps = (Array.isArray(raw.steps) ? raw.steps : []).slice(0, MAX_STEPS)
    .map((s) => compact({ node: str(s?.node), outcome: str(s?.outcome) }))
    .filter((s) => s.node);
  if (!steps.length) throw cardError("required", { type: "scenario", field: "steps" });
  const target = raw.target && typeof raw.target === "object"
    ? Object.values(raw.target).map(str).filter(Boolean).join(" · ")
    : str(raw.target);
  return compact({
    title: str(raw.title) || required(raw, "name", "scenario"),
    target,
    entry: str(raw.entry) || str(raw.entryState) || required(raw, "entry_state", "scenario"),
    steps,
  });
}

/** Node cards of a scenario in step order; null entries for ids that are missing in the deck. */
export const scenarioNodes = (card, cards) => card.content.steps.map((s) =>
  cards.find((c) => c.deckId === card.deckId && c.type === "decision" && c.externalId === s.node && !c.suspended) ?? null);

export function scenarioUnlocked(card, cards) {
  const nodes = scenarioNodes(card, cards);
  return nodes.every((n) => n && n.progress.phase >= UNLOCK_PHASE);
}

export default {
  type: "scenario",

  fromImport: (raw) => parseScenario(raw),
  toExport: ({ title, target, entry, steps }) => ({ name: title, target, entry_state: entry, steps }),
  title: (c) => c.title,
  subtitle: (c) => c.entry,
  searchText: (c) => [c.title, c.target, c.entry, ...c.steps.map((s) => s.outcome)].join(" "),

  /** One exercise per step, played as a chain; the situation is the entry state or the last outcome. */
  buildExercise(ctx) {
    const c = ctx.card.content;
    const nodes = ctx.nodes(c.steps.map((s) => s.node));
    let situation = c.entry;
    const steps = c.steps.map((s, i) => {
      const node = nodes[i];
      if (!node) throw cardError("scenarioNode", { node: s.node });
      const ex = decisionExercise(node.content, ctx, { recognise: false });
      const step = { exercise: { ...ex, prompt: { kind: "situation", stage: node.content.stage, text: situation, blind: true } }, node: node.content, outcome: s.outcome };
      situation = s.outcome || situation;
      return step;
    });
    return { mode: "chain", title: c.title, target: c.target, entry: c.entry, steps };
  },
};
