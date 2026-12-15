// Drill: a language-independent exercise in one or more answer formats (matching, word bank,
// buckets, marking lines, …). Unlike decisions it may ask for syntax, e.g. assembling a command.
import { compact, required, str } from "./fields.js";
import { exportFormats, formatExercise, formatsOf, formatText, parseFormats, pickFormat } from "./formats.js";

export function parseDrill(raw) {
  return compact({
    title: str(raw.title),
    question: required(raw, "question", "drill"),
    answer: parseFormats(raw.answer ?? raw.answers),
    explanation: str(raw.explanation),
  });
}

export default {
  type: "drill",

  fromImport: (raw) => parseDrill(raw),
  toExport: (c) => ({ ...c, answer: exportFormats(c.answer) }),
  title: (c) => c.title || c.question,
  subtitle: (c) => formatsOf(c.answer).map(formatText).join("  |  "),
  searchText: (c) => [c.title, c.question, c.explanation, ...formatsOf(c.answer).map(formatText)].join(" "),

  buildExercise(ctx) {
    const c = ctx.card.content;
    const prompt = { kind: "situation", task: true, text: c.question };
    return formatExercise(pickFormat(formatsOf(c.answer), ctx.card.progress.phase, ctx.rng), prompt, ctx.langs.content, ctx.rng);
  },
};
