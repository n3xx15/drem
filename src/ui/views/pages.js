import { cardTypes, getCardType } from "../../core/cardTypes/index.js";
import { languageName, layoutFor } from "../../core/languages/index.js";
import {
  cardsOf, childFolders, deckById, deckIdsUnder, decksIn, folderById, folderPath, removeDeck, removeFolder, stats,
} from "../../core/library.js";
import { newProgress } from "../../core/scheduler.js";
import { answerSummary, typeChip } from "../cardViews.js";
import { phaseChartHtml, progressStrip, tilesHtml } from "../components/progress.js";
import { confirmDialog, popupMenu, toast } from "../components/overlay.js";
import { editCard, editDeck, editFolder, exportDialog, importFlow, layoutName, moveDialog } from "../dialogs.js";
import { $, esc, formatDue, icon, on, phaseChip, plural } from "../dom.js";
import { store } from "../store.js";
import { startStudy } from "./study.js";

const byName = (a, b) => a.name.localeCompare(b.name, "de");

function breadcrumb(folderId) {
  const parts = folderPath(store.library, folderId);
  return `<nav class="crumbs" aria-label="Pfad"><button class="crumb" data-crumb="">Bibliothek</button>${parts
    .map((f) => `<span>›</span><button class="crumb" data-crumb="${f.id}">${esc(f.name)}</button>`).join("")}</nav>`;
}

function deckMeta(deck, s) {
  const lang = deck.kind === "language"
    ? `${languageName(deck.language.target)} → ${languageName(deck.language.native)}`
    : `Allgemein · ${languageName(deck.contentLanguage)}`;
  return `${esc(lang)} · ${plural(s.total, "Karte", "Karten")}`;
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
          <div class="meta">${plural(ids.length, "Kartei", "Karteien")} · ${plural(s.total, "Karte", "Karten")}</div></div>${s.due ? `<span class="badge">${s.due}</span>` : ""}</div>
        ${progressStrip(s)}</div>`;
    }).join("")}
    ${decks.map((d) => {
      const s = stats(lib, d.id);
      return `<div class="card deck-card" data-go-deck="${d.id}" tabindex="0">
        <div class="deck-card-head"><div>${icon(d.kind === "language" ? "language" : "deck", "big-ic")}<h3>${esc(d.name)}</h3>
          <div class="meta">${deckMeta(d, s)}</div></div>${s.due ? `<span class="badge">${s.due}</span>` : ""}</div>
        ${progressStrip(s)}
        <div class="actions"><button class="btn ${s.due ? "primary" : ""}" data-learn-deck="${d.id}" ${s.due ? "" : "disabled"}>${icon("play")}${s.due ? `Lernen (${s.due})` : "Nichts fällig"}</button></div>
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
  return `<div class="card empty"><div class="big">📚</div><h3>Noch keine Karteien</h3>
    <p>Lege eine Kartei an oder importiere eine Datei – zum Beispiel eine, die eine KI für dich erstellt hat.</p>
    <div class="actions center"><button class="btn" data-act="import">${icon("import")}Importieren</button>
    <button class="btn primary" data-act="new-deck">${icon("plus")}Neue Kartei</button></div></div>`;
}

// ---------------------------------------------------------------- home

