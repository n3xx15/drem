import { getLanguage } from "./languages/index.js";

function stripMarks(s, marks) {
  if (!marks.length) return s;
  const decomposed = s.normalize("NFD");
  return [...decomposed].filter((c) => !marks.includes(c)).join("").normalize("NFC");
}

function fold(s, foldings) {
  return foldings.reduce((acc, [from, to]) => acc
    .replaceAll(from, to)
    .replaceAll(from.toLocaleUpperCase(), to.toLocaleUpperCase()), s);
}

/** Normalizes text for comparison according to the language's rules and the matching settings. */
export function normalize(text, langCode, { ignoreCase = true, ignoreMarks = true } = {}) {
  const lang = getLanguage(langCode);
  let s = String(text ?? "").normalize("NFC")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/^\s*["'\u201C\u201D\u201E\u2018\u2019\u201A\u00AB\u00BB`]+|["'\u201C\u201D\u201E\u2018\u2019\u201A\u00AB\u00BB`]+\s*$/g, "");
  if (ignoreMarks && lang) s = fold(stripMarks(s, lang.marks), lang.foldings);
  s = s.replace(/\s+/g, " ").trim().replace(/^[.!?;:,]+|[.!?;:,]+$/g, "").trim();
  return ignoreCase ? s.toLocaleLowerCase() : s;
}

/** All accepted spellings: alternatives separated by ";", text in (parentheses) is optional. */
export function answerVariants(answer, extra = []) {
  const out = new Set();
  for (const raw of [answer, ...String(answer ?? "").split(";"), ...extra]) {
    const p = String(raw ?? "").trim();
    if (!p) continue;
    out.add(p);
    const withoutOptional = p.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    if (withoutOptional) out.add(withoutOptional);
    out.add(p.replace(/[()]/g, ""));
  }
  return [...out];
}

export function matchesAnswer(given, answer, langCode, matching, accepted = []) {
  const g = normalize(given, langCode, matching);
  if (!g) return false;
  return answerVariants(answer, accepted).some((v) => normalize(v, langCode, matching) === g);
}

/** Splits text into user-perceived characters; combining marks stay with their base letter. */
export function graphemes(text) {
  return [...String(text ?? "").normalize("NFD")].reduce((acc, c) => {
    if (/\p{M}/u.test(c) && acc.length) acc[acc.length - 1] += c; else acc.push(c);
    return acc;
  }, []).map((g) => g.normalize("NFC"));
}

/** Removes the language's ignorable marks (e.g. Russian stress) from text. */
export function withoutMarks(text, langCode) {
  const lang = getLanguage(langCode);
  return lang ? stripMarks(String(text ?? ""), lang.marks) : String(text ?? "");
}

/** First alternative of an answer, used as the visible option text. */
export const primaryAnswer = (answer) => String(answer ?? "").split(";")[0].trim();

/**
 * Character-by-character comparison for the spelling exercise.
 * Returns the target as display characters plus per-position status.
 */
export function compareCopy(typed, target, langCode, matching) {
  const lang = getLanguage(langCode);
  const marks = matching.ignoreMarks && lang ? lang.marks : [];
  const comparable = (ch) => {
    let c = matching.ignoreMarks && lang ? fold(ch, lang.foldings) : ch;
    return matching.ignoreCase ? c.toLocaleLowerCase() : c;
  };
  const tgt = graphemes(target).map((g) => g.normalize("NFD"));
  const typ = graphemes(typed).map((g) => g.normalize("NFD"));
  const base = (g) => [...g].filter((c) => !marks.includes(c)).join("").normalize("NFC");
  const status = typ.map((g, i) => (i < tgt.length && comparable(base(g)) === comparable(base(tgt[i])) ? "ok" : "wrong"));
  const firstError = status.indexOf("wrong");
  return {
    target: tgt.map((g) => g.normalize("NFC")),
    typed: typ.map((g) => g.normalize("NFC")),
    status,
    firstError,
    complete: firstError === -1 && typ.length === tgt.length,
    nextChar: firstError === -1 && typ.length < tgt.length ? base(tgt[typ.length]) : null,
  };
}
