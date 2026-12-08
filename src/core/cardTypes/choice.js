import { compact, required, str, strList } from "./fields.js";
import { cardError } from "../errors.js";
import { givenChoice } from "./exercises.js";
import { normalize } from "../text.js";
import { containsScriptOf } from "../languages/index.js";
import { speechFor, withSpeech } from "../speech.js";

/** Validates options/answer pairs; shared with concept exercises. */
export function parseChoice(raw, type = "choice") {
  const question = required(raw, "question", type);
  const options = strList(raw.options);
  const answers = strList(raw.answer);
  if (options.length < 2) throw cardError("minOptions", { type });
  if (!answers.length) throw cardError("required", { type, field: "answer" });
  const keys = new Set(options.map((o) => normalize(o)));
  const missing = answers.filter((a) => !keys.has(normalize(a)));
  if (missing.length) throw cardError("answerNotOption", { answer: missing[0] });
  return compact({
    question, options,
    answer: answers.length === 1 ? answers[0] : answers,
    explanation: str(raw.explanation),
    keepOrder: raw.keepOrder === true ? true : undefined,
  });
}

export const answersOf = (c) => (Array.isArray(c.answer) ? c.answer : [c.answer]);

/** Reads the correct answer(s) if they are in a language the deck speaks. */
export function choiceSpeech(answers, ctx) {
  const text = answers.join("; ");
  const lang = ctx.isLanguageDeck && containsScriptOf(ctx.langs.target, text) ? ctx.langs.target : ctx.langs.content;
  return speechFor(text, lang, ctx);
}

export default {
  type: "choice",

  fromImport: (raw) => parseChoice(raw),
  toExport: (c) => ({ ...c }),
  title: (c) => c.question,
  subtitle: (c) => answersOf(c).join(", "),
  searchText: (c) => [c.question, ...c.options, c.explanation].join(" "),

  buildExercise(ctx) {
    const { card, rng, langs } = ctx;
    const c = card.content;
    return withSpeech(givenChoice({
      prompt: { kind: "question", text: c.question },
      options: c.options, answers: answersOf(c), lang: langs.content, rng, keepOrder: c.keepOrder,
    }), choiceSpeech(answersOf(c), ctx));
  },
};
