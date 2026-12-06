import vocab from "./vocab.js";
import choice from "./choice.js";
import text from "./text.js";
import cloze from "./cloze.js";
import concept from "./concept.js";

const REGISTRY = new Map([vocab, choice, text, cloze, concept].map((t) => [t.type, t]));

export const cardTypes = () => [...REGISTRY.values()];
export const getCardType = (type) => REGISTRY.get(type) ?? null;
export { CardError } from "../errors.js";
