// Text-to-speech with the voices installed on the computer. Only local voices are used:
// a voice that sends text to an online service would break the offline promise.
import { speakable } from "../core/speech.js";
import { esc, icon } from "./dom.js";
import { languageLabel, t } from "./i18n.js";

const synth = globalThis.speechSynthesis ?? null;
let voices = [];

const baseLang = (tag) => String(tag ?? "").toLowerCase().split(/[-_]/)[0];
let settings = () => null;
let onVoices = () => {};

function loadVoices() {
  voices = (synth?.getVoices() ?? []).filter((v) => v.localService);
}

/** Voices arrive asynchronously in Chromium; `voicesChanged` re-renders once they are known. */
export function startSpeech({ getSettings, voicesChanged }) {
  settings = getSettings;
  onVoices = voicesChanged;
  if (!synth) return;
  loadVoices();
  synth.addEventListener("voiceschanged", () => { loadVoices(); onVoices(); });
}

export const voicesFor = (lang) => voices.filter((v) => baseLang(v.lang) === lang);

export function voiceFor(lang) {
  const list = voicesFor(lang);
  const preferred = settings()?.voices?.[lang];
  return list.find((v) => v.name === preferred) ?? list.find((v) => v.default) ?? list[0] ?? null;
}

export const canSpeak = (lang) => Boolean(synth && settings()?.enabled && lang && voiceFor(lang));

export function speak(text, lang) {
  const voice = canSpeak(lang) ? voiceFor(lang) : null;
  const clean = speakable(text, lang);
  if (!voice || !clean) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = settings().rate;
  synth.speak(u);
  return true;
}

export const stopSpeech = () => synth?.cancel();

export function speakButton(text, lang, extra = "") {
  if (!text || !canSpeak(lang)) return "";
  const label = t("speech.play", { language: languageLabel(lang) });
  return `<button type="button" class="speak ${extra}" data-speak="${esc(text)}" data-lang="${esc(lang)}" aria-label="${esc(label)}" title="${esc(label)}">${icon("speaker")}</button>`;
}

/** One listener for every speaker button in the app. */
export function bindSpeakButtons(root = document) {
  root.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-speak]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    speak(b.dataset.speak, b.dataset.lang);
  });
}
