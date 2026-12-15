// Playbook node: a decision at a given state ("I see X → next I check Y, because Z").
// Domain-neutral: the stages ("recon", "diagnosis", …) are defined per deck, see parseStages.
// Phases 1–2 recognise the decision among others, later phases produce the machine-checkable answer.
// Tools are reference only and are never asked.
import { compact, required, str, strList } from "./fields.js";
import { cardError } from "../errors.js";
import { givenChoice, singleChoice, write } from "./exercises.js";
import { gapAnswer, withBlank } from "./cloze.js";
import { shuffle } from "../random.js";
import { normalize } from "../text.js";

export const ANSWER_TYPES = ["token", "cloze", "multiselect", "ordering"];
const MAX_TOOLS = 20;

function parseAnswer(raw) {
  const a = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!a || !ANSWER_TYPES.includes(a.type)) throw cardError("decisionAnswer", { types: ANSWER_TYPES.join(", ") });
  switch (a.type) {
    case "token":
      return compact({ type: "token", canonical: required(a, "canonical", "decision"), accept: strList(a.accept) });
    case "cloze": {
      const text = required(a, "text", "decision");
      if ([...text.matchAll(/\{\{([^{}]+)\}\}/g)].length !== 1) throw cardError("clozeGap", { type: "decision" });
      return compact({ type: "cloze", text, accept: strList(a.accept) });
    }
    case "multiselect": {
      const options = strList(a.options);
      const correct = strList(a.correct);
      if (options.length < 2) throw cardError("minOptions", { type: "decision" });
      if (!correct.length) throw cardError("required", { type: "decision", field: "answer.correct" });
      const keys = new Set(options.map((o) => normalize(o)));
      const missing = correct.find((c) => !keys.has(normalize(c)));
      if (missing) throw cardError("answerNotOption", { answer: missing });
      return { type: "multiselect", options, correct };
    }
    default: {
      let items = strList(a.items);
      if (items.length < 2) throw cardError("minOptions", { type: "decision" });
      if (a.correct != null) {
        const order = Array.isArray(a.correct) ? a.correct.map(Number) : [];
        const valid = order.length === items.length && order.every((i) => Number.isInteger(i) && i >= 0 && i < items.length) && new Set(order).size === order.length;
        if (!valid) throw cardError("orderingCorrect");
        items = order.map((i) => items[i]);
      }
      return { type: "ordering", items };
    }
  }
}

function parseTools(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAX_TOOLS)
    .map((x) => (typeof x === "string" ? { name: str(x) } : compact({ name: str(x?.name), example: str(x?.example), note: str(x?.note) })))
    .filter((x) => x.name);
}

const STAGE_ID = /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,39}$/u;

/** Deck-level stage list: strings or { id, label }. Order defines the outline order. */
export function parseStages(v) {
  const out = [];
  for (const s of Array.isArray(v) ? v : []) {
    const id = str(typeof s === "string" ? s : s?.id);
    if (!STAGE_ID.test(id) || out.some((x) => x.id === id)) continue;
    out.push(compact({ id, label: str(typeof s === "string" ? "" : s?.label) }));
  }
  return out;
}

export function parseDecision(raw) {
  const stage = str(raw.stage ?? raw.phase);
  if (!STAGE_ID.test(stage)) throw cardError("decisionStage", { stage: stage || "–" });
  return compact({
    stage,
    title: required(raw, "title", "decision"),
    state: required(raw, "state", "decision"),
    decision: required(raw, "decision", "decision"),
    rationale: str(raw.rationale),
    answer: parseAnswer(raw.answer),
    tools: parseTools(raw.tools),
    parent: str(raw.parent),
    next: strList(raw.next),
    seeAlso: strList(raw.seeAlso),
  });
}

/** The answer as text, for lists and the solution line. */
export function answerText(a) {
  switch (a.type) {
    case "token": return a.canonical;
    case "cloze": return a.text.replace(/\{\{([^{}]+)\}\}/g, "$1");
    case "multiselect": return a.correct.join(" · ");
    default: return a.items.join(" → ");
  }
}

/** Shuffles until the order differs from the solution (when that is possible). */
export function shuffledOrder(items, rng) {
  for (let i = 0; i < 6; i++) {
    const out = shuffle(items, rng);
    if (out.some((x, j) => x !== items[j])) return out;
  }
  return items.slice().reverse();
}

/** Distractors for recognition: decisions of the same stage first, then of other stages. */
function decisionCandidates(ctx, c) {
  const others = ctx.pool((o) => (o.type === "decision" ? JSON.stringify([o.content.stage, o.content.decision]) : null)).map((s) => JSON.parse(s));
  const same = shuffle(others.filter(([p]) => p === c.stage), ctx.rng).map(([, d]) => d);
  const rest = shuffle(others.filter(([p]) => p !== c.stage), ctx.rng).map(([, d]) => d);
  const seen = new Set([normalize(c.decision)]);
  const picked = [];
  for (const d of [...same, ...rest]) {
    const key = normalize(d);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(d);
    if (picked.length === 3) break;
  }
  return picked;
}

/** Exercise for a decision; also used for each step of a scenario. `recognise` selects the choice stage. */
export function decisionExercise(c, ctx, { recognise, outcome } = {}) {
  const lang = ctx.langs.content;
  // No title in the prompt: it usually names the move and would give the answer away.
  const prompt = { kind: "situation", stage: c.stage, text: c.state, outcome };
  if (recognise) {
    const ex = singleChoice({ prompt, correct: c.decision, candidates: decisionCandidates(ctx, c), lang, rng: ctx.rng });
    if (ex) return { ...ex, strict: true };
  }
  const a = c.answer;
  switch (a.type) {
    case "token":
      return { ...write({ prompt, answer: a.canonical, accepted: a.accept, lang }), strict: true };
    case "cloze":
      return { ...write({ prompt: { ...prompt, cloze: withBlank(a.text) }, answer: gapAnswer(a.text), accepted: a.accept, lang }), strict: true };
    case "multiselect":
      return { ...givenChoice({ prompt, options: a.options, answers: a.correct, lang, rng: ctx.rng }), multi: true, strict: true };
    default:
      return { mode: "order", prompt, items: shuffledOrder(a.items, ctx.rng), answer: a.items, lang, strict: true };
  }
}

export default {
  type: "decision",

  fromImport: (raw) => parseDecision(raw),
  toExport: (c) => ({ ...c }),
  title: (c) => c.title,
  subtitle: (c) => c.decision,
  searchText: (c) => [c.title, c.state, c.decision, c.rationale, answerText(c.answer), ...(c.tools ?? []).map((x) => `${x.name} ${x.example ?? ""}`)].join(" "),

  buildExercise(ctx) {
    return decisionExercise(ctx.card.content, ctx, { recognise: ctx.choicePhase });
  },
};
