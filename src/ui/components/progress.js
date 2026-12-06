import { intervalDays } from "../../core/scheduler.js";
import { esc, formatDue, phaseColor, plural } from "../dom.js";
import { store } from "../store.js";

export function tilesHtml(s) {
  const pct = s.total ? Math.round((s.learned / s.total) * 100) : 0;
  return `<div class="tiles">
    <div class="card tile"><div class="k">Heute fällig</div><div class="v ${s.due ? "accent" : ""}">${s.due}</div>
      <div class="s">${s.due ? "bereit zum Lernen" : s.next ? `nächste Abfrage ${formatDue(s.next)}` : "alles erledigt"}</div></div>
    <div class="card tile"><div class="k">Karten</div><div class="v">${s.total}</div>
      <div class="s">${s.suspended ? `${s.suspended} pausiert` : "in allen Phasen"}</div></div>
    <div class="card tile"><div class="k">Gelernt (Phase 6)</div><div class="v">${pct}&thinsp;%</div><div class="s">${s.learned} von ${s.total}</div></div>
  </div>`;
}

export function phaseChartHtml(s) {
  const settings = store.library.settings;
  const max = Math.max(1, ...s.phases.map((p) => p.total));
  const bars = s.phases.map((p) => {
    const height = (p.total / max) * 100;
    const dueHeight = p.total ? (p.due / p.total) * height : 0;
    const days = intervalDays(settings, p.phase);
    const sub = p.due ? `<div class="bar-sub due">${p.due} fällig</div>`
      : p.phase === 1 ? `<div class="bar-sub">sofort</div>`
        : p.phase === 6 && days === 0 ? `<div class="bar-sub">gelernt</div>`
          : `<div class="bar-sub">${plural(days, "Tag", "Tage")}</div>`;
    return `<div class="bar-col"><div class="bar-count">${p.total}</div>
      <div class="bar-track"><div class="bar-fill" style="height:${height}%;background:${phaseColor(p.phase)}"></div>
        <div class="bar-due" style="height:${dueHeight}%"></div></div>
      <div class="bar-label">Phase ${p.phase}</div>${sub}</div>`;
  }).join("");
  const mc = settings.choiceUntilPhase;
  return `<div class="card card-pad"><h2>Lernfortschritt</h2>
    <div class="chart" role="img" aria-label="Verteilung der Karten auf die sechs Phasen">${bars}</div>
    <div class="legend">
      ${mc >= 1 ? `<span>Phase 1–${mc}: Auswahl${settings.copyInChoicePhases ? " + Abschreiben" : ""}</span>` : ""}
      ${mc < 6 ? `<span>Phase ${mc + 1}–6: selbst schreiben</span>` : ""}
      <span>Schraffiert = heute fällig</span></div></div>`;
}

export function progressStrip(s) {
  if (!s.total) return `<div class="progress"></div>`;
  return `<div class="progress">${s.phases.map((p) => `<span style="width:${(p.total / s.total) * 100}%;background:${phaseColor(p.phase)}"></span>`).join("")}</div>`;
}

export const metaLine = (parts) => parts.filter(Boolean).map(esc).join(" · ");
