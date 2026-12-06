import { getLanguage, layoutFor } from "../../core/languages/index.js";
import { deckById } from "../../core/library.js";
import { shuffle } from "../../core/random.js";
import { buildExercise, checkResponse, dueCards, recordResult } from "../../core/study/session.js";
import { compareCopy } from "../../core/text.js";
import { conceptHtml, detailHtml } from "../cardViews.js";
import { attachPhysicalMapping, createKeyboard } from "../components/keyboard.js";
import { toast } from "../components/overlay.js";
import { $, esc, icon, phaseChip } from "../dom.js";
import { store } from "../store.js";
import { languageLabel, t } from "../i18n.js";

export function startStudy({ scope, practice = false, cards = null }) {
  const list = cards ?? dueCards(store.library, scope, { practice });
  if (!list.length) return toast(t(practice ? "study.nothingToPractice" : "study.nothingDueToday"));
  store.session = {
    practice,
    returnTo: { ...store.view },
    queue: list.map((card) => ({ card, isRepeat: false })),
    total: list.length, done: 0, right: 0, wrong: 0, copyMistakes: 0, wrongCards: [],
    keyboardVisible: true,
    cur: null,
  };
  store.view.name = "study";
  next();
}

function next() {
  const s = store.session;
  const item = s.queue.shift();
  if (!item) { s.cur = null; s.finished = true; return store.emit(); }
  const exercise = buildExercise(store.library, item.card, { isRepeat: item.isRepeat });
  s.cur = {
    ...item, exercise,
    stage: exercise.intro ? "intro" : "ask",
    selected: new Set(), given: "", verdict: null, copyDone: !exercise.copy,
  };
  store.emit();
}

export function endStudy() {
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
  c.verdict = checkResponse(c.exercise, response, store.library.settings);
  if (c.exercise.mode === "choice") c.selected = new Set(response);
  c.stage = "answered";
  store.emit();
}

