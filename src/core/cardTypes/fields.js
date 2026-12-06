/** Small helpers shared by card type validators. Each validator receives raw import objects. */
import { cardError } from "../errors.js";

export { CardError } from "../errors.js";

export const str = (v) => (v == null ? "" : String(v).trim());

export function required(raw, key, type) {
  const v = str(raw[key]);
  if (!v) throw cardError("required", { type, field: key });
  return v;
}

export function strList(v) {
  if (v == null || v === "") return [];
  return (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
}

export function examples(v) {
  return (Array.isArray(v) ? v : [])
    .map((e) => (typeof e === "string" ? { text: e } : {
      text: str(e?.text),
      reading: str(e?.reading) || undefined,
      translation: str(e?.translation) || undefined,
    }))
    .filter((e) => e.text);
}

/** Drops empty optional fields so stored and exported objects stay compact. */
export function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) =>
    v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));
}
