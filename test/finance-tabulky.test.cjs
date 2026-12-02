const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const docs = path.resolve(__dirname, '../docs');
const base = process.env.FINANCE_TEST_URL || 'https://finance.test/statistiky/finance/';
const data = require('../docs/statistiky/finance/finance-eu.json');
let browser;
before(async () => { browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL}); });
after(async () => { await browser?.close(); });

async function open(t, fragment, width = 1280) {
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
  await page.goto(base + '#' + fragment);
  await page.locator('#view:visible').waitFor();
  return page;
}

function tools(page, id) {
  return page.locator('#' + id + '-tools');
}

async function csv(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#csv').click()]);
  const text = await fs.readFile(await file.path(), 'utf8');
  return text.trim().split('\r\n').slice(1).map((line) => line.split(';'));
}

test('ranking filters its marks while keeping full-catalogue ranks and the EU median', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&stat=CZ&rok=2024&ukazatel=kryti.TR');
  const list = tools(page, 'rank');
  const countryRows = () => page.locator('#compare-ranking tr').evaluateAll((rs) =>
    rs.map((r) => ({rank:r.cells[0].textContent, name:r.cells[1].textContent, value:r.cells[2].textContent})));
  const original = await countryRows();
  const median = await page.locator('#compare-peer-value').textContent();
  const eu = new Set(data.countries.filter((c) => c.eu).map((c) => c.name));
  await list.getByLabel('Skupina států').selectOption('eu');
  assert.deepEqual(await countryRows(), original.filter((r) => eu.has(r.name)));
  assert.equal(await page.locator('#compare-distribution .country-tick').count(), original.filter((r) => eu.has(r.name) && r.value !== '—').length);
  const sort = page.locator('#rank-head [data-sort="podil"]');
  await sort.click();
  await sort.press('Enter');
  assert.equal(await sort.locator('..').getAttribute('aria-sort'), 'ascending');
  const rows = await countryRows();
  const ranks = rows.filter((r) => r.rank !== '—').map((r) => parseInt(r.rank));
  assert.deepEqual(ranks, [...ranks].sort((a,b) => b-a));
  if (rows.some((r) => r.rank === '—')) assert.equal(rows.at(-1).rank, '—');
  await list.getByLabel('Hledat stát').fill('cesko');
  assert.deepEqual(await countryRows(), original.filter((r) => r.name === 'Česko'));
  assert.equal(await page.locator('#compare-peer-value').textContent(), median);
  await page.reload(); await page.locator('#view:visible').waitFor();
  assert.equal(await list.getByLabel('Hledat stát').inputValue(), 'cesko');
  await list.getByRole('button', {name:'Obnovit výběr'}).click();
  assert.deepEqual(await countryRows(), original);
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('#rank-tools input[type="search"]').value === 'cesko');
  assert.deepEqual(await countryRows(), original.filter((r) => r.name === 'Česko'));
  await list.getByRole('button', {name:'Obnovit výběr'}).click();
  await list.getByLabel('Dostupnost').selectOption('ne');
  assert.deepEqual(await countryRows(), original.filter((r) => r.value === '—'));
  assert.equal(await page.locator('#compare-distribution .country-tick').count(), 0);
  assert.equal(await page.locator('#compare-peer-value').textContent(), median);
  await list.getByLabel('Dostupnost').selectOption('');
  await list.getByText('Rozmezí hodnot', {exact:true}).click();
  await list.getByLabel('Od včetně').fill('95,5');
  await list.getByLabel('Do včetně').fill('105');
  const selected = new Set(data.countries.filter((c) => {
    const sources = {...data.sourceProfiles[c.profile], ...c.sourceOverrides};
    const entry = data.data['2024'][c.code];
    const tr = entry[sources.prijmy || 'gov_10a_main']?.TR?.[1], te = entry[sources.vydaje || 'gov_10a_main']?.TE?.[1];
    return tr != null && te && tr / te * 100 >= 95.5 && tr / te * 100 <= 105;
  }).map((c) => c.name));
  assert.deepEqual(await countryRows(), original.filter((r) => selected.has(r.name)));
});

