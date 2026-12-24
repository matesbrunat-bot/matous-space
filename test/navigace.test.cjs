// Navigace Statistik: neplatné odkazy, název záložky, přenos státu mezi pohledy a kartami.
const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const docs = path.resolve(__dirname, '../docs');
const base = process.env.FINANCE_TEST_URL ? new URL('../', process.env.FINANCE_TEST_URL).href : 'https://finance.test/statistiky/';
let browser;
before(async () => { browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL}); });
after(async () => { await browser?.close(); });

async function readerPage(t, width = 1280) {
  const page = await browser.newPage({locale:'cs-CZ', viewport:{width, height:850}});
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  t.after(async () => { await page.context().close(); assert.deepEqual(errors, []); });
  if (!process.env.FINANCE_TEST_URL) {
    await page.route('https://finance.test/**', async (route) => {
      const url = new URL(route.request().url());
      const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      const file = path.resolve(docs, '.' + name);
      assert.ok(file.startsWith(docs + path.sep));
      await route.fulfill({path:file});
    });
  }
  return page;
}

test('a broken link shows the default debt with a warning and the address is repaired', async (t) => {
  const page = await readerPage(t);
  await page.goto(base + 'finance/#zobrazeni=srovnani&ukazatel=neco.spatne&stat=de');
  await page.locator('#view:visible').waitFor();
  await page.waitForFunction(() => !document.getElementById('link-warning').hidden);
  assert.match(await page.locator('#link-warning').innerText(), /neznámý ukazatel „neco\.spatne“/);
  assert.equal(await page.evaluate(() => location.hash), '#zobrazeni=srovnani&stat=DE');
  assert.equal(await page.locator('#compare-country').inputValue(), 'DE');
  assert.equal(await page.locator('#compare-item').inputValue(), 'dluh-hdp');
  assert.match(await page.title(), /^Hrubý veřejný dluh · Německo · Srovnání států/);
  // Po další volbě upozornění zmizí.
  await page.locator('#compare-peer').selectOption('FR');
  await page.waitForFunction(() => document.getElementById('link-warning').hidden);
});

test('the selected country travels from charts to the country card and back', async (t) => {
  const page = await readerPage(t);
  await page.goto(base + 'finance/#zobrazeni=srovnani&ukazatel=zdravi.doziti&stat=DE&typ=mapa');
  await page.locator('#view:visible').waitFor();
  await page.waitForFunction(() => document.getElementById('cards-link').href.includes('stat=DE'));
  const next = page.locator('#country-next');
  assert.match(await next.innerText(), /^Německo: karta státu · rozpočtová kniha · časová řada tohoto ukazatele/);
  // Menu nenese zbytky jiných pohledů: časové řady bez typ=mapa, kniha bez ukazatele.
  const menu = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#finance-nav a[data-view]')].map((a) => [a.dataset.view, a.getAttribute('href')])));
  assert.ok(!menu.vyvoj.includes('typ='), menu.vyvoj);
  assert.equal(menu.kniha, '#zobrazeni=kniha&stat=DE');
  await page.locator('#cards-link').click();
  await page.locator('#country-sheet:visible').waitFor();
  assert.equal(await page.locator('#stat').inputValue(), 'DE');
  assert.equal(await page.locator('#sheet-topic').innerText(), 'Německo · Zdraví');
  assert.equal(await page.title(), 'Německo · Zdraví · Karty států · Statistiky · matous.space');
  await page.locator('#stat').selectOption('JP');
  await page.waitForFunction(() => document.querySelector('#finance-nav a[data-view=srovnani]').href.includes('stat=JP'));
  await page.locator('#finance-nav a[data-view=srovnani]').click();
  await page.locator('#view:visible').waitFor();
  await page.waitForFunction(() => document.getElementById('compare-country').value === 'JP');
  // Úvod si pamatuje naposledy zvolený stát.
  await page.goto(base);
  await page.locator('#rychly-start-stat').waitFor();
  assert.equal(await page.locator('#rychly-start-stat').inputValue(), 'JP');
  assert.equal(await page.locator('#cards-link').getAttribute('href'), 'staty/#stat=JP');
});

test('back, reload and other pages keep the state, indicator and place on the page', async (t) => {
  const page = await readerPage(t);
  const param = async (key) => page.evaluate((k) => new URLSearchParams(location.hash.slice(1)).get(k), key);
  await page.goto(base + 'finance/#srovnani');
  await page.locator('#view:visible').waitFor();
  assert.equal(await param('stat'), 'CZ');
  await page.locator('#compare-country').selectOption('DE');
  await page.waitForFunction(() => location.hash.includes('stat=DE'));
  await page.goBack();
  await page.waitForFunction(() => document.getElementById('compare-country').value === 'CZ');
  // Odkaz jen s tématem otevře výchozí položku bez varování.
  await page.goto(base + 'finance/#zobrazeni=srovnani&ukazatel=dluh&stat=CZ');
  await page.waitForFunction(() => location.hash.includes('dluh.dluh-hdp'));
  assert.ok(await page.locator('#link-warning').isHidden());
  // Ukazatel přežije knihu i kartu státu; z mapy se otevře srovnání, ne mapa.
  await page.goto(base + 'finance/#zobrazeni=mapa&ukazatel=ekonomika.inflace&stat=CZ');
  await page.waitForFunction(() => document.getElementById('compare-item').value === 'inflace');
  await page.locator('#finance-nav a[data-view=srovnani]').click();
  await page.waitForFunction(() => document.querySelector('#chart-types [aria-current]')?.dataset.type === 'poradi');
  await page.locator('#finance-nav a[data-view=kniha]').click();
  await page.locator('#ledger:visible').waitFor();
  await page.locator('#finance-nav a[data-view=vyvoj]').click();
  await page.waitForFunction(() => location.hash.includes('ekonomika.inflace'));
  await page.locator('#cards-link').click();
  await page.locator('#country-sheet:visible').waitFor();
  assert.match(await page.locator('#finance-nav a[data-view=vyvoj]').getAttribute('href'), /ukazatel=ekonomika\.inflace/);
  // Místo na stránce po obnovení a po kroku zpět; nový pohled začíná nahoře.
  await page.goto(base + 'finance/#zobrazeni=kniha&stat=CZ');
  await page.locator('#ledger:visible').waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => scrollTo(0, 900));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForFunction(() => Math.abs(scrollY - 900) < 3);
  await page.waitForTimeout(1400);
  await page.evaluate(() => document.querySelector('#finance-nav a[data-view=tabulky]').click());
  await page.locator('#tables:visible').waitFor();
  await page.waitForFunction(() => scrollY === 0);
  await page.goBack();
  await page.waitForFunction(() => Math.abs(scrollY - 900) < 3);
});
