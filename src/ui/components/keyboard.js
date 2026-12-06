import { LAYOUTS, charToCode, codeToChar, layoutRows } from "../../core/languages/keyboards.js";
import { usesNonLatinScript } from "../../core/languages/index.js";
import { esc, h } from "../dom.js";
import { layoutLabel, t } from "../i18n.js";
import { store } from "../store.js";

/** Detects the hardware layout via the Keyboard API (Chromium); null when unavailable. */
export async function detectHostKeyMap() {
  try {
    const map = await navigator.keyboard?.getLayoutMap?.();
    if (!map || !map.size) return null;
    const out = {};
    map.forEach((value, code) => { out[code] = value.toLocaleLowerCase(); });
    return out;
  } catch {
    return null;
  }
}

/** Key labels of the user's own keyboard, shown small on every on-screen key. */
export function hostLabels() {
  const host = store.library.settings.keyboard.host;
  if (host !== "auto" && LAYOUTS[host]) return codeToChar(host);
  return store.hostKeyMap ?? codeToChar("de-qwertz");
}

export function insertText(input, text) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.setRangeText(text, start, end, "end");
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function deleteBackward(input) {
  const start = input.selectionStart, end = input.selectionEnd;
  if (start !== end) input.setRangeText("", start, end, "end");
  else if (start > 0) {
    const before = [...input.value.slice(0, start)];
    before.pop();
    input.setRangeText("", before.join("").length, start, "end");
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const keepFocus = (el) => el.addEventListener("mousedown", (e) => e.preventDefault());

/**
 * On-screen keyboard for a target layout. Returns an element with
 * highlight(char | "Backspace" | null) to guide the copy exercise.
 */
export function createKeyboard(layoutId, getInput) {
  const layout = LAYOUTS[layoutId];
  const rows = layoutRows(layoutId);
  const labels = hostLabels();
  const toCode = charToCode(layoutId);
  let shift = false;
  let highlighted = null;
  const el = h(`<div class="osk" role="group" aria-label="${esc(t("keyboard.aria", { layout: layoutLabel(layoutId) }))}"></div>`);

  const press = (text) => {
    const input = getInput();
    if (!input || input.readOnly) return;
    insertText(input, text);
    if (shift) { shift = false; draw(); }
  };

  function key(char, code) {
    const shown = shift ? char.toLocaleUpperCase() : char;
    const hint = code && labels[code] && labels[code] !== char ? labels[code] : "";
    const b = h(`<button type="button" class="osk-key" data-char="${esc(char)}">
      <span class="osk-main">${esc(shown)}</span>${hint ? `<span class="osk-hint">${esc(hint.toLocaleUpperCase())}</span>` : ""}</button>`);
    keepFocus(b);
    b.onclick = () => press(shown);
    return b;
  }

  function special(label, cls, aria, fn) {
    const b = h(`<button type="button" class="osk-key ${cls}" aria-label="${aria}">${label}</button>`);
    keepFocus(b);
    b.onclick = fn;
    return b;
  }

  function draw() {
    el.innerHTML = "";
    const all = [...rows];
    if (layout.extra) all.push([...layout.extra].map((char) => ({ char, code: null })));
    const shiftRow = rows.length - 1;
    all.forEach((row, i) => {
      const r = h(`<div class="osk-row"></div>`);
      if (i === shiftRow) r.appendChild(special("⇧", `wide ${shift ? "on" : ""}`, t("keyboard.shift"), () => { shift = !shift; draw(); }));
      row.forEach((k) => r.appendChild(key(k.char, k.code)));
      if (i === shiftRow) r.appendChild(special("⌫", "wide backspace", t("keyboard.backspace"), () => { const inp = getInput(); if (inp && !inp.readOnly) deleteBackward(inp); }));
      el.appendChild(r);
    });
    const last = h(`<div class="osk-row"></div>`);
    last.appendChild(special(t("keyboard.space"), "space", t("keyboard.space"), () => press(" ")));
    el.appendChild(last);
    applyHighlight();
  }

  function applyHighlight() {
    el.querySelectorAll(".guide").forEach((k) => k.classList.remove("guide"));
    if (!highlighted) return;
    const target = highlighted === "Backspace"
      ? el.querySelector(".backspace")
      : highlighted === " " ? el.querySelector(".space")
        : el.querySelector(`[data-char="${CSS.escape(highlighted.toLocaleLowerCase())}"]`);
    target?.classList.add("guide");
  }

  el.highlight = (char) => { highlighted = char; applyHighlight(); };
  el.flash = (code) => {
    const char = Object.entries(toCode).find(([, c]) => c === code)?.[0];
    const k = char && el.querySelector(`[data-char="${CSS.escape(char)}"]`);
    if (!k) return;
    k.classList.add("pressed");
    setTimeout(() => k.classList.remove("pressed"), 120);
  };
  draw();
  return el;
}

/**
 * Lets the hardware keyboard type the target script by physical key position,
 * without changing the operating system layout. Only for non-Latin scripts.
 */
export function attachPhysicalMapping(input, layoutId, langCode, onKey) {
  if (!usesNonLatinScript(langCode)) return;
  const map = codeToChar(layoutId);
  input.addEventListener("keydown", (e) => {
    if (!store.library.settings.keyboard.physicalMapping || input.readOnly) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const char = map[e.code];
    if (!char) return;
    e.preventDefault();
    const upper = e.shiftKey !== (e.getModifierState?.("CapsLock") ?? false);
    insertText(input, upper ? char.toLocaleUpperCase() : char);
    onKey?.(e.code);
  });
}
