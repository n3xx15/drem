import { getLanguage, layoutFor, usesNonLatinScript } from "../../core/languages/index.js";
import { deckById } from "../../core/library.js";
import { shuffle } from "../../core/random.js";
import { buildExercise, checkResponse, dueCards, needsSpelling, recordResult } from "../../core/study/session.js";
import { compareCopy, normalize } from "../../core/text.js";
import { conceptHtml, decisionHtml, detailHtml, stageLabel } from "../cardViews.js";
import { FORMAT_MODES, bindFormat, complete, formatHtml, initialInput, instructionFor, responseOf, solutionText } from "../formatViews.js";
import { deckSpeechLang } from "../../core/speech.js";
import { speak, speakButton, stopSpeech } from "../speech.js";
import { attachPhysicalMapping, createKeyboard, insertText } from "../components/keyboard.js";
import { toast } from "../components/overlay.js";
import { $, esc, icon, phaseChip } from "../dom.js";
import { languageLabel, t } from "../i18n.js";
import { store } from "../store.js";

const AUTO_ADVANCE_MS = 700;
let timer = null;
const clearTimer = () => { clearTimeout(timer); timer = null; };

export function startStudy({ scope, practice = false, cards = null }) {
  const list = cards ?? dueCards(store.library, scope, { practice });
  if (!list.length) return toast(t(practice ? "study.nothingToPractice" : "study.nothingDueToday"));
  store.session = {
    practice,
    returnTo: { ...store.view },
    queue: list.map((card) => ({ card, isRepeat: false })),
    total: list.length, done: 0, right: 0, wrong: 0, spellingMistakes: 0, wrongCards: [],
    keyboardVisible: true,
    cur: null,
  };
  store.view.name = "study";
  next();
}

function next() {
  stopSpeech();
  clearTimer();
  const s = store.session;
  const item = s.queue.shift();
  if (!item) { s.cur = null; s.finished = true; return store.emit(); }
  let exercise;
  try {
    exercise = buildExercise(store.library, item.card, { isRepeat: item.isRepeat });
  } catch (e) {
    console.warn("Card skipped:", e?.message ?? e); // e.g. a scenario whose node was deleted
    s.total--;
    return next();
  }
  const chain = exercise.mode === "chain" ? { ...exercise, index: 0, results: [], finished: false } : null;
  s.cur = {
    ...item, exercise: chain ? chain.steps[0].exercise : exercise, chain, order: [],
    fmt: initialInput(chain ? chain.steps[0].exercise : exercise),
    isNew: !item.isRepeat && item.card.progress.correct + item.card.progress.wrong === 0,
    stage: exercise.intro ? "intro" : "ask",
    selected: new Set(), given: "", verdict: null,
    spelling: null, spellDone: true,
  };
  store.emit();
}

export function endStudy() {
  stopSpeech();
  clearTimer();
  const back = store.session?.returnTo ?? { name: "home" };
  store.session = null;
  store.saveNow();
  Object.assign(store.view, back);
  if (store.view.name === "study") store.view.name = "home";
  store.emit();
}

function answer(response) {
  const c = store.session.cur;
  if (c.stage !== "ask") return;
  const settings = store.library.settings;
  c.verdict = checkResponse(c.exercise, response, settings);
  if (c.exercise.mode === "order") c.order = [...response];
  if (c.exercise.mode === "choice") {
    c.selected = new Set(response);
    if (needsSpelling(c.exercise, { correct: c.verdict, isNew: c.isNew }, settings)) {
      c.spelling = { ...c.exercise.spelling, mode: settings.spelling.mode, stage: settings.spelling.mode === "recall" ? "show" : "copy", typed: "", retry: false };
      c.spellDone = false;
    }
  }
  c.stage = "answered";
  store.emit();
}

/** Scenario steps: record the step, then go to the next one or to the chain summary. */
function chainStep(c, correct) {
  const ch = c.chain;
  ch.results.push(correct);
  if (ch.index < ch.steps.length - 1) {
    ch.index++;
    Object.assign(c, { exercise: ch.steps[ch.index].exercise, stage: "ask", selected: new Set(), given: "", order: [], verdict: null, fmt: initialInput(ch.steps[ch.index].exercise) });
  } else {
    ch.finished = true;
    c.verdict = ch.results.every(Boolean); // all or nothing; the summary still shows each step
  }
  store.emit();
}

