// Čísla v příbězích na úvodu statistik musí odpovídat aktuálním datům.
// Každé číslo v příběhu nese data-overeni a test ho přepočítá z finance-eu.json:
//   hodnota:<ukazatel>:<stát>:<rok>   hodnota ukazatele (bez znaménka, jedno desetinné místo)
//   median:<ukazatel>:<rok>           medián 27 států EU (bez znaménka, jedno desetinné místo)
//   pocet-nad:<ukazatel>:<rok>:<mez>  počet států EU s hodnotou nad mezí
//   pocet-pod:<ukazatel>:<rok>:<mez>  počet států EU s hodnotou pod mezí
//   ucel:<stát>:<rok>:<COFOG>         Kč ze 100 Kč výdajů podle účelu (celé číslo)
// Test běží mimo denní import (ten spouští jen testy v Pythonu), takže revize dat import nezastaví.
// Když test selže po aktualizaci dat, uprav čísla v textu příběhu v docs/statistiky/index.html.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '../docs/statistiky/index.html'), 'utf8');
const data = require('../docs/statistiky/finance/finance-eu.json');
const eu = data.countries.filter((c) => c.eu).map((c) => c.code);
const cell = (rok, stat, kod) => {
  const v = data.indicatorData[rok]?.[stat]?.[kod]?.[0];
  return Number.isFinite(v) ? v : null;
};
const median = (hodnoty) => {
  const s = [...hodnoty].sort((a, b) => a - b), n = s.length;
  return (s[Math.floor(n / 2)] + s[Math.floor((n - 1) / 2)]) / 2;
};
const jedno = (v) => Math.abs(v).toFixed(1).replace('.', ',');

function ocekavane(pravidlo) {
  const [druh, ...a] = pravidlo.split(':');
  if (druh === 'hodnota') {
    const v = cell(a[2], a[1], a[0]);
    assert.notEqual(v, null, 'chybí hodnota ' + pravidlo);
    return jedno(v);
  }
  const euHodnoty = (kod, rok) => eu.map((c) => cell(rok, c, kod)).filter((v) => v != null);
  if (druh === 'median') return jedno(median(euHodnoty(a[0], a[1])));
  if (druh === 'pocet-nad') return String(euHodnoty(a[0], a[1]).filter((v) => v > Number(a[2])).length);
  if (druh === 'pocet-pod') return String(euHodnoty(a[0], a[1]).filter((v) => v < Number(a[2])).length);
  if (druh === 'ucel') {
    const vydaje = data.data[a[1]]?.[a[0]]?.gov_10a_exp;
    return String(Math.round(100 * vydaje[a[2]][1] / vydaje.TOTAL[1]));
  }
  throw new Error('Neznámé pravidlo ' + pravidlo);
}

test('příběhy na úvodu uvádějí čísla shodná s daty', () => {
  const nalezene = [...html.matchAll(/<b data-overeni="([^"]+)">([^<]+)<\/b>/g)];
  assert.ok(nalezene.length >= 15, 'příběhy by měly mít ověřitelná čísla');
  for (const [, pravidlo, text] of nalezene) {
    const cislo = text.match(/[\d ]+(?:,\d+)?/)[0].trim();
    assert.equal(cislo, ocekavane(pravidlo), pravidlo + ' v textu „' + text + '“');
  }
});

test('příběhy odkazují na existující ukazatele', () => {
  const kody = new Set(data.indicators.items.map((i) => i.topic + '.' + i.code));
  const sekce = html.slice(html.indexOf('class="pribehy-uvod"'), html.indexOf('class="pribehy-uvod-dalsi"'));
  const ukazatele = [...sekce.matchAll(/ukazatel=([\w.-]+)/g)].map((m) => m[1]).filter((k) => !k.startsWith('ucel.'));
  assert.ok(ukazatele.length >= 4);
  for (const k of ukazatele) assert.ok(kody.has(k), 'neznámý ukazatel ' + k);
});
