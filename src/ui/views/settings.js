import { languages, layoutFor } from "../../core/languages/index.js";
import { HOST_LAYOUTS, identifyHostLayout } from "../../core/languages/keyboards.js";
import { migrate } from "../../core/migrations.js";
import { DEFAULT_SETTINGS } from "../../core/settings.js";
import { decodeText } from "../../core/io/encoding.js";
import { describeError } from "../../core/errors.js";
import { today } from "../../core/dates.js";
import { isFormat } from "../../core/app.js";
import { deckSpeechLang } from "../../core/speech.js";
import { getLanguage } from "../../core/languages/index.js";
import { currentVoice, installSilero, sileroAvailable, sileroProgress, sileroStatus, speak, uninstallSilero, voiceOptions } from "../speech.js";
import { createKeyboard } from "../components/keyboard.js";
import { confirmDialog, modal, toast } from "../components/overlay.js";
import { $, esc, formatBytes, icon, on } from "../dom.js";
import { CATALOGS, errorText, languageLabel, layoutLabel, locale, systemLocale, t } from "../i18n.js";
import { store } from "../store.js";

const BACKUP_FORMAT = "drem.backup";

const select = (key, options, value) => `<select class="input setting" data-set="${key}">${options
  .map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;

const toggle = (key, value, label, desc = "") => `<label class="set-row switch"><span class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</span>
  <input type="checkbox" data-set="${key}" ${value ? "checked" : ""}></label>`;

const row = (label, desc, control) => `<div class="set-row"><div class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</div>${control}</div>`;

/** Languages the library actually uses, each with its installed voices or a hint how to add one. */
function speechSection(st) {
  const langs = [...new Set(store.library.decks.map(deckSpeechLang))].filter(Boolean)
    .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b), locale()));
  const supported = Boolean(globalThis.speechSynthesis) || sileroAvailable();
  const voiceRows = langs.map((lang) => {
    const list = voiceOptions(lang);
    const control = list.length
      ? `<div class="voice-pick"><select class="input" data-voice="${lang}">${list.map((v) => `<option value="${esc(v.id)}" ${currentVoice(lang)?.id === v.id ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>
        <button class="btn" data-speak-test="${lang}">${icon("speaker")}${t("speech.test")}</button></div>`
      : `<span class="muted small">${esc(t("speech.noVoice"))}</span>`;
    return row(languageLabel(lang), list.length ? "" : t("speech.installHint", { language: languageLabel(lang) }), control);
  }).join("");
  return `<section class="card settings-section"><h2>${t("speech.title")}</h2>
      ${toggle("speech.enabled", st.speech.enabled, t("speech.enabled"), t("speech.enabledHint"))}
      ${toggle("speech.autoPlay", st.speech.autoPlay, t("speech.autoPlay"), t("speech.autoPlayHint"))}
      ${row(t("speech.rate"), "", select("speech.rate", [[0.7, t("speech.rateSlow")], [0.9, t("speech.rateCalm")], [1, t("speech.rateNormal")]], st.speech.rate))}
      ${sileroAvailable() ? sileroRow() : ""}
      ${supported ? voiceRows : row(t("speech.unsupported"), "", "")}
    </section>`;
}

function sileroRow() {
  const s = sileroStatus();
  if (s.state === "installing") {
    return row(t("speech.neuralTitle"), t("speech.neuralInstalling"), `<span class="muted small" id="sileroProgress">${esc(progressText(sileroProgress()))}</span>`);
  }
  if (s.state === "ready") {
    const langs = Object.entries(s.languages ?? {}).map(([l, v]) => t("speech.neuralLanguage", { language: languageLabel(l), count: v.speakers.length })).join(" · ");
    return row(t("speech.neuralReady"), `${langs} · ${formatBytes(s.bytes ?? 0)}`, `<button class="btn" data-act="silero-remove">${icon("trash")}${t("speech.neuralRemove")}</button>`);
  }
  return row(t("speech.neuralTitle"), t("speech.neuralHint"), `<button class="btn primary" data-act="silero-install">${icon("import")}${t("speech.neuralInstall")}</button>`);
}