function commit(correct) {
  clearTimer();
  const s = store.session, c = s.cur;
  if (!c || c.stage !== "answered" || !c.spellDone) return;
  if (c.chain && !c.chain.finished) return chainStep(c, correct);
  c.stage = "done";
  if (!c.isRepeat) {
    s.done++;
    if (correct) s.right++;
    else { s.wrong++; s.wrongCards.push(c.card); }
    if (!s.practice) {
      recordResult(c.card, correct, c.exercise, store.library.settings);
      store.save();
    }
  }
  if (!correct && store.library.settings.repeatWrongInSession) s.queue.push({ card: c.card, isRepeat: true });
  next();
}

function finishSpelling() {
  const c = store.session.cur;
  c.spellDone = true;
  c.spelling.stage = "done";
  store.emit();
  if (store.library.settings.spelling.autoAdvance) {
    clearTimer();
    timer = setTimeout(() => { if (store.session?.cur === c) commit(c.verdict); }, AUTO_ADVANCE_MS);
  }
}

// ---------------------------------------------------------------- rendering

function promptHtml(p, targetLang, deck) {
  if (p.kind === "situation") {
    return `<div class="situation">${p.stage ? `<div class="sit-head"><span class="chip">${esc(stageLabel(deck, p.stage))}</span></div>` : ""}
      <div class="sit-label">${t(p.task ? "playbook.task" : "playbook.situation")}</div><div class="sit-text">${esc(p.text)}</div>
      ${p.cloze ? `<div class="q-cloze">${esc(p.cloze)}</div>` : ""}</div>`;
  }
  if (p.kind === "term") {
    return `<div class="q-lang">${esc(languageLabel(p.lang))}</div><div class="q-term" lang="${esc(p.lang)}">${esc(p.text)}${p.lang === targetLang ? speakButton(p.text, p.lang) : ""}</div>
      ${p.reading ? `<div class="q-reading">[${esc(p.reading)}]</div>` : ""}`;
  }
  if (p.kind === "cloze") {
    return `<div class="q-cloze">${esc(p.text)}</div>${p.hint ? `<div class="q-reading">${esc(t("study.hint", { hint: p.hint }))}</div>` : ""}
      ${p.translation ? `<div class="q-sub">${esc(p.translation)}</div>` : ""}`;
  }
  if (p.kind === "recall") return `<div class="q-question">${esc(t("study.doYouKnow", { title: p.text }))}</div>`;
  return `<div class="q-question">${esc(p.text)}</div>`;
}

function instruction(ex) {
  const special = instructionFor(ex);
  if (special) return special;
  if (ex.prompt.kind === "situation") {
    if (ex.mode === "order") return t("playbook.orderInstruction");
    if (ex.mode === "choice") return ex.multi ? t("playbook.chooseAll") : t("playbook.chooseMove");
    return ex.prompt.cloze ? t("playbook.fillGap") : t("playbook.yourMove");
  }
  if (ex.mode === "order") return t("playbook.orderInstruction");
  if (ex.mode === "choice") {
    if (ex.multi) return t("study.chooseAll");
    return ex.answerLang ? t("study.chooseIn", { language: languageLabel(ex.answerLang) }) : t("study.choose");
  }
  if (ex.mode === "write") {
    if (ex.scaffold?.kind === "letters") return t("study.arrangeLetters", { language: languageLabel(ex.lang) });
    return t("study.writeIn", { language: languageLabel(ex.lang) });
  }
  return t("study.selfInstruction");
}

function feedbackHtml(c) {
  const ex = c.exercise;
  if (ex.mode === "self") return "";
  const correctText = ex.mode === "choice" ? ex.correct.map((i) => ex.options[i]).join(" · ")
    : ex.mode === "order" ? ex.answer.join(ex.free ? " " : " → ")
    : FORMAT_MODES.has(ex.mode) ? solutionText(ex) : ex.answer;
  const chosenOutcome = !c.verdict && ex.outcomes && c.selected?.size ? ex.outcomes[[...c.selected][0]] : "";
  return `<div class="feedback ${c.verdict ? "ok" : "bad"}"><div class="fi">${icon(c.verdict ? "check" : "close")}</div><div>
    <div class="ft">${t(c.verdict ? "study.correct" : "study.wrong")}</div>
    ${!c.verdict || ex.mode === "write" ? `<div class="fs">${esc(correctText)}</div>` : ""}
    ${chosenOutcome ? `<div class="outcome bad-outcome"><b>${t("formats.yourOutcome")}</b> ${esc(chosenOutcome)}</div>` : ""}
    ${c.chain?.steps[c.chain.index].outcome ? `<div class="outcome"><b>${t("playbook.outcome")}</b> ${esc(c.chain.steps[c.chain.index].outcome)}</div>` : ""}</div>
    ${ex.speech ? speakButton(ex.speech.text, ex.speech.lang, "feedback-speak") : ""}</div>`;
}

