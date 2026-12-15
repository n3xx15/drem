// Playbook node: a decision at a given state ("I see X → next I check Y, because Z").
// Domain-neutral: the stages ("recon", "diagnosis", …) are defined per deck, see parseStages.
// Phases 1–2 recognise the decision among others, later phases produce the machine-checkable answer.
// Tools are reference only and are never asked.
import { compact, required, str, strList } from "./fields.js";
import { cardError } from "../errors.js";
import { singleChoice } from "./exercises.js";
import { exportFormats, formatExercise, formatsOf, formatText, parseFormats, pickFormat, wantsRecognition } from "./formats.js";
import { shuffle } from "../random.js";
import { normalize } from "../text.js";

const MAX_TOOLS = 20;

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
    answer: parseFormats(raw.answer ?? raw.answers),
    tools: parseTools(raw.tools),
    parent: str(raw.parent),
    next: strList(raw.next),
    seeAlso: strList(raw.seeAlso),
  });
}

/** The answer(s) as text, for lists and the solution line. */
export const answerText = (answer) => formatsOf(answer).map(formatText).join("  |  ");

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

/**
 * Exercise for a decision; also used for each step of a scenario. With `recognise` (choice phases)
 * the decision is picked among other decisions unless the card brings its own recognition format.
 */
export function decisionExercise(c, ctx, { recognise, phase = ctx.card?.progress?.phase ?? 3 } = {}) {
  const lang = ctx.langs.content;
  // No title in the prompt: it usually names the move and would give the answer away.
  const prompt = { kind: "situation", stage: c.stage, text: c.state };
  const formats = formatsOf(c.answer);
  if (recognise && wantsRecognition(formats, phase)) {
    const ex = singleChoice({ prompt, correct: c.decision, candidates: decisionCandidates(ctx, c), lang, rng: ctx.rng });
    if (ex) return { ...ex, strict: true };
  }
  return formatExercise(pickFormat(formats, recognise ? phase : Math.max(phase, 5), ctx.rng), prompt, lang, ctx.rng);
}

export default {
  type: "decision",

  fromImport: (raw) => parseDecision(raw),
  toExport: (c) => ({ ...c, answer: exportFormats(c.answer) }),
  title: (c) => c.title,
  subtitle: (c) => c.decision,
  searchText: (c) => [c.title, c.state, c.decision, c.rationale, answerText(c.answer), ...(c.tools ?? []).map((x) => `${x.name} ${x.example ?? ""}`)].join(" "),

  buildExercise(ctx) {
    return decisionExercise(ctx.card.content, ctx, { recognise: ctx.choicePhase });
  },
};
