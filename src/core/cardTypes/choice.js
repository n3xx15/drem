import { CardError, compact, required, str, strList } from "./fields.js";
import { givenChoice } from "./exercises.js";
import { normalize } from "../text.js";

/** Validates options/answer pairs; shared with concept exercises. */
export function parseChoice(raw, type = "choice") {
  const question = required(raw, "question", type);
  const options = strList(raw.options);
  const answers = strList(raw.answer);
  if (options.length < 2) throw new CardError(`type "${type}" needs at least 2 "options"`);
  if (!answers.length) throw new CardError(`type "${type}" requires "answer"`);
  const keys = new Set(options.map((o) => normalize(o)));
  const missing = answers.filter((a) => !keys.has(normalize(a)));
  if (missing.length) throw new CardError(`answer "${missing[0]}" is not one of the options`);
  return compact({
    question, options,
    answer: answers.length === 1 ? answers[0] : answers,
    explanation: str(raw.explanation),
    keepOrder: raw.keepOrder === true ? true : undefined,
  });
}

export const answersOf = (c) => (Array.isArray(c.answer) ? c.answer : [c.answer]);

export default {
  type: "choice",
  label: "Auswahlfrage",

  fromImport: (raw) => parseChoice(raw),
  toExport: (c) => ({ ...c }),
  title: (c) => c.question,
  subtitle: (c) => answersOf(c).join(", "),
  searchText: (c) => [c.question, ...c.options, c.explanation].join(" "),

  buildExercise({ card, rng, langs }) {
    const c = card.content;
    return givenChoice({
      prompt: { kind: "question", text: c.question },
      options: c.options, answers: answersOf(c), lang: langs.content, rng, keepOrder: c.keepOrder,
    });
  },
};
