import { addDays, today as todayIso } from "./dates.js";
import { DEFAULT_SETTINGS } from "./settings.js";

export const MAX_PHASE = 6;

export function newProgress(today = todayIso()) {
  return { phase: 1, due: today, correct: 0, wrong: 0, lastReviewed: null };
}

export function intervalDays(settings, phase) {
  if (phase <= 1) return 0;
  const v = Number.parseInt(settings.intervals?.[phase], 10);
  return Number.isFinite(v) && v >= 0 ? v : DEFAULT_SETTINGS.intervals[phase];
}

/** Due date for a card entering `phase` today; null means "learned, never ask again". */
export function dueDate(settings, phase, today = todayIso()) {
  const days = intervalDays(settings, phase);
  if (phase === MAX_PHASE && days === 0) return null;
  return addDays(today, days);
}

export const isDue = (progress, today = todayIso()) => progress.due != null && progress.due <= today;

export function applyResult(progress, correct, settings, today = todayIso()) {
  const phase = correct
    ? Math.min(progress.phase + 1, MAX_PHASE)
    : settings.wrongAnswer === "stepBack" ? Math.max(1, progress.phase - 1) : 1;
  return {
    ...progress,
    phase,
    due: dueDate(settings, phase, today),
    correct: progress.correct + (correct ? 1 : 0),
    wrong: progress.wrong + (correct ? 0 : 1),
    lastReviewed: today,
  };
}

export function setPhase(progress, phase, settings, today = todayIso()) {
  const due = phase === MAX_PHASE && intervalDays(settings, MAX_PHASE) === 0 ? null : today;
  return { ...progress, phase, due };
}
