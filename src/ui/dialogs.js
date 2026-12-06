import { cardTypes, getCardType } from "../core/cardTypes/index.js";
import { today } from "../core/dates.js";
import { exportBundle, exportDeck, importCards, parseImportFile } from "../core/io/deckFile.js";
import { decodeText } from "../core/io/encoding.js";
import { getLanguage, languageName, languages, layoutFor } from "../core/languages/index.js";
import { LAYOUTS } from "../core/languages/keyboards.js";
import {
  cardsOf, childFolders, createCard, createDeck, createFolder, deckById, deckIdsUnder, deckLanguages,
  folderById, folderPath, isInside, moveDeck, moveFolder,
} from "../core/library.js";
import { setPhase } from "../core/scheduler.js";
import { editorFields, fieldHtml, readFields } from "./cardViews.js";
import { attachPhysicalMapping, createKeyboard } from "./components/keyboard.js";
import { modal, toast } from "./components/overlay.js";
import { $, esc, h, plural } from "./dom.js";
import { store } from "./store.js";

const lib = () => store.library;

function languageOptions(selected) {
  return languages().map((l) => `<option value="${l.code}" ${l.code === selected ? "selected" : ""}>${esc(l.name)} – ${esc(l.nativeName)}</option>`).join("");
}

/** <option>s for a folder picker, indented by depth. `exclude` hides a folder and its subtree. */
function folderOptions(selected, exclude = null) {
  const out = [`<option value="" ${!selected ? "selected" : ""}>Oberste Ebene</option>`];
  const walk = (parentId, depth) => {
    for (const f of childFolders(lib(), parentId).sort((a, b) => a.name.localeCompare(b.name, "de"))) {
      if (exclude && (f.id === exclude || isInside(lib(), f.id, exclude))) continue;
      out.push(`<option value="${f.id}" ${f.id === selected ? "selected" : ""}>${" ".repeat(depth + 1)}${esc(f.name)}</option>`);
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out.join("");
}

const safeFileName = (s) => s.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "Kartei";

// ---------------------------------------------------------------- decks & folders

export async function editDeck(deck, { folderId = null } = {}) {
  const isNew = !deck;
  const d = deck ?? { name: "", kind: "language", language: { target: "ru", native: "de" }, contentLanguage: "de", description: "", folderId };
  const body = h(`<div>
    <div class="field"><label for="dn">Name</label><input class="input" id="dn" value="${esc(d.name)}" placeholder="z. B. Russisch – Lektion 1"></div>
    ${isNew ? `<div class="field"><label>Art der Kartei</label><div class="segmented" id="dkind">
        <button type="button" data-v="language" class="on">Sprache lernen</button><button type="button" data-v="general">Allgemeines Wissen</button></div></div>
      <div class="row" id="langRow">
        <div class="field"><label for="dt">Lernsprache</label><select class="input" id="dt">${languageOptions(d.language.target)}</select></div>
        <div class="field"><label for="dnat">Übersetzung in</label><select class="input" id="dnat">${languageOptions(d.language.native)}</select></div>
      </div>
      <div class="field" id="contentRow" hidden><label for="dc">Sprache der Inhalte</label><select class="input" id="dc">${languageOptions(d.contentLanguage)}</select></div>
      <p class="hint" id="langHint">Die Sprache ist fest an die Kartei gebunden und bestimmt Tastatur, Schreibregeln und die Auswahl falscher Antworten.</p>`
    : `<div class="field"><label>Sprache</label><div class="muted">${d.kind === "language"
      ? `${esc(languageName(d.language.target))} → ${esc(languageName(d.language.native))} (fest)` : `Allgemeines Wissen · ${esc(languageName(d.contentLanguage))}`}</div></div>`}
    <div class="field"><label for="dd">Beschreibung <span class="muted">(optional)</span></label><textarea class="input" id="dd" rows="2">${esc(d.description ?? "")}</textarea></div>
    <div class="field"><label for="df">Ordner</label><select class="input" id="df">${folderOptions(d.folderId)}</select></div>
  </div>`);
  let kind = d.kind;
  if (isNew) {
    $("#dkind", body).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      kind = b.dataset.v;
      body.querySelectorAll("#dkind button").forEach((x) => x.classList.toggle("on", x === b));
      $("#langRow", body).hidden = kind !== "language";
      $("#contentRow", body).hidden = kind === "language";
    });
  }
  const result = await modal({
    title: isNew ? "Neue Kartei" : "Kartei bearbeiten", body,
    actions: [{ label: "Abbrechen", value: null }, {
      label: isNew ? "Anlegen" : "Speichern", primary: true,
      onClick: () => {
        const name = $("#dn", body).value.trim();
        if (!name) { toast("Bitte einen Namen eingeben."); $("#dn", body).focus(); return false; }
        if (isNew && kind === "language" && $("#dt", body).value === $("#dnat", body).value) {
          toast("Lernsprache und Übersetzungssprache müssen sich unterscheiden."); return false;
        }
        return {
          name, description: $("#dd", body).value.trim(), folderId: $("#df", body).value || null,
          ...(isNew ? { kind, language: { target: $("#dt", body).value, native: $("#dnat", body).value }, contentLanguage: $("#dc", body).value } : {}),
        };
      },
    }],
  });
  if (!result) return null;
  if (isNew) {
    const created = createDeck(result);
    lib().decks.push(created);
    store.commit();
    store.go("deck", { deckId: created.id, search: "", typeFilter: "" });
    return created;
  }
  Object.assign(deck, { name: result.name, description: result.description, folderId: result.folderId, updatedAt: today() });
  store.commit();
  return deck;
}

