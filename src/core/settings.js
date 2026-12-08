export const PHASES = [1, 2, 3, 4, 5, 6];

export const DEFAULT_SETTINGS = Object.freeze({
  intervals: { 2: 1, 3: 3, 4: 9, 5: 29, 6: 0 },
  wrongAnswer: "reset",            // reset | stepBack
  repeatWrongInSession: true,
  sessionLimit: 0,
  choiceUntilPhase: 2,
  spelling: {
    when: "newAndWrong",           // always | newAndWrong | wrong | new | never
    mode: "recall",                // recall (look, cover, write) | copy
    showSeconds: 3,
    autoAdvance: true,
  },
  speech: { enabled: true, autoPlay: true, rate: 0.9, voices: {} },
  scaffold: "mixed",               // mixed | letters | hint | off – help in the first writing phases
  scaffoldUntilPhase: 3,
  choiceDirection: "mixed",        // mixed | toTarget | toNative
  writeDirection: "toTarget",      // toTarget | mixed
  matching: { ignoreCase: true, ignoreMarks: true },
  keyboard: {
    host: "auto",                  // auto | id from HOST_LAYOUTS
    physicalMapping: true,
    layouts: {},                   // language code -> target layout id
  },
  theme: "system",                 // system | light | dark
  uiLanguage: "auto",              // auto (follow the operating system) | supported UI locale
});

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Deep merge that keeps keys unknown to this version. */
export function mergeDeep(base, override) {
  if (!isPlainObject(override)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(override)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? mergeDeep(out[k], v) : structuredClone(v);
  }
  return out;
}

export const withDefaults = (settings) => mergeDeep(DEFAULT_SETTINGS, settings);
