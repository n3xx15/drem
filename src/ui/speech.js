// Text-to-speech. Two engines, chosen per language:
// - "silero": neural voices installed on request and run locally by the main process (electron/speech)
// - "system": voices installed in Windows; only local ones, an online voice would send text away
import { speakable } from "../core/speech.js";
import { esc, icon } from "./dom.js";
import { languageLabel, t } from "./i18n.js";

const synth = globalThis.speechSynthesis ?? null;
let systemVoices = [];
let settings = () => null;
let changed = () => {};
let api = null;
let silero = { state: "missing" };
let audio = null;
let playToken = 0;

const baseLang = (tag) => String(tag ?? "").toLowerCase().split(/[-_]/)[0];

function loadSystemVoices() {
  systemVoices = (synth?.getVoices() ?? []).filter((v) => v.localService);
}

/** Voices arrive asynchronously; `voicesChanged` re-renders once they (or the Silero status) are known. */
export function startSpeech({ getSettings, voicesChanged, speechApi }) {
  settings = getSettings;
  changed = voicesChanged;
  api = speechApi ?? null;
  if (synth) {
    loadSystemVoices();
    synth.addEventListener("voiceschanged", () => { loadSystemVoices(); changed(); });
  }
  refreshSilero();
}

export async function refreshSilero() {
  if (!api) return;
  try { silero = await api.status(); } catch { silero = { state: "missing" }; }
  changed();
}

export const sileroStatus = () => silero;
export const sileroAvailable = () => Boolean(api);

let progress = null;
export const sileroProgress = () => progress;

export async function installSilero(onProgress) {
  progress = null;
  api.onProgress?.((p) => { progress = p; onProgress(p); });
  silero = { state: "installing" };
  changed();
  const result = await api.install();
  await refreshSilero();
  return result;
}

export async function uninstallSilero() {
  silero = await api.uninstall();
  changed();
}

/** All voices for a language, neural ones first. Ids: "silero:<speaker>" or "system:<voice name>". */
export function voiceOptions(lang) {
  const neural = silero.state === "ready" ? silero.languages?.[lang] : null;
  return [
    ...(neural?.speakers ?? []).map((s) => ({ id: `silero:${s}`, engine: "silero", name: s, label: `${t("speech.neural")} · ${s}` })),
    ...systemVoices.filter((v) => baseLang(v.lang) === lang)
      .map((v) => ({ id: `system:${v.name}`, engine: "system", name: v.name, label: `${t("speech.windows")} · ${v.name}`, voice: v })),
  ];
}

export function currentVoice(lang) {
  const options = voiceOptions(lang);
  if (!options.length) return null;
  let pref = settings()?.voices?.[lang];
  if (pref && !pref.includes(":")) pref = `system:${pref}`; // stored by 2.1, which only knew system voices
  const neuralDefault = silero.languages?.[lang]?.defaultSpeaker;
  return options.find((o) => o.id === pref)
    ?? options.find((o) => o.id === `silero:${neuralDefault}`)
    ?? options.find((o) => o.engine === "silero")
    ?? options.find((o) => o.voice?.default)
    ?? options[0];
}

export const canSpeak = (lang) => Boolean(settings()?.enabled && lang && currentVoice(lang));

function speakSystem(text, lang, voice) {
  const clean = speakable(text, lang);
  if (!synth || !voice || !clean) return false;
  const u = new SpeechSynthesisUtterance(clean);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = settings().rate;
  synth.speak(u);
  return true;
}

async function speakNeural(text, lang, speaker, token) {
  try {
    const bytes = await api.synthesize({ text, lang, speaker });
    if (token !== playToken) return;
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    audio = new Audio(url);
    audio.preservesPitch = true;
    audio.playbackRate = settings().rate;
    audio.addEventListener("ended", () => URL.revokeObjectURL(url), { once: true });
    await audio.play();
  } catch (e) {
    if (token !== playToken) return;
    console.warn("Neural voice failed, falling back to a system voice:", e?.message ?? e);
    const fallback = voiceOptions(lang).find((o) => o.engine === "system");
    if (fallback) speakSystem(text, lang, fallback.voice);
  }
}

export function speak(text, lang) {
  const voice = canSpeak(lang) ? currentVoice(lang) : null;
  if (!voice || !text) return false;
  stopSpeech();
  if (voice.engine === "silero") { speakNeural(text, lang, voice.name, playToken); return true; }
  return speakSystem(text, lang, voice.voice);
}

export function stopSpeech() {
  playToken++;
  synth?.cancel();
  if (audio) { audio.pause(); audio = null; }
}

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