/** Reads the solution once when it is revealed (re-renders do not repeat it). */
function autoSpeak(c) {
  if (c.stage !== "answered" || c.spoken || !c.exercise.speech || !store.library.settings.speech.autoPlay) return;
  c.spoken = true;
  speak(c.exercise.speech.text, c.exercise.speech.lang);
}

function speakCurrent(c) {
  const ex = c.exercise;
  if (c.stage === "answered" && ex.speech) return speak(ex.speech.text, ex.speech.lang);
  if (ex.prompt.kind === "term") speak(ex.prompt.text, ex.prompt.lang);
}

function physicalHint(lang) {
  return store.library.settings.keyboard.physicalMapping && usesNonLatinScript(lang)
    ? `<div class="type-hint">${icon("keyboard")}${esc(t("keyboard.physicalHint"))}</div>` : "";
}

function scaffoldHtml(sc) {
  if (!sc) return "";
  if (sc.kind === "hint") {
    return `<div class="scaffold-hint" aria-label="${t("study.hintPattern")}">${sc.pattern.map((ch) => `<span class="sh ${ch === "_" ? "blank" : ""}">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")}</div>`;
  }
  return `<div class="tiles-row" role="group" aria-label="${t("study.letterTiles")}">${sc.tiles.map((ch, i) => `<button type="button" class="letter-tile" data-tile="${i}">${esc(ch)}</button>`).join("")}</div>`;
}

function spellingHtml(sp) {
  const lang = languageLabel(sp.lang);
  const letters = [...sp.text.normalize("NFD").replace(/\p{M}/gu, "")].map((ch) => (ch === " " ? "&nbsp;" : "•")).join("");
  let head, body;
  if (sp.stage === "copy") {
    head = t("spelling.copyTitle", { language: lang });
    body = `<div class="spell-target" id="spellTarget" lang="${esc(sp.lang)}"></div>
      <input class="input answer-input" id="spellInput" autocomplete="off" spellcheck="false" aria-label="${t("spelling.aria")}" lang="${esc(sp.lang)}">
      <div class="spell-msg" id="spellMsg" aria-live="polite"></div>${physicalHint(sp.lang)}<div id="spellKeyboard"></div>`;
  } else if (sp.stage === "show") {
    head = t(sp.retry ? "spelling.retryTitle" : "spelling.showTitle", { language: lang });
    body = `<div class="spell-target shown" lang="${esc(sp.lang)}">${esc(sp.text)}</div>
      <div class="countdown"><span style="animation-duration:${store.library.settings.spelling.showSeconds}s"></span></div>
      <div class="spell-actions"><button class="btn primary" data-act="spell-write">${t("spelling.writeNow")} <span class="kbd">Enter</span></button></div>`;
  } else if (sp.stage === "write") {
    head = t("spelling.writeTitle", { language: lang });
    body = `<div class="spell-target covered" aria-hidden="true">${letters}</div>
      <input class="input answer-input" id="spellInput" autocomplete="off" spellcheck="false" aria-label="${t("spelling.aria")}" lang="${esc(sp.lang)}">
      ${physicalHint(sp.lang)}
      <div class="spell-actions"><button class="btn subtle" data-act="spell-peek">${icon("search")}${t("spelling.peek")}</button>
        <button class="btn primary" data-act="spell-check">${t("study.check")} <span class="kbd">Enter</span></button></div>
      <div id="spellKeyboard"></div>`;
  } else {
    head = t("spelling.doneTitle");
    body = `<div class="spell-target ok" lang="${esc(sp.lang)}">${esc(sp.text)}</div>`;
  }
  return `<div class="spell" id="spellBox" data-answer="${esc(sp.text)}">
    <div class="spell-label">${icon("keyboard")}${esc(head)}</div>${body}</div>`;
}

