import { intervalDays } from "../../core/scheduler.js";
import { esc, formatDue, phaseColor } from "../dom.js";
import { t } from "../i18n.js";
import { store } from "../store.js";

export function tilesHtml(s) {
  const pct = s.total ? Math.round((s.learned / s.total) * 100) : 0;
  return `<div class="tiles">
    <div class="card tile"><div class="k">${t("stats.dueToday")}</div><div class="v ${s.due ? "accent" : ""}">${s.due}</div>
      <div class="s">${s.due ? t("stats.readyToLearn") : s.next ? t("stats.nextReview", { when: formatDue(s.next) }) : t("stats.allDone")}</div></div>
    <div class="card tile"><div class="k">${t("stats.cards")}</div><div class="v">${s.total}</div>
      <div class="s">${s.suspended ? t("stats.suspended", { count: s.suspended }) : t("stats.inAllPhases")}</div></div>
    <div class="card tile"><div class="k">${t("stats.learned")}</div><div class="v">${pct}&thinsp;%</div><div class="s">${t("stats.ofTotal", { n: s.learned, total: s.total })}</div></div>
  </div>`;
}

export function phaseChartHtml(s) {
  const settings = store.library.settings;
  const max = Math.max(1, ...s.phases.map((p) => p.total));
  const bars = s.phases.map((p) => {
    const height = (p.total / max) * 100;
    const dueHeight = p.total ? (p.due / p.total) * height : 0;
    const days = intervalDays(settings, p.phase);
    const sub = p.due ? `<div class="bar-sub due">${t("chart.due", { count: p.due })}</div>`
      : p.phase === 1 ? `<div class="bar-sub">${t("chart.immediately")}</div>`
        : p.phase === 6 && days === 0 ? `<div class="bar-sub">${t("due.learned")}</div>`
          : `<div class="bar-sub">${t("chart.days", { count: days })}</div>`;
    return `<div class="bar-col"><div class="bar-count">${p.total}</div>
      <div class="bar-track"><div class="bar-fill" style="height:${height}%;background:${phaseColor(p.phase)}"></div>
        <div class="bar-due" style="height:${dueHeight}%"></div></div>
      <div class="bar-label">${t("phase.n", { n: p.phase })}</div>${sub}</div>`;
  }).join("");
  const mc = settings.choiceUntilPhase;
  const helpUntil = settings.scaffold === "off" ? mc : Math.max(mc, settings.scaffoldUntilPhase);
  return `<div class="card card-pad"><h2>${t("chart.title")}</h2>
    <div class="chart" role="img" aria-label="${t("chart.aria")}">${bars}</div>
    <div class="legend">
      ${mc >= 1 ? `<span>${t(settings.spelling.when === "never" ? "chart.legendChoice" : "chart.legendChoiceSpelling", { to: mc })}</span>` : ""}
      ${helpUntil > mc ? `<span>${t("chart.legendScaffold", { from: mc + 1, to: helpUntil })}</span>` : ""}
      ${helpUntil < 6 ? `<span>${t("chart.legendWrite", { from: helpUntil + 1 })}</span>` : ""}
      <span>${t("chart.legendHatched")}</span></div></div>`;
}

export function progressStrip(s) {
  if (!s.total) return `<div class="progress"></div>`;
  return `<div class="progress">${s.phases.map((p) => `<span style="width:${(p.total / s.total) * 100}%;background:${phaseColor(p.phase)}"></span>`).join("")}</div>`;
}

