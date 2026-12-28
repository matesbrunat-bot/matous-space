// Grafy Rozpočtové knihy (docs/statistiky/finance/grafy/kniha-grafy.js) na ukázkové stránce
// test/kniha-grafy-ukazka.html s daty Česka 2024. Spuštění: node --test kniha-grafy.test.cjs
// (PLAYWRIGHT_CHANNEL nebo CHROME_PATH volí prohlížeč; bez playwrightu stačí playwright-core v NODE_PATH).
const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let chromium;
try { ({chromium} = require('playwright')); } catch { ({chromium} = require('playwright-core')); }

const root = path.resolve(__dirname, '..');
const base = 'https://kniha.test/test/kniha-grafy-ukazka.html';
const chrome = process.env.CHROME_PATH || (!process.env.PLAYWRIGHT_CHANNEL && fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
let browser;
before(async () => { browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL, executablePath:chrome}); });
after(async () => { await browser?.close(); });

async function open(t, width = 1440) {
  const page = await browser.newPage({locale:'cs-CZ', viewport:{width, height:900}});
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  t.after(async () => { await page.context().close(); assert.deepEqual(errors, []); });
  await page.route('https://kniha.test/**', async (route) => {
    const file = path.resolve(root, '.' + new URL(route.request().url()).pathname);
    assert.ok(file.startsWith(root + path.sep));
    if (!fs.existsSync(file)) return route.fulfill({status:404, body:''});
    await route.fulfill({path:file});
  });
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelectorAll('.kg-figura').length === 6);
  return page;
}
const plain = (s) => s.replace(/[  ]/g, ' ');

test('dlaždice: kladné položky jako plochy, záporné a chybějící v poznámce, odkazy s fokusem', async (t) => {
  const page = await open(t);
  const vydaje = page.locator('#graf-vydaje');
  // Česko 2024: 10 položek výdajů s údajem (D8 bez údaje), každá s odkazem.
  assert.equal(await vydaje.locator('svg a.kg-odkaz').count(), 10);
  assert.match(plain(await vydaje.locator('.kg-poznamka').innerText()), /Bez údaje ve zdroji: Úprava při změnách nároků na důchod/);
  const prvni = vydaje.locator('svg a.kg-odkaz').first();
  assert.equal(await prvni.getAttribute('href'), '#vydaje=D62_D632PAY');
  assert.match(plain(await prvni.getAttribute('aria-label')), /^Sociální dávky a nakoupená věcná plnění: 1 367,6 mld. Kč, 39,3 %/);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#prijmy=D61REC');
  assert.equal(await page.locator('#graf-prijmy .kg-bublina').isHidden(), false);
  // Příjmy ve stejném měřítku plochy jako výdaje: šrafovaný schodek doplní obdélník.
  assert.equal(await page.locator('#graf-prijmy .kg-mezera').count(), 1);
  // Záporná položka nemá plochu a je v poznámce s českým minusem.
  const kapital = page.locator('#graf-kapital');
  assert.equal(await kapital.locator('svg .kg-dlazdice-g').count(), 1);
  assert.match(plain(await kapital.locator('.kg-poznamka').innerText()), /Čisté pořízení nevyráběných nefinančních aktiv −2,1 mld\. Kč/);
  // Textová alternativa: skrytá tabulka se všemi položkami.
  assert.equal(await vydaje.locator('.kg-sr tbody tr').count(), 11);
  // Plochy dlaždic odpovídají částkám (Sociální dávky / Náhrady zaměstnancům).
  const plochy = await vydaje.locator('.kg-dlazdice-g > rect').evaluateAll((r) => r.map((e) => (+e.getAttribute('width') + 2) * (+e.getAttribute('height') + 2)));
  assert.ok(Math.abs(plochy[0] / plochy[1] - 1367570 / 775816) < .02);
});

test('tok: schodek jako přítok Půjčky, drobné položky sloučené, součty sedí', async (t) => {
  const page = await open(t);
  const tok = page.locator('#graf-tok');
  const tabulka = await tok.locator('.kg-sr tbody tr').evaluateAll((r) => r.map((e) => [...e.children].map((c) => c.textContent.replace(/[  ]/g, ' '))));
  const radek = (n) => tabulka.find((r) => r[0].startsWith(n));
  assert.deepEqual(radek('Půjčky (schodek)').slice(1, 3), ['zdroj', '159,2 mld. Kč']);
  assert.deepEqual(radek('Rozpočet').slice(1, 3), ['celkem', '3 481,0 mld. Kč']);
  assert.deepEqual(radek('Ostatní výdaje').slice(0, 3), ['Ostatní výdaje (3)', 'výdaj', '56,5 mld. Kč']);
  assert.equal(tabulka.filter((r) => r[1] === 'příjem').length, 7);
  const cislo = (s) => Number(s.replace(/ mld\. Kč$/, '').replace(/ /g, '').replace(',', '.'));
  const zdroje = tabulka.filter((r) => ['příjem', 'zdroj'].includes(r[1])).reduce((s, r) => s + cislo(r[2]), 0);
  const vydaje = tabulka.filter((r) => r[1] === 'výdaj').reduce((s, r) => s + cislo(r[2]), 0);
  assert.ok(Math.abs(zdroje - 3481) < .3 && Math.abs(vydaje - 3481) < .3);
  assert.match(plain(await tok.locator('.kg-poznamka').innerText()), /neukazuje, která daň platí který výdaj/);
  assert.equal(await tok.locator('svg a.kg-odkaz').count(), 7 + 7);
});

