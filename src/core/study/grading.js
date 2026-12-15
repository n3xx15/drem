// Grading is a small interface so that the rule "objective, offline, no self-assessment" stays in one place.
// The deterministic grader is the only implementation. External graders (e.g. a language model via
// the Claude connector) are deliberately out of scope: they would need the network, and DREM stays offline.
import { matchesAnswer, normalize } from "../text.js";

/** @typedef {{ id: string, grade(exercise: object, response: unknown, settings: object): boolean }} Grader */

/** @type {Grader} */
export const deterministicGrader = {
  id: "deterministic",
  grade(exercise, response, settings) {
    switch (exercise.mode) {
      case "choice": {
        const chosen = [...new Set(response)].sort();
        const correct = [...exercise.correct].sort();
        return chosen.length === correct.length && chosen.every((v, i) => v === correct[i]);
      }
      case "write":
        return matchesAnswer(response, exercise.answer, exercise.lang, settings.matching, exercise.accepted);
      case "order":
        return Array.isArray(response) && response.length === exercise.answer.length
          && response.every((i, k) => normalize(exercise.items[i]) === normalize(exercise.answer[k]));
      case "match": case "bucket":
        return sameList(response, exercise.answer);
      case "slots":
        return Array.isArray(response) && response.length === exercise.accepted.length
          && response.every((i, k) => i != null && exercise.accepted[k].some((a) => normalize(a) === normalize(exercise.bank[i])));
      case "lines":
        return sameList([...new Set(response ?? [])].sort((a, b) => a - b), exercise.answer);
      case "self":
        return response === true; // only for non-strict cards; playbook cards never use it
      default:
        return false;
    }
  },
};

const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);

const GRADERS = new Map([[deterministicGrader.id, deterministicGrader]]);

export const getGrader = (id = "deterministic") => GRADERS.get(id) ?? deterministicGrader;
