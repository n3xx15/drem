import { importCards, parseImportFile, resolveImportDeck } from "../core/io/deckFile.js";
import { emptyLibrary } from "../core/library.js";
import { detectHostKeyMap } from "./components/keyboard.js";
import { closeMenu, toast } from "./components/overlay.js";
import { $, icon } from "./dom.js";
import { applyLocale, errorText, initLocale, t } from "./i18n.js";
import { startInbox } from "./inbox.js";
import { bindSpeakButtons, startSpeech } from "./speech.js";
import { SAMPLE_DECKS } from "./samples.js";
import { store } from "./store.js";
import { renderDeck, renderFolder, renderHome } from "./views/pages.js";
import { renderSettings } from "./views/settings.js";
import { renderSidebar } from "./views/sidebar.js";
import { renderStudy, studyKeydown } from "./views/study.js";

const app = $("#app");
const main = $("#main");
const sidebar = $("#sidebar");
const darkQuery = matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
  const theme = store.library.settings.theme;
  document.documentElement.dataset.theme = theme === "dark" || (theme === "system" && darkQuery.matches) ? "dark" : "light";
}

const PAGES = { home: renderHome, folder: renderFolder, deck: renderDeck, settings: renderSettings };

function render() {
  closeMenu();
  applyTheme();
  applyLocale(store.library.settings.uiLanguage);
  $("#menuBtn").setAttribute("aria-label", t("nav.openMenu"));
  app.classList.remove("nav-open");
  const studying = store.view.name === "study";
  app.classList.toggle("focus", studying);
  // Each render gets a fresh container so delegated listeners never pile up.
  const container = document.createElement("div");
  if (studying) {
    main.replaceChildren(container);
    return renderStudy(container);
  }
  renderSidebar(sidebar);
  const scroll = main.scrollTop;
  const samePage = main.dataset.page === `${store.view.name}:${store.view.deckId ?? store.view.folderId ?? ""}`;
  main.replaceChildren(container);
  (PAGES[store.view.name] ?? renderHome)(container);
  main.dataset.page = `${store.view.name}:${store.view.deckId ?? store.view.folderId ?? ""}`;
  main.scrollTop = samePage ? scroll : 0;
}

function seedSamples() {
  const lib = store.library;
  for (const sample of SAMPLE_DECKS) {
    const parsed = parseImportFile(JSON.stringify(sample), "sample.json").decks[0];
    const { deck } = resolveImportDeck(lib, parsed.deck, "DREM");
    importCards(lib, deck.id, parsed.cards);
  }
}

async function init() {
  $("#menuBtn").innerHTML = icon("menu");
  $("#menuBtn").onclick = () => app.classList.toggle("nav-open");
  $("#scrim").onclick = () => app.classList.remove("nav-open");
  document.addEventListener("keydown", (e) => { if (store.view.name === "study") studyKeydown(e); });
  darkQuery.addEventListener("change", () => store.library && applyTheme());

  const { notices, isNew } = await store.init();
  initLocale(store.info.systemLanguages ?? []);
  if (isNew) {
    store.library = emptyLibrary();
    seedSamples();
    await store.saveNow();
  }
  store.hostKeyMap = await detectHostKeyMap();
  store.subscribe(render);
  render();
  startInbox();
  startSpeech({ getSettings: () => store.library?.settings.speech, voicesChanged: () => store.emit(), speechApi: store.api.speech });
  bindSpeakButtons();
  notices.forEach((n, i) => setTimeout(() => toast(n.key ? t(n.key) : errorText(n.error), 7000), 400 + i * 600));
}

init();
