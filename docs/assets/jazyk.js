// Jazyk stránky astronomie: česky ve /vesmir/, anglicky v /en/vesmir/. Obě stránky sdílejí stejné skripty.
(function initializeAtlasLanguage(globalScope) {
  "use strict";

  const english = String(globalScope.document?.documentElement?.lang || "cs").toLowerCase().startsWith("en");

  // Text v jazyce stránky, obě verze stojí v kódu vedle sebe.
  function L(czech, englishText) {
    return english ? englishText : czech;
  }

  // Tvar podle počtu: czech = [1, 2 až 4, ostatní], englishForms = [1, ostatní].
  function plural(count, czech, englishForms) {
    const value = Math.abs(Number(count));
    if (english) return value === 1 ? englishForms[0] : englishForms[1];
    if (value === 1) return czech[0];
    return Number.isInteger(value) && value >= 2 && value <= 4 ? czech[1] : czech[2];
  }

  // Fotka může mít v objects.json anglické hodnoty v poli "en", chybějící zůstanou původní.
  // Původní české názvy zůstávají dohledatelné přes searchText.
  function localizePhoto(record) {
    return english && record?.en ? { ...record, ...record.en, searchText: [record.title, record.objectId, record.commonName, record.type].join("|") } : record;
  }

  const api = Object.freeze({ english, locale: english ? "en-GB" : "cs-CZ", L, plural, localizePhoto });
  globalScope.AtlasLanguage = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof window !== "undefined" ? window : globalThis));
