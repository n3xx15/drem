/** Decodes file bytes: UTF-8 first, otherwise legacy Windows code pages (1251 for Cyrillic, else 1252). */
export function decodeText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    // Cyrillic in cp1251 shows up in cp1252 as runs of accented letters ("êîò"); Western text rarely has 3 in a row.
    const western = new TextDecoder("windows-1252").decode(bytes);
    return /[À-ÿ]{3,}/.test(western) ? new TextDecoder("windows-1251").decode(bytes) : western;
  }
}
