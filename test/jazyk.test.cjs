// Anglický rozcestník na /en/ a přepínač CZ/EN v rozcestníku i v menu pod logem.
const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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

test('the English hub is in English and its tiles lead to the English sections, Statistics stay Czech', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/');
  assert.deepEqual(await page.locator('.gate h2').allInnerTexts(), ['Space', 'Portfolio', 'Statistics']);
  const links = await page.$$eval('.gate', (gates) => gates.map((g) => g.href));
  assert.deepEqual(links, [base + 'en/vesmir/', base + 'en/portfolio/', base + 'statistiky/']);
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

test('the English Portfolio links back to Czech and offers the English atlas', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/portfolio/');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  assert.deepEqual(await alternates(page), [['cs', base + 'portfolio/'], ['en', base + 'en/portfolio/'], ['x-default', base + 'portfolio/']]);
  await page.locator('.site-logo').click();
  const sections = await page.$$eval('.site-menu-sekce a', (links) => links.map((l) => l.href));
  assert.deepEqual(sections, [base + 'en/vesmir/', base + 'en/portfolio/', base + 'statistiky/']);
  await page.locator('.section-bar .lang-switch a[lang="cs"]').click();
  await page.waitForURL(base + 'portfolio/');
});

// Viditelné texty a popisky stránky bez vlastních jmen.
const czechTexts = (page) => page.evaluate(() => {
  const found = new Set();
  const check = (text) => { if (/[ěščřžýáíéúůťďň]/i.test(text.replace(/Matouš|Plzeň|Hradec Králové/g, ''))) found.add(text.trim()); };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('script, style')) check(walker.currentNode.data);
  for (const node of document.querySelectorAll(':is([title], [aria-label], [placeholder], [alt]):not([lang="cs"])')) {
    for (const name of ['title', 'aria-label', 'placeholder', 'alt']) check(node.getAttribute(name) || '');
  }
  check(document.title);
  return [...found];
});

test('both atlas pages share ids, scripts and hreflang, and the English markup has no Czech text', async (t) => {
  const read = (file) => fs.readFileSync(path.join(docs, file), 'utf8');
  const [cs, en] = [read('vesmir/index.html'), read('en/vesmir/index.html')];
  const all = (html, pattern) => [...html.matchAll(pattern)].map((m) => m[0]);
  for (const pattern of [/\sid="[^"]+"/g, /<\/?[a-z][a-z0-9]*/g, /\s(?:src|value|data-[\w-]+)="[^"]*"/g]) assert.deepEqual(all(en, pattern), all(cs, pattern));
  const page = await sitePage(t);
  // Jen samotné HTML, texty ze skriptů hlídá další test.
  await page.route('**/*.js*', (route) => route.abort());
  const expected = [['cs', base + 'vesmir/'], ['en', base + 'en/vesmir/'], ['x-default', base + 'vesmir/']];
  for (const address of ['vesmir/', 'en/vesmir/']) {
    await page.goto(base + address);
    assert.deepEqual(await alternates(page), expected);
  }
  assert.deepEqual(await czechTexts(page), []);
});

test('the running English atlas shows no Czech text in any sidebar list', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/vesmir/');
  await page.waitForFunction(() => state.catalog.status === 'ready' && state.objects.length && state.constellations.items.length);
  for (const mode of ['photos', 'catalog', 'recommendations', 'solar']) {
    await page.locator(`[data-sidebar-mode="${mode}"]`).click();
    await page.waitForTimeout(300);
    assert.deepEqual(await czechTexts(page), [], mode);
  }
});

test('the atlas switch goes to the other language and back and keeps the open conditions', async (t) => {
  for (const width of [390, 1280]) {
    const page = await sitePage(t, width);
    await page.goto(base + 'vesmir/');
    await page.locator('.view-tabs [data-view-target="forecast"]').click();
    await page.locator('.topbar .lang-switch a[lang="en"]').click();
    await page.waitForURL(base + 'en/vesmir/#podminky');
    assert.equal(await page.locator('.topbar .lang-switch [aria-current]').innerText(), 'EN');
    assert.equal(await page.locator('#forecastView').isVisible(), true);
    await page.locator('.site-logo').click();
    await page.locator('.site-menu-jazyk a[lang="cs"]').click();
    await page.waitForURL(base + 'vesmir/#podminky');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});