function progressText(p) {
  if (!p) return t("speech.stage.start");
  const pct = p.fraction ? ` ${Math.round(p.fraction * 100)} %` : "";
  return t(`speech.stage.${p.stage}`, { language: p.language ? languageLabel(p.language) : "" }) + pct;
}

async function installNeural() {
  const ok = await modal({
    title: t("speech.neuralConfirmTitle"),
    body: t("speech.neuralConfirmText").split("\n\n").map((p) => `<p class="muted">${esc(p)}</p>`).join(""),
    actions: [{ label: t("common.cancel"), value: false }, { label: t("speech.neuralInstall"), value: true, primary: true }],
  });
  if (!ok) return;
  const showProgress = (p) => {
    const el = document.querySelector("#sileroProgress");
    if (el) el.textContent = progressText(p);
  };
  const result = await installSilero(showProgress);
  if (result.ok) toast(t("speech.neuralDone"), 6000);
  else toast(t("speech.neuralFailed", { message: result.error.split("\n")[0] }), 12000);
}

async function removeNeural() {
  if (!(await confirmDialog(t("speech.neuralRemoveTitle"), t("speech.neuralRemoveText"), t("speech.neuralRemove")))) return;
  await uninstallSilero();
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

const byLabel = (a, b) => a[1].localeCompare(b[1], locale());

export function renderSettings(main) {
  const st = store.library.settings;
  const detected = store.hostKeyMap ? identifyHostLayout(store.hostKeyMap) : null;
  const autoHost = detected ? t("settings.keyboardDetected", { layout: layoutLabel(detected) }) : store.hostKeyMap ? t("settings.keyboardDetectedUnknown") : "";
  const hostOptions = [["auto", `${t("settings.auto")}${autoHost ? ` (${autoHost})` : ""}`], ...HOST_LAYOUTS.map((id) => [id, layoutLabel(id)]).sort(byLabel)];
  const uiOptions = [["auto", t("settings.uiLanguageAuto", { language: CATALOGS[systemLocale()].meta.name })],
    ...Object.entries(CATALOGS).map(([code, c]) => [code, c.meta.name])];
  const sortedLanguages = languages().map((l) => ({ ...l, label: languageLabel(l.code) })).sort((a, b) => a.label.localeCompare(b.label, locale()));
  const previewLang = store.view.previewLang ?? "ru";

  main.innerHTML = `<div class="page narrow-page">
    <div class="page-head"><div><h1>${t("nav.settings")}</h1><div class="sub">${t("settings.savedImmediately")}</div></div></div>

    <section class="card settings-section"><h2>${t("settings.appearance")}</h2>
      ${row(t("settings.uiLanguage"), t("settings.uiLanguageHint"), select("uiLanguage", uiOptions, st.uiLanguage))}
      ${row(t("settings.theme"), t("settings.themeHint"), `<div class="segmented" id="theme">${[["system", t("settings.themeSystem")], ["light", t("settings.themeLight")], ["dark", t("settings.themeDark")]]
        .map(([v, l]) => `<button data-v="${v}" class="${st.theme === v ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`)}
    </section>

    <section class="card settings-section"><h2>${t("settings.questions")}</h2>
      ${row(t("settings.choiceUntil"), t("settings.choiceUntilHint"),
        select("choiceUntilPhase", [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n === 0 ? t("settings.choiceNever") : n === 6 ? t("settings.choiceAlways") : t("settings.choicePhases", { n })]), st.choiceUntilPhase))}
      ${row(t("settings.spellingWhen"), t("settings.spellingWhenHint"), select("spelling.when",
        [["newAndWrong", t("settings.spellingNewAndWrong")], ["wrong", t("settings.spellingWrong")], ["new", t("settings.spellingNew")],
          ["always", t("settings.spellingAlways")], ["never", t("settings.spellingNever")]], st.spelling.when))}
      ${row(t("settings.spellingMode"), t("settings.spellingModeHint"), select("spelling.mode",
        [["recall", t("settings.spellingRecall")], ["copy", t("settings.spellingCopy")]], st.spelling.mode))}
      ${row(t("settings.showSeconds"), t("settings.showSecondsHint"), `<input class="input narrow" type="number" min="1" max="10" data-set="spelling.showSeconds" data-number value="${st.spelling.showSeconds}">`)}
      ${toggle("spelling.autoAdvance", st.spelling.autoAdvance, t("settings.autoAdvance"), t("settings.autoAdvanceHint"))}
      ${row(t("settings.scaffold"), t("settings.scaffoldHint"), select("scaffold",
        [["mixed", t("settings.scaffoldMixed")], ["letters", t("settings.scaffoldLetters")], ["hint", t("settings.scaffoldHintOnly")], ["off", t("settings.scaffoldOff")]], st.scaffold))}
      ${row(t("settings.scaffoldUntil"), "", select("scaffoldUntilPhase", [3, 4, 5].map((n) => [n, t("settings.untilPhase", { n })]), st.scaffoldUntilPhase))}
      ${row(t("settings.choiceDirection"), "", select("choiceDirection", [["mixed", t("settings.dirMixed")], ["toTarget", t("settings.dirToTarget")], ["toNative", t("settings.dirToNative")]], st.choiceDirection))}
      ${row(t("settings.writeDirection"), "", select("writeDirection", [["toTarget", t("settings.writeToTarget")], ["mixed", t("settings.dirMixed")]], st.writeDirection))}
      ${toggle("matching.ignoreMarks", st.matching.ignoreMarks, t("settings.ignoreMarks"), t("settings.ignoreMarksHint"))}
      ${toggle("matching.ignoreCase", st.matching.ignoreCase, t("settings.ignoreCase"))}
    </section>

    ${speechSection(st)}

    <section class="card settings-section"><h2>${t("settings.keyboard")}</h2>
      ${row(t("settings.hostKeyboard"), t("settings.hostKeyboardHint"), select("keyboard.host", hostOptions, st.keyboard.host))}
      ${toggle("keyboard.physicalMapping", st.keyboard.physicalMapping, t("settings.physicalMapping"), t("settings.physicalMappingHint"))}
      <div class="set-row column"><div class="sl">${t("settings.layouts")}<div class="d">${t("settings.layoutsHint")}</div></div>
        <div class="layout-grid">${sortedLanguages.map((l) => `<label>${esc(l.label)}
          <select class="input" data-layout="${l.code}" ${l.layouts.length < 2 ? "disabled" : ""}>${l.layouts
            .map((id) => `<option value="${id}" ${layoutFor(l.code, st) === id ? "selected" : ""}>${esc(layoutLabel(id))}</option>`).join("")}</select></label>`).join("")}</div></div>
      <div class="set-row column"><div class="sl">${t("settings.preview")} <select class="input narrow inline" id="previewLang">${sortedLanguages
        .map((l) => `<option value="${l.code}" ${l.code === previewLang ? "selected" : ""}>${esc(l.label)}</option>`).join("")}</select></div>
        <div id="kbPreview" class="kb-preview"></div></div>
    </section>

    <section class="card settings-section"><h2>${t("settings.system")}</h2>
      <div class="set-row"><div class="sl">${t("settings.intervals")}<div class="d">${t("settings.intervalsHint")}</div></div></div>
      <div class="interval-grid">${[2, 3, 4, 5, 6].map((p) => `<label><span class="dot" style="background:var(--p${p})"></span>${t("phase.n", { n: p })}
        <input class="input" type="number" min="0" max="3650" data-interval="${p}" value="${st.intervals[p]}"></label>`).join("")}</div>
      ${row(t("settings.onWrong"), "", select("wrongAnswer", [["reset", t("settings.wrongReset")], ["stepBack", t("settings.wrongStepBack")]], st.wrongAnswer))}
      ${toggle("repeatWrongInSession", st.repeatWrongInSession, t("settings.repeatWrong"), t("settings.repeatWrongHint"))}
      ${row(t("settings.sessionLimit"), t("settings.sessionLimitHint"), `<input class="input narrow" type="number" min="0" data-set="sessionLimit" data-number value="${st.sessionLimit}">`)}
    </section>

    <section class="card settings-section"><h2>${t("settings.data")}</h2>
      <div class="set-row"><div class="sl">${icon("shield")} ${t("settings.offline")}<div class="d">${t("settings.offlineHint")}</div></div></div>
      ${row(t("settings.location"), t("settings.locationHint"), `<button class="btn" data-act="folder">${icon("folder")}${t("settings.openFolder")}</button>`)}
      <div class="set-row"><div class="small muted path">${esc(store.info.dataFile ?? "")}</div></div>
      ${store.api.openInbox ? row(t("settings.connector"), t("settings.connectorHint"), `<button class="btn" data-act="inbox">${icon("import")}${t("settings.openInbox")}</button>`) : ""}
      ${row(t("settings.backup"), t("settings.backupHint"), `<button class="btn" data-act="backup">${icon("export")}${t("settings.backupExport")}</button>`)}
      ${row(t("settings.restore"), t("settings.restoreHint"), `<button class="btn danger" data-act="restore">${icon("import")}${t("settings.restoreButton")}</button>`)}
      ${row(t("settings.version"), "", `<span class="muted">${esc(store.info.version ?? "")}</span>`)}
    </section>
  </div>`;

  const preview = () => {
    const box = $("#kbPreview", main);
    box.innerHTML = "";
    box.appendChild(createKeyboard(layoutFor($("#previewLang", main).value, store.library.settings), () => null));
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
    if (key === "spelling.showSeconds") { value = Math.min(10, Math.max(1, value || 3)); el.value = value; }
    if (key === "choiceUntilPhase" || key === "scaffoldUntilPhase" || key === "speech.rate") value = Number(value);
    setPath(st, key, value);
    if (key === "uiLanguage") return store.commit();
    store.save();
    if (key === "keyboard.host") preview();
  });
  on(main, "[data-voice]", "change", (_e, el) => { st.speech.voices[el.dataset.voice] = el.value; store.save(); });
  on(main, "[data-speak-test]", "click", (_e, b) => {
    const lang = b.dataset.speakTest;
    const sample = store.library.cards.find((c) => c.type === "vocab" && store.library.decks.find((d) => d.id === c.deckId && deckSpeechLang(d) === lang))?.content.term;
    speak(sample ?? getLanguage(lang)?.nativeName ?? languageLabel(lang), lang);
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
  on(main, "[data-act]", "click", (_e, b) => ({ folder: () => store.api.openDataDir(), inbox: () => store.api.openInbox(), "silero-install": installNeural, "silero-remove": removeNeural, backup: exportBackup, restore: restoreBackup })[b.dataset.act]?.());
}

async function exportBackup() {
  const content = JSON.stringify({ format: BACKUP_FORMAT, createdAt: today(), library: store.library }, null, 1);
  const path = await store.api.saveFile({
    title: t("settings.backupExport"), defaultName: `DREM-Backup-${today()}.json`,
    variants: [{ label: t("settings.backupFormat"), extension: "json", content }],
  });
  if (path) toast(t("settings.backupDone", { path }), 5000);
}

async function restoreBackup() {
  const file = await store.api.openFile({ title: t("settings.restore"), extensions: ["json"], filterName: t("settings.backupFormat"), allFilesName: t("import.allFiles") });
  if (!file) return;
  if (file.error) return toast(errorText(file.error));
  let data;
  try {
    data = JSON.parse(decodeText(file.bytes));
  } catch {
    return toast(t("settings.restoreInvalid"));
  }
  if (!isFormat(data.format, "backup") || !data.library) return toast(t("settings.restoreNotBackup"), 5000);
  if (!(await confirmDialog(t("settings.restoreTitle"), t("settings.restoreText"), t("settings.restoreConfirm")))) return;
  try {
    store.library = migrate(data.library).library;
  } catch (e) {
    return toast(errorText(describeError(e)), 6000);
  }
  await store.saveNow();
  toast(t("settings.restoreDone"));
  store.go("home");
}
