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

test('country picker groups all countries, filters EU27 and accepts names without accents on a phone', async (t) => {
  const page = await readerPage(t, 320);
  await page.goto(base);
  const trigger = page.locator('#rychly-start-stat-vyber');
  await trigger.click();
  const dialog = page.locator('.stat-dialog[open]');
  assert.equal(await dialog.locator('.stat-mrizka button').count(), 156);
  assert.deepEqual(await dialog.locator('h3').allTextContents(), ['Evropa','Asie','Afrika','Amerika','Oceánie']);
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth));
  await dialog.getByRole('button',{name:'EU27'}).click();
  assert.equal(await dialog.locator('.stat-mrizka button').count(), 27);
  const input = dialog.locator('input');
  await input.fill('nemecko');
  await input.press('Enter');
  assert.equal(await page.locator('#rychly-start-stat').inputValue(), 'DE');
  assert.match(await page.locator('#cards-link').getAttribute('href'), /stat=DE/);
  await trigger.click();
  await dialog.getByRole('button',{name:'Asie'}).click();
  await dialog.getByRole('button',{name:'Indie',exact:true}).click();
  assert.equal(await page.locator('#rychly-start-stat').inputValue(), 'IN');
  await trigger.focus();
  await page.keyboard.press('j');
  await input.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator('#rychly-start-stat').inputValue(), 'IN');
});

test('country picker preserves the reference, budget coverage and the English comparison restrictions', async (t) => {
  const page = await readerPage(t);
  await page.goto(base + 'finance/#zobrazeni=kniha&stat=CZ');
  await page.locator('#country-vyber').click();
  const dialog = page.locator('.stat-dialog[open]');
  assert.ok(await dialog.getByText('S rozpisem položek').count());
  await dialog.locator('input').fill('JP');
  await dialog.locator('input').press('Enter');
  await page.waitForFunction(() => location.hash.includes('stat=JP'));
  await page.goto(new URL('/en/statistiky/finance/#zobrazeni=vyvoj&stat=DE&porovnat=IN',base).href);
  await page.locator('#compare-peer-vyber').click();
  assert.ok(await dialog.getByRole('button',{name:'Germany',exact:true}).isDisabled());
  await dialog.locator('.stat-zkratky button').click();
  await page.waitForFunction(() => !location.hash.includes('porovnat='));
  await page.locator('#compare-country-vyber').click();
  await dialog.locator('input').fill('India');
  await dialog.locator('input').press('Enter');
  await page.waitForFunction(() => location.hash.includes('stat=IN'));
});

test('country picker keeps the card, table and extra time series options', async (t) => {
  const page = await readerPage(t, 390);
  const dialog = page.locator('.stat-dialog[open]');
  const pick = async (trigger, code) => {
    await page.locator(trigger).click();
    const search = dialog.locator('input');
    await search.fill(code);
    await search.press('Enter');
  };
  await page.goto(base + 'staty/#stat=CZ&tema=demografie');
  await pick('#porovnat-vyber', 'BR');
  await page.waitForFunction(() => location.hash.includes('porovnat=BR'));
  await page.locator('#porovnat-vyber').click();
  await dialog.getByText('Samostatná karta').click();
  await page.waitForFunction(() => !location.hash.includes('porovnat='));
  await page.goto(base + 'finance/#zobrazeni=tabulky&stat=CZ');
  await page.locator('#country-vyber').click();
  await dialog.getByText('Všechny státy').click();
  await page.locator('#summary-body tr td').first().waitFor();
  await page.goto(base + 'finance/#zobrazeni=vyvoj&stat=CZ&porovnat=DE');
  await pick('#trend-states .stat-otevrit', 'FR');
  await page.waitForFunction(() => location.hash.includes('cas-staty=FR'));
});
