import { getCardType } from "../core/cardTypes/index.js";
import { answersOf } from "../core/cardTypes/choice.js";
import { filled } from "../core/cardTypes/cloze.js";
import { esc, icon } from "./dom.js";

export const TYPE_ICONS = { vocab: "vocab", choice: "choice", text: "text", cloze: "cloze", concept: "concept" };

export const typeChip = (type) => `<span class="chip">${icon(TYPE_ICONS[type] ?? "deck")}${esc(getCardType(type)?.label ?? type)}</span>`;

const reading = (r) => (r ? ` <span class="reading">[${esc(r)}]</span>` : "");

function examplesHtml(list = []) {
  if (!list.length) return "";
  return `<div class="examples">${list.map((e) => `<div class="example">
    <div class="ex-text">${esc(e.text)}</div><div class="ex-tr">${esc(e.translation ?? "")}</div>
    <div class="ex-rd">${e.reading ? `[${esc(e.reading)}]` : ""}</div></div>`).join("")}</div>`;
}

export function conceptHtml(c, { showTitle = true } = {}) {
  return `<div class="concept">
    ${showTitle ? `${c.topic ? `<div class="concept-topic">${esc(c.topic)}</div>` : ""}<div class="concept-title">${esc(c.title)}</div>` : ""}
    ${c.statement ? `<div class="concept-statement">${esc(c.statement)}</div>` : ""}
    ${c.explanation ? `<p class="concept-expl">${esc(c.explanation)}</p>` : ""}
    ${examplesHtml(c.examples)}
    ${c.caution ? `<div class="callout">${icon("warn")}<div><b>Achtung:</b> ${esc(c.caution)}</div></div>` : ""}
  </div>`;
}

/** Background shown after answering, specific to each card type. */
export function detailHtml(card) {
  const c = card.content;
  switch (card.type) {
    case "vocab":
      return `<div class="detail"><div class="detail-main">${esc(c.term)}${reading(c.reading)} = ${esc(c.translation)}</div>
        ${c.explanation ? `<div class="muted">${esc(c.explanation)}</div>` : ""}${examplesHtml(c.examples)}</div>`;
    case "cloze":
      return `<div class="detail"><div class="detail-main">${esc(filled(c.text))}</div>
        ${c.translation ? `<div class="muted">${esc(c.translation)}</div>` : ""}${c.explanation ? `<p>${esc(c.explanation)}</p>` : ""}</div>`;
    case "concept":
      return conceptHtml(c);
    default:
      return c.explanation ? `<div class="detail"><p>${esc(c.explanation)}</p></div>` : "";
  }
}

// ---------------------------------------------------------------- editor

// kind: line | area | lines (one entry per line) | json
const FORMS = {
  vocab: [
    { key: "term", label: "Wort – richtige Schreibweise", kind: "line", target: true, big: true },
    { key: "reading", label: "Aussprache / Lautschrift", kind: "line", optional: true },
    { key: "translation", label: "Übersetzung", kind: "line", big: true, hint: "Mehrere richtige Antworten mit ; trennen, (Klammern) sind optional." },
    { key: "explanation", label: "Erklärung", kind: "area", optional: true },
    { key: "examples", label: "Beispiele (JSON)", kind: "json", optional: true, hint: '[{"text": "…", "reading": "…", "translation": "…"}]' },
  ],
  choice: [
    { key: "question", label: "Frage", kind: "area" },
    { key: "options", label: "Antwortmöglichkeiten (eine pro Zeile)", kind: "lines" },
    { key: "answer", label: "Richtige Antwort(en) (eine pro Zeile)", kind: "lines", hint: "Muss exakt einer Antwortmöglichkeit entsprechen." },
    { key: "explanation", label: "Erklärung", kind: "area", optional: true },
  ],
  text: [
    { key: "question", label: "Frage", kind: "area" },
    { key: "answer", label: "Antwort", kind: "line", target: true },
    { key: "accept", label: "Weitere akzeptierte Antworten (eine pro Zeile)", kind: "lines", optional: true },
    { key: "explanation", label: "Erklärung", kind: "area", optional: true },
  ],
  cloze: [
    { key: "text", label: "Satz mit Lücke", kind: "line", target: true, big: true, hint: "Die Lücke in doppelte geschweifte Klammern setzen: Я {{рад}}." },
    { key: "translation", label: "Übersetzung", kind: "line", optional: true },
    { key: "hint", label: "Hinweis", kind: "line", optional: true },
    { key: "options", label: "Auswahl für Multiple Choice (eine pro Zeile)", kind: "lines", optional: true },
    { key: "explanation", label: "Erklärung", kind: "area", optional: true },
  ],
  concept: [
    { key: "title", label: "Titel", kind: "line" },
    { key: "topic", label: "Thema", kind: "line", optional: true },
    { key: "statement", label: "Kernaussage", kind: "area" },
    { key: "explanation", label: "Erklärung", kind: "area", optional: true },
    { key: "caution", label: "Achtung", kind: "area", optional: true },
    { key: "examples", label: "Beispiele (JSON)", kind: "json", optional: true, hint: '[{"text": "…", "reading": "…", "translation": "…"}]' },
    { key: "exercises", label: "Übungen (JSON)", kind: "json", optional: true, hint: '[{"type": "choice", "question": "…", "options": ["…"], "answer": "…"}]' },
  ],
};

export const editorFields = (type) => FORMS[type] ?? [];

export function fieldHtml(field, value) {
  const id = `f-${field.key}`;
  const label = `<label for="${id}">${esc(field.label)}${field.optional ? ' <span class="muted">(optional)</span>' : ""}</label>`;
  const hint = field.hint ? `<span class="hint">${esc(field.hint)}</span>` : "";
  let control;
  if (field.kind === "line") {
    control = `<input class="input ${field.big ? "big" : ""}" id="${id}" data-key="${field.key}" value="${esc(value ?? "")}">`;
  } else if (field.kind === "lines") {
    const v = Array.isArray(value) ? value.join("\n") : value ?? "";
    control = `<textarea class="input" id="${id}" data-key="${field.key}" rows="4">${esc(v)}</textarea>`;
  } else if (field.kind === "json") {
    const v = value == null || (Array.isArray(value) && !value.length) ? "" : JSON.stringify(value, null, 2);
    control = `<textarea class="input mono" id="${id}" data-key="${field.key}" rows="5" spellcheck="false">${esc(v)}</textarea>`;
  } else {
    control = `<textarea class="input" id="${id}" data-key="${field.key}" rows="2">${esc(value ?? "")}</textarea>`;
  }
  return `<div class="field">${label}${control}${hint}</div>`;
}

/** Reads the form back into a raw import object; throws with a readable message on bad JSON. */
export function readFields(type, root) {
  const raw = {};
  for (const f of editorFields(type)) {
    const v = root.querySelector(`[data-key="${f.key}"]`).value;
    if (f.kind === "lines") raw[f.key] = v.split("\n").map((s) => s.trim()).filter(Boolean);
    else if (f.kind === "json") {
      if (!v.trim()) continue;
      try { raw[f.key] = JSON.parse(v); } catch { throw new Error(`„${f.label}“ ist kein gültiges JSON.`); }
    } else raw[f.key] = v;
  }
  if (type === "choice" && raw.answer?.length === 1) raw.answer = raw.answer[0];
  return raw;
}

export const answerSummary = (card) => (card.type === "choice" ? answersOf(card.content).join(", ") : getCardType(card.type).subtitle(card.content));
