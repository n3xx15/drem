import { compact, required, str, strList } from "./fields.js";
import { cardError } from "../errors.js";
import { scaffoldFor, singleChoice, write } from "./exercises.js";
import { containsScriptOf } from "../languages/index.js";
import { speechFor, withSpeech } from "../speech.js";

const GAP = /\{\{([^{}]+)\}\}/g;

export function parseCloze(raw, type = "cloze") {
  const text = required(raw, "text", type);
  const gaps = [...text.matchAll(GAP)];
  if (gaps.length !== 1) throw cardError("clozeGap", { type });
  return compact({
    text,
    accept: strList(raw.accept),
    options: strList(raw.options),
    translation: str(raw.translation),
    hint: str(raw.hint),
    explanation: str(raw.explanation),
  });
}

export const gapAnswer = (text) => [...text.matchAll(GAP)][0][1].trim();
export const withBlank = (text) => text.replace(GAP, "＿＿＿");
export const filled = (text) => text.replace(GAP, (_, g) => g);

/** Exercise for a gap text; used by cloze cards and concept exercises. */
export function clozeExercise(c, ctx, candidates) {
  const sentenceLang = ctx.isLanguageDeck ? ctx.langs.target : ctx.langs.content;
  return withSpeech(clozeTask(c, ctx, candidates), speechFor(filled(c.text), sentenceLang, ctx));
}

function clozeTask(c, ctx, candidates) {
  const { rng, langs } = ctx;
  const answer = gapAnswer(c.text);
  const lang = ctx.isLanguageDeck && containsScriptOf(langs.target, answer) ? langs.target : langs.content;
  const prompt = { kind: "cloze", text: withBlank(c.text), hint: c.hint, translation: c.translation };

  if (ctx.choicePhase) {
    const spelling = lang === langs.target && ctx.isLanguageDeck ? { text: answer, lang } : undefined;
    const ex = singleChoice({ prompt, correct: answer, candidates: c.options?.length ? c.options : candidates, lang, rng, spelling });
    if (ex) return ex;
  }
  const inTarget = lang === langs.target && ctx.isLanguageDeck;
  return write({ prompt, answer, accepted: c.accept, lang, keyboard: inTarget, scaffold: inTarget ? scaffoldFor(answer, lang, ctx) : undefined });
}

export default {
  type: "cloze",

  fromImport: (raw) => parseCloze(raw),
  toExport: (c) => ({ ...c }),
  title: (c) => filled(c.text),
  subtitle: (c) => c.translation ?? "",
  searchText: (c) => [filled(c.text), c.translation, c.explanation].join(" "),

  buildExercise(ctx) {
    const candidates = ctx.pool((o) => (o.type === "cloze" ? gapAnswer(o.content.text) : o.type === "vocab" ? o.content.term : null));
    return clozeExercise(ctx.card.content, ctx, candidates);
  },
};
