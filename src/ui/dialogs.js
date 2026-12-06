import { cardTypes, getCardType } from "../core/cardTypes/index.js";
import { today } from "../core/dates.js";
import { describeError } from "../core/errors.js";
import { exportBundle, exportDeck, importCards, parseImportFile } from "../core/io/deckFile.js";
import { decodeText } from "../core/io/encoding.js";
import { getLanguage, languages, layoutFor } from "../core/languages/index.js";
import {
  cardsOf, childFolders, createCard, createDeck, createFolder, deckById, deckIdsUnder, deckLanguages,
  folderById, folderPath, isInside, moveDeck, moveFolder,
} from "../core/library.js";
import { setPhase } from "../core/scheduler.js";
import { editorFields, fieldHtml, readFields } from "./cardViews.js";
import { attachPhysicalMapping, createKeyboard } from "./components/keyboard.js";
import { modal, toast } from "./components/overlay.js";
import { $, esc, h } from "./dom.js";
import { cardTypeLabel, errorText, languageLabel, locale, t } from "./i18n.js";
import { store } from "./store.js";

const lib = () => store.library;
const byLabel = (a, b) => a.label.localeCompare(b.label, locale());

function languageOptions(selected) {
  return languages()
    .map((l) => ({ code: l.code, label: languageLabel(l.code), nativeName: l.nativeName }))
    .sort(byLabel)
    .map((l) => `<option value="${l.code}" ${l.code === selected ? "selected" : ""}>${esc(l.label)} – ${esc(l.nativeName)}</option>`).join("");
}