export function renderHome(main) {
  const lib = store.library;
  const s = stats(lib, null);
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Guten Morgen!" : hour < 18 ? "Hallo!" : "Guten Abend!";
  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>Übersicht</h1>
      <div class="sub">${greeting} ${s.due ? `Heute ${s.due === 1 ? "wartet 1 Karte" : `warten ${s.due} Karten`} auf dich.` : "Heute ist nichts mehr fällig."}</div></div>
      <div class="actions">
        <button class="btn" data-act="practice" ${s.total ? "" : "disabled"}>${icon("shuffle")}Frei üben</button>
        <button class="btn primary lg" data-act="learn" ${s.due ? "" : "disabled"}>${icon("play")}Alle fälligen lernen${s.due ? ` (${s.due})` : ""}</button>
      </div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    <div class="section-head"><h2>Bibliothek</h2><div class="actions">
      <button class="btn subtle" data-act="new-folder">${icon("folder")}Neuer Ordner</button>
      <button class="btn subtle" data-act="new-deck">${icon("plus")}Neue Kartei</button></div></div>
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
      <div class="sub">${plural(ids.size, "Kartei", "Karteien")} · ${plural(s.total, "Karte", "Karten")}</div></div>
      <div class="actions">
        <button class="btn" data-act="practice" ${s.total ? "" : "disabled"}>${icon("shuffle")}Frei üben</button>
        <button class="btn primary lg" data-act="learn" ${s.due ? "" : "disabled"}>${icon("play")}Ordner lernen${s.due ? ` (${s.due})` : ""}</button>
        <button class="icon-btn" data-act="more" aria-label="Weitere Aktionen">${icon("more")}</button>
      </div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    <div class="section-head"><h2>Inhalt</h2><div class="actions">
      <button class="btn subtle" data-act="new-folder">${icon("folder")}Unterordner</button>
      <button class="btn subtle" data-act="new-deck">${icon("plus")}Neue Kartei</button></div></div>
    ${gridHtml(childFolders(lib, folder.id).sort(byName), decksIn(lib, folder.id).sort(byName))
      || `<div class="card empty"><p>Dieser Ordner ist leer. Ziehe Karteien in der Seitenleiste hierher oder lege eine neue an.</p></div>`}
  </div>`;
  bindCommon(main);
  on(main, "[data-act]", "click", (_e, b) => ({
    learn: () => startStudy({ scope: ids }),
    practice: () => startStudy({ scope: ids, practice: true }),
    "new-deck": () => editDeck(null, { folderId: folder.id }),
    "new-folder": () => editFolder(null, { parentId: folder.id }),
    more: () => popupMenu(b, [
      { icon: "edit", label: "Umbenennen", onClick: () => editFolder(folder) },
      { icon: "move", label: "Verschieben nach …", onClick: () => moveDialog(folder, "folder") },
      { icon: "import", label: "Hierher importieren", onClick: () => importFlow({ folderId: folder.id }) },
      { icon: "export", label: "Ordner exportieren (zum Teilen)", onClick: () => exportDialog({ kind: "folder", item: folder }) },
      "-",
      { icon: "trash", label: "Ordner auflösen", danger: true, onClick: async () => {
        if (!(await confirmDialog("Ordner auflösen?", `„${folder.name}“ wird entfernt. Enthaltene Karteien und Unterordner wandern eine Ebene nach oben – es wird nichts gelöscht.`, "Auflösen"))) return;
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
  const types = cardTypes().filter((t) => all.some((c) => c.type === t.type));
  const langInfo = deck.kind === "language"
    ? `${languageName(deck.language.target)} → ${languageName(deck.language.native)} · Tastatur: ${layoutName(layoutFor(deck.language.target, lib.settings))}`
    : `Allgemeines Wissen · ${languageName(deck.contentLanguage)}`;
  main.innerHTML = `<div class="page">
    ${breadcrumb(deck.folderId)}
    <div class="page-head"><div><h1>${esc(deck.name)}</h1><div class="sub">${esc(langInfo)}</div>
      ${deck.description ? `<p class="muted desc">${esc(deck.description)}</p>` : ""}</div>
      <div class="actions">
        <button class="btn" data-act="add">${icon("plus")}Karte</button>
        <button class="btn" data-act="practice" ${s.total ? "" : "disabled"}>${icon("shuffle")}Frei üben</button>
        <button class="btn primary lg" data-act="learn" ${s.due ? "" : "disabled"}>${icon("play")}Lernen${s.due ? ` (${s.due})` : ""}</button>
        <button class="icon-btn" data-act="more" aria-label="Weitere Aktionen">${icon("more")}</button>
      </div></div>
    ${tilesHtml(s)}${phaseChartHtml(s)}
    <div class="section-head"><h2>Karten</h2></div>
    <div class="toolbar">
      <div class="search">${icon("search")}<input class="input" id="search" placeholder="Karten durchsuchen" value="${esc(store.view.search)}" aria-label="Karten durchsuchen"></div>
      ${types.length > 1 ? `<select class="input narrow" id="typeFilter" aria-label="Nach Kartentyp filtern"><option value="">Alle Typen</option>
        ${types.map((t) => `<option value="${t.type}" ${store.view.typeFilter === t.type ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-act="add">${icon("plus")}Karte hinzufügen</button>
    </div>
    <div class="card" id="cardList"></div>
  </div>`;
  bindCommon(main);
  on(main, "[data-act]", "click", (_e, b) => ({
    learn: () => startStudy({ scope: deck.id }),
    practice: () => startStudy({ scope: deck.id, practice: true }),
    add: () => editCard(deck),
    more: () => popupMenu(b, [
      { icon: "edit", label: "Kartei bearbeiten", onClick: () => editDeck(deck) },
      { icon: "move", label: "Verschieben nach …", onClick: () => moveDialog(deck, "deck") },
      { icon: "import", label: "In diese Kartei importieren", onClick: () => importFlow({ targetDeck: deck }) },
      { icon: "export", label: "Exportieren (zum Teilen)", onClick: () => exportDialog({ kind: "deck", item: deck }) },
      { icon: "shuffle", label: "Lernstand zurücksetzen", onClick: async () => {
        if (!(await confirmDialog("Lernstand zurücksetzen?", `Alle Karten in „${deck.name}“ kommen zurück in Phase 1.`, "Zurücksetzen"))) return;
        for (const c of cardsOf(lib, deck.id)) c.progress = newProgress();
        store.commit();
      } },
      "-",
      { icon: "trash", label: "Kartei löschen", danger: true, onClick: async () => {
        if (!(await confirmDialog("Kartei löschen?", `„${deck.name}“ mit ${plural(all.length, "Karte", "Karten")} wird endgültig gelöscht.`))) return;
        const folder = deck.folderId;
        removeDeck(lib, deck.id);
        store.save();
        store.go(folder ? "folder" : "home", { folderId: folder });
      } },
    ]),
  })[b.dataset.act]?.());
  $("#search", main).oninput = (e) => { store.view.search = e.target.value; fillList(main, deck); };
  $("#typeFilter", main)?.addEventListener("change", (e) => { store.view.typeFilter = e.target.value; fillList(main, deck); });
  fillList(main, deck);
}

function fillList(main, deck) {
  const lib = store.library;
  const q = store.view.search.trim().toLocaleLowerCase();
  const cards = cardsOf(lib, deck.id)
    .filter((c) => !store.view.typeFilter || c.type === store.view.typeFilter)
    .filter((c) => !q || getCardType(c.type).searchText(c.content).toLocaleLowerCase().includes(q));
  const box = $("#cardList", main);
  if (!cards.length) {
    box.innerHTML = `<div class="empty">${q ? "Keine Treffer." : "Diese Kartei enthält noch keine Karten."}</div>`;
    return;
  }
  box.innerHTML = `<table class="table"><thead><tr><th>Karte</th><th>Details</th><th>Typ</th><th>Phase</th><th>Fällig</th><th></th></tr></thead><tbody>
    ${cards.map((c) => {
      const t = getCardType(c.type);
      return `<tr data-id="${c.id}" class="${c.suspended ? "suspended" : ""}">
        <td class="c-title"><div class="w">${esc(t.title(c.content))}</div>${c.type === "vocab" && c.content.reading ? `<div class="p">[${esc(c.content.reading)}]</div>` : ""}</td>
        <td class="c-ans">${esc(answerSummary(c))}</td>
        <td class="c-type">${typeChip(c.type)}</td>
        <td>${c.suspended ? `<span class="chip">${icon("pause")}Pausiert</span>` : phaseChip(c.progress.phase)}</td>
        <td class="c-due muted">${formatDue(c.progress.due)}</td>
        <td class="row-actions"><button class="icon-btn" data-edit="${c.id}" aria-label="Bearbeiten">${icon("edit")}</button>
          <button class="icon-btn" data-del="${c.id}" aria-label="Löschen">${icon("trash")}</button></td></tr>`;
    }).join("")}</tbody></table>`;
  const find = (id) => lib.cards.find((c) => c.id === id);
  box.onclick = async (e) => {
    const edit = e.target.closest("[data-edit]"), del = e.target.closest("[data-del]");
    if (edit) editCard(deck, find(edit.dataset.edit));
    if (del) {
      const card = find(del.dataset.del);
      if (await confirmDialog("Karte löschen?", `„${getCardType(card.type).title(card.content)}“ wird endgültig gelöscht.`)) {
        lib.cards = lib.cards.filter((c) => c.id !== card.id);
        store.commit();
        toast("Karte gelöscht");
      }
    }
  };
  box.ondblclick = (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) editCard(deck, find(tr.dataset.id)); };
}
