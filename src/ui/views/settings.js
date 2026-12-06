import { languages, layoutFor } from "../../core/languages/index.js";
import { HOST_LAYOUTS, LAYOUTS, identifyHostLayout } from "../../core/languages/keyboards.js";
import { migrate } from "../../core/migrations.js";
import { DEFAULT_SETTINGS } from "../../core/settings.js";
import { decodeText } from "../../core/io/encoding.js";
import { today } from "../../core/dates.js";
import { createKeyboard } from "../components/keyboard.js";
import { confirmDialog, toast } from "../components/overlay.js";
import { $, esc, icon, on } from "../dom.js";
import { store } from "../store.js";

const BACKUP_FORMAT = "recallo.backup";

const select = (key, options, value) => `<select class="input setting" data-set="${key}">${options
  .map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;

const toggle = (key, value, label, desc = "") => `<label class="set-row switch"><span class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</span>
  <input type="checkbox" data-set="${key}" ${value ? "checked" : ""}></label>`;

const row = (label, desc, control) => `<div class="set-row"><div class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</div>${control}</div>`;

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

export function renderSettings(main) {
  const st = store.library.settings;
  const detected = store.hostKeyMap ? identifyHostLayout(store.hostKeyMap) : null;
  const hostOptions = [["auto", `Automatisch${detected ? ` (erkannt: ${LAYOUTS[detected].name})` : store.hostKeyMap ? " (erkannt)" : ""}`],
    ...HOST_LAYOUTS.map((id) => [id, LAYOUTS[id].name])];
  const previewLang = store.view.previewLang ?? "ru";

  main.innerHTML = `<div class="page narrow-page">
    <div class="page-head"><div><h1>Einstellungen</h1><div class="sub">Änderungen werden sofort gespeichert.</div></div></div>

    <section class="card settings-section"><h2>Darstellung</h2>
      ${row("Farbschema", "„System“ folgt der Windows-Einstellung.", `<div class="segmented" id="theme">${[["system", "System"], ["light", "Hell"], ["dark", "Dunkel"]]
        .map(([v, l]) => `<button data-v="${v}" class="${st.theme === v ? "on" : ""}">${l}</button>`).join("")}</div>`)}
    </section>

    <section class="card settings-section"><h2>Abfrage</h2>
      ${row("Auswahl (Multiple Choice)", "In welchen Phasen Antworten zur Auswahl stehen. Danach wird selbst geschrieben.",
        select("choiceUntilPhase", [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n === 0 ? "Nie – immer schreiben" : n === 6 ? "Immer Auswahl" : `Phase 1–${n}`]), st.choiceUntilPhase))}
      ${toggle("copyInChoicePhases", st.copyInChoicePhases, "Abschreiben nach der Auswahl", "In den Auswahl-Phasen wird das Wort zusätzlich abgetippt. Hat keinen Einfluss auf die Phase; Tippfehler werden sofort angezeigt.")}
      ${row("Richtung bei Auswahl", "", select("choiceDirection", [["mixed", "Gemischt"], ["toTarget", "Übersetzung → Fremdwort"], ["toNative", "Fremdwort → Übersetzung"]], st.choiceDirection))}
      ${row("Richtung beim Schreiben", "", select("writeDirection", [["toTarget", "Fremdwort schreiben"], ["mixed", "Gemischt"]], st.writeDirection))}
      ${toggle("matching.ignoreMarks", st.matching.ignoreMarks, "Betonungszeichen ignorieren", "Nur reine Aussprachehilfen, z. B. вода́ = вода und ё = е im Russischen. Echte Akzente (é, ñ) zählen weiter.")}
      ${toggle("matching.ignoreCase", st.matching.ignoreCase, "Groß-/Kleinschreibung ignorieren")}
    </section>

    <section class="card settings-section"><h2>Tastatur</h2>
      ${row("Deine Tastatur", "Wird für die kleinen Tastenbeschriftungen der Bildschirmtastatur genutzt.", select("keyboard.host", hostOptions, st.keyboard.host))}
      ${toggle("keyboard.physicalMapping", st.keyboard.physicalMapping, "Echte Tastatur in der Zielschrift tippen", "Für kyrillische und griechische Schrift: Tasten werden nach ihrer Position belegt, ohne das Windows-Layout zu ändern.")}
      <div class="set-row column"><div class="sl">Tastaturbelegung je Sprache<div class="d">Standard ist jeweils die Norm-Belegung des Landes.</div></div>
        <div class="layout-grid">${languages().map((l) => `<label>${esc(l.name)}
          <select class="input" data-layout="${l.code}" ${l.layouts.length < 2 ? "disabled" : ""}>${l.layouts
            .map((id) => `<option value="${id}" ${layoutFor(l.code, st) === id ? "selected" : ""}>${esc(LAYOUTS[id].name)}</option>`).join("")}</select></label>`).join("")}</div></div>
      <div class="set-row column"><div class="sl">Vorschau <select class="input narrow inline" id="previewLang">${languages()
        .map((l) => `<option value="${l.code}" ${l.code === previewLang ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></div>
        <div id="kbPreview" class="kb-preview"></div></div>
    </section>

    <section class="card settings-section"><h2>Lernsystem</h2>
      <div class="set-row"><div class="sl">Intervalle<div class="d">Tage bis zur nächsten Abfrage beim Aufstieg in die Phase. Phase 1 ist immer sofort fällig; Phase 6 mit 0 = gelernt.</div></div></div>
      <div class="interval-grid">${[2, 3, 4, 5, 6].map((p) => `<label><span class="dot" style="background:var(--p${p})"></span>Phase ${p}
        <input class="input" type="number" min="0" max="3650" data-interval="${p}" value="${st.intervals[p]}"></label>`).join("")}</div>
      ${row("Bei falscher Antwort", "", select("wrongAnswer", [["reset", "Zurück auf Phase 1"], ["stepBack", "Eine Phase zurück"]], st.wrongAnswer))}
      ${toggle("repeatWrongInSession", st.repeatWrongInSession, "Falsche am Ende der Runde wiederholen", "Ohne Einfluss auf die Phase.")}
      ${row("Maximal pro Runde", "0 = alle fälligen", `<input class="input narrow" type="number" min="0" data-set="sessionLimit" data-number value="${st.sessionLimit}">`)}
    </section>

    <section class="card settings-section"><h2>Daten &amp; Datenschutz</h2>
      <div class="set-row"><div class="sl">${icon("shield")} Vollständig offline<div class="d">Recallo baut keine Verbindungen ins Internet auf, sendet keine Telemetrie und hat kein Benutzerkonto. Alle Daten bleiben auf diesem Computer.</div></div></div>
      ${row("Speicherort", "Tägliche automatische Sicherung der letzten 14 Tage im Unterordner „backups“.",
        `<button class="btn" data-act="folder">${icon("folder")}Ordner öffnen</button>`)}
      <div class="set-row"><div class="small muted path">${esc(store.info.dataFile ?? "")}</div></div>
      ${row("Komplettsicherung", "Alle Ordner, Karteien, Lernstände und Einstellungen in einer Datei.", `<button class="btn" data-act="backup">${icon("export")}Sicherung exportieren</button>`)}
      ${row("Sicherung wiederherstellen", "Ersetzt alle aktuellen Daten.", `<button class="btn danger" data-act="restore">${icon("import")}Wiederherstellen …</button>`)}
      ${row("Version", "", `<span class="muted">${esc(store.info.version ?? "")}</span>`)}
    </section>
  </div>`;

  const preview = () => {
    const box = $("#kbPreview", main);
    const code = $("#previewLang", main).value;
    box.innerHTML = "";
    box.appendChild(createKeyboard(layoutFor(code, store.library.settings), () => null));
  };
  preview();

  $("#theme", main).onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    st.theme = b.dataset.v;
    store.commit();
  };
  on(main, "[data-set]", "change", (_e, el) => {
    const key = el.dataset.set;
    let value = el.type === "checkbox" ? el.checked : el.value;
    if ("number" in el.dataset) value = Math.max(0, Number.parseInt(value, 10) || 0);
    if (key === "choiceUntilPhase") value = Number(value);
    setPath(st, key, value);
    store.save();
    if (key === "keyboard.host") preview();
  });
  on(main, "[data-layout]", "change", (_e, el) => { st.keyboard.layouts[el.dataset.layout] = el.value; store.save(); preview(); });
  on(main, "[data-interval]", "change", (_e, el) => {
    const p = el.dataset.interval;
    const v = Number.parseInt(el.value, 10);
    st.intervals[p] = Number.isFinite(v) && v >= 0 ? v : DEFAULT_SETTINGS.intervals[p];
    el.value = st.intervals[p];
    store.save();
  });
  $("#previewLang", main).onchange = (e) => { store.view.previewLang = e.target.value; preview(); };
  on(main, "[data-act]", "click", (_e, b) => ({ folder: () => store.api.openDataDir(), backup: exportBackup, restore: restoreBackup })[b.dataset.act]?.());
}