export function renderStudy(main) {
  clearTimer();
  const s = store.session;
  if (!s) return endStudy();
  const pct = s.total ? (s.done / s.total) * 100 : 0;
  main.innerHTML = `<div class="study">
    <div class="study-top">
      <button class="icon-btn" data-act="quit" aria-label="${t("study.quit")}" title="${t("study.quitTitle")}">${icon("close")}</button>
      <div class="study-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${s.total}" aria-valuenow="${s.done}"><span style="width:${pct}%"></span></div>
      <div class="study-count"><b>${Math.min(s.done + (s.finished ? 0 : 1), s.total)}</b> / ${s.total}
        · <span class="score-r">✓ ${s.right}</span> <span class="score-w">✗ ${s.wrong}</span></div>
    </div>
    <div class="study-body"><div class="card study-card" id="studyCard"></div></div></div>`;
  $("[data-act=quit]", main).onclick = endStudy;
  const box = $("#studyCard", main);
  if (s.finished) return renderSummary(box);

  const c = s.cur, ex = c.exercise, card = c.card;
  const deck = deckById(store.library, card.deckId);
  const meta = `<div class="q-meta"><span class="chip">${esc(deck.name)}</span>
    ${s.practice ? `<span class="chip">${t("study.practiceMode")}</span>` : phaseChip(card.progress.phase)}
    ${c.isRepeat ? `<span class="chip">${t("study.repeat")}</span>` : ""}</div>`;

  if (c.stage === "intro") {
    box.innerHTML = `${meta}<div class="intro-label">${t("study.introLabel")}</div>${conceptHtml(card.content, { lang: deckSpeechLang(deck) })}
      <div class="study-actions"><button class="btn primary lg" data-act="intro">${t("study.introContinue")} <span class="kbd">Enter</span></button></div>`;
    $("[data-act=intro]", box).onclick = () => { c.stage = "ask"; store.emit(); };
    return;
  }

  if (c.chain?.finished) return renderChainSummary(box, meta, c);
  const targetLang = deck.kind === "language" ? deckSpeechLang(deck) : null;
  let html = meta + (c.chain ? chainHeader(c.chain) : "") + promptHtml(ex.prompt, targetLang, deck) + `<div class="q-instruction">${esc(instruction(ex))}</div>`;
  if (ex.mode === "choice") {
    html += `<div class="options ${ex.multi ? "multi" : ""}">${ex.options.map((o, i) => {
      let cls = c.selected.has(i) ? "selected" : "";
      if (c.stage === "answered") cls = ex.correct.includes(i) ? "correct" : c.selected.has(i) ? "wrong" : "dim";
      return `<button class="option ${cls}" data-opt="${i}" ${c.stage === "answered" ? "disabled" : ""} aria-pressed="${c.selected.has(i)}">
        <span class="num">${i + 1}</span><span class="otext">${esc(o)}</span></button>`;
    }).join("")}</div>`;
  } else if (ex.mode === "order") {
    html += orderHtml(ex, c);
  } else if (FORMAT_MODES.has(ex.mode)) {
    html += formatHtml(ex, c.fmt, c.stage === "answered");
  } else if (ex.mode === "write") {
    const state = c.stage === "answered" ? (c.verdict ? "ok" : "bad") : "";
    html += `${c.stage === "ask" && ex.scaffold?.kind === "hint" ? scaffoldHtml(ex.scaffold) : ""}
      <div class="answer-wrap"><input class="input answer-input ${state}" id="answer" autocomplete="off" spellcheck="false"
      lang="${esc(ex.lang)}" value="${esc(c.given)}" ${c.stage === "answered" ? "readonly" : ""} aria-label="${t("study.answer")}"></div>
      ${c.stage === "ask" && ex.keyboard ? physicalHint(ex.lang) : ""}
      ${c.stage === "ask" && ex.scaffold?.kind === "letters" ? scaffoldHtml(ex.scaffold) : ""}
      <div id="answerKeyboard"></div>`;
  }
  if (c.stage === "answered") {
    html += feedbackHtml(c);
    if (ex.mode === "self") html += `<div class="self-answer">${esc(ex.answer)}${ex.speech ? speakButton(ex.speech.text, ex.speech.lang, "small") : ""}</div>`;
    const titleOf = (id) => store.library.cards.find((o) => o.deckId === deck.id && o.externalId === id)?.content.title ?? id;
    html += `<div class="detail-wrap">${c.chain ? decisionHtml(c.chain.steps[c.chain.index].node, deck, titleOf) : detailHtml(card, deckSpeechLang(deck), deck, titleOf)}</div>`;
    if (c.spelling) html += spellingHtml(c.spelling);
  }

  html += `<div class="study-actions">`;
  if (c.stage === "ask") {
    const check = `<button class="btn primary lg" data-act="check">${t("study.check")} <span class="kbd">Enter</span></button>`;
    if (ex.mode === "write") html += `<span class="grow"></span><button class="btn subtle" data-act="unknown">${t("study.dontKnow")}</button>${check}`;
    else if (FORMAT_MODES.has(ex.mode)) html += `<span class="grow"></span><button class="btn subtle" data-act="unknown">${t("study.dontKnow")}</button>${check}`;
    else if (ex.mode === "order") html += `<button class="btn subtle" data-act="order-reset" ${c.order.length ? "" : "disabled"}>${t("playbook.reset")}</button><span class="grow"></span><button class="btn subtle" data-act="unknown">${t("study.dontKnow")}</button>${check}`;
    else if (ex.mode === "self") html += `<button class="btn primary lg" data-act="reveal">${t("study.reveal")} <span class="kbd">Enter</span></button>`;
    else if (ex.multi) html += `<span class="grow"></span>${check}`;
    else html += `<span class="muted small">${t("study.numberKeys", { max: ex.options.length })}</span>`;
  } else if (ex.mode === "self") {
    html += `<span class="grow"></span><button class="btn lg" data-act="no">${t("study.didNotKnow")} <span class="kbd">2</span></button><button class="btn primary lg" data-act="yes">${t("study.knew")} <span class="kbd">1</span></button>`;
  } else {
    // Strict (playbook) answers are graded objectively only, so there is no "I was right" override.
    if (!c.verdict && !ex.strict && ex.mode === "write" && c.given.trim()) html += `<button class="btn subtle" data-act="override">${t("study.typoCorrect")}</button>`;
    html += `<span class="grow"></span><button class="btn primary lg" data-act="next" ${c.spellDone ? "" : "disabled"}>${t("study.next")} <span class="kbd">Enter</span></button>`;
  }
  html += `</div>`;
  box.innerHTML = html;
  bindCard(box, c, deck);
  autoSpeak(c);
}

