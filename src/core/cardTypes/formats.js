// Answer formats for language-independent learning units (playbook decisions and drills).
// Every format is graded deterministically (see study/grading.js); click/drag formats need no
// normalisation of spellings. A card may carry several formats; the Leitner phase picks one.
import { compact, required, str, strList } from "./fields.js";
import { cardError } from "../errors.js";
import { givenChoice, write } from "./exercises.js";
import { gapAnswer, withBlank } from "./cloze.js";
import { shuffle } from "../random.js";
import { normalize } from "../text.js";

/** Default difficulty: 1 recognise, 2 assemble or map, 3 whole procedure. Overridable per format with "phases". */
export const TIERS = {
  single: 1, oddOneOut: 1,
  multiselect: 2, matching: 2, wordbank: 2, bucketing: 2, token: 2, cloze: 2,
  ordering: 3, assembly: 3, selectLines: 3,
};
export const FORMAT_TYPES = Object.keys(TIERS);
const ALIASES = { "odd-one-out": "oddOneOut", "select-lines": "selectLines", choice: "single" };
const MAX_ITEMS = 40;
const MAX_ARTIFACT = 8000;

const list = (v, field, min = 2) => {
  const out = strList(v).slice(0, MAX_ITEMS);
  if (out.length < min) throw cardError("formatField", { field, min });
  return out;
};
const indexIn = (items, value, field) => {
  const i = Number.isInteger(value) ? value : items.findIndex((x) => normalize(x) === normalize(value));
  if (!(i >= 0 && i < items.length)) throw cardError("formatRef", { field, value: String(value) });
  return i;
};
const phasesOf = (v) => {
  const p = (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
  return p.length ? [...new Set(p)].sort() : undefined;
};

/** Validates one format object; throws CardError with a field-specific message. */
export function parseFormat(raw) {
  const a = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  const type = ALIASES[a?.type] ?? a?.type;
  if (!a || !FORMAT_TYPES.includes(type)) throw cardError("decisionAnswer", { types: FORMAT_TYPES.join(", ") });
  const phases = phasesOf(a.phases);
  const done = (f) => compact({ ...f, phases });
  switch (type) {
    case "token":
      return done({ type, canonical: required(a, "canonical", "answer"), accept: strList(a.accept) });
    case "cloze": {
      const text = required(a, "text", "answer");
      if ([...text.matchAll(/\{\{([^{}]+)\}\}/g)].length !== 1) throw cardError("clozeGap", { type: "answer" });
      return done({ type, text, accept: strList(a.accept) });
    }
    case "single": case "oddOneOut": case "multiselect": {
      const options = list(a.options, "options");
      const correct = (Array.isArray(a.correct) ? a.correct : [a.correct]).filter((x) => x != null && x !== "")
        .map((c) => options[indexIn(options, c, "correct")]);
      if (!correct.length) throw cardError("formatField", { field: "correct", min: 1 });
      if (type !== "multiselect" && correct.length !== 1) throw cardError("formatOne", { field: "correct" });
      return done({ type, options, correct: [...new Set(correct)] });
    }
    case "ordering": {
      let items = list(a.items, "items");
      if (a.correct != null) {
        const order = Array.isArray(a.correct) ? a.correct.map(Number) : [];
        const valid = order.length === items.length && order.every((i) => Number.isInteger(i) && i >= 0 && i < items.length) && new Set(order).size === order.length;
        if (!valid) throw cardError("orderingCorrect");
        items = order.map((i) => items[i]);
      }
      return done({ type, items });
    }
    case "assembly": {
      const bank = list(a.bank, "bank");
      const correct = list(a.correct, "correct", 1);
      for (const c of correct) indexIn(bank, c, "correct");
      return done({ type, bank, correct });
    }
    case "matching": {
      const left = list(a.left, "left");
      const right = list(a.right, "right");
      const pairs = Array.isArray(a.pairs) ? a.pairs : left.map((_, i) => [i, i]);
      const map = new Array(left.length).fill(null);
      for (const p of pairs) {
        const l = indexIn(left, p?.[0], "pairs");
        if (map[l] !== null) throw cardError("formatOne", { field: `pairs (${left[l]})` });
        map[l] = indexIn(right, p?.[1], "pairs");
      }
      if (map.includes(null)) throw cardError("formatMissing", { field: "pairs", value: left[map.indexOf(null)] });
      return done({ type, left, right, map });
    }
    case "wordbank": {
      const text = required(a, "text", "answer");
      const bank = list(a.bank, "bank");
      const ids = [...text.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1].trim());
      if (!ids.length || new Set(ids).size !== ids.length) throw cardError("clozeGap", { type: "wordbank" });
      const gaps = {};
      for (const id of ids) {
        const accepted = strList(a.gaps?.[id]);
        if (!accepted.length) throw cardError("formatMissing", { field: "gaps", value: id });
        for (const g of accepted) indexIn(bank, g, `gaps.${id}`);
        gaps[id] = accepted;
      }
      return done({ type, text, bank, gaps });
    }
    case "bucketing": {
      const buckets = list(a.buckets, "buckets");
      const items = list(a.items, "items");
      const assign = items.map((it, i) => {
        const v = Array.isArray(a.assign) ? a.assign[i] : a.assign?.[it];
        if (v == null) throw cardError("formatMissing", { field: "assign", value: it });
        return indexIn(buckets, v, "assign");
      });
      return done({ type, buckets, items, assign });
    }
    default: { // selectLines
      const artifact = String(a.artifact ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
      if (!artifact.trim()) throw cardError("required", { type: "answer", field: "artifact" });
      if (artifact.length > MAX_ARTIFACT) throw cardError("formatField", { field: "artifact", min: 1 });
      const count = artifact.split("\n").length;
      const lines = (Array.isArray(a.correct_lines ?? a.correctLines) ? (a.correct_lines ?? a.correctLines) : []).map(Number);
      if (!lines.length || lines.some((n) => !Number.isInteger(n) || n < 1 || n > count)) throw cardError("formatLines", { count });
      return done({ type: "selectLines", artifact, lines: [...new Set(lines)].sort((x, y) => x - y) });
    }
  }
}

/** "answer" may be one format or a list; stored as given (object or array), read through formatsOf. */
export function parseFormats(raw) {
  const all = (Array.isArray(raw) ? raw : [raw]).slice(0, 8);
  if (!all.length || raw == null) throw cardError("decisionAnswer", { types: FORMAT_TYPES.join(", ") });
  const out = all.map(parseFormat);
  return out.length === 1 ? out[0] : out;
}

export const formatsOf = (answer) => (Array.isArray(answer) ? answer : answer ? [answer] : []);

/** Exported files use the documented field names. */
export function exportFormat(f) {
  const { phases } = f;
  switch (f.type) {
    case "matching": return compact({ type: f.type, left: f.left, right: f.right, pairs: f.map.map((r, l) => [l, r]), phases });
    case "bucketing": return compact({ type: f.type, buckets: f.buckets, items: f.items, assign: Object.fromEntries(f.items.map((it, i) => [it, f.assign[i]])), phases });
    case "selectLines": return compact({ type: "selectLines", artifact: f.artifact, correct_lines: f.lines, phases });
    default: return { ...f };
  }
}
export const exportFormats = (answer) => (Array.isArray(answer) ? answer.map(exportFormat) : exportFormat(answer));

/** The solution as one line of text. */
export function formatText(f) {
  switch (f.type) {
    case "token": return f.canonical;
    case "cloze": return f.text.replace(/\{\{([^{}]+)\}\}/g, "$1");
    case "single": case "oddOneOut": case "multiselect": return f.correct.join(" · ");
    case "ordering": return f.items.join(" → ");
    case "assembly": return f.correct.join(" ");
    case "matching": return f.left.map((l, i) => `${l} → ${f.right[f.map[i]]}`).join(" · ");
    case "wordbank": return f.text.replace(/\{\{([^{}]+)\}\}/g, (_, id) => f.gaps[id.trim()][0]);
    case "bucketing": return f.buckets.map((b, bi) => `${b}: ${f.items.filter((_, i) => f.assign[i] === bi).join(", ")}`).join(" · ");
    default: { const lines = f.artifact.split("\n"); return f.lines.map((n) => lines[n - 1].trim()).join(" · "); }
  }
}

const tierOf = (f) => TIERS[f.type];
const phaseTier = (phase) => (phase <= 2 ? 1 : phase <= 4 ? 2 : 3);

/**
 * The format for a phase: an explicit "phases" match wins; otherwise the default tier of the phase,
 * falling back to the nearest easier, then harder tier. Several candidates rotate at random.
 */
export function pickFormat(formats, phase, rng) {
  const explicit = formats.filter((f) => f.phases?.includes(phase));
  if (explicit.length) return explicit[Math.floor(rng() * explicit.length)];
  const free = formats.filter((f) => !f.phases);
  const pool = free.length ? free : formats;
  const want = phaseTier(phase);
  for (const tier of [want, want - 1, want - 2, want + 1, want + 2]) {
    const hit = pool.filter((f) => tierOf(f) === tier);
    if (hit.length) return hit[Math.floor(rng() * hit.length)];
  }
  return pool[0];
}

/** Whether a phase would rather recognise (tier 1) than use any of the card's formats. */
export const wantsRecognition = (formats, phase) =>
  !formats.some((f) => f.phases?.includes(phase)) && phaseTier(phase) === 1 && !formats.some((f) => tierOf(f) === 1);

/** Shuffles until the order differs from the solution (when that is possible). */
export function shuffledOrder(items, rng) {
  for (let i = 0; i < 6; i++) {
    const out = shuffle(items, rng);
    if (out.some((x, j) => x !== items[j])) return out;
  }
  return items.slice().reverse();
}

/** Builds the exercise for one format. All are strict: no "typo" override. */
export function formatExercise(f, prompt, lang, rng) {
  const base = { prompt, lang, strict: true, format: f.type };
  switch (f.type) {
    case "token":
      return { ...write({ prompt, answer: f.canonical, accepted: f.accept, lang }), ...base, mode: "write" };
    case "cloze":
      return { ...write({ prompt: { ...prompt, cloze: withBlank(f.text) }, answer: gapAnswer(f.text), accepted: f.accept, lang }), ...base, prompt: { ...prompt, cloze: withBlank(f.text) } };
    case "single": case "oddOneOut": case "multiselect": {
      const ex = givenChoice({ prompt, options: f.options, answers: f.correct, lang, rng });
      return { ...ex, ...base, multi: f.type === "multiselect" };
    }
    case "ordering":
      return { ...base, mode: "order", items: shuffledOrder(f.items, rng), answer: f.items };
    case "assembly":
      return { ...base, mode: "order", items: shuffle(f.bank, rng), answer: f.correct, free: true };
    case "matching": {
      const right = shuffle(f.right.map((text, i) => ({ text, i })), rng);
      return { ...base, mode: "match", left: f.left, right: right.map((r) => r.text), answer: f.map.map((ri) => right.findIndex((r) => r.i === ri)) };
    }
    case "wordbank": {
      const ids = [...f.text.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1].trim());
      const parts = f.text.split(/\{\{[^{}]+\}\}/);
      return { ...base, mode: "slots", parts, bank: shuffle(f.bank, rng), accepted: ids.map((id) => f.gaps[id]) };
    }
    case "bucketing": {
      const order = shuffle(f.items.map((_, i) => i), rng);
      return { ...base, mode: "bucket", buckets: f.buckets, items: order.map((i) => f.items[i]), answer: order.map((i) => f.assign[i]) };
    }
    default:
      return { ...base, mode: "lines", lines: f.artifact.split("\n"), answer: f.lines };
  }
}