export async function editFolder(folder, { parentId = null } = {}) {
  const body = h(`<div>
    <div class="field"><label for="fn">Name</label><input class="input" id="fn" value="${esc(folder?.name ?? "")}" placeholder="z. B. Sprachen"></div>
    <div class="field"><label for="fp">Liegt in</label><select class="input" id="fp">${folderOptions(folder?.parentId ?? parentId, folder?.id)}</select></div>
  </div>`);
  const r = await modal({
    title: folder ? "Ordner bearbeiten" : "Neuer Ordner", body,
    actions: [{ label: "Abbrechen", value: null }, {
      label: folder ? "Speichern" : "Anlegen", primary: true,
      onClick: () => {
        const name = $("#fn", body).value.trim();
        if (!name) { toast("Bitte einen Namen eingeben."); return false; }
        return { name, parentId: $("#fp", body).value || null };
      },
    }],
  });
  if (!r) return null;
  if (folder) {
    folder.name = r.name;
    moveFolder(lib(), folder.id, r.parentId);
  } else {
    folder = createFolder(lib(), r.name, r.parentId);
  }
  if (r.parentId) store.expanded.add(r.parentId);
  store.commit();
  return folder;
}

export async function moveDialog(item, kind) {
  const body = h(`<div class="field"><label for="mt">Verschieben nach</label>
    <select class="input" id="mt" size="8">${folderOptions(kind === "deck" ? item.folderId : item.parentId, kind === "folder" ? item.id : null)}</select></div>`);
  const target = await modal({
    title: `„${item.name}“ verschieben`, body,
    actions: [{ label: "Abbrechen", value: null }, { label: "Verschieben", primary: true, onClick: () => $("#mt", body).value }],
  });
  if (target === null) return;
  if (kind === "deck") moveDeck(lib(), item.id, target || null);
  else if (!moveFolder(lib(), item.id, target || null)) return toast("Ein Ordner kann nicht in sich selbst verschoben werden.");
  if (target) store.expanded.add(target);
  store.commit();
  toast(`Verschoben nach „${target ? folderById(lib(), target).name : "Oberste Ebene"}“.`);
}

// ---------------------------------------------------------------- export (sharing)

export async function exportDialog(scope) {
  const isFolder = scope.kind === "folder";
  const decks = isFolder ? deckIdsUnder(lib(), scope.item.id).map((id) => deckById(lib(), id)) : [scope.item];
  if (!decks.length) return toast("Dieser Ordner enthält keine Karteien.");
  const total = cardsOf(lib(), decks.map((d) => d.id)).length;
  const body = h(`<div>
    <p class="muted">${isFolder ? `${plural(decks.length, "Kartei", "Karteien")} mit ${plural(total, "Karte", "Karten")} werden in eine Paketdatei exportiert, die sich mit Recallo wieder importieren lässt.` : `${plural(total, "Karte", "Karten")}.`}</p>
    <div class="field"><label>Zweck</label>
      <label class="radio"><input type="radio" name="purpose" value="share" checked><span><b>Zum Teilen</b> – ohne Lernstand, andere starten in Phase 1</span></label>
      <label class="radio"><input type="radio" name="purpose" value="backup"><span><b>Mit Lernstand</b> – z. B. für einen anderen eigenen Computer</span></label>
    </div></div>`);
  const purpose = await modal({
    title: isFolder ? `Ordner „${scope.item.name}“ exportieren` : `„${scope.item.name}“ exportieren`, body,
    actions: [{ label: "Abbrechen", value: null }, { label: "Exportieren …", primary: true, onClick: () => body.querySelector("input[name=purpose]:checked").value }],
  });
  if (!purpose) return;
  const withProgress = purpose === "backup";
  let variants;
  if (isFolder) {
    const base = folderPath(lib(), scope.item.id).length;
    const json = exportBundle(lib(), scope.item.name, decks, {
      withProgress,
      folderPathOf: (d) => (d.folderId ? folderPath(lib(), d.folderId).slice(base).map((f) => f.name) : []),
    });
    variants = [{ label: "Recallo-Paket (JSON)", extension: "json", content: json }];
  } else {
    const out = exportDeck(lib(), scope.item, { withProgress });
    variants = [{ label: "Recallo-Kartei (JSON)", extension: "json", content: out.json }];
    if (out.csvCount) variants.push({ label: `CSV – nur Vokabeln (${out.csvCount})`, extension: "csv", content: out.csv, bom: true });
  }
  const path = await store.api.saveFile({ title: "Exportieren", defaultName: `${safeFileName(scope.item.name)}.json`, variants });
  if (path) toast(`Exportiert: ${path}`, 5000);
}

