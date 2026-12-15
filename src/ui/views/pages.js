import { cardTypes, getCardType } from "../../core/cardTypes/index.js";
import { scenarioUnlocked } from "../../core/cardTypes/scenario.js";
import { layoutFor } from "../../core/languages/index.js";
import {
  cardsOf, childFolders, deckById, deckIdsUnder, decksIn, folderById, folderPath, removeDeck, removeFolder, stats,
} from "../../core/library.js";
import { newProgress } from "../../core/scheduler.js";
import { answerSummary, decisionHtml, stageLabel, typeChip } from "../cardViews.js";
import { phaseChartHtml, progressStrip, tilesHtml } from "../components/progress.js";
import { confirmDialog, popupMenu, toast } from "../components/overlay.js";
import { editCard, editDeck, editFolder, exportDialog, importFlow, moveDialog } from "../dialogs.js";
import { $, esc, formatDue, icon, on, phaseChip } from "../dom.js";
import { cardTypeLabel, languageLabel, layoutLabel, locale, t } from "../i18n.js";
import { store } from "../store.js";
import { startStudy } from "./study.js";

const byName = (a, b) => a.name.localeCompare(b.name, locale());

function breadcrumb(folderId) {
  const parts = folderPath(store.library, folderId);
  return `<nav class="crumbs" aria-label="${t("nav.path")}"><button class="crumb" data-crumb="">${t("nav.library")}</button>${parts
    .map((f) => `<span>›</span><button class="crumb" data-crumb="${f.id}">${esc(f.name)}</button>`).join("")}</nav>`;
}

function deckLanguageText(deck) {
  return deck.kind === "language"
    ? `${languageLabel(deck.language.target)} → ${languageLabel(deck.language.native)}`
    : t("deck.generalIn", { language: languageLabel(deck.contentLanguage) });
}

function gridHtml(folders, decks) {
  if (!folders.length && !decks.length) return "";
  const lib = store.library;
  return `<div class="deck-grid">
    ${folders.map((f) => {
      const ids = deckIdsUnder(lib, f.id);
      const s = stats(lib, new Set(ids));
      return `<div class="card deck-card" data-go-folder="${f.id}" tabindex="0">
        <div class="deck-card-head"><div>${icon("folder", "big-ic")}<h3>${esc(f.name)}</h3>
          <div class="meta">${t("count.decks", { count: ids.length })} · ${t("count.cards", { count: s.total })}</div></div>${s.due ? `<span class="badge">${s.due}</span>` : ""}</div>
        ${progressStrip(s)}</div>`;
    }).join("")}
    ${decks.map((d) => {
      const s = stats(lib, d.id);
      return `<div class="card deck-card" data-go-deck="${d.id}" tabindex="0">
        <div class="deck-card-head"><div>${icon(d.kind === "language" ? "language" : "deck", "big-ic")}<h3>${esc(d.name)}</h3>
          <div class="meta">${esc(deckLanguageText(d))} · ${t("count.cards", { count: s.total })}</div></div>${s.due ? `<span class="badge">${s.due}</span>` : ""}</div>
        ${progressStrip(s)}
        <div class="actions"><button class="btn ${s.due ? "primary" : ""}" data-learn-deck="${d.id}" ${s.due ? "" : "disabled"}>${icon("play")}${s.due ? t("study.learnCount", { count: s.due }) : t("study.nothingDue")}</button></div>
      </div>`;
    }).join("")}
  </div>`;
}

function bindCommon(main) {
  on(main, "[data-crumb]", "click", (_e, b) => (b.dataset.crumb ? store.go("folder", { folderId: b.dataset.crumb }) : store.go("home")));
  on(main, "[data-go-folder]", "click", (_e, el) => { store.expanded.add(el.dataset.goFolder); store.go("folder", { folderId: el.dataset.goFolder }); });
  on(main, "[data-go-deck]", "click", (e, el) => { if (!e.target.closest("button")) store.go("deck", { deckId: el.dataset.goDeck, search: "", typeFilter: "" }); });
  on(main, ".deck-card", "keydown", (e, el) => { if (e.key === "Enter" && e.target === el) el.click(); });
  on(main, "[data-learn-deck]", "click", (_e, b) => startStudy({ scope: b.dataset.learnDeck }));
}