test('country totals export the exact sorted subset, including negative balances', async (t) => {
  const page = await open(t, 'zobrazeni=tabulky&rok=2024', 390);
  const list = tools(page, 'summary');
  await list.getByLabel('Skupina států').selectOption('eu');
  await list.getByText('Rozmezí hodnot', {exact:true}).click();
  await list.getByLabel('Ukazatel').selectOption('saldo');
  await list.getByLabel('Do včetně').fill('-0,1');
  const sort = page.locator('#summary-head [data-sort="saldo"]');
  await sort.click(); await sort.click();
  const expected = data.countries.filter((c) => c.eu).map((c) => ({
    code:c.code, name:c.name, value:data.data['2024'][c.code][c.balanceSource]?.B9?.[0]
  })).filter((r) => r.value != null && r.value / 1000 <= -0.1).sort((a,b) => a.value - b.value);
  const names = await page.locator('#summary-body th').allTextContents();
  assert.deepEqual(names, expected.map((r) => r.name));
  assert.deepEqual((await csv(page)).map((r) => JSON.parse(r[1])), expected.map((r) => r.code));
  await page.locator('#summary-head [data-term-code="B9"]').click();
  assert.ok(await page.locator('#term-dialog').isVisible());
  await page.keyboard.press('Escape');
  await list.getByLabel('Od včetně').fill('1');
  assert.equal(await list.getByLabel('Od včetně').getAttribute('aria-invalid'), 'true');
  assert.ok(await page.locator('#csv').isDisabled());
  assert.ok(await page.locator('#summary-body .list-empty').isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});

test('detail respects source hierarchy, real zeroes, missing euros and CSV ordering', async (t) => {
  const page = await open(t, 'zobrazeni=tabulky&stat=CZ&rok=2015&cleneni=vydaje&mena=eur');
  const list = tools(page, 'detail');
  const original = await page.locator('#detail-body [data-term-code]').evaluateAll((items) => items.map((b) => b.dataset.termCode));
  await list.getByLabel('Hledat položku').fill('d621pay');
  await list.getByLabel('Dostupnost').selectOption('ne');
  const row = page.locator('#detail-body tr');
  assert.equal(await row.count(), 1);
  assert.match(await row.locator('.code').textContent(), /D621PAY · .+ › /);
  assert.equal(await row.locator('td').first().textContent(), '—');
  const [missing] = await csv(page);
  assert.equal(JSON.parse(missing[4]), 'D621PAY');
  assert.equal(missing[8], '');
  await list.getByRole('button', {name:'Obnovit výběr'}).click();
  assert.deepEqual(await page.locator('#detail-body [data-term-code]').evaluateAll((items) => items.map((b) => b.dataset.termCode)), original);
  await page.locator('#section').selectOption('prijmy');
  await page.locator('#detail-body [data-term-code="TR"]').waitFor();
  await list.getByText('Rozmezí hodnot', {exact:true}).click();
  await list.getByLabel('Od včetně').fill('0'); await list.getByLabel('Do včetně').fill('0');
  const records = data.data['2015'].CZ.gov_10a_main;
  const expected = data.sections.find((s) => s.id === 'prijmy').rows.map((r) => r.code).filter((code) => records[code]?.[0] === 0);
  assert.ok(expected.length > 0);
  const codes = await page.locator('#detail-body [data-term-code]').evaluateAll((items) => items.map((b) => b.dataset.termCode));
  assert.deepEqual(codes, expected);
  await page.locator('#unit').selectOption('national');
  await page.waitForFunction(() => !location.hash.includes('rozpis-do='));
  assert.equal(await list.getByLabel('Do včetně').inputValue(), '');
  await page.locator('#detail-head [data-sort="castka"]').click();
  const ordered = await page.locator('#detail-body [data-term-code]').evaluateAll((items) => items.map((b) => b.dataset.termCode));
  assert.deepEqual((await csv(page)).map((r) => JSON.parse(r[4])), ordered);
  const amounts = ordered.map((code) => records[code]?.[1]).filter((v) => v != null);
  assert.deepEqual(amounts, [...amounts].sort((a,b) => b-a));
});