// ---------------------------------------------------------------- import

function ensureFolderPath(parentId, names) {
  let current = parentId;
  for (const name of names) {
    const existing = childFolders(lib(), current).find((f) => f.name === name);
    current = (existing ?? createFolder(lib(), name, current)).id;
  }
  return current;
}

function sameLanguage(deck, meta) {
  if (deck.kind !== meta.kind) return false;
  return deck.kind !== "language" || (deck.language.target === meta.language.target && deck.language.native === meta.language.native);
}

function findExisting(meta, fallbackName) {
  return lib().decks.find((d) => meta.externalId && d.externalId === meta.externalId)
    ?? lib().decks.find((d) => d.name === (meta.name || fallbackName) && sameLanguage(d, meta));
}

export async function importFlow({ targetDeck = null, folderId = null } = {}) {
  const file = await store.api.openFile({ title: "Karteien importieren", extensions: ["json", "csv", "tsv", "txt"] });
  if (!file) return;
  let parsed;
  try {
    parsed = parseImportFile(decodeText(file.bytes), file.name);
  } catch (e) {
    await modal({ title: "Import nicht möglich", body: `<p>${esc(e.message)}</p>`, actions: [{ label: "OK", primary: true }] });
    return;
  }
  const fallbackName = file.name.replace(/\.[^.]+$/, "");
  const decks = parsed.decks.filter((d) => d.cards.length || d.errors.length);
  if (!decks.length) return toast("Die Datei enthält keine Karten.");
  const errors = decks.flatMap((d) => d.errors.map((e) => `${d.deck.name || fallbackName}, Karte ${e.index + 1}: ${e.message}`));
  const cardCount = decks.reduce((n, d) => n + d.cards.length, 0);
  const single = !parsed.bundle && decks.length === 1;
  const existing = single ? targetDeck ?? findExisting(decks[0].deck, fallbackName) : null;

  const body = h(`<div>
    <p>${single ? `<b>${esc(decks[0].deck.name || fallbackName)}</b>: ` : `Paket <b>${esc(parsed.name || fallbackName)}</b> mit ${plural(decks.length, "Kartei", "Karteien")}: `}
      ${plural(cardCount, "gültige Karte", "gültige Karten")}${errors.length ? `, <span class="danger-text">${plural(errors.length, "Fehler", "Fehler")}</span>` : ""}.</p>
    ${errors.length ? `<details class="errors"><summary>Fehler anzeigen</summary><ul>${errors.slice(0, 50).map((e) => `<li>${esc(e)}</li>`).join("")}</ul></details>` : ""}
    ${single ? `<div class="field"><label for="it">Ziel</label><select class="input" id="it">
        <option value="__new">Neue Kartei anlegen</option>
        ${lib().decks.filter((d) => sameLanguage(d, decks[0].deck)).map((d) => `<option value="${d.id}" ${existing?.id === d.id ? "selected" : ""}>In „${esc(d.name)}“ übernehmen</option>`).join("")}
      </select><span class="hint">Karten mit gleicher ID werden aktualisiert, ihr Lernstand bleibt erhalten.</span></div>` : ""}
    <div class="field" id="folderField"><label for="if">Neue Karteien ablegen in</label><select class="input" id="if">${folderOptions(folderId)}</select>
      ${parsed.bundle ? `<label class="check"><input type="checkbox" id="ib" checked> Unterordner „${esc(parsed.name || fallbackName)}“ anlegen</label>` : ""}</div>
  </div>`);
  const sync = () => { const t = $("#it", body); $("#folderField", body).hidden = Boolean(t && t.value !== "__new"); };
  $("#it", body)?.addEventListener("change", sync);
  sync();
  const choice = await modal({
    title: "Importieren", body, wide: errors.length > 0,
    actions: [{ label: "Abbrechen", value: null }, {
      label: "Importieren", primary: true,
      onClick: () => ({ target: $("#it", body)?.value ?? "__new", folder: $("#if", body).value || null, bundleFolder: $("#ib", body)?.checked }),
    }],
  });
  if (!choice) return;

  let root = choice.folder;
  if (parsed.bundle && choice.bundleFolder) root = ensureFolderPath(root, [parsed.name || fallbackName]);
  const totals = { added: 0, updated: 0, unchanged: 0, decks: 0 };
  let lastDeck = null;
  for (const d of decks) {
    let deck = single && choice.target !== "__new" ? deckById(lib(), choice.target) : (parsed.bundle ? findExisting(d.deck, fallbackName) : null);
    if (!deck) {
      deck = createDeck({ ...d.deck, name: d.deck.name || fallbackName, folderId: ensureFolderPath(root, d.folder ?? []) });
      lib().decks.push(deck);
      totals.decks++;
    }
    const r = importCards(lib(), deck.id, d.cards);
    totals.added += r.added; totals.updated += r.updated; totals.unchanged += r.unchanged;
    lastDeck = deck;
  }
  if (root) store.expanded.add(root);
  await store.saveNow();
  toast([`${totals.added} Karten neu`, totals.updated && `${totals.updated} aktualisiert`, totals.unchanged && `${totals.unchanged} unverändert`,
    totals.decks && plural(totals.decks, "Kartei angelegt", "Karteien angelegt")].filter(Boolean).join(" · "), 5000);
  if (single) store.go("deck", { deckId: lastDeck.id, search: "", typeFilter: "" });
  else store.go(root ? "folder" : "home", { folderId: root });
}

