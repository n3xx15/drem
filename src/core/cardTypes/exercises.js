import { shuffle } from "../random.js";
import { normalize, primaryAnswer } from "../text.js";

export const MIN_DISTRACTORS = 2;
export const MAX_OPTIONS = 4;

/**
 * Builds a single-answer choice exercise from the correct text and candidate distractors.
 * Returns null when there are not enough distinct distractors.
 */
export function singleChoice({ prompt, correct, candidates, lang, rng, copy }) {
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
  return compactExercise({ mode: "choice", prompt, options, correct: [options.indexOf(answer)], multi: false, copy });
}

/** Choice exercise with author-provided options; `answers` may contain several correct options. */
export function givenChoice({ prompt, options, answers, lang, rng, keepOrder = false, copy }) {
  const ordered = keepOrder ? options.slice() : shuffle(options, rng);
  const wanted = new Set(answers.map((a) => normalize(a, lang)));
  const correct = ordered.flatMap((o, i) => (wanted.has(normalize(o, lang)) ? [i] : []));
  return compactExercise({ mode: "choice", prompt, options: ordered, correct, multi: answers.length > 1, copy });
}

export const write = ({ prompt, answer, accepted = [], lang, keyboard = false }) =>
  ({ mode: "write", prompt, answer, accepted, lang, keyboard });

export const selfCheck = ({ prompt, answer }) => ({ mode: "self", prompt, answer });

function compactExercise(ex) {
  if (!ex.copy) delete ex.copy;
  return ex;
}
