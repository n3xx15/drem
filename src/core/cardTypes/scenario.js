// Scenario: a fixed path through a playbook. Each step names a decision node and the outcome
// that is revealed once the move was right, so the chain stays deterministic.
import { compact, required, str } from "./fields.js";
import { cardError } from "../errors.js";
import { decisionExercise } from "./decision.js";
import { shuffle } from "../random.js";

/** Scenarios are studied only once every node they use is past the recognition stage. */
export const UNLOCK_PHASE = 3;
const MAX_STEPS = 30;

/**
 * Branching scenario: self-contained nodes with choices. Each node has exactly one right choice;
 * a wrong one shows its own outcome (often a dead end) and the chain continues on the right path.
 */
function parseBranching(raw) {
  const nodes = (Array.isArray(raw.nodes) ? raw.nodes : []).slice(0, MAX_STEPS).map((n, i) => {
    const choices = (Array.isArray(n?.choices) ? n.choices : []).slice(0, 6)
      .map((c) => compact({ text: str(c?.text), correct: c?.correct === true, outcome: str(c?.outcome), next: str(c?.next) }))
      .filter((c) => c.text);
    if (choices.length < 2) throw cardError("formatField", { field: `nodes[${i}].choices`, min: 2 });
    if (choices.filter((c) => c.correct).length !== 1) throw cardError("formatOne", { field: `nodes[${i}].choices.correct` });
    return compact({ id: str(n?.id) || `n${i + 1}`, state: str(n?.state), choices });
  });
  if (!nodes.length) throw cardError("required", { type: "scenario", field: "nodes" });
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) for (const c of n.choices) if (c.next && !ids.has(c.next)) throw cardError("scenarioNode", { node: c.next });
  // The right path must end: no node twice.
  const seen = new Set();
  for (let n = nodes[0]; n; n = nodes.find((x) => x.id === n.choices.find((c) => c.correct).next)) {
    if (seen.has(n.id)) throw cardError("scenarioLoop", { node: n.id });
    seen.add(n.id);
  }
  return nodes;
}

export function parseScenario(raw) {
  if (raw.mode === "branching") {
    const target = raw.target && typeof raw.target === "object" ? Object.values(raw.target).map(str).filter(Boolean).join(" · ") : str(raw.target);
    return compact({
      mode: "branching",
      title: str(raw.title) || required(raw, "name", "scenario"),
      target,
      entry: str(raw.entry) || str(raw.entryState) || str(raw.entry_state),
      nodes: parseBranching(raw),
    });
  }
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
export const scenarioNodes = (card, cards) => (card.content.steps ?? []).map((s) =>
  cards.find((c) => c.deckId === card.deckId && c.type === "decision" && c.externalId === s.node && !c.suspended) ?? null);

export function scenarioUnlocked(card, cards) {
  if (card.content.mode === "branching") return true; // self-contained
  const nodes = scenarioNodes(card, cards);
  return nodes.every((n) => n && n.progress.phase >= UNLOCK_PHASE);
}

/** The right path through a branching scenario as chain steps; each step is a choice with per-option outcomes. */
function branchingChain(c, ctx) {
  const steps = [];
  let situation = c.entry;
  for (let n = c.nodes[0]; n; ) {
    const right = n.choices.find((x) => x.correct);
    const order = shuffle(n.choices, ctx.rng);
    const text = [situation, n.state].filter(Boolean).join("\n");
    steps.push({
      exercise: { mode: "choice", prompt: { kind: "situation", text, blind: true }, options: order.map((x) => x.text), correct: [order.indexOf(right)],
        multi: false, strict: true, outcomes: order.map((x) => x.outcome ?? "") },
      node: { title: "", decision: right.text },
      outcome: right.outcome,
    });
    situation = right.outcome || "";
    n = c.nodes.find((x) => x.id === right.next);
  }
  return { mode: "chain", title: c.title, target: c.target, entry: c.entry, steps };
}

export default {
  type: "scenario",

  fromImport: (raw) => parseScenario(raw),
  toExport: ({ mode, title, target, entry, steps, nodes }) => (mode === "branching"
    ? compact({ mode, name: title, target, entry_state: entry, nodes })
    : { name: title, target, entry_state: entry, steps }),
  title: (c) => c.title,
  subtitle: (c) => c.entry,
  searchText: (c) => [c.title, c.target, c.entry, ...(c.steps ?? []).map((s) => s.outcome), ...(c.nodes ?? []).flatMap((n) => [n.state, ...n.choices.map((x) => x.text)])].join(" "),

  /** One exercise per step, played as a chain; the situation is the entry state or the last outcome. */
  buildExercise(ctx) {
    const c = ctx.card.content;
    if (c.mode === "branching") return branchingChain(c, ctx);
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
