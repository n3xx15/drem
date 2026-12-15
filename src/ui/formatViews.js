// Rendering and input for the click formats: matching, word bank, buckets and marking lines.
// State lives on the current study item (`c.fmt`); the study view calls these helpers.
import { esc, icon } from "./dom.js";
import { t } from "./i18n.js";
import { normalize } from "../core/text.js";

export const FORMAT_MODES = new Set(["match", "slots", "bucket", "lines"]);

/** Fresh input state for an exercise. */
export function initialInput(ex) {
  switch (ex.mode) {
    case "match": return ex.left.map(() => null);
    case "slots": return ex.accepted.map(() => null);
    case "bucket": return ex.items.map(() => null);
    case "lines": return [];
    default: return null;
  }
}

/** The response handed to the grader. */
export const responseOf = (ex, input) => (ex.mode === "lines" ? [...input] : input.slice());

/** Whether enough is filled in to check. */
export const complete = (ex, input) => (ex.mode === "lines" ? input.length > 0 : input.every((v) => v !== null));

export function instructionFor(ex) {
  const key = { oddOneOut: "oddOneOut", assembly: "assembly" }[ex.format] ?? { match: "match", slots: "slots", bucket: "bucket", lines: "lines" }[ex.mode];
  return key ? t(`formats.${key}`) : null;
}

/** The solution as text for the feedback box. */
export function solutionText(ex) {
  switch (ex.mode) {
    case "match": return ex.left.map((l, i) => `${l} → ${ex.right[ex.answer[i]]}`).join(" · ");
    case "slots": return ex.parts.map((p, i) => p + (i < ex.accepted.length ? ex.accepted[i][0] : "")).join("");
    case "bucket": return ex.buckets.map((b, bi) => `${b}: ${ex.items.filter((_, i) => ex.answer[i] === bi).join(", ")}`).join(" · ");
    case "lines": return t("formats.linesSolution", { lines: ex.answer.join(", ") });
    default: return "";
  }
}

const mark = (answered, ok) => (answered ? (ok ? "correct" : "wrong") : "");

export function formatHtml(ex, input, answered) {
  switch (ex.mode) {
    case "match":
      return `<div class="fmt-match">${ex.left.map((l, i) => `<div class="fmt-row ${mark(answered, input[i] === ex.answer[i])}">
        <span class="fmt-left">${esc(l)}</span>${icon("chevron")}
        <select class="input" data-match="${i}" ${answered ? "disabled" : ""} aria-label="${esc(l)}">
          <option value="">–</option>${ex.right.map((r, ri) => `<option value="${ri}" ${input[i] === ri ? "selected" : ""}>${esc(r)}</option>`).join("")}
        </select></div>`).join("")}</div>`;
    case "slots": {
      const okAt = (k) => input[k] !== null && ex.accepted[k].some((a) => normalize(a) === normalize(ex.bank[input[k]]));
      const text = ex.parts.map((p, k) => esc(p) + (k < ex.accepted.length
        ? `<button class="slot ${mark(answered, okAt(k))} ${input[k] === null ? "empty" : ""}" data-slot="${k}" ${answered ? "disabled" : ""}>${input[k] === null ? "&nbsp;" : esc(ex.bank[input[k]])}</button>`
        : "")).join("");
      const bank = answered ? "" : `<div class="fmt-bank">${ex.bank.map((b, i) => `<button class="letter-tile bank-tile" data-bank="${i}" ${input.includes(i) ? "disabled" : ""}>${esc(b)}</button>`).join("")}</div>`;
      return `<div class="fmt-slots"><code class="fmt-text">${text}</code>${bank}</div>`;
    }
    case "bucket":
      return `<div class="fmt-bucket">${ex.items.map((it, i) => `<div class="fmt-row ${mark(answered, input[i] === ex.answer[i])}">
        <span class="fmt-left">${esc(it)}</span>
        <div class="segmented" role="group" aria-label="${esc(it)}">${ex.buckets.map((b, bi) => `<button data-bucket="${i}:${bi}" class="${input[i] === bi ? "on" : ""}" ${answered ? "disabled" : ""}>${esc(b)}</button>`).join("")}</div>
      </div>`).join("")}</div>`;
    case "lines":
      return `<div class="fmt-lines" role="group">${ex.lines.map((line, i) => {
        const n = i + 1, picked = input.includes(n), right = ex.answer.includes(n);
        const cls = answered ? (right && picked ? "correct" : right ? "missed" : picked ? "wrong" : "") : picked ? "picked" : "";
        return `<button class="fmt-line ${cls}" data-line="${n}" ${answered ? "disabled" : ""} aria-pressed="${picked}"><span class="ln">${n}</span><code>${esc(line) || "&nbsp;"}</code></button>`;
      }).join("")}</div>`;
    default:
      return "";
  }
}

/** Wires the inputs; `changed` re-renders. */
export function bindFormat(box, ex, input, changed) {
  box.querySelectorAll("[data-match]").forEach((s) => (s.onchange = () => { input[Number(s.dataset.match)] = s.value === "" ? null : Number(s.value); }));
  box.querySelectorAll("[data-bank]").forEach((b) => (b.onclick = () => {
    const free = input.indexOf(null);
    if (free < 0) return;
    input[free] = Number(b.dataset.bank);
    changed();
  }));
  box.querySelectorAll("[data-slot]").forEach((b) => (b.onclick = () => { input[Number(b.dataset.slot)] = null; changed(); }));
  box.querySelectorAll("[data-bucket]").forEach((b) => (b.onclick = () => {
    const [i, bi] = b.dataset.bucket.split(":").map(Number);
    input[i] = bi;
    changed();
  }));
  box.querySelectorAll("[data-line]").forEach((b) => (b.onclick = () => {
    const n = Number(b.dataset.line);
    const at = input.indexOf(n);
    if (at >= 0) input.splice(at, 1); else input.push(n);
    changed();
  }));
}
