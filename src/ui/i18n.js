import { LAYOUTS } from "../core/languages/keyboards.js";
import de from "./locales/de.js";
import en from "./locales/en.js";

/** UI catalogs. Adding a language = adding one file in ./locales and registering it here. */
export const CATALOGS = { de, en };
const FALLBACK = "en";

let current = FALLBACK;
let systemLanguages = [];

const lookup = (catalog, key) => key.split(".").reduce((node, part) => node?.[part], catalog);

/** First supported language from the OS preferences, else the fallback. */
export function systemLocale() {
  const preferred = [...systemLanguages, ...(navigator.languages ?? []), navigator.language];
  for (const tag of preferred.filter(Boolean)) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (CATALOGS[base]) return base;
  }
  return FALLBACK;
}

export function initLocale(preferredSystemLanguages = []) {
  systemLanguages = preferredSystemLanguages;
}

/** setting: "auto" or a catalog code. */
export function applyLocale(setting) {
  current = setting !== "auto" && CATALOGS[setting] ? setting : systemLocale();
  document.documentElement.lang = current;
  return current;
}

export const locale = () => current;

/**
 * Translates a key. Placeholders use {name}. Values may be plural objects
 * ({ one, other, … }) selected by params.count via Intl.PluralRules.
 */
export function t(key, params = {}) {
  let message = lookup(CATALOGS[current], key) ?? lookup(CATALOGS[FALLBACK], key) ?? key;
  if (message && typeof message === "object") {
    const category = new Intl.PluralRules(current).select(Number(params.count ?? 0));
    message = message[category] ?? message.other;
  }
  return String(message).replace(/\{(\w+)\}/g, (match, name) => (params[name] ?? match));
}

const displayNames = new Map();
function displayName(type, code) {
  const id = `${current}:${type}`;
  if (!displayNames.has(id)) displayNames.set(id, new Intl.DisplayNames([current], { type }));
  try {
    return displayNames.get(id).of(code) ?? code;
  } catch {
    return code;
  }
}

const capitalize = (s) => s.charAt(0).toLocaleUpperCase(current) + s.slice(1);
export const languageLabel = (code) => capitalize(displayName("language", code));
export const regionLabel = (code) => displayName("region", code);

export function layoutLabel(id) {
  const layout = LAYOUTS[id];
  if (!layout) return id;
  const variant = layout.variant.startsWith("@") ? t(`keyboard.variant.${layout.variant.slice(1)}`) : layout.variant;
  const lang = languageLabel(layout.lang) + (layout.region ? ` (${regionLabel(layout.region)})` : "");
  return `${lang} – ${variant}`;
}

export function formatDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(current, { dateStyle: "medium" }).format(new Date(y, m - 1, d));
}

export const cardTypeLabel = (type) => t(`cardType.${type}`);

/** Readable text for an error object { code, params, message } from the core. */
export function errorText(err) {
  if (err instanceof SyntaxError) return t("error.invalidJson");
  const params = { ...(err?.params ?? {}) };
  if (params.field) params.field = t(`field.${params.field}`) === `field.${params.field}` ? params.field : t(`field.${params.field}`);
  if (params.type && CATALOGS[current].cardType?.[params.type]) params.typeLabel = cardTypeLabel(params.type);
  const key = `error.${err?.code}`;
  let text = lookup(CATALOGS[current], key) || lookup(CATALOGS[FALLBACK], key) ? t(key, params) : err?.message ?? String(err);
  if (params.exercise != null) text = `${t("error.exercisePrefix", { n: params.exercise + 1 })} ${text}`;
  if (params.operation != null) text = `${t("error.operationPrefix", { n: params.operation + 1 })} ${text}`;
  return text;
}
