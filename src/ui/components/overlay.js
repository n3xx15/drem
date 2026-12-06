import { $, esc, h, icon } from "../dom.js";
import { t } from "../i18n.js";

export function toast(message, ms = 3500) {
  const el = h(`<div class="toast" role="status">${esc(message)}</div>`);
  $("#toastHost").appendChild(el);
  setTimeout(() => el.remove(), ms);
}

/**
 * Opens a dialog. `actions` are buttons; an action's onClick may return false to keep the dialog open,
 * or any other value to close it and resolve the promise with that value.
 */
export function modal({ title, body, actions = [], wide = false, onMount }) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const el = h(`<div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal ${wide ? "wide" : ""}"><div class="modal-body"><h2>${esc(title)}</h2><div class="mb"></div></div>
      <div class="modal-foot"></div></div></div>`);
    const mb = $(".mb", el);
    if (typeof body === "string") mb.innerHTML = body; else if (body) mb.appendChild(body);
    const foot = $(".modal-foot", el);

    const close = (value) => {
      el.remove();
      document.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
      resolve(value);
    };
    for (const a of actions) {
      const b = h(`<button class="btn ${a.primary ? "primary" : ""} ${a.danger ? "danger" : ""}">${esc(a.label)}</button>`);
      b.onclick = async () => {
        if (!a.onClick) return close(a.value);
        const r = await a.onClick(el);
        if (r !== false) close(r === undefined ? a.value : r);
      };
      foot.appendChild(b);
    }
    function onKey(e) {
      if (e.key === "Escape") { e.stopPropagation(); close(null); }
      else if (e.key === "Enter" && !e.shiftKey && !["TEXTAREA", "BUTTON", "SELECT"].includes(e.target.tagName)) {
        const i = actions.findIndex((a) => a.primary);
        if (i >= 0) { e.preventDefault(); e.stopPropagation(); foot.children[i].click(); }
      }
    }
    document.addEventListener("keydown", onKey, true);
    el.addEventListener("mousedown", (e) => { if (e.target === el) close(null); });
    $("#modalRoot").appendChild(el);
    onMount?.(el, close);
    setTimeout(() => (el.querySelector("input, select, textarea") ?? foot.querySelector(".primary"))?.focus(), 20);
  });
}

export const confirmDialog = (title, text, okLabel = t("common.delete"), danger = true) => modal({
  title, body: `<p class="muted">${esc(text)}</p>`,
  actions: [{ label: t("common.cancel"), value: false }, { label: okLabel, value: true, primary: !danger, danger }],
});

export function popupMenu(anchor, items) {
  closeMenu();
  const m = h(`<div class="menu" role="menu"></div>`);
  for (const it of items) {
    if (it === "-") { m.appendChild(h("<hr>")); continue; }
    const b = h(`<button role="menuitem" class="${it.danger ? "danger" : ""}">${icon(it.icon)}${esc(it.label)}</button>`);
    b.onclick = () => { closeMenu(); it.onClick(); };
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 4 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 4 : r.bottom + 4}px`;
  const outside = (e) => { if (!m.contains(e.target)) closeMenu(); };
  m._outside = outside;
  setTimeout(() => document.addEventListener("mousedown", outside));
  m.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  m.querySelector("button")?.focus();
}

export function closeMenu() {
  const m = document.querySelector(".menu");
  if (!m) return;
  document.removeEventListener("mousedown", m._outside);
  m.remove();
}