function emptyLibraryHtml() {
  return `<div class="card empty"><div class="big">📚</div><h3>${t("home.emptyTitle")}</h3>
    <p>${t("home.emptyText")}</p>
    <div class="actions center"><button class="btn" data-act="import">${icon("import")}${t("nav.import")}</button>
    <button class="btn primary" data-act="new-deck">${icon("plus")}${t("deck.new")}</button></div></div>`;
}

function learnButtons(s, learnLabel) {
  return `<button class="btn" data-act="practice" ${s.total ? "" : "disabled"}>${icon("shuffle")}${t("study.practice")}</button>
    <button class="btn primary lg" data-act="learn" ${s.due ? "" : "disabled"}>${icon("play")}${learnLabel}${s.due ? ` (${s.due})` : ""}</button>`;
}

// ---------------------------------------------------------------- home

export function renderHome(main) {
  const lib = store.library;
  const s = stats(lib, null);
  const hour = new Date().getHours();
  const greeting = t(hour < 11 ? "home.greetingMorning" : hour < 18 ? "home.greetingDay" : "home.greetingEvening");
  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>${t("nav.overview")}</h1>
      <div class="sub">${greeting} ${s.due ? t("home.dueToday", { count: s.due }) : t("home.nothingDue")}</div></div>
      <div class="actions">${learnButtons(s, t("study.learnAllDue"))}</div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    <div class="section-head"><h2>${t("nav.library")}</h2><div class="actions">
      <button class="btn subtle" data-act="new-folder">${icon("folder")}${t("folder.new")}</button>
      <button class="btn subtle" data-act="new-deck">${icon("plus")}${t("deck.new")}</button></div></div>
    ${gridHtml(childFolders(lib, null).sort(byName), decksIn(lib, null).sort(byName)) || emptyLibraryHtml()}
  </div>`;
  bindCommon(main);
  on(main, "[data-act]", "click", (_e, b) => ({
    learn: () => startStudy({ scope: null }),
    practice: () => startStudy({ scope: null, practice: true }),
    "new-deck": () => editDeck(null),
    "new-folder": () => editFolder(null),
    import: () => importFlow(),
  })[b.dataset.act]?.());
}

// ---------------------------------------------------------------- folder

export function renderFolder(main) {
  const lib = store.library;
  const folder = folderById(lib, store.view.folderId);
  if (!folder) return store.go("home");
  const ids = new Set(deckIdsUnder(lib, folder.id));
  const s = stats(lib, ids);
  main.innerHTML = `<div class="page">
    ${breadcrumb(folder.parentId)}
    <div class="page-head"><div><h1>${icon("folderOpen", "title-ic")}${esc(folder.name)}</h1>
      <div class="sub">${t("count.decks", { count: ids.size })} · ${t("count.cards", { count: s.total })}</div></div>
      <div class="actions">${learnButtons(s, t("study.learnFolder"))}
        <button class="icon-btn" data-act="more" aria-label="${t("common.moreActions")}">${icon("more")}</button>
      </div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    <div class="section-head"><h2>${t("folder.content")}</h2><div class="actions">
      <button class="btn subtle" data-act="new-folder">${icon("folder")}${t("folder.subfolder")}</button>
      <button class="btn subtle" data-act="new-deck">${icon("plus")}${t("deck.new")}</button></div></div>
    ${gridHtml(childFolders(lib, folder.id).sort(byName), decksIn(lib, folder.id).sort(byName))
      || `<div class="card empty"><p>${t("folder.emptyText")}</p></div>`}
  </div>`;
  bindCommon(main);
  on(main, "[data-act]", "click", (_e, b) => ({
    learn: () => startStudy({ scope: ids }),
    practice: () => startStudy({ scope: ids, practice: true }),
    "new-deck": () => editDeck(null, { folderId: folder.id }),
    "new-folder": () => editFolder(null, { parentId: folder.id }),
    more: () => popupMenu(b, [
      { icon: "edit", label: t("common.rename"), onClick: () => editFolder(folder) },
      { icon: "move", label: t("common.moveTo"), onClick: () => moveDialog(folder, "folder") },
      { icon: "import", label: t("folder.importHere"), onClick: () => importFlow({ folderId: folder.id }) },
      { icon: "export", label: t("folder.exportForSharing"), onClick: () => exportDialog({ kind: "folder", item: folder }) },
      "-",
      { icon: "trash", label: t("folder.dissolve"), danger: true, onClick: async () => {
        if (!(await confirmDialog(t("folder.dissolveTitle"), t("folder.dissolveText", { name: folder.name }), t("folder.dissolveConfirm")))) return;
        const parent = folder.parentId;
        removeFolder(lib, folder.id);
        store.save();
        store.go(parent ? "folder" : "home", { folderId: parent });
      } },
    ]),
  })[b.dataset.act]?.());
}

// ---------------------------------------------------------------- deck

export function renderDeck(main) {
  const lib = store.library;
  const deck = deckById(lib, store.view.deckId);
  if (!deck) return store.go("home");
  const s = stats(lib, deck.id);
  const all = cardsOf(lib, deck.id);
  const types = cardTypes().filter((type) => all.some((c) => c.type === type.type));
  const info = deck.kind === "language"
    ? `${deckLanguageText(deck)} · ${t("deck.keyboard", { layout: layoutLabel(layoutFor(deck.language.target, lib.settings)) })}`
    : deckLanguageText(deck);
  main.innerHTML = `<div class="page">
    ${breadcrumb(deck.folderId)}
    <div class="page-head"><div><h1>${esc(deck.name)}</h1><div class="sub">${esc(info)}</div>
      ${deck.description ? `<p class="muted desc">${esc(deck.description)}</p>` : ""}</div>
      <div class="actions">
        <button class="btn" data-act="add">${icon("plus")}${t("card.short")}</button>
        ${learnButtons(s, t("study.learn"))}
        <button class="icon-btn" data-act="more" aria-label="${t("common.moreActions")}">${icon("more")}</button>
      </div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    ${playbookHtml(deck, all)}
    <div class="section-head"><h2>${t("card.plural")}</h2></div>
    <div class="toolbar">
      <div class="search">${icon("search")}<input class="input" id="search" placeholder="${t("card.search")}" value="${esc(store.view.search)}" aria-label="${t("card.search")}"></div>
      ${types.length > 1 ? `<select class="input narrow" id="typeFilter" aria-label="${t("card.filterByType")}"><option value="">${t("card.allTypes")}</option>
        ${types.map((type) => `<option value="${type.type}" ${store.view.typeFilter === type.type ? "selected" : ""}>${esc(cardTypeLabel(type.type))}</option>`).join("")}</select>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-act="add">${icon("plus")}${t("card.add")}</button>
    </div>
    <div class="card" id="cardList"></div>
  </div>`;
  bindCommon(main);
  on(main, "[data-act]", "click", (_e, b) => ({
    learn: () => startStudy({ scope: deck.id }),
    practice: () => startStudy({ scope: deck.id, practice: true }),
    add: () => editCard(deck),
    more: () => popupMenu(b, [
      { icon: "edit", label: t("deck.edit"), onClick: () => editDeck(deck) },
      { icon: "move", label: t("common.moveTo"), onClick: () => moveDialog(deck, "deck") },
      { icon: "import", label: t("deck.importInto"), onClick: () => importFlow({ targetDeck: deck }) },
      { icon: "export", label: t("deck.exportForSharing"), onClick: () => exportDialog({ kind: "deck", item: deck }) },
      { icon: "shuffle", label: t("deck.resetProgress"), onClick: async () => {
        if (!(await confirmDialog(t("deck.resetTitle"), t("deck.resetText", { name: deck.name }), t("deck.resetConfirm")))) return;
        for (const c of cardsOf(lib, deck.id)) c.progress = newProgress();
        store.commit();
      } },
      "-",
      { icon: "trash", label: t("deck.delete"), danger: true, onClick: async () => {
        if (!(await confirmDialog(t("deck.deleteTitle"), t("deck.deleteText", { name: deck.name, count: all.length })))) return;
        const folder = deck.folderId;
        removeDeck(lib, deck.id);
        store.save();
        store.go(folder ? "folder" : "home", { folderId: folder });
      } },
    ]),
  })[b.dataset.act]?.());
  main.querySelectorAll("[data-edit-node]").forEach((b) => (b.onclick = () => editCard(deck, lib.cards.find((c) => c.id === b.dataset.editNode))));
  $("#search", main).oninput = (e) => { store.view.search = e.target.value; fillList(main, deck); };
  $("#typeFilter", main)?.addEventListener("change", (e) => { store.view.typeFilter = e.target.value; fillList(main, deck); });
  fillList(main, deck);
}

/**
 * Playbook reference: nodes grouped by stage (deck order first), children under their parent,
 * each expandable with situation, decision, rationale and tools; then the scenarios with their status.
 */
function playbookHtml(deck, cards) {
  const nodes = cards.filter((c) => c.type === "decision");
  const scenarios = cards.filter((c) => c.type === "scenario");
  if (!nodes.length && !scenarios.length) return "";
  const order = [...(deck.stages ?? []).map((st) => st.id)];
  for (const n of nodes) if (!order.includes(n.content.stage)) order.push(n.content.stage);
  const byId = new Map(nodes.filter((n) => n.externalId).map((n) => [n.externalId, n]));
  const nodeHtml = (n, depth, stage) => {
    const kids = nodes.filter((k) => k.content.parent === n.externalId && k.content.stage === stage && k !== n);
    return `<li style="--depth:${depth}"><details class="pb-node"><summary>${icon("chevron")}<span class="pb-title">${esc(n.content.title)}</span>
        ${phaseChip(n.progress.phase)}</summary>
      <div class="pb-body"><div class="sit-label">${t("playbook.situation")}</div><div class="sit-text">${esc(n.content.state)}</div>
        ${decisionHtml(n.content, deck, (id) => byId.get(id)?.content.title ?? id, { showTitle: false })}
        <button class="btn subtle" data-edit-node="${n.id}">${icon("edit")}${t("common.edit")}</button></div></details>
      ${kids.length ? `<ul class="pb-tree">${kids.map((k) => nodeHtml(k, depth + 1, stage)).join("")}</ul>` : ""}</li>`;
  };
  const stages = order.map((stage) => {
    const inStage = nodes.filter((n) => n.content.stage === stage);
    if (!inStage.length) return "";
    const roots = inStage.filter((n) => !inStage.some((p) => p.externalId && p.externalId === n.content.parent && p !== n));
    return `<div class="pb-stage"><h3>${esc(stageLabel(deck, stage))} <span class="muted small">${inStage.length}</span></h3>
      <ul class="pb-tree">${roots.map((n) => nodeHtml(n, 0, stage)).join("")}</ul></div>`;
  }).join("");
  const scen = scenarios.map((sc) => {
    if (sc.content.mode === "branching") return branchingHtml(sc);
    const missing = sc.content.steps.filter((st) => !byId.has(st.node)).map((st) => st.node);
    const locked = !scenarioUnlocked(sc, store.library.cards);
    return `<li><details class="pb-node"><summary>${icon("chevron")}${icon("scenario")}<span class="pb-title">${esc(sc.content.title)}</span>
      ${missing.length ? `<span class="chip warn">${icon("warn")}${esc(t("playbook.missingNode", { id: missing[0] }))}</span>`
        : locked ? `<span class="chip" title="${esc(t("playbook.locked"))}">${icon("pause")}${t("playbook.locked")}</span>` : phaseChip(sc.progress.phase)}</summary>
      <div class="pb-body"><div class="sit-label">${t("playbook.situation")}</div><div class="sit-text">${esc(sc.content.entry)}</div>
        <ol class="chain-log">${sc.content.steps.map((st) => {
          const n = byId.get(st.node);
          return `<li class="${n ? "" : "bad"}"><div><div>${n ? `${esc(n.content.title)} – ${esc(n.content.decision)}` : esc(t("playbook.missingNode", { id: st.node }))}
            ${n ? ` <span class="muted small">(${t("card.columnPhase")} ${n.progress.phase})</span>` : ""}</div>
            ${st.outcome ? `<div class="muted small">→ ${esc(st.outcome)}</div>` : ""}</div></li>`;
        }).join("")}</ol></div></details></li>`;
  }).join("");
  return `<div class="section-head"><h2>${t("playbook.outline")}</h2></div>
    <div class="card playbook">${stages}${scen ? `<div class="pb-stage"><h3>${t("playbook.scenarios")} <span class="muted small">${scenarios.length}</span></h3><ul class="pb-tree">${scen}</ul></div>` : ""}</div>`;
}

/** Branching scenario in the outline: the right path, wrong choices with their outcomes underneath. */
function branchingHtml(sc) {
  const c = sc.content;
  const path = [];
  for (let n = c.nodes[0]; n && path.length < c.nodes.length; n = c.nodes.find((x) => x.id === n.choices.find((y) => y.correct).next)) path.push(n);
  return `<li><details class="pb-node"><summary>${icon("chevron")}${icon("scenario")}<span class="pb-title">${esc(c.title)}</span>${phaseChip(sc.progress.phase)}</summary>
    <div class="pb-body">${c.entry ? `<div class="sit-label">${t("playbook.situation")}</div><div class="sit-text">${esc(c.entry)}</div>` : ""}
      <ol class="chain-log">${path.map((n) => {
        const right = n.choices.find((x) => x.correct);
        return `<li class="ok">${icon("check")}<div>${n.state ? `<div class="muted small">${esc(n.state)}</div>` : ""}<div>${esc(right.text)}</div>
          ${right.outcome ? `<div class="muted small">→ ${esc(right.outcome)}</div>` : ""}
          ${n.choices.filter((x) => !x.correct).map((x) => `<div class="pb-wrong small">${icon("close")}${esc(x.text)}${x.outcome ? ` <span class="muted">→ ${esc(x.outcome)}</span>` : ""}</div>`).join("")}</div></li>`;
      }).join("")}</ol></div></details></li>`;
}

function fillList(main, deck) {
  const lib = store.library;
  const q = store.view.search.trim().toLocaleLowerCase();
  const cards = cardsOf(lib, deck.id)
    .filter((c) => !store.view.typeFilter || c.type === store.view.typeFilter)
    .filter((c) => !q || getCardType(c.type).searchText(c.content).toLocaleLowerCase().includes(q));
  const box = $("#cardList", main);
  if (!cards.length) {
    box.innerHTML = `<div class="empty">${q ? t("card.noResults") : t("card.emptyDeck")}</div>`;
    return;
  }
  box.innerHTML = `<table class="table"><thead><tr><th>${t("card.columnCard")}</th><th>${t("card.columnDetails")}</th><th>${t("card.columnType")}</th>
    <th>${t("card.columnPhase")}</th><th>${t("card.columnDue")}</th><th></th></tr></thead><tbody>
    ${cards.map((c) => {
      const type = getCardType(c.type);
      return `<tr data-id="${c.id}" class="${c.suspended ? "suspended" : ""}">
        <td class="c-title"><div class="w">${esc(type.title(c.content))}</div>${c.type === "vocab" && c.content.reading ? `<div class="p">[${esc(c.content.reading)}]</div>` : ""}</td>
        <td class="c-ans">${esc(answerSummary(c))}</td>
        <td class="c-type">${typeChip(c.type)}</td>
        <td>${c.suspended ? `<span class="chip">${icon("pause")}${t("card.suspended")}</span>` : phaseChip(c.progress.phase)}</td>
        <td class="c-due muted">${formatDue(c.progress.due)}</td>
        <td class="row-actions"><button class="icon-btn" data-edit="${c.id}" aria-label="${t("common.edit")}">${icon("edit")}</button>
          <button class="icon-btn" data-del="${c.id}" aria-label="${t("common.delete")}">${icon("trash")}</button></td></tr>`;
    }).join("")}</tbody></table>`;
  const find = (id) => lib.cards.find((c) => c.id === id);
  box.onclick = async (e) => {
    const edit = e.target.closest("[data-edit]"), del = e.target.closest("[data-del]");
    if (edit) editCard(deck, find(edit.dataset.edit));
    if (del) {
      const card = find(del.dataset.del);
      if (await confirmDialog(t("card.deleteTitle"), t("card.deleteText", { name: getCardType(card.type).title(card.content) }))) {
        lib.cards = lib.cards.filter((c) => c.id !== card.id);
        store.commit();
        toast(t("card.deleted"));
      }
    }
  };
  box.ondblclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) editCard(deck, find(tr.dataset.id)); };
}