// ---------------------------------------------------------------- card editor

export async function editCard(deck, card = null) {
  const isNew = !card;
  const langs = deckLanguages(deck);
  const allowed = cardTypes().filter((t) => deck.kind === "language" || t.type !== "vocab");
  let type = card?.type ?? (deck.kind === "language" ? "vocab" : "choice");
  let added = 0;
  const body = h(`<div>
    ${isNew ? `<div class="field"><label for="ctype">Kartentyp</label><select class="input" id="ctype">
      ${allowed.map((t) => `<option value="${t.type}" ${t.type === type ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>` : ""}
    <div id="cfields"></div>
    ${isNew ? "" : `<div class="field"><label for="cph">Phase</label><select class="input narrow" id="cph">${[1, 2, 3, 4, 5, 6].map((p) => `<option ${p === card.progress.phase ? "selected" : ""}>${p}</option>`).join("")}</select></div>
      <label class="check"><input type="checkbox" id="csusp" ${card.suspended ? "checked" : ""}> Karte pausieren (wird nicht abgefragt)</label>`}
  </div>`);

  const layout = deck.kind === "language" ? layoutFor(langs.target, store.library.settings) : null;
  function renderFields(values = {}) {
    const box = $("#cfields", body);
    box.innerHTML = editorFields(type).map((f) => fieldHtml(f, values[f.key])).join("");
    if (!layout) return;
    for (const f of editorFields(type).filter((x) => x.target)) {
      const input = box.querySelector(`[data-key="${f.key}"]`);
      attachPhysicalMapping(input, layout, langs.target);
      const toggle = h(`<button type="button" class="btn subtle small-btn">Bildschirmtastatur (${esc(getLanguage(langs.target).name)})</button>`);
      let kb = null;
      toggle.onclick = () => {
        if (kb) { kb.remove(); kb = null; return; }
        kb = createKeyboard(layout, () => input);
        input.closest(".field").appendChild(kb);
        input.focus();
      };
      input.closest(".field").appendChild(toggle);
    }
  }
  renderFields(card ? getCardType(card.type).toExport(card.content) : {});
  $("#ctype", body)?.addEventListener("change", (e) => { type = e.target.value; renderFields(); });

  const validate = () => {
    try {
      return getCardType(type).fromImport(readFields(type, body));
    } catch (e) {
      toast(e.message.replace(/^type "\w+" requires "(\w+)"$/, "Bitte „$1“ ausfüllen."));
      return null;
    }
  };
  const actions = isNew ? [
    { label: "Fertig", value: null },
    { label: "Speichern & nächste", primary: true, onClick: () => {
      const content = validate();
      if (!content) return false;
      lib().cards.push(createCard(deck.id, type, content));
      added++;
      store.save();
      toast("Gespeichert", 1400);
      renderFields();
      body.querySelector("#cfields input, #cfields textarea")?.focus();
      return false;
    } },
  ] : [
    { label: "Abbrechen", value: null },
    { label: "Speichern", primary: true, onClick: () => {
      const content = validate();
      if (!content) return false;
      card.content = content;
      card.updatedAt = today();
      card.suspended = $("#csusp", body).checked;
      const phase = Number($("#cph", body).value);
      if (phase !== card.progress.phase) card.progress = setPhase(card.progress, phase, lib().settings);
      return true;
    } },
  ];
  const r = await modal({ title: isNew ? `Karten hinzufügen – ${deck.name}` : "Karte bearbeiten", body, actions, wide: true });
  if (r || added) store.commit();
}

export const layoutName = (id) => LAYOUTS[id]?.name ?? id;