/** <option>s for a folder picker, indented by depth. `exclude` hides a folder and its subtree. */
function folderOptions(selected, exclude = null) {
  const out = [`<option value="" ${!selected ? "selected" : ""}>${t("folder.topLevel")}</option>`];
  const walk = (parentId, depth) => {
    for (const f of childFolders(lib(), parentId).sort((a, b) => a.name.localeCompare(b.name, locale()))) {
      if (exclude && (f.id === exclude || isInside(lib(), f.id, exclude))) continue;
      out.push(`<option value="${f.id}" ${f.id === selected ? "selected" : ""}>${" ".repeat(depth + 1)}${esc(f.name)}</option>`);
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out.join("");
}

const safeFileName = (s) => s.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "Recallo";
const defaultNative = () => (getLanguage(locale()) ? locale() : "de");

// ---------------------------------------------------------------- decks & folders

export async function editDeck(deck, { folderId = null } = {}) {
  const isNew = !deck;
  const native = defaultNative();
  const d = deck ?? { name: "", kind: "language", language: { target: native === "ru" ? "en" : "ru", native }, contentLanguage: native, description: "", folderId };
  const languageInfo = !isNew && (d.kind === "language"
    ? t("deck.languageFixed", { target: languageLabel(d.language.target), native: languageLabel(d.language.native) })
    : t("deck.generalIn", { language: languageLabel(d.contentLanguage) }));
  const body = h(`<div>
    <div class="field"><label for="dn">${t("common.name")}</label><input class="input" id="dn" value="${esc(d.name)}" placeholder="${t("deck.namePlaceholder")}"></div>
    ${isNew ? `<div class="field"><label>${t("deck.kind")}</label><div class="segmented" id="dkind">
        <button type="button" data-v="language" class="on">${t("deck.kindLanguage")}</button><button type="button" data-v="general">${t("deck.kindGeneral")}</button></div></div>
      <div class="row" id="langRow">
        <div class="field"><label for="dt">${t("deck.targetLanguage")}</label><select class="input" id="dt">${languageOptions(d.language.target)}</select></div>
        <div class="field"><label for="dnat">${t("deck.nativeLanguage")}</label><select class="input" id="dnat">${languageOptions(d.language.native)}</select></div>
      </div>
      <div class="field" id="contentRow" hidden><label for="dc">${t("deck.contentLanguage")}</label><select class="input" id="dc">${languageOptions(d.contentLanguage)}</select></div>
      <p class="hint">${t("deck.languageHint")}</p>`
    : `<div class="field"><label>${t("deck.language")}</label><div class="muted">${esc(languageInfo)}</div></div>`}
    <div class="field"><label for="dd">${t("deck.description")} <span class="muted">${t("common.optional")}</span></label><textarea class="input" id="dd" rows="2">${esc(d.description ?? "")}</textarea></div>
    <div class="field"><label for="df">${t("folder.label")}</label><select class="input" id="df">${folderOptions(d.folderId)}</select></div>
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
    title: t(isNew ? "deck.new" : "deck.edit"), body,
    actions: [{ label: t("common.cancel"), value: null }, {
      label: t(isNew ? "common.create" : "common.save"), primary: true,
      onClick: () => {
        const name = $("#dn", body).value.trim();
        if (!name) { toast(t("common.nameRequired")); $("#dn", body).focus(); return false; }
        if (isNew && kind === "language" && $("#dt", body).value === $("#dnat", body).value) {
          toast(t("deck.languagesMustDiffer")); return false;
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
    <div class="field"><label for="fn">${t("common.name")}</label><input class="input" id="fn" value="${esc(folder?.name ?? "")}" placeholder="${t("folder.namePlaceholder")}"></div>
    <div class="field"><label for="fp">${t("folder.parent")}</label><select class="input" id="fp">${folderOptions(folder?.parentId ?? parentId, folder?.id)}</select></div>
  </div>`);
  const r = await modal({
    title: t(folder ? "folder.edit" : "folder.new"), body,
    actions: [{ label: t("common.cancel"), value: null }, {
      label: t(folder ? "common.save" : "common.create"), primary: true,
      onClick: () => {
        const name = $("#fn", body).value.trim();
        if (!name) { toast(t("common.nameRequired")); return false; }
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
  const body = h(`<div class="field"><label for="mt">${t("move.target")}</label>
    <select class="input" id="mt" size="8">${folderOptions(kind === "deck" ? item.folderId : item.parentId, kind === "folder" ? item.id : null)}</select></div>`);
  const target = await modal({
    title: t("move.title", { name: item.name }), body,
    actions: [{ label: t("common.cancel"), value: null }, { label: t("move.confirm"), primary: true, onClick: () => $("#mt", body).value }],
  });
  if (target === null) return;
  if (kind === "deck") moveDeck(lib(), item.id, target || null);
  else if (!moveFolder(lib(), item.id, target || null)) return toast(t("folder.cannotMoveIntoItself"));
  if (target) store.expanded.add(target);
  store.commit();
  toast(t("move.done", { target: target ? folderById(lib(), target).name : t("folder.topLevel") }));
}

// ---------------------------------------------------------------- export (sharing)

export async function exportDialog(scope) {
  const isFolder = scope.kind === "folder";
  const decks = isFolder ? deckIdsUnder(lib(), scope.item.id).map((id) => deckById(lib(), id)) : [scope.item];
  if (!decks.length) return toast(t("export.emptyFolder"));
  const total = cardsOf(lib(), decks.map((d) => d.id)).length;
  const summary = isFolder
    ? t("export.folderSummary", { decks: t("count.decks", { count: decks.length }), cards: t("count.cards", { count: total }) })
    : t("count.cards", { count: total });
  const body = h(`<div>
    <p class="muted">${esc(summary)}</p>
    <div class="field"><label>${t("export.purpose")}</label>
      <label class="radio"><input type="radio" name="purpose" value="share" checked><span>${t("export.share")}</span></label>
      <label class="radio"><input type="radio" name="purpose" value="backup"><span>${t("export.withProgress")}</span></label>
    </div></div>`);
  const purpose = await modal({
    title: t(isFolder ? "export.titleFolder" : "export.titleDeck", { name: scope.item.name }), body,
    actions: [{ label: t("common.cancel"), value: null }, { label: t("export.confirm"), primary: true, onClick: () => body.querySelector("input[name=purpose]:checked").value }],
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
    variants = [{ label: t("export.formatBundle"), extension: "json", content: json }];
  } else {
    const out = exportDeck(lib(), scope.item, { withProgress });
    variants = [{ label: t("export.formatDeck"), extension: "json", content: out.json }];
    if (out.csvCount) variants.push({ label: t("export.formatCsv", { count: out.csvCount }), extension: "csv", content: out.csv, bom: true });
  }
  const path = await store.api.saveFile({ title: t("export.dialogTitle"), defaultName: `${safeFileName(scope.item.name)}.json`, variants });
  if (path) toast(t("export.done", { path }), 5000);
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
  const file = await store.api.openFile({
    title: t("import.dialogTitle"), extensions: ["json", "csv", "tsv", "txt"],
    filterName: t("import.filterName"), allFilesName: t("import.allFiles"),
  });
  if (!file) return;
  if (file.error) return toast(errorText(file.error));
  let parsed;
  try {
    parsed = parseImportFile(decodeText(file.bytes), file.name);
  } catch (e) {
    await modal({ title: t("import.failedTitle"), body: `<p>${esc(errorText(e instanceof SyntaxError ? e : describeError(e)))}</p>`, actions: [{ label: t("common.ok"), primary: true }] });
    return;
  }
  const fallbackName = file.name.replace(/\.[^.]+$/, "");
  const decks = parsed.decks.filter((d) => d.cards.length || d.errors.length);
  if (!decks.length) return toast(t("import.noCards"));
  const errors = decks.flatMap((d) => d.errors.map((e) => t("import.errorLine", { deck: d.deck.name || fallbackName, n: e.index + 1, message: errorText(e) })));
  const cardCount = decks.reduce((n, d) => n + d.cards.length, 0);
  const single = !parsed.bundle && decks.length === 1;
  const existing = single ? targetDeck ?? findExisting(decks[0].deck, fallbackName) : null;

  const intro = single
    ? t("import.summaryDeck", { name: decks[0].deck.name || fallbackName })
    : t("import.summaryBundle", { name: parsed.name || fallbackName, decks: t("count.decks", { count: decks.length }) });
  const body = h(`<div>
    <p><b>${esc(intro)}</b> ${t("import.validCards", { count: cardCount })}${errors.length ? `, <span class="danger-text">${t("import.errorCount", { count: errors.length })}</span>` : ""}.</p>
    ${errors.length ? `<details class="errors"><summary>${t("import.showErrors")}</summary><ul>${errors.slice(0, 50).map((e) => `<li>${esc(e)}</li>`).join("")}</ul></details>` : ""}
    ${single ? `<div class="field"><label for="it">${t("import.target")}</label><select class="input" id="it">
        <option value="__new">${t("import.newDeck")}</option>
        ${lib().decks.filter((d) => sameLanguage(d, decks[0].deck)).map((d) => `<option value="${d.id}" ${existing?.id === d.id ? "selected" : ""}>${esc(t("import.intoDeck", { name: d.name }))}</option>`).join("")}
      </select><span class="hint">${t("import.updateHint")}</span></div>` : ""}
    <div class="field" id="folderField"><label for="if">${t("import.folder")}</label><select class="input" id="if">${folderOptions(folderId)}</select>
      ${parsed.bundle ? `<label class="check"><input type="checkbox" id="ib" checked> ${esc(t("import.createSubfolder", { name: parsed.name || fallbackName }))}</label>` : ""}</div>
  </div>`);
  const sync = () => { const sel = $("#it", body); $("#folderField", body).hidden = Boolean(sel && sel.value !== "__new"); };
  $("#it", body)?.addEventListener("change", sync);
  sync();
  const choice = await modal({
    title: t("nav.import"), body, wide: errors.length > 0,
    actions: [{ label: t("common.cancel"), value: null }, {
      label: t("nav.import"), primary: true,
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
  toast([t("import.added", { count: totals.added }), totals.updated && t("import.updated", { count: totals.updated }),
    totals.unchanged && t("import.unchanged", { count: totals.unchanged }), totals.decks && t("import.decksCreated", { count: totals.decks })]
    .filter(Boolean).join(" · "), 5000);
  if (single) store.go("deck", { deckId: lastDeck.id, search: "", typeFilter: "" });
  else store.go(root ? "folder" : "home", { folderId: root });
}

// ---------------------------------------------------------------- card editor

export async function editCard(deck, card = null) {
  const isNew = !card;
  const langs = deckLanguages(deck);
  const allowed = cardTypes().filter((type) => deck.kind === "language" || type.type !== "vocab");
  let type = card?.type ?? (deck.kind === "language" ? "vocab" : "choice");
  let added = 0;
  const body = h(`<div>
    ${isNew ? `<div class="field"><label for="ctype">${t("card.type")}</label><select class="input" id="ctype">
      ${allowed.map((ct) => `<option value="${ct.type}" ${ct.type === type ? "selected" : ""}>${esc(cardTypeLabel(ct.type))}</option>`).join("")}</select></div>` : ""}
    <div id="cfields"></div>
    ${isNew ? "" : `<div class="field"><label for="cph">${t("card.columnPhase")}</label><select class="input narrow" id="cph">${[1, 2, 3, 4, 5, 6].map((p) => `<option ${p === card.progress.phase ? "selected" : ""}>${p}</option>`).join("")}</select></div>
      <label class="check"><input type="checkbox" id="csusp" ${card.suspended ? "checked" : ""}> ${t("card.suspend")}</label>`}
  </div>`);

  const layout = deck.kind === "language" ? layoutFor(langs.target, store.library.settings) : null;
  function renderFields(values = {}) {
    const box = $("#cfields", body);
    box.innerHTML = editorFields(type).map((f) => fieldHtml(f, values[f.key])).join("");
    if (!layout) return;
    for (const f of editorFields(type).filter((x) => x.target)) {
      const input = box.querySelector(`[data-key="${f.key}"]`);
      attachPhysicalMapping(input, layout, langs.target);
      const toggle = h(`<button type="button" class="btn subtle small-btn">${esc(t("keyboard.toggleFor", { language: languageLabel(langs.target) }))}</button>`);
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
      toast(e.code ? errorText(describeError(e)) : e.message);
      return null;
    }
  };
  const actions = isNew ? [
    { label: t("common.done"), value: null },
    { label: t("card.saveAndNext"), primary: true, onClick: () => {
      const content = validate();
      if (!content) return false;
      lib().cards.push(createCard(deck.id, type, content));
      added++;
      store.save();
      toast(t("common.saved"), 1400);
      renderFields();
      body.querySelector("#cfields input, #cfields textarea")?.focus();
      return false;
    } },
  ] : [
    { label: t("common.cancel"), value: null },
    { label: t("common.save"), primary: true, onClick: () => {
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
  const r = await modal({ title: isNew ? t("card.addTitle", { name: deck.name }) : t("card.editTitle"), body, actions, wide: true });
  if (r || added) store.commit();
}