function commit(correct) {
  const s = store.session, c = s.cur;
  if (!c || c.stage !== "answered" || !c.copyDone) return;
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

// ---------------------------------------------------------------- rendering

function promptHtml(p) {
  if (p.kind === "term") {
    return `<div class="q-lang">${esc(languageLabel(p.lang))}</div><div class="q-term" lang="${esc(p.lang)}">${esc(p.text)}</div>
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
  if (ex.mode === "choice") {
    if (ex.multi) return t("study.chooseAll");
    return ex.answerLang ? t("study.chooseIn", { language: languageLabel(ex.answerLang) }) : t("study.choose");
  }
  if (ex.mode === "write") return t("study.writeIn", { language: languageLabel(ex.lang) });
  return t("study.selfInstruction");
}

function feedbackHtml(c) {
  const ex = c.exercise;
  if (ex.mode === "self") return "";
  const correctText = ex.mode === "choice" ? ex.correct.map((i) => ex.options[i]).join(" · ") : ex.answer;
  return `<div class="feedback ${c.verdict ? "ok" : "bad"}"><div class="fi">${icon(c.verdict ? "check" : "close")}</div><div>
    <div class="ft">${t(c.verdict ? "study.correct" : "study.wrong")}</div>
    ${!c.verdict || ex.mode === "write" ? `<div class="fs">${esc(correctText)}</div>` : ""}</div></div>`;
}

function copyHtml(copy) {
  return `<div class="copy" id="copyBox">
    <div class="copy-label">${icon("keyboard")}${esc(t("copy.title", { language: languageLabel(copy.lang) }))}</div>
    <div class="copy-target" id="copyTarget" lang="${esc(copy.lang)}"></div>
    <input class="input answer-input" id="copyInput" autocomplete="off" spellcheck="false" aria-label="${t("copy.aria")}" lang="${esc(copy.lang)}">
    <div class="copy-msg" id="copyMsg" aria-live="polite"></div>
    <div id="copyKeyboard"></div></div>`;
}

export function renderStudy(main) {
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
    box.innerHTML = `${meta}<div class="intro-label">${t("study.introLabel")}</div>${conceptHtml(card.content)}
      <div class="study-actions"><button class="btn primary lg" data-act="intro">${t("study.introContinue")} <span class="kbd">Enter</span></button></div>`;
    $("[data-act=intro]", box).onclick = () => { c.stage = "ask"; store.emit(); };
    return;
  }

  let html = meta + promptHtml(ex.prompt) + `<div class="q-instruction">${esc(instruction(ex))}</div>`;
  if (ex.mode === "choice") {
    html += `<div class="options ${ex.multi ? "multi" : ""}">${ex.options.map((o, i) => {
      let cls = c.selected.has(i) ? "selected" : "";
      if (c.stage === "answered") cls = ex.correct.includes(i) ? "correct" : c.selected.has(i) ? "wrong" : "dim";
      return `<button class="option ${cls}" data-opt="${i}" ${c.stage === "answered" ? "disabled" : ""} aria-pressed="${c.selected.has(i)}">
        <span class="num">${i + 1}</span><span class="otext">${esc(o)}</span></button>`;
    }).join("")}</div>`;
  } else if (ex.mode === "write") {
    const state = c.stage === "answered" ? (c.verdict ? "ok" : "bad") : "";
    html += `<div class="answer-wrap"><input class="input answer-input ${state}" id="answer" autocomplete="off" spellcheck="false"
      lang="${esc(ex.lang)}" value="${esc(c.given)}" ${c.stage === "answered" ? "readonly" : ""} aria-label="${t("study.answer")}"></div><div id="answerKeyboard"></div>`;
  }
  if (c.stage === "answered") {
    html += feedbackHtml(c);
    if (ex.mode === "self") html += `<div class="self-answer">${esc(ex.answer)}</div>`;
    html += `<div class="detail-wrap">${detailHtml(card)}</div>`;
    if (ex.copy) html += copyHtml(ex.copy);
  }

  html += `<div class="study-actions">`;
  if (c.stage === "ask") {
    const check = `<button class="btn primary lg" data-act="check">${t("study.check")} <span class="kbd">Enter</span></button>`;
    if (ex.mode === "write") html += `<span class="grow"></span><button class="btn subtle" data-act="unknown">${t("study.dontKnow")}</button>${check}`;
    else if (ex.mode === "self") html += `<button class="btn primary lg" data-act="reveal">${t("study.reveal")} <span class="kbd">Enter</span></button>`;
    else if (ex.multi) html += `<span class="grow"></span>${check}`;
    else html += `<span class="muted small">${t("study.numberKeys", { max: ex.options.length })}</span>`;
  } else if (ex.mode === "self") {
    html += `<span class="grow"></span><button class="btn lg" data-act="no">${t("study.didNotKnow")} <span class="kbd">2</span></button><button class="btn primary lg" data-act="yes">${t("study.knew")} <span class="kbd">1</span></button>`;
  } else {
    if (!c.verdict && ex.mode === "write" && c.given.trim()) html += `<button class="btn subtle" data-act="override">${t("study.typoCorrect")}</button>`;
    html += `<span class="grow"></span><button class="btn primary lg" data-act="next" ${c.copyDone ? "" : "disabled"}>${t("study.next")} <span class="kbd">Enter</span></button>`;
  }
  html += `</div>`;
  box.innerHTML = html;
  bindCard(box, c, deck);
}

function keyboardFor(lang, deck) {
  if (deck.kind !== "language" || !getLanguage(lang)) return null;
  return layoutFor(lang, store.library.settings);
}

function mountKeyboard(slot, input, lang, deck) {
  const layout = keyboardFor(lang, deck);
  if (!layout) return null;
  const s = store.session;
  const kb = s.keyboardVisible ? createKeyboard(layout, () => input) : null;
  const toggle = document.createElement("div");
  toggle.className = "kb-toggle";
  toggle.innerHTML = `<button class="btn subtle" type="button">${icon("keyboard")}${t(s.keyboardVisible ? "keyboard.hide" : "keyboard.show")}</button>`;
  toggle.querySelector("button").onclick = () => {
    s.keyboardVisible = !s.keyboardVisible;
    const typed = input.value;
    if (input.id === "answer") s.cur.given = typed;
    store.emit();
    if (input.id === "copyInput") { const ci = $("#copyInput"); ci.value = typed; ci.dispatchEvent(new Event("input")); }
  };
  slot.append(toggle);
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
  act("check", () => (ex.mode === "write" ? checkWritten() : c.selected.size ? answer([...c.selected]) : toast(t("study.selectAtLeastOne"))));
  act("unknown", () => { c.given = ""; answer(""); });
  act("reveal", () => { c.stage = "answered"; store.emit(); });
  act("yes", () => commit(true));
  act("no", () => commit(false));
  act("next", () => commit(c.verdict));
  act("override", () => commit(true));

  const input = $("#answer", box);
  if (input) {
    input.oninput = () => { c.given = input.value; };
    if (ex.keyboard) mountKeyboard($("#answerKeyboard", box), input, ex.lang, deck);
    if (c.stage === "ask") { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }
  if (c.stage === "answered" && ex.copy) bindCopy(box, c, deck);
  else if (c.stage === "answered") box.querySelector('[data-act="next"],[data-act="yes"]')?.focus({ preventScroll: true });
}

function checkWritten() {
  const c = store.session.cur;
  const input = $("#answer");
  c.given = input ? input.value : c.given;
  if (!c.given.trim()) return toast(t("study.enterAnswer"));
  answer(c.given);
}

/** Copy exercise: live per-character feedback, wrong characters are pointed out immediately. */
function bindCopy(box, c, deck) {
  const { text, lang } = c.exercise.copy;
  const input = $("#copyInput", box), target = $("#copyTarget", box), msg = $("#copyMsg", box), nextBtn = box.querySelector('[data-act="next"]');
  const kb = mountKeyboard($("#copyKeyboard", box), input, lang, deck);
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
      if (r.firstError !== lastError) store.session.copyMistakes++;
      lastError = r.firstError;
      const typed = r.typed[r.firstError], expected = r.target[r.firstError];
      msg.className = "copy-msg bad";
      const show = (ch) => (ch === " " ? t("keyboard.space") : ch);
      msg.textContent = expected === undefined
        ? t("copy.tooMuch", { typed: show(typed) })
        : t("copy.wrongChar", { typed: show(typed), expected: show(expected), n: r.firstError + 1 });
      kb?.highlight("Backspace");
    } else {
      lastError = -1;
      if (r.complete) {
        msg.className = "copy-msg ok";
        msg.textContent = t("copy.done");
      } else {
        msg.className = "copy-msg";
        msg.textContent = t("copy.remaining", { count: r.target.length - r.typed.length });
      }
      kb?.highlight(r.nextChar);
    }
    c.copyDone = r.complete;
    nextBtn.disabled = !r.complete;
  };
  input.addEventListener("input", update);
  update();
  input.focus({ preventScroll: false });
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
      <div><div class="n">${s.copyMistakes}</div><div class="l">${t("summary.copyMistakes")}</div></div>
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
  if (e.key === "Enter") {
    if (e.target.tagName === "BUTTON" && !["next", undefined].includes(e.target.dataset.act)) return;
    e.preventDefault();
    if (c.stage === "intro") { c.stage = "ask"; store.emit(); }
    else if (c.stage === "ask") {
      if (ex.mode === "write") checkWritten();
      else if (ex.mode === "self") { c.stage = "answered"; store.emit(); }
      else if (ex.multi && c.selected.size) answer([...c.selected]);
    } else if (c.stage === "answered" && ex.mode !== "self") {
      if (!c.copyDone) $("#copyInput")?.focus();
      else commit(c.verdict);
    }
    return;
  }
  const inInput = e.target.tagName === "INPUT";
  if (/^[1-9]$/.test(e.key) && !inInput) {
    const n = Number(e.key);
    if (c.stage === "ask" && ex.mode === "choice" && n <= ex.options.length) {
      e.preventDefault();
      if (ex.multi) { c.selected.has(n - 1) ? c.selected.delete(n - 1) : c.selected.add(n - 1); store.emit(); }
      else answer([n - 1]);
    } else if (c.stage === "answered" && ex.mode === "self" && n <= 2) { e.preventDefault(); commit(n === 1); }
  }
}
