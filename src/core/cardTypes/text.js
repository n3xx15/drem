import { compact, required, str, strList } from "./fields.js";
import { scaffoldFor, selfCheck, singleChoice, write } from "./exercises.js";
import { containsScriptOf } from "../languages/index.js";
import { speechFor, withSpeech } from "../speech.js";

const LONG_ANSWER = 60;

export function parseText(raw, type = "text") {
  const grading = str(raw.grading);
  return compact({
    question: required(raw, "question", type),
    answer: required(raw, "answer", type),
    accept: strList(raw.accept),
    explanation: str(raw.explanation),
    grading: grading === "self" || grading === "typed" ? grading : undefined,
  });
}

/** Exercise for a question/answer pair; used by text cards and concept exercises. */
export function textExercise(c, ctx, candidates) {
  const lang = ctx.isLanguageDeck && containsScriptOf(ctx.langs.target, c.answer) ? ctx.langs.target : ctx.langs.content;
  return withSpeech(textTask(c, ctx, candidates, lang), speechFor(c.answer, lang, ctx));
}

function textTask(c, ctx, candidates, lang) {
  const { rng, langs } = ctx;
  const prompt = { kind: "question", text: c.question };
  const self = c.grading === "self" || (c.grading !== "typed" && c.answer.length > LONG_ANSWER);

  if (ctx.choicePhase) {
    const ex = singleChoice({ prompt, correct: c.answer, candidates, lang, rng });
    if (ex) return ex;
  }
  if (self) return selfCheck({ prompt, answer: c.answer });
  const inTarget = lang === langs.target && ctx.isLanguageDeck;
  return write({ prompt, answer: c.answer, accepted: c.accept, lang, keyboard: inTarget, scaffold: inTarget ? scaffoldFor(c.answer, lang, ctx) : undefined });
}

export default {
  type: "text",

  fromImport: (raw) => parseText(raw),
  toExport: (c) => ({ ...c }),
  title: (c) => c.question,
  subtitle: (c) => c.answer,
  searchText: (c) => [c.question, c.answer, c.explanation].join(" "),

  buildExercise(ctx) {
    const c = ctx.card.content;
    return textExercise(c, ctx, ctx.pool((o) => o.type === "text" && o.content.answer.length <= LONG_ANSWER && o.content.answer));
  },
};
