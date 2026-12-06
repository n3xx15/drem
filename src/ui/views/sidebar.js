import { childFolders, decksIn, deckIdsUnder, moveDeck, moveFolder, stats } from "../../core/library.js";
import { editDeck, editFolder, importFlow } from "../dialogs.js";
import { popupMenu, toast } from "../components/overlay.js";
import { esc, icon } from "../dom.js";
import { store } from "../store.js";
import { t } from "../i18n.js";

const byName = (a, b) => a.name.localeCompare(b.name, "de");
const badge = (s) => (s.due ? `<span class="badge">${s.due}</span>` : `<span class="badge muted">${s.total}</span>`);

function deckRow(deck, depth) {
  const s = stats(store.library, deck.id);
  const active = store.view.name === "deck" && store.view.deckId === deck.id;
  return `<li><button class="nav-item ${active ? "active" : ""}" style="--depth:${depth}" data-deck="${deck.id}" draggable="true" data-drag="deck:${deck.id}">
    <span class="twisty"></span>${icon(deck.kind === "language" ? "language" : "deck")}
    <span class="label">${esc(deck.name)}</span>${badge(s)}</button></li>`;
}

function folderRows(parentId, depth) {
  const lib = store.library;
  return childFolders(lib, parentId).sort(byName).map((f) => {
    const open = store.expanded.has(f.id);
    const s = stats(lib, new Set(deckIdsUnder(lib, f.id)));
    const active = store.view.name === "folder" && store.view.folderId === f.id;
    return `<li>
      <div class="nav-item folder-row ${active ? "active" : ""}" style="--depth:${depth}" data-folder="${f.id}" data-drop="${f.id}" draggable="true" data-drag="folder:${f.id}">
        <button class="twisty" data-toggle="${f.id}" aria-label="${t(open ? "sidebar.collapse" : "sidebar.expand")}" aria-expanded="${open}">${icon("chevron", open ? "open" : "")}</button>
        <button class="folder-open" data-open-folder="${f.id}">${icon(open ? "folderOpen" : "folder")}<span class="label">${esc(f.name)}</span></button>
        ${badge(s)}
      </div>
      ${open ? `<ul class="nav-list">${folderRows(f.id, depth + 1)}${decksIn(lib, f.id).sort(byName).map((d) => deckRow(d, depth + 1)).join("")}</ul>` : ""}
    </li>`;
  }).join("");
}

export function renderSidebar(el) {
  const lib = store.library;
  const all = stats(lib, null);
  const tree = folderRows(null, 0) + decksIn(lib, null).sort(byName).map((d) => deckRow(d, 0)).join("");
  el.innerHTML = `
    <div class="brand"><div class="brand-logo">R</div>${esc(store.info.name ?? "Recallo")}</div>
    <button class="nav-item ${store.view.name === "home" ? "active" : ""}" data-nav="home">${icon("home")}<span class="label">${t("nav.overview")}</span>${all.due ? `<span class="badge">${all.due}</span>` : ""}</button>
    <div class="nav-section"><span>${t("nav.library")}</span>
      <button class="icon-btn" data-act="new" title="${t("sidebar.new")}" aria-label="${t("sidebar.newAria")}">${icon("plus")}</button></div>
    <div class="deck-scroll" data-drop="">
      <ul class="nav-list tree">${tree || `<li class="muted small pad">${t("sidebar.empty")}</li>`}</ul>
      <div class="drop-root" data-drop="">${t("sidebar.dropRoot")}</div>
    </div>
    <div class="sidebar-footer">
      <button class="nav-item" data-act="import">${icon("import")}<span class="label">${t("nav.import")}</span></button>
      <button class="nav-item ${store.view.name === "settings" ? "active" : ""}" data-nav="settings">${icon("settings")}<span class="label">${t("nav.settings")}</span></button>
    </div>`;
  bind(el);
}

function bind(el) {
  el.onclick = (e) => {
    const target = e.target.closest("[data-nav],[data-deck],[data-toggle],[data-open-folder],[data-act]");
    if (!target) return;
    const { dataset } = target;
    if (dataset.nav) store.go(dataset.nav);
    else if (dataset.deck) store.go("deck", { deckId: dataset.deck, search: "", typeFilter: "" });
    else if (dataset.toggle) {
      const id = dataset.toggle;
      store.expanded.has(id) ? store.expanded.delete(id) : store.expanded.add(id);
      store.emit();
    } else if (dataset.openFolder) {
      store.expanded.add(dataset.openFolder);
      store.go("folder", { folderId: dataset.openFolder });
    } else if (dataset.act === "import") importFlow();
    else if (dataset.act === "new") popupMenu(target, [
      { icon: "deck", label: t("deck.new"), onClick: () => editDeck(null) },
      { icon: "folder", label: t("folder.new"), onClick: () => editFolder(null) },
    ]);
  };

  // Drag & drop: decks and folders onto folders, or onto the free area for the top level.
  el.ondragstart = (e) => {
    const src = e.target.closest("[data-drag]");
    if (!src) return;
    e.dataTransfer.setData("text/x-recallo", src.dataset.drag);
    e.dataTransfer.effectAllowed = "move";
  };
  el.ondragover = (e) => {
    const zone = e.target.closest("[data-drop]");
    if (!zone || !e.dataTransfer.types.includes("text/x-recallo")) return;
    e.preventDefault();
    el.querySelectorAll(".drag-over").forEach((z) => z !== zone && z.classList.remove("drag-over"));
    zone.classList.add("drag-over");
  };
  el.ondragleave = (e) => e.target.closest?.("[data-drop]")?.classList.remove("drag-over");
  el.ondrop = (e) => {
    const zone = e.target.closest("[data-drop]");
    const payload = e.dataTransfer.getData("text/x-recallo");
    el.querySelectorAll(".drag-over").forEach((z) => z.classList.remove("drag-over"));
    if (!zone || !payload) return;
    e.preventDefault();
    const [kind, id] = payload.split(":");
    const target = zone.dataset.drop || null;
    if (kind === "deck") moveDeck(store.library, id, target);
    else if (!moveFolder(store.library, id, target)) return toast(t("folder.cannotMoveIntoItself"));
    if (target) store.expanded.add(target);
    store.commit();
  };
}
