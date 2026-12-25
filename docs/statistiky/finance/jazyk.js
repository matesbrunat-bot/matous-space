'use strict';

// Jazyk Statistik: česky v /statistiky/, anglicky v /en/statistiky/. Obě verze sdílejí stejné skripty, styly a data.
// Texty stojí v kódu vedle sebe: L('česky', 'English'). Katalog dat překládá preklad-dat-en.js (jen na anglických stránkách).
window.StatJazyk = (() => {
  const english = document.documentElement.lang.toLowerCase().startsWith('en');
  const src = document.currentScript?.src;
  // Složka /statistiky/ se skripty a daty. V přenosné verzi (skript vložený ve stránce) platí adresa stránky.
  const koren = new URL('../', src || document.baseURI);

  const L = (cesky, anglicky) => english ? anglicky : cesky;

  // Tvar podle počtu: cesky = [1, 2 až 4, ostatní i desetinná], anglicky = [1, ostatní]. Vrací jen slovo.
  function mnozne(pocet, cesky, anglicky) {
    const n = Math.abs(Number(pocet));
    if (english) return n === 1 ? anglicky[0] : anglicky[1];
    return n === 1 ? cesky[0] : Number.isInteger(n) && n >= 2 && n <= 4 ? cesky[1] : cesky[2];
  }

  // Znak procenta za číslem: „5,2 %“ (s pevnou mezerou), anglicky „5.2%“.
  const procento = L('\u00a0%', '%');
  // Číslo s jednotkou: „44,2 % HDP“, anglicky „44.2% of GDP“; ostatní jednotky s pevnou mezerou.
  const sJednotkou = (cislo, jednotka) => !jednotka ? cislo : cislo + (english && jednotka.startsWith('%') ? '' : '\u00a0') + jednotka;

  // Jednotka ukazatele tak, jak stojí v datech (česky). Podle ní se kód rozhoduje v obou jazycích.
  const jednotkaCs = (radek) => radek?.unitCs ?? radek?.unit;

  // Přeloží názvy a popisy v katalogu nebo v seznamu států; text bez překladu zůstane česky.
  function data(hodnota) {
    const slovnik = window.StatPreklad;
    if (!english || !slovnik || !hodnota) return hodnota;
    const bezTextu = new Set(['data', 'indicatorData', 'populationCoverage']);
    const projdi = (x) => {
      if (Array.isArray(x)) return x.map(projdi);
      if (typeof x === 'string') return Object.hasOwn(slovnik.texty, x) ? slovnik.texty[x] : x;
      if (!x || typeof x !== 'object') return x;
      const novy = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, bezTextu.has(k) ? v : projdi(v)]));
      if (typeof x.unit === 'string') novy.unitCs = x.unitCs ?? x.unit;
      // Kódy států mají i položky rozpočtu (TR, NP); ty mají klíč parent.
      if (typeof x.code === 'string' && typeof x.name === 'string' && !('parent' in x) && Object.hasOwn(slovnik.staty, x.code)) novy.name = slovnik.staty[x.code];
      return novy;
    };
    return projdi(hodnota);
  }

  // Anglický název státu podle kódu; česky vrací zadaný název.
  const stat = (kod, cesky) => english ? window.StatPreklad?.staty[kod] || cesky : cesky;

  return Object.freeze({english, locale:L('cs-CZ', 'en-GB'), koren, L, mnozne, procento, sJednotkou, jednotkaCs, data, stat});
})();