function keyboardFor(lang, deck) {
  if (deck.kind !== "language" || !getLanguage(lang)) return null;
  return layoutFor(lang, store.library.settings);
}

function mountKeyboard(slot, input, lang, deck, { onScreen = true } = {}) {
  const layout = keyboardFor(lang, deck);
  if (!layout) return null;
  const s = store.session;
  const kb = onScreen && s.keyboardVisible ? createKeyboard(layout, () => input) : null;
  if (onScreen) {
    const toggle = document.createElement("div");
    toggle.className = "kb-toggle";
    toggle.innerHTML = `<button class="btn subtle" type="button">${icon("keyboard")}${t(s.keyboardVisible ? "keyboard.hide" : "keyboard.show")}</button>`;
    toggle.querySelector("button").onclick = () => {
      s.keyboardVisible = !s.keyboardVisible;
      const typed = input.value;
      if (input.id === "answer") s.cur.given = typed;
      if (input.id === "spellInput" && s.cur.spelling) s.cur.spelling.typed = typed;
      store.emit();
    };
    slot.append(toggle);
  }
  if (kb) slot.append(kb);
  attachPhysicalMapping(input, layout, lang, (code) => kb?.flash(code));
  return kb;
}

function bindCard(box, c, deck) {
  const ex = c.exercise;
  const act = (name, fn) => { const b = box.querySelector(`[data-act="${name}"]`); if (b) b.onclick = fn; };
  box.querySelectorAll("[data-opt]").forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.opt);
    if (!ex.multi) return answer([i]);
    c.selected.has(i) ? c.selected.delete(i) : c.selected.add(i);
    store.emit();
  }));
  act("check", () => {
    if (ex.mode === "write") return checkWritten();
    if (ex.mode === "order") return checkOrder();
    if (FORMAT_MODES.has(ex.mode)) return checkFormat();
    return c.selected.size ? answer([...c.selected]) : toast(t("study.selectAtLeastOne"));
  });
  act("unknown", () => { c.given = ""; answer(ex.mode === "order" || FORMAT_MODES.has(ex.mode) ? [] : ""); });
  if (FORMAT_MODES.has(ex.mode)) bindFormat(box, ex, c.fmt, () => store.emit());
  act("order-reset", () => { c.order = []; store.emit(); });
  box.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => pickOrder(Number(b.dataset.pick))));
  box.querySelectorAll("[data-unpick]").forEach((b) => (b.onclick = () => { c.order.splice(Number(b.dataset.unpick), 1); store.emit(); }));
  act("reveal", () => { c.stage = "answered"; store.emit(); });
  act("yes", () => commit(true));
  act("no", () => commit(false));
  act("next", () => commit(c.verdict));
  act("override", () => commit(true));

  const input = $("#answer", box);
  if (input) {
    input.oninput = () => { c.given = input.value; };
    const letters = c.stage === "ask" && ex.scaffold?.kind === "letters";
    if (ex.keyboard) mountKeyboard($("#answerKeyboard", box), input, ex.lang, deck, { onScreen: !letters });
    if (letters) bindTiles(box, input, ex);
    if (c.stage === "ask") { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }
  if (c.stage === "answered" && c.spelling) bindSpelling(box, c, deck);
  else if (c.stage === "answered") box.querySelector('[data-act="next"],[data-act="yes"]')?.focus({ preventScroll: true });
}