async function exportBackup() {
  const content = JSON.stringify({ format: BACKUP_FORMAT, createdAt: today(), library: store.library }, null, 1);
  const path = await store.api.saveFile({
    title: "Sicherung exportieren", defaultName: `Recallo-Sicherung-${today()}.json`,
    variants: [{ label: "Recallo-Sicherung (JSON)", extension: "json", content }],
  });
  if (path) toast(`Sicherung gespeichert: ${path}`, 5000);
}

async function restoreBackup() {
  const file = await store.api.openFile({ title: "Sicherung wiederherstellen", extensions: ["json"] });
  if (!file) return;
  let data;
  try {
    data = JSON.parse(decodeText(file.bytes));
  } catch {
    return toast("Die Datei ist keine gültige Sicherung.");
  }
  if (data.format !== BACKUP_FORMAT || !data.library) return toast("Das ist keine Komplettsicherung. Für Karteien bitte „Importieren“ nutzen.", 5000);
  if (!(await confirmDialog("Sicherung wiederherstellen?", "Alle aktuellen Daten werden durch die Sicherung ersetzt.", "Wiederherstellen"))) return;
  try {
    store.library = migrate(data.library).library;
  } catch (e) {
    return toast(e.message, 6000);
  }
  await store.saveNow();
  toast("Sicherung wiederhergestellt.");
  store.go("home");
}
