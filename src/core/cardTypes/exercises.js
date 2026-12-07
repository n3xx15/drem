import { pick, shuffle } from "../random.js";
import { graphemes, normalize, primaryAnswer, withoutMarks } from "../text.js";

export const MIN_DISTRACTORS = 2;
export const MAX_OPTIONS = 4;

/**
 * Builds a single-answer choice exercise from the correct text and candidate distractors.
 * Returns null when there are not enough distinct distractors.
 */
export function singleChoice({ prompt, correct, candidates, lang, rng, spelling }) {
  const answer = primaryAnswer(correct);
  const seen = new Set([normalize(answer, lang)]);
  const distractors = [];
  for (const c of shuffle(candidates, rng)) {
    const text = primaryAnswer(c);
    const key = normalize(text, lang);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push(text);
    if (distractors.length === MAX_OPTIONS - 1) break;
  }
  if (distractors.length < MIN_DISTRACTORS) return null;
  const options = shuffle([answer, ...distractors], rng);
  return compactExercise({ mode: "choice", prompt, options, correct: [options.indexOf(answer)], multi: false, spelling });
}

/** Choice exercise with author-provided options; `answers` may contain several correct options. */
export function givenChoice({ prompt, options, answers, lang, rng, keepOrder = false, spelling }) {
  const ordered = keepOrder ? options.slice() : shuffle(options, rng);
  const wanted = new Set(answers.map((a) => normalize(a, lang)));
  const correct = ordered.flatMap((o, i) => (wanted.has(normalize(o, lang)) ? [i] : []));
  return compactExercise({ mode: "choice", prompt, options: ordered, correct, multi: answers.length > 1, spelling });
}

export function write({ prompt, answer, accepted = [], lang, keyboard = false, scaffold }) {
  const ex = { mode: "write", prompt, answer, accepted, lang, keyboard };
  if (scaffold) ex.scaffold = scaffold;
  return ex;
}

const MAX_SCAFFOLD_LETTERS = 24;

/**
 * Help for the first writing phases: the answer's letters shuffled ("letters")
 * or its first letter with placeholders ("hint"). Undefined when no help applies.
 */
export function scaffoldFor(answer, lang, ctx) {
  const { settings, card, rng } = ctx;
  if (settings.scaffold === "off" || ctx.choicePhase || card.progress.phase > settings.scaffoldUntilPhase) return undefined;
  const chars = graphemes(withoutMarks(primaryAnswer(answer), lang));
  const letters = chars.filter((c) => /\p{L}/u.test(c));
  if (letters.length < 2 || letters.length > MAX_SCAFFOLD_LETTERS) return undefined;
  const kind = settings.scaffold === "mixed" ? pick(["letters", "hint"], rng) : settings.scaffold;
  if (kind === "letters") return { kind, tiles: shuffle(letters, rng) };
  let first = true;
  const pattern = chars.map((c) => {
    if (!/\p{L}/u.test(c)) return c;
    if (first) { first = false; return c; }
    return "_";
  });
  return { kind: "hint", pattern };
}

export const selfCheck = ({ prompt, answer }) => ({ mode: "self", prompt, answer });

function compactExercise(ex) {
  if (!ex.spelling) delete ex.spelling;
  return ex;
}
