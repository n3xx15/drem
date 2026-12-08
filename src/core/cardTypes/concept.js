import { compact, examples, str } from "./fields.js";
import { CardError, cardError } from "../errors.js";
import { answersOf, choiceSpeech, parseChoice } from "./choice.js";
import { withSpeech } from "../speech.js";
import { parseText, textExercise } from "./text.js";
import { clozeExercise, parseCloze } from "./cloze.js";
import { givenChoice, scaffoldFor, selfCheck, write } from "./exercises.js";
import { containsScriptOf } from "../languages/index.js";

const PARSERS = { choice: parseChoice, text: parseText, cloze: parseCloze };

function parseExercise(raw, i) {
  const type = str(raw?.type) || "choice";
  const parse = PARSERS[type];
  if (!parse) throw cardError("unknownExerciseType", { type, exercise: i });
  try {
    return { type, ...parse(raw, type) };
  } catch (e) {
    if (!(e instanceof CardError)) throw e;
    throw new CardError(e.code, { ...e.params, exercise: i }, `exercises[${i}]: ${e.message}`);
  }
}

function choiceExercise(ex, ctx) {
  return withSpeech(choiceTask(ex, ctx), choiceSpeech(answersOf(ex), ctx));
}

function choiceTask(ex, ctx) {
  const answers = answersOf(ex);
  const prompt = { kind: "question", text: ex.question };
  const single = answers.length === 1 ? answers[0] : null;
  const inTargetScript = ctx.isLanguageDeck && single && containsScriptOf(ctx.langs.target, single);
  if (!ctx.choicePhase && inTargetScript) {
    return write({ prompt, answer: single, lang: ctx.langs.target, keyboard: true, scaffold: scaffoldFor(single, ctx.langs.target, ctx) });
  }
  const spelling = ctx.choicePhase && inTargetScript ? { text: single, lang: ctx.langs.target } : undefined;
  return givenChoice({ prompt, options: ex.options, answers, lang: ctx.langs.content, rng: ctx.rng, keepOrder: ex.keepOrder, spelling });
}

export default {
  type: "concept",

  fromImport(raw) {
    const title = str(raw.title) || str(raw.statement).slice(0, 80);
    if (!title) throw cardError("conceptTitle");
    return compact({
      title,
      topic: str(raw.topic),
      statement: str(raw.statement),
      explanation: str(raw.explanation),
      examples: examples(raw.examples),
      caution: str(raw.caution),
      exercises: (Array.isArray(raw.exercises) ? raw.exercises : []).map(parseExercise),
    });
  },

  toExport: (c) => ({ ...c }),
  title: (c) => c.title,
  subtitle: (c) => c.topic ?? "",
  searchText: (c) => [c.title, c.topic, c.statement, c.explanation, c.caution].join(" "),

  /** First encounter shows the concept itself; afterwards one exercise is asked, rotating. */
  buildExercise(ctx) {
    const { card, rng } = ctx;
    const c = card.content;
    const intro = card.progress.correct + card.progress.wrong === 0 && !ctx.isRepeat;
    const list = c.exercises ?? [];
    if (!list.length) {
      return { ...selfCheck({ prompt: { kind: "recall", text: c.title }, answer: c.statement || c.title }), intro };
    }
    let index = Math.floor(rng() * list.length);
    if (list.length > 1 && index === card.state?.lastExercise) index = (index + 1) % list.length;
    const ex = list[index];
    const siblings = list.filter((e, i) => i !== index && e.type === ex.type);
    let exercise;
    if (ex.type === "choice") exercise = choiceExercise(ex, ctx);
    else if (ex.type === "text") exercise = textExercise(ex, ctx, siblings.map((s) => s.answer));
    else exercise = clozeExercise(ex, ctx, siblings.map((s) => s.options ?? []).flat());
    return { ...exercise, intro, exerciseIndex: index };
  },
};
