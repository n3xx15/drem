import { getCardType } from "../core/cardTypes/index.js";
import { answersOf } from "../core/cardTypes/choice.js";
import { filled } from "../core/cardTypes/cloze.js";
import { answerText } from "../core/cardTypes/decision.js";
import { formatsOf, formatText } from "../core/cardTypes/formats.js";
import { esc, icon } from "./dom.js";
import { cardTypeLabel, t } from "./i18n.js";
import { speakButton } from "./speech.js";

export const TYPE_ICONS = { vocab: "vocab", choice: "choice", text: "text", cloze: "cloze", concept: "concept", decision: "decision", scenario: "scenario", drill: "drill" };

export const typeChip = (type) => `<span class="chip">${icon(TYPE_ICONS[type] ?? "deck")}${esc(cardTypeLabel(type))}</span>`;

const reading = (r) => (r ? ` <span class="reading">[${esc(r)}]</span>` : "");

function examplesHtml(list = [], lang) {
  if (!list.length) return "";
  return `<div class="examples">${list.map((e) => `<div class="example">
    <div class="ex-text">${esc(e.text)}${speakButton(e.text, lang, "small")}</div><div class="ex-tr">${esc(e.translation ?? "")}</div>
    <div class="ex-rd">${e.reading ? `[${esc(e.reading)}]` : ""}</div></div>`).join("")}</div>`;
}

export function conceptHtml(c, { showTitle = true, lang } = {}) {
  return `<div class="concept">
    ${showTitle ? `${c.topic ? `<div class="concept-topic">${esc(c.topic)}</div>` : ""}<div class="concept-title">${esc(c.title)}</div>` : ""}
    ${c.statement ? `<div class="concept-statement">${esc(c.statement)}</div>` : ""}
    ${c.explanation ? `<p class="concept-expl">${esc(c.explanation)}</p>` : ""}
    ${examplesHtml(c.examples, lang)}
    ${c.caution ? `<div class="callout">${icon("warn")}<div><b>${t("concept.caution")}</b> ${esc(c.caution)}</div></div>` : ""}
  </div>`;
}

/** Display name of a playbook stage: the deck's label, otherwise the id itself. */
export const stageLabel = (deck, id) => deck?.stages?.find((s) => s.id === id)?.label || id || "";

/** Tools are reference only: collapsed, with copyable examples. */
function toolsHtml(tools = []) {
  if (!tools.length) return "";
  return `<details class="tools"><summary>${icon("chevron")}${t("playbook.tools", { count: tools.length })}</summary><ul>${tools.map((x) => `<li>
    <b>${esc(x.name)}</b>${x.note ? ` <span class="muted">– ${esc(x.note)}</span>` : ""}${x.example ? `<code>${esc(x.example)}</code>` : ""}</li>`).join("")}</ul></details>`;
}

/** Solution of a playbook node: the move, why, the checked answer and the tools. */
export function decisionHtml(c, deck, titleOf = (id) => id, { showTitle = true } = {}) {
  const answer = answerText(c.answer);
  return `<div class="detail decision">
    ${showTitle && c.title ? `<div class="detail-title">${esc(c.title)}</div>` : ""}
    <div class="detail-main">${esc(c.decision)}</div>
    ${c.rationale ? `<p class="rationale"><b>${t("playbook.why")}</b> ${esc(c.rationale)}</p>` : ""}
    ${answer && answer !== c.decision ? `<div class="muted small">${t("playbook.checkedAnswer")}: ${esc(answer)}</div>` : ""}
    ${toolsHtml(c.tools)}
    ${c.next?.length ? `<div class="muted small">${t("playbook.next")}: ${c.next.map((id) => esc(titleOf(id))).join(", ")}</div>` : ""}</div>`;
}

