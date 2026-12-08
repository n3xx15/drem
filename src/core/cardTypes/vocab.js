import { compact, examples, required, str, strList } from "./fields.js";
import { scaffoldFor, singleChoice, write } from "./exercises.js";
import { pick } from "../random.js";
import { speechFor, withSpeech } from "../speech.js";

const direction = (setting, rng) => (setting === "mixed" ? pick(["toTarget", "toNative"], rng) : setting);

export default {
  type: "vocab",

  fromImport(raw) {
    return compact({
      term: required(raw, "term", "vocab"),
      translation: required(raw, "translation", "vocab"),
      reading: str(raw.reading),
      explanation: str(raw.explanation),
      accept: strList(raw.accept),
      examples: examples(raw.examples),
    });
  },

  toExport: (c) => ({ ...c }),
  title: (c) => c.term,
  subtitle: (c) => c.translation,
  searchText: (c) => [c.term, c.reading, c.translation, c.explanation].join(" "),

  buildExercise(ctx) {
    return withSpeech(this.exercise(ctx), speechFor(ctx.card.content.term, ctx.langs.target, ctx));
  },
  exercise(ctx) {
    const { card, settings, rng, langs } = ctx;
    const c = card.content;
    const termPrompt = { kind: "term", text: c.term, reading: c.reading, lang: langs.target };
    const translationPrompt = { kind: "term", text: c.translation, lang: langs.native };

    if (ctx.choicePhase) {
      const spelling = ctx.isLanguageDeck ? { text: c.term, lang: langs.target } : undefined;
      const dir = direction(settings.choiceDirection, rng);
      const ex = dir === "toTarget"
        ? singleChoice({ prompt: translationPrompt, correct: c.term, candidates: ctx.pool((o) => o.type === "vocab" && o.content.term), lang: langs.target, rng, spelling })
        : singleChoice({ prompt: termPrompt, correct: c.translation, candidates: ctx.pool((o) => o.type === "vocab" && o.content.translation), lang: langs.native, rng, spelling });
      if (ex) return { ...ex, answerLang: dir === "toTarget" ? langs.target : langs.native };
    }

    const dir = settings.writeDirection === "mixed" ? direction("mixed", rng) : "toTarget";
    return dir === "toTarget"
      ? write({ prompt: translationPrompt, answer: c.term, accepted: c.accept, lang: langs.target, keyboard: ctx.isLanguageDeck,
        scaffold: ctx.isLanguageDeck ? scaffoldFor(c.term, langs.target, ctx) : undefined })
      : write({ prompt: termPrompt, answer: c.translation, lang: langs.native });
  },
};
