// Physical key positions (KeyboardEvent.code), independent of the OS layout.
export const KEY_ROWS = [
  ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote"],
  ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period"],
];

// Each row string is aligned with KEY_ROWS; "_" marks a key that carries no letter.
// `extra` holds characters reachable only via AltGr/dead keys, shown as an additional row.
export const LAYOUTS = {
  "ru-gost": { name: "Russisch – ЙЦУКЕН (GOST 6431)", rows: ["ё", "йцукенгшщзхъ", "фывапролджэ", "ячсмитьбю"] },
  "uk-dstu": { name: "Ukrainisch – ЙЦУКЕН (DSTU 4336)", rows: ["'", "йцукенгшщзхї", "фівапролджє", "ячсмитьбю"], extra: "ґ" },
  "bg-phonetic": { name: "Bulgarisch – phonetisch (traditionell)", rows: ["ч", "явертъуиопшщю", "асдфгхйкл", "зьцжбнм"] },
  "sr-cyrl": { name: "Serbisch – kyrillisch", rows: ["", "љњертзуиопшђж", "асдфгхјклчћ", "ѕџцвбнм"] },
  "el-std": { name: "Griechisch – Standard", rows: ["", "_ςερτυθιοπ", "ασδφγηξκλ", "ζχψωβνμ"], extra: "άέήίόύώϊϋΐΰ" },
  "de-qwertz": { name: "Deutsch – QWERTZ (DIN 2137)", rows: ["___________ß", "qwertzuiopü", "asdfghjklöä", "yxcvbnm"] },
  "ch-qwertz": { name: "Schweiz – QWERTZ", rows: ["", "qwertzuiopü", "asdfghjklöä", "yxcvbnm"], extra: "éèà" },
  "en-us": { name: "Englisch – QWERTY (US)", rows: ["", "qwertyuiop", "asdfghjkl", "zxcvbnm"] },
  "en-gb": { name: "Englisch – QWERTY (UK)", rows: ["", "qwertyuiop", "asdfghjkl", "zxcvbnm"] },
  "fr-azerty": { name: "Französisch – AZERTY", rows: ["", "azertyuiop", "qsdfghjklm", "wxcvbn"], extra: "éèàùçâêîôûëïüœ" },
  "es-qwerty": { name: "Spanisch – QWERTY", rows: ["", "qwertyuiop", "asdfghjklñ", "zxcvbnm"], extra: "áéíóúü¿¡" },
  "it-qwerty": { name: "Italienisch – QWERTY", rows: ["", "qwertyuiopè", "asdfghjklòà", "zxcvbnm"], extra: "ùìé" },
  "pl-programmer": { name: "Polnisch – Programmierer (QWERTY)", rows: ["", "qwertyuiop", "asdfghjkl", "zxcvbnm"], extra: "ąćęłńóśźż" },
  "cs-qwertz": { name: "Tschechisch – QWERTZ", rows: ["__ěščřžýáíé", "qwertzuiopú", "asdfghjklů", "yxcvbnm"], extra: "ďťňó" },
};

/** Layouts that can describe the user's own hardware keyboard (used for key labels). */
export const HOST_LAYOUTS = ["de-qwertz", "ch-qwertz", "en-us", "en-gb", "fr-azerty", "es-qwerty", "it-qwerty", "pl-programmer", "cs-qwertz"];

/** Rows of { char, code } for rendering an on-screen keyboard. */
export function layoutRows(id) {
  const layout = LAYOUTS[id];
  if (!layout) return [];
  return layout.rows
    .map((row, r) => [...row]
      .map((char, i) => ({ char, code: KEY_ROWS[r][i] ?? null }))
      .filter((k) => k.char && k.char !== "_"))
    .filter((row) => row.length);
}

/** Map of KeyboardEvent.code -> lowercase character. */
export function codeToChar(id) {
  const map = {};
  for (const row of layoutRows(id)) for (const k of row) if (k.code) map[k.code] = k.char;
  return map;
}

/** Map of lowercase character -> KeyboardEvent.code (to highlight the next key). */
export function charToCode(id) {
  const map = {};
  for (const [code, char] of Object.entries(codeToChar(id))) map[char] = code;
  return map;
}

/** Best matching known host layout for a detected code->char map (Keyboard API). */
export function identifyHostLayout(detected) {
  let best = null, bestScore = -1;
  for (const id of HOST_LAYOUTS) {
    const known = codeToChar(id);
    const codes = Object.keys(known);
    const score = codes.filter((c) => detected[c] === known[c]).length / codes.length;
    if (score > bestScore) { best = id; bestScore = score; }
  }
  return bestScore >= 0.9 ? best : null;
}