/** Letter tiles: clicking inserts the letter; tiles already present in the input are marked as used. */
function bindTiles(box, input, ex) {
  const tiles = [...box.querySelectorAll(".letter-tile")];
  const key = (ch) => normalize(ch, ex.lang, store.library.settings.matching);
  const sync = () => {
    const pool = [...input.value].map(key);
    for (const tile of tiles) {
      const i = pool.indexOf(key(tile.textContent));
      tile.classList.toggle("used", i !== -1);
      if (i !== -1) pool.splice(i, 1);
    }
  };
  tiles.forEach((tile) => {
    tile.addEventListener("mousedown", (e) => e.preventDefault());
    tile.onclick = () => { if (!tile.classList.contains("used")) { insertText(input, tile.textContent); input.focus(); } };
  });
  input.addEventListener("input", sync);
  sync();
}

/** Items not placed yet; number keys pick by position in this list. */
const remaining = (ex, c) => ex.items.map((_, i) => i).filter((i) => !c.order.includes(i));

function pickOrder(i) {
  const c = store.session.cur;
  if (c.stage !== "ask" || c.order.includes(i)) return;
  c.order.push(i);
  store.emit();
}

function checkFormat() {
  const c = store.session.cur;
  if (!complete(c.exercise, c.fmt)) return toast(t("formats.incomplete"));
  answer(responseOf(c.exercise, c.fmt));
}

function checkOrder() {
  const c = store.session.cur;
  if (c.exercise.free ? !c.order.length : c.order.length < c.exercise.items.length) return toast(t("playbook.orderAll"));
  answer([...c.order]);
}

function orderHtml(ex, c) {
  const answered = c.stage === "answered";
  const picked = c.order.map((i, k) => {
    const cls = answered ? (normalize(ex.items[i]) === normalize(ex.answer[k]) ? "correct" : "wrong") : "";
    return `<li><button class="option ${cls}" data-unpick="${k}" ${answered ? "disabled" : ""} title="${esc(t("playbook.unpick"))}">
      <span class="num">${k + 1}</span><span class="otext">${esc(ex.items[i])}</span></button></li>`;
  }).join("");
  const pool = answered ? "" : remaining(ex, c).map((i, j) => `<button class="option" data-pick="${i}">
      <span class="num">${j + 1}</span><span class="otext">${esc(ex.items[i])}</span></button>`).join("");
  return `<div class="order-label">${t("playbook.yourOrder")}</div>
    <ol class="order-picked">${picked || `<li class="order-empty muted small">${t("playbook.orderEmpty")}</li>`}</ol>
    ${pool ? `<div class="order-label">${t("playbook.toPlace")}</div><div class="options order-pool">${pool}</div>` : ""}`;
}

/** Scenario title and the steps done so far (with their revealed outcomes). */
function chainHeader(ch) {
  const done = ch.steps.slice(0, ch.index).map((st, i) => `<li class="${ch.results[i] ? "ok" : "bad"}">${icon(ch.results[i] ? "check" : "close")}
    <div><div>${esc(st.node.decision)}</div>${st.outcome ? `<div class="muted small">→ ${esc(st.outcome)}</div>` : ""}</div></li>`).join("");
  return `<div class="chain-head"><div class="chain-title">${icon("scenario")}${esc(ch.title)}${ch.target ? ` <span class="muted">· ${esc(ch.target)}</span>` : ""}</div>
    <div class="chain-step muted small">${t("playbook.step", { n: ch.index + 1, total: ch.steps.length })}</div>
    ${done ? `<ol class="chain-log">${done}</ol>` : ""}</div>`;
}