/** Background shown after answering, specific to each card type. */
export function detailHtml(card, lang, deck, titleOf) {
  const c = card.content;
  switch (card.type) {
    case "vocab":
      return `<div class="detail"><div class="detail-main">${esc(c.term)}${speakButton(c.term, lang, "small")}${reading(c.reading)} = ${esc(c.translation)}</div>
        ${c.explanation ? `<div class="muted">${esc(c.explanation)}</div>` : ""}${examplesHtml(c.examples, lang)}</div>`;
    case "cloze":
      return `<div class="detail"><div class="detail-main">${esc(filled(c.text))}${speakButton(filled(c.text), lang, "small")}</div>
        ${c.translation ? `<div class="muted">${esc(c.translation)}</div>` : ""}${c.explanation ? `<p>${esc(c.explanation)}</p>` : ""}</div>`;
    case "concept":
      return conceptHtml(c, { lang });
    case "decision":
      return decisionHtml(c, deck, titleOf);
    case "scenario":
      return `<div class="detail"><div class="detail-main">${esc(c.entry ?? "")}</div><ol class="chain-log">${(c.steps ?? []).map((s) => `<li><div><div>${esc(s.node)}</div>${s.outcome ? `<div class="muted small">→ ${esc(s.outcome)}</div>` : ""}</div></li>`).join("")}</ol></div>`;
    case "drill":
      return `<div class="detail decision"><div class="detail-main">${esc(formatsOf(c.answer).map(formatText).join("  |  "))}</div>
        ${c.explanation ? `<p class="rationale">${esc(c.explanation)}</p>` : ""}</div>`;
    default:
      return c.explanation ? `<div class="detail"><p>${esc(c.explanation)}</p></div>` : "";
  }
}

// ---------------------------------------------------------------- editor

// kind: line | area | lines (one entry per line) | json. Labels: editor.<type>.<key>, hints: editor.<type>.<key>Hint
const FORMS = {
  vocab: [
    { key: "term", kind: "line", target: true, big: true },
    { key: "reading", kind: "line", optional: true },
    { key: "translation", kind: "line", big: true, hint: true },
    { key: "explanation", kind: "area", optional: true },
    { key: "examples", kind: "json", optional: true, hint: true },
  ],
  choice: [
    { key: "question", kind: "area" },
    { key: "options", kind: "lines" },
    { key: "answer", kind: "lines", hint: true },
    { key: "explanation", kind: "area", optional: true },
  ],
  text: [
    { key: "question", kind: "area" },
    { key: "answer", kind: "line", target: true },
    { key: "accept", kind: "lines", optional: true },
    { key: "explanation", kind: "area", optional: true },
  ],
  cloze: [
    { key: "text", kind: "line", target: true, big: true, hint: true },
    { key: "translation", kind: "line", optional: true },
    { key: "hint", kind: "line", optional: true },
    { key: "options", kind: "lines", optional: true },
    { key: "explanation", kind: "area", optional: true },
  ],
  decision: [
    { key: "title", kind: "line", big: true },
    { key: "stage", kind: "line", hint: true },
    { key: "state", kind: "area", hint: true },
    { key: "decision", kind: "area" },
    { key: "rationale", kind: "area", optional: true },
    { key: "answer", kind: "json", hint: true },
    { key: "tools", kind: "json", optional: true, hint: true },
    { key: "parent", kind: "line", optional: true },
    { key: "next", kind: "lines", optional: true },
  ],
  drill: [
    { key: "title", kind: "line", optional: true },
    { key: "question", kind: "area" },
    { key: "answer", kind: "json", hint: true },
    { key: "explanation", kind: "area", optional: true },
  ],
  scenario: [
    { key: "title", kind: "line", big: true },
    { key: "target", kind: "line", optional: true },
    { key: "entry", kind: "area" },
    { key: "steps", kind: "json", hint: true },
  ],
  concept: [
    { key: "title", kind: "line" },
    { key: "topic", kind: "line", optional: true },
    { key: "statement", kind: "area" },
    { key: "explanation", kind: "area", optional: true },
    { key: "caution", kind: "area", optional: true },
    { key: "examples", kind: "json", optional: true, hint: true },
    { key: "exercises", kind: "json", optional: true, hint: true },
  ],
};

export const editorFields = (type) => (FORMS[type] ?? []).map((f) => ({
  ...f,
  label: t(`editor.${type}.${f.key}`),
  hint: f.hint ? t(`editor.${type}.${f.key}Hint`) : "",
}));

export function fieldHtml(field, value) {
  const id = `f-${field.key}`;
  const label = `<label for="${id}">${esc(field.label)}${field.optional ? ` <span class="muted">${t("common.optional")}</span>` : ""}</label>`;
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
      try { raw[f.key] = JSON.parse(v); } catch { throw new Error(t("error.fieldJson", { field: f.label })); }
    } else raw[f.key] = v;
  }
  if (type === "choice" && raw.answer?.length === 1) raw.answer = raw.answer[0];
  return raw;
}

export const answerSummary = (card) => (card.type === "choice" ? answersOf(card.content).join(", ") : getCardType(card.type).subtitle(card.content));