test('Rozdělení 100 Kč: 100 čtverečků, věta se součtem přesně 100', async (t) => {
  const page = await open(t);
  const sto = page.locator('#graf-sto');
  assert.equal(await sto.locator('svg rect').count(), 100);
  const veta = plain(await sto.locator('.kg-veta').innerText());
  assert.equal(veta, 'Ze 100 Kč veřejných výdajů jde 31 Kč na sociální ochranu, 21 Kč na zdravotnictví, ' +
    '13 Kč na ekonomiku (doprava, zemědělství, podpory), 11 Kč na veřejné služby včetně úroků, 10 Kč na vzdělávání, ' +
    '4 Kč na pořádek a bezpečnost, 3 Kč na obranu, 3 Kč na kulturu, sport a rekreaci, 2 Kč na bydlení a obce a 2 Kč na životní prostředí.');
  assert.equal(await sto.locator('svg').getAttribute('role'), 'img');
  assert.equal(plain(await sto.locator('svg').getAttribute('aria-label')), veta);
  const koruny = await sto.locator('.kg-legenda .kg-hodnota').allInnerTexts();
  assert.equal(koruny.reduce((s, k) => s + parseInt(k, 10), 0), 100);
  // Metoda největšího zbytku na náhodných datech: součet vždy přesně cíl.
  const ok = await page.evaluate(() => {
    const f = KnihaGrafy._pomoc.nejvetsiZbytek;
    for (let i = 0; i < 500; i++) {
      const v = Array.from({length:1 + (i % 12)}, () => Math.random() * 1000);
      const cil = [100, 1, 7, 123457][i % 4];
      const r = f(v, cil);
      if (r.reduce((s, x) => s + x, 0) !== cil || r.some((x, j) => Math.abs(x - v[j] / v.reduce((a, b) => a + b, 0) * cil) >= 1)) return false;
    }
    return true;
  });
  assert.ok(ok);
});

test('kalkulačka: rozpočítá zadanou částku, chybný vstup ohlásí, poznámka o průměru', async (t) => {
  const page = await open(t);
  const k = page.locator('#graf-kalkulacka');
  const soucet = async () => (await k.locator('tbody td.cislo:nth-child(2)').allInnerTexts())
    .reduce((s, x) => s + Number(x.replace(/\D/g, '')), 0);
  assert.equal(await soucet(), 120000);
  await k.getByLabel('Kolik ročně zaplatím na daních a pojistném (Kč)').fill('50 001');
  assert.equal(await soucet(), 50001);
  assert.match(plain(await k.locator('.kg-veta').innerText()), /^Z tvých 50 001 Kč jde 15 425 Kč na sociální ochranu/);
  await k.locator('input').fill('abc');
  assert.match(await k.locator('.kg-chyba').innerText(), /Zadej kladnou částku/);
  assert.match(await k.locator('.kg-poznamka').innerText(), /průměrné rozdělení veřejných výdajů, ne o přesné využití/);
  assert.equal(await k.locator('[aria-live="polite"]').count(), 1);
  assert.equal(await page.evaluate(() => location.hash + JSON.stringify(localStorage)), '{}');
});

test('responsivita: 390 px bez vodorovného posuvu, tok svisle se seznamy; překreslení a destroy', async (t) => {
  const page = await open(t, 390);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const id of ['graf-prijmy', 'graf-vydaje', 'graf-tok', 'graf-sto']) {
    const b = await page.locator('#' + id + ' svg').first().boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= 390, id);
  }
  assert.equal(await page.locator('#graf-tok .kg-tok-seznam').count(), 2);
  await page.setViewportSize({width:1440, height:900});
  await page.waitForFunction(() => document.querySelectorAll('#graf-tok .kg-tok-seznam').length === 0);
  assert.ok(Number(await page.locator('#graf-tok svg').getAttribute('width')) > 1000);
  await page.evaluate(() => window.ukazka.tok.destroy());
  assert.equal(await page.locator('#graf-tok').innerHTML(), '');
});
