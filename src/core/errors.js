/**
 * Errors carry a stable code and parameters so the UI can translate them.
 * The English message is only a fallback for logs and tests.
 */
export class AppError extends Error {
  constructor(code, params = {}, message = code) {
    super(message);
    this.code = code;
    this.params = params;
  }
}

export class CardError extends AppError {}

const MESSAGES = {
  required: (p) => `type "${p.type}" requires "${p.field}"`,
  minOptions: (p) => `type "${p.type}" needs at least 2 "options"`,
  answerNotOption: (p) => `answer "${p.answer}" is not one of the options`,
  clozeGap: (p) => `type "${p.type}" needs exactly one {{gap}} in "text"`,
  decisionStage: (p) => `"stage" must be a short id (letters, digits, - _ .), got "${p.stage}"`,
  unknownStage: (p) => `stage "${p.stage}" is not defined in the deck (${p.stages})`,
  decisionAnswer: (p) => `"answer" must be an object with "type" ${p.types}`,
  formatField: (p) => `"${p.field}" needs at least ${p.min} entries`,
  formatOne: (p) => `"${p.field}" must have exactly one right entry`,
  formatRef: (p) => `"${p.field}" refers to "${p.value}", which is not in the list`,
  formatMissing: (p) => `"${p.field}" has nothing for "${p.value}"`,
  formatLines: (p) => `"correct_lines" must be line numbers from 1 to ${p.count}`,
  scenarioLoop: (p) => `the right path visits node "${p.node}" twice`,
  scenarioNode: (p) => `scenario step refers to the unknown node "${p.node}"`,
  orderingCorrect: () => `"correct" must list every item index exactly once`,
  conceptTitle: () => `type "concept" requires "title" or "statement"`,
  unknownExerciseType: (p) => `unknown exercise type "${p.type}"`,
  unknownType: (p) => `unknown type "${p.type}"`,
  missingType: () => `missing "type"`,
  notObject: () => "card must be an object",
};

export function cardError(code, params = {}) {
  return new CardError(code, params, MESSAGES[code]?.(params) ?? code);
}

/** Plain-data form of an error for reports (import results). */
export const describeError = (e) => (e instanceof AppError
  ? { code: e.code, params: e.params, message: e.message }
  : { code: "unexpected", params: {}, message: String(e?.message ?? e) });
