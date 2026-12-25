// Český a anglický slovník Rozpočtové knihy: stejné klíče a odkazy, angličtina bez češtiny.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Slovníky textů nejsou součástí rozhraní, proto je přidáme k návratové hodnotě.
function nacti(soubor) {
  const kod = fs.readFileSync(path.resolve(__dirname, '../docs/statistiky/finance', soubor), 'utf8');
  const upraveny = kod.replace('return {get, guide};', 'return {get, guide, texty:{accounts, taxes, purposes, socialAreas, benefits, accommodation}};');
  assert.notEqual(upraveny, kod);
  return vm.runInNewContext(upraveny + '\nfinanceGlossary;');
}
const cs = nacti('pojmy.js'), en = nacti('pojmy-en.js');
const texty = Object.values(en.texty).flatMap((s) => Object.values(s)).flatMap((t) => typeof t === 'string' ? [t] : [...t]);
const dvojice = [...['accounts', 'taxes'].flatMap((s) => Object.keys(cs.texty[s]).map((k) => ['prijmy', k])),
  ...Object.keys(cs.texty.purposes).map((k) => ['ucel', k]),
  ...Object.keys(cs.texty.socialAreas).flatMap((s) => ['SPR', 'KND_ACCOM', ...Object.keys(cs.texty.benefits)].map((k) => [s, k])),
  ['prijmy', 'D41REC'], ['vydaje', 'D1PAY'], ['prijmy', 'neznamy']];

test('both glossaries have the same keys and shapes', () => {
  for (const [nazev, slovnik] of Object.entries(cs.texty)) {
    assert.deepEqual(Object.keys(en.texty[nazev]), Object.keys(slovnik), nazev);
    for (const [k, v] of Object.entries(slovnik)) assert.equal(typeof en.texty[nazev][k] === 'string' ? 1 : en.texty[nazev][k].length, typeof v === 'string' ? 1 : v.length, k);
  }
  for (const [s, k] of dvojice) {
    assert.equal(en.get(s, k)?.length, cs.get(s, k)?.length, s + ' ' + k);
    assert.equal(en.guide(s, k)[1], cs.guide(s, k)[1], s + ' ' + k);
  }
});

test('the English glossary has no Czech text', () => {
  const vse = [...texty, ...dvojice.flatMap(([s, k]) => [en.get(s, k)?.[0] || '', en.guide(s, k)[0]])];
  assert.deepEqual(vse.filter((t) => /[ěščřžýáíéúůťďňó]/i.test(t)), []);
  assert.ok(texty.every((t) => t.trim().length > 20));
});