function renderChainSummary(box, meta, c) {
  const ch = c.chain;
  const right = ch.results.filter(Boolean).length;
  box.innerHTML = `${meta}<div class="chain-head"><div class="chain-title">${icon("scenario")}${esc(ch.title)}</div></div>
    <div class="feedback ${c.verdict ? "ok" : "bad"}"><div class="fi">${icon(c.verdict ? "check" : "close")}</div><div>
      <div class="ft">${t(c.verdict ? "playbook.chainPassed" : "playbook.chainFailed")}</div>
      <div class="fp">${t("playbook.chainScore", { right, total: ch.steps.length })}</div></div></div>
    <ol class="chain-log summary">${ch.steps.map((st, i) => `<li class="${ch.results[i] ? "ok" : "bad"}">${icon(ch.results[i] ? "check" : "close")}
      <div><div>${st.node.title ? `<b>${esc(st.node.title)}</b>: ` : ""}${esc(st.node.decision)}</div>${st.outcome ? `<div class="muted small">→ ${esc(st.outcome)}</div>` : ""}</div></li>`).join("")}</ol>
    <div class="study-actions"><span class="grow"></span><button class="btn primary lg" data-act="next">${t("study.next")} <span class="kbd">Enter</span></button></div>`;
  const btn = $("[data-act=next]", box);
  btn.onclick = () => commit(c.verdict);
  btn.focus({ preventScroll: true });
}

function checkWritten() {
  const c = store.session.cur;
  const input = $("#answer");
  c.given = input ? input.value : c.given;
  if (!c.given.trim()) return toast(t("study.enterAnswer"));
  answer(c.given);
}

// ---------------------------------------------------------------- spelling practice

function showAgain(retry) {
  const sp = store.session.cur.spelling;
  sp.stage = "show";
  sp.retry = retry;
  sp.typed = "";
  store.emit();
}

function startWriting() {
  const sp = store.session.cur.spelling;
  if (sp.stage !== "show") return;
  sp.stage = "write";
  store.emit();
}

function checkRecall() {
  const c = store.session.cur, sp = c.spelling;
  const typed = $("#spellInput")?.value ?? "";
  if (!typed.trim()) return toast(t("study.enterAnswer"));
  const r = compareCopy(typed, sp.text, sp.lang, store.library.settings.matching);
  if (r.complete) return finishSpelling();
  store.session.spellingMistakes++;
  toast(t("spelling.notYet", { typed }), 2500);
  showAgain(true);
}

function bindSpelling(box, c, deck) {
  const sp = c.spelling;
  const settings = store.library.settings;
  if (sp.stage === "show") {
    $("[data-act=spell-write]", box).onclick = startWriting;
    $("[data-act=spell-write]", box).focus({ preventScroll: true });
    timer = setTimeout(() => { if (store.session?.cur === c && sp.stage === "show") startWriting(); }, settings.spelling.showSeconds * 1000);
    return;
  }
  if (sp.stage === "done") return;
  const input = $("#spellInput", box);
  input.value = sp.typed;
  input.addEventListener("input", () => { sp.typed = input.value; });
  const kb = mountKeyboard($("#spellKeyboard", box), input, sp.lang, deck);
  if (sp.stage === "write") {
    $("[data-act=spell-check]", box).onclick = checkRecall;
    $("[data-act=spell-peek]", box).onclick = () => showAgain(false);
    input.focus();
    return;
  }
  bindCopy(box, c, input, kb);
}

/** Copy mode: live per-character feedback, wrong characters are pointed out immediately. */
function bindCopy(box, c, input, kb) {
  const { text, lang } = c.spelling;
  const target = $("#spellTarget", box), msg = $("#spellMsg", box);
  let lastError = -1;
  const update = () => {
    const r = compareCopy(input.value, text, lang, store.library.settings.matching);
    target.innerHTML = r.target.map((g, i) => {
      const cls = i < r.status.length ? r.status[i] : i === r.typed.length ? "next" : "";
      return `<span class="cg ${cls}">${g === " " ? "&nbsp;" : esc(g)}</span>`;
    }).join("");
    input.classList.toggle("bad", r.firstError >= 0);
    input.classList.toggle("ok", r.complete);
    if (r.firstError >= 0) {
      if (r.firstError !== lastError) store.session.spellingMistakes++;
      lastError = r.firstError;
      const typed = r.typed[r.firstError], expected = r.target[r.firstError];
      const show = (ch) => (ch === " " ? t("keyboard.space") : ch);
      msg.className = "spell-msg bad";
      msg.textContent = expected === undefined
        ? t("spelling.tooMuch", { typed: show(typed) })
        : t("spelling.wrongChar", { typed: show(typed), expected: show(expected), n: r.firstError + 1 });
      kb?.highlight("Backspace");
    } else {
      lastError = -1;
      msg.className = "spell-msg";
      msg.textContent = t("spelling.remaining", { count: r.target.length - r.typed.length });
      kb?.highlight(r.nextChar);
      if (r.complete) return finishSpelling();
    }
  };
  input.addEventListener("input", update);
  update();
  input.focus();
}

