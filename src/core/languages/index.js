import { LAYOUTS } from "./keyboards.js";

const STRESS_MARKS = ["́", "̀"];

const SCRIPTS = {
  Latn: null,
  Cyrl: /[Ѐ-ӿ]/,
  Grek: /[Ͱ-Ͽἀ-῿]/,
};

// marks:    combining characters ignored when matching answers (only pure pronunciation aids)
// foldings: letter pairs treated as equal when matching answers
const PACKS = [
  { code: "ru", nativeName: "Русский", aliases: ["russisch", "russian"], script: "Cyrl", marks: STRESS_MARKS, foldings: [["ё", "е"]], layouts: ["ru-gost"] },
  { code: "uk", nativeName: "Українська", aliases: ["ukrainisch", "ukrainian"], script: "Cyrl", marks: STRESS_MARKS, layouts: ["uk-dstu"] },
  { code: "bg", nativeName: "Български", aliases: ["bulgarisch", "bulgarian"], script: "Cyrl", marks: STRESS_MARKS, layouts: ["bg-phonetic"] },
  { code: "sr", nativeName: "Српски", aliases: ["serbisch", "serbian"], script: "Cyrl", marks: STRESS_MARKS, layouts: ["sr-cyrl"] },
  { code: "el", nativeName: "Ελληνικά", aliases: ["griechisch", "greek"], script: "Grek", layouts: ["el-std"] },
  { code: "de", nativeName: "Deutsch", aliases: ["deutsch", "german"], script: "Latn", layouts: ["de-qwertz", "ch-qwertz"] },
  { code: "en", nativeName: "English", aliases: ["englisch", "english"], script: "Latn", layouts: ["en-us", "en-gb"] },
  { code: "fr", nativeName: "Français", aliases: ["französisch", "french"], script: "Latn", layouts: ["fr-azerty"] },
  { code: "es", nativeName: "Español", aliases: ["spanisch", "spanish"], script: "Latn", layouts: ["es-qwerty"] },
  { code: "it", nativeName: "Italiano", aliases: ["italienisch", "italian"], script: "Latn", layouts: ["it-qwerty"] },
  { code: "pl", nativeName: "Polski", aliases: ["polnisch", "polish"], script: "Latn", layouts: ["pl-programmer"] },
  { code: "cs", nativeName: "Čeština", aliases: ["tschechisch", "czech"], script: "Latn", layouts: ["cs-qwertz"] },
].map((p) => Object.freeze({ dir: "ltr", marks: [], foldings: [], ...p }));

const BY_CODE = new Map(PACKS.map((p) => [p.code, p]));

export const languages = () => PACKS;
export const getLanguage = (code) => BY_CODE.get(code) ?? null;
export const languageName = (code) => getLanguage(code)?.nativeName ?? code;

/** Resolves a code, German/English/native name ("Russisch", "russian", "Русский") to a language code. */
export function resolveLanguage(value) {
  const v = String(value ?? "").trim().toLocaleLowerCase();
  if (!v) return null;
  const hit = PACKS.find((p) => p.code === v || p.nativeName.toLocaleLowerCase() === v || p.aliases.includes(v));
  return hit?.code ?? null;
}

export const usesNonLatinScript = (code) => (getLanguage(code)?.script ?? "Latn") !== "Latn";

export function containsScriptOf(code, text) {
  const re = SCRIPTS[getLanguage(code)?.script];
  return re ? re.test(String(text ?? "")) : false;
}

export function layoutFor(code, settings) {
  const pack = getLanguage(code);
  if (!pack) return null;
  const chosen = settings?.keyboard?.layouts?.[code];
  return chosen && LAYOUTS[chosen] ? chosen : pack.layouts[0];
}
