// Converts the German file format of the former "Vokabeltrainer" into the current deck format.
import { resolveLanguage } from "../languages/index.js";

export const isLegacyDeckFile = (data) => data && typeof data === "object" && !Array.isArray(data)
  && ("kartei" in data || "vokabeln" in data || "regeln" in data);

function legacyProgress(item) {
  const phase = Number.parseInt(item.phase, 10);
  if (!Number.isFinite(phase)) return undefined;
  const due = item.faellig ?? item.due;
  return { phase, due: due === "" ? null : due };
}

function legacyExample(e) {
  if (typeof e === "string") return { text: e };
  const keys = Object.keys(e ?? {});
  const translationKey = keys.find((k) => ["de", "uebersetzung", "übersetzung", "translation"].includes(k.toLowerCase()));
  const readingKey = keys.find((k) => ["lautschrift", "aussprache", "reading"].includes(k.toLowerCase()));
  const textKey = keys.find((k) => k !== translationKey && k !== readingKey);
  return { text: e[textKey], reading: e[readingKey], translation: e[translationKey] };
}

export function convertLegacyDeck(data) {
  const target = resolveLanguage(data.sprache);
  const native = resolveLanguage(data.uebersetzungssprache ?? data["übersetzungssprache"]) ?? "de";
  const deck = {
    name: data.kartei,
    kind: target ? "language" : "general",
    language: target ? { target, native } : undefined,
    contentLanguage: native,
  };
  const vocab = (data.vokabeln ?? []).map((v) => ({
    type: "vocab", term: v.wort, reading: v.lautschrift, explanation: v.erklaerung, translation: v.uebersetzung,
    progress: legacyProgress(v),
  }));
  const concepts = (data.regeln ?? []).map((r) => ({
    type: "concept", id: r.id, topic: r.thema, title: r.titel, statement: r.regel,
    explanation: r.erklaerung, caution: r.achtung,
    examples: (r.beispiele ?? []).map(legacyExample),
    exercises: (r.uebungen ?? []).map((u) => ({ type: "choice", question: u.frage, options: u.optionen, answer: u.antwort })),
  }));
  return { deck, cards: [...vocab, ...concepts] };
}