function renderSummary(box) {
  const s = store.session;
  const pct = s.total ? Math.round((s.right / s.total) * 100) : 0;
  const circumference = 2 * Math.PI * 70;
  box.innerHTML = `<div class="summary">
    <h1>${t(pct >= 90 ? "summary.excellent" : pct >= 70 ? "summary.good" : pct >= 40 ? "summary.keepGoing" : "summary.practice")}</h1>
    <p class="muted">${t(s.practice ? "summary.practiceDone" : "summary.roundDone")}</p>
    <div class="ring"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="70" fill="none" stroke="var(--border)" stroke-width="12"/>
      <circle cx="80" cy="80" r="70" fill="none" stroke="var(--success)" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - pct / 100)}"/></svg><div class="pct">${pct}&thinsp;%</div></div>
    <div class="sum-stats">
      <div><div class="n score-r">${s.right}</div><div class="l">${t("summary.right")}</div></div>
      <div><div class="n score-w">${s.wrong}</div><div class="l">${t("summary.wrong")}</div></div>
      <div><div class="n">${s.spellingMistakes}</div><div class="l">${t("summary.spellingMistakes")}</div></div>
    </div>
    <div class="actions center">
      ${s.wrongCards.length ? `<button class="btn" data-act="again">${icon("shuffle")}${t("summary.practiceWrong")}</button>` : ""}
      <button class="btn primary lg" data-act="done">${t("common.done")} <span class="kbd">Enter</span></button></div></div>`;
  $("[data-act=done]", box).onclick = endStudy;
  const again = $("[data-act=again]", box);
  if (again) again.onclick = () => {
    const returnTo = s.returnTo;
    startStudy({ scope: null, practice: true, cards: shuffle(s.wrongCards) });
    store.session.returnTo = returnTo;
  };
  $("[data-act=done]", box).focus();
}

export function studyKeydown(e) {
  const s = store.session;
  if (!s || document.querySelector(".modal-backdrop")) return;
  if (e.key === "Escape") { e.preventDefault(); return endStudy(); }
  if (s.finished) { if (e.key === "Enter") { e.preventDefault(); endStudy(); } return; }
  const c = s.cur;
  if (!c) return;
  const ex = c.exercise;
  if (e.ctrlKey && e.code === "Space") { e.preventDefault(); speakCurrent(c); return; }
  if (e.key === "Enter") {
    if (e.target.tagName === "BUTTON" && !["next", "spell-write", "spell-check", undefined].includes(e.target.dataset.act)) return;
    e.preventDefault();
    if (c.stage === "intro") { c.stage = "ask"; store.emit(); }
    else if (c.stage === "ask") {
      if (ex.mode === "write") checkWritten();
      else if (ex.mode === "order") checkOrder();
      else if (FORMAT_MODES.has(ex.mode)) checkFormat();
      else if (ex.mode === "self") { c.stage = "answered"; store.emit(); }
      else if (ex.multi && c.selected.size) answer([...c.selected]);
    } else if (c.stage === "answered" && ex.mode !== "self") {
      if (c.spelling && !c.spellDone) {
        if (c.spelling.stage === "show") startWriting();
        else if (c.spelling.stage === "write") checkRecall();
        else $("#spellInput")?.focus();
      } else commit(c.verdict);
    }
    return;
  }
  const inInput = e.target.tagName === "INPUT";
  if (e.key === "Backspace" && !inInput && c.stage === "ask" && ex.mode === "order" && c.order.length) {
    e.preventDefault();
    c.order.pop();
    store.emit();
    return;
  }
  if (/^[1-9]$/.test(e.key) && !inInput) {
    const n = Number(e.key);
    if (c.stage === "ask" && ex.mode === "order" && n <= remaining(ex, c).length) {
      e.preventDefault();
      pickOrder(remaining(ex, c)[n - 1]);
    } else if (c.stage === "ask" && ex.mode === "choice" && n <= ex.options.length) {
      e.preventDefault();
      if (ex.multi) { c.selected.has(n - 1) ? c.selected.delete(n - 1) : c.selected.add(n - 1); store.emit(); }
      else answer([n - 1]);
    } else if (c.stage === "answered" && ex.mode === "self" && n <= 2) { e.preventDefault(); commit(n === 1); }
  }
}
