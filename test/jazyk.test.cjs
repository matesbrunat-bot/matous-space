// Anglický rozcestník na /en/ a přepínač CZ/EN v rozcestníku i v menu pod logem.
const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const docs = path.resolve(__dirname, '../docs');
const base = 'https://matous.space/';
let browser;
before(async () => { browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL}); });
after(async () => { await browser?.close(); });

async function sitePage(t, width = 1280) {
  const page = await browser.newPage({viewport:{width, height:850}});
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  t.after(async () => { await page.context().close(); assert.deepEqual(errors, []); });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin + '/' !== base) return route.abort();
    const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const file = path.resolve(docs, '.' + name);
    assert.ok(file.startsWith(docs + path.sep));
    await route.fulfill({path:file}).catch(() => route.fulfill({status:404}));
  });
  return page;
}

const alternates = (page) => page.$$eval('link[rel="alternate"]', (links) => links.map((l) => [l.hreflang, l.href]));

test('both hubs declare each other with hreflang', async (t) => {
  const page = await sitePage(t);
  const expected = [['cs', base], ['en', base + 'en/'], ['x-default', base]];
  await page.goto(base);
  assert.deepEqual(await alternates(page), expected);
  await page.goto(base + 'en/');
  assert.deepEqual(await alternates(page), expected);
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
});

test('the English hub is in English and its tiles lead to the English Portfolio and the Czech sections', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/');
  assert.deepEqual(await page.locator('.gate h2').allInnerTexts(), ['Space', 'Portfolio', 'Statistics']);
  const links = await page.$$eval('.gate', (gates) => gates.map((g) => g.href));
  assert.deepEqual(links, [base + 'vesmir/', base + 'en/portfolio/', base + 'statistiky/']);
  // Obrázky se načtou i z podsložky /en/.
  await page.waitForFunction(() => [...document.images].filter((i) => i.currentSrc).every((i) => i.complete && i.naturalWidth > 0));
  // Animace dluhu píše anglický formát.
  await page.locator('.data-gate').hover();
  await page.waitForFunction(() => /^in 20\d\d$/.test(document.querySelector('.data-now span').textContent));
  assert.match(await page.locator('.data-now b').innerText(), /^\d+\.\d%$/);
});

test('the hub switch moves between Czech and English', async (t) => {
  const page = await sitePage(t);
  await page.goto(base);
  assert.equal(await page.locator('.lang-switch [aria-current]').innerText(), 'CZ');
  await page.locator('.lang-switch a[lang="en"]').click();
  await page.waitForURL(base + 'en/');
  assert.equal(await page.locator('.lang-switch [aria-current]').innerText(), 'EN');
  await page.locator('.lang-switch a[lang="cs"]').click();
  await page.waitForURL(base);
});

test('the logo menu offers English, which leads to the English Portfolio', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'portfolio/');
  await page.locator('.site-logo').click();
  const menu = page.locator('.site-menu');
  assert.equal(await menu.locator('.site-menu-jazyk [aria-current]').innerText(), 'CZ');
  await menu.locator('.site-menu-jazyk a[lang="en"]').click();
  await page.waitForURL(base + 'en/portfolio/');
});

test('the English Portfolio links back to Czech and keeps other sections in Czech', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/portfolio/');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  assert.deepEqual(await alternates(page), [['cs', base + 'portfolio/'], ['en', base + 'en/portfolio/'], ['x-default', base + 'portfolio/']]);
  await page.locator('.site-logo').click();
  const sections = await page.$$eval('.site-menu-sekce a', (links) => links.map((l) => l.href));
  assert.deepEqual(sections, [base + 'vesmir/', base + 'en/portfolio/', base + 'statistiky/']);
  await page.locator('.section-bar .lang-switch a[lang="cs"]').click();
  await page.waitForURL(base + 'portfolio/');
});
