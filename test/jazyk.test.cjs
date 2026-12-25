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

test('the English hub is in English and its tiles lead to the English sections', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/');
  assert.deepEqual(await page.locator('.gate h2').allInnerTexts(), ['Space', 'Portfolio', 'Statistics']);
  const links = await page.$$eval('.gate', (gates) => gates.map((g) => g.href));
  assert.deepEqual(links, [base + 'en/vesmir/', base + 'en/portfolio/', base + 'en/statistiky/']);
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
  assert.deepEqual(sections, [base + 'en/vesmir/', base + 'en/portfolio/', base + 'en/statistiky/']);
  await page.locator('.section-bar .lang-switch a[lang="cs"]').click();
  await page.waitForURL(base + 'portfolio/');
});

// Viditelné texty a popisky stránky bez vlastních jmen.
const czechTexts = (page) => page.evaluate(() => {
  const found = new Set();
  const check = (text) => { if (/[ěščřžýáíéúůťďň]/i.test(text.replace(/Matouš|Plzeň|Hradec Králové/g, ''))) found.add(text.trim()); };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('script, style')) check(walker.currentNode.data);
  for (const node of document.querySelectorAll(':is([title], [aria-label], [placeholder], [alt], [label], [aria-valuetext], [aria-roledescription], [aria-description]):not([lang="cs"])')) {
    for (const name of ['title', 'aria-label', 'placeholder', 'alt', 'label', 'aria-valuetext', 'aria-roledescription', 'aria-description']) check(node.getAttribute(name) || '');
  }
  for (const meta of document.querySelectorAll('meta[name="description"], meta[property^="og:"]')) check(meta.content);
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

// Statistiky: čtyři české stránky a jejich anglické protějšky nad stejnými skripty a daty.
const statistics = ['', 'finance/', 'staty/', 'o-datech/'];

test('every Statistics page declares its Czech and English version with hreflang', async (t) => {
  const page = await sitePage(t);
  await page.route('**/*.js*', (route) => route.abort());
  for (const name of statistics) {
    const cs = base + 'statistiky/' + name, en = base + 'en/statistiky/' + name;
    for (const [lang, address] of [['cs', cs], ['en', en]]) {
      await page.goto(address);
      assert.equal(await page.getAttribute('html', 'lang'), lang, address);
      assert.deepEqual(await alternates(page), [['cs', cs], ['en', en], ['x-default', cs]], address);
      const links = await page.$$eval('.rail-head .lang-switch a', (all) => all.map((a) => [a.lang, a.hreflang, a.href, a.getAttribute('aria-current')]));
      assert.deepEqual(links, [['cs', 'cs', cs, lang === 'cs' ? 'page' : null], ['en', 'en', en, lang === 'en' ? 'page' : null]], address);
    }
  }
});

test('Czech and English Statistics pages share ids, markup, styles and scripts', () => {
  // Jen anglické stránky mají překlad katalogu a slovník pojmy-en.js místo pojmy.js.
  const special = /(?:^|\/)(preklad-dat-en|pojmy(-en)?)\.js/;
  for (const name of statistics) {
    const read = (file) => {
      const html = fs.readFileSync(path.join(docs, file, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<script[^>]*src="([^"]*)"[^>]*><\/script>/g, (tag, src) => special.test(src) ? '' : tag);
      const all = (pattern) => [...html.matchAll(pattern)].map((m) => m[1] ?? m[0]);
      const local = (address) => new URL(address, base + file).href;
      return {
        ids:all(/\sid="([^"]+)"/g), tags:all(/<\/?[a-z][a-z0-9]*/g), data:all(/\s(?:data-[\w-]+|value|for|name|aria-(?:controls|labelledby|describedby))="[^"]*"/g).filter((a) => !a.includes('description')),
        scripts:all(/<script[^>]*src="([^"]*)"/g).map(local), styles:all(/<link rel="stylesheet" href="([^"]*)"/g).map(local),
        modules:all(/id="grafy-moduly">([\s\S]*?)<\/script>/g),
      };
    };
    const cs = read('statistiky/' + name), en = read('en/statistiky/' + name);
    for (const key of Object.keys(cs)) assert.deepEqual(en[key], cs[key], name + ' ' + key);
    assert.ok(cs.scripts.length && cs.styles.length);
  }
});

test('the English Statistics markup has no Czech text', async (t) => {
  const page = await sitePage(t);
  await page.route('**/*.js*', (route) => route.abort());
  for (const name of statistics) {
    await page.goto(base + 'en/statistiky/' + name);
    assert.deepEqual(await czechTexts(page), [], name);
  }
});

test('the running English Statistics show no Czech text', async (t) => {
  const page = await sitePage(t);
  const chart = (view, rest) => `finance/#zobrazeni=${view}&stat=CZ${rest}`;
  for (const address of [
    '', '#pr-stat=US&pr-ukazatel=doziti&pr-porovnat=JP', 'staty/', 'staty/#stat=US&tema=dluh&porovnat=CZ&karta-graf=dluh-hdp', 'staty/#stat=IN&tema=vek', 'staty/#stat=XX&tema=nic', 'o-datech/',
    chart('kniha', ''), chart('kniha', '&strana=TE'), chart('tabulky', ''), chart('tabulky', '&tabulka=ukazatele&ukazatel=dluh.dluh-hdp'),
    chart('srovnani', '&ukazatel=dluh.dluh-hdp&typ=poradi'), chart('srovnani', '&ukazatel=ucel.GF07&typ=prstenec'), chart('srovnani', '&ukazatel=vek&typ=pyramida'),
    chart('mapa', '&ukazatel=dluh.dluh-hdp'), chart('vyvoj', '&ukazatel=dluh.dluh-hdp'), chart('vyvoj', '&ukazatel=ekonomika.inflace&rada=teplo'),
  ]) {
    await page.goto('about:blank');
    await page.goto(base + 'en/statistiky/' + address);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    assert.deepEqual(await czechTexts(page), [], address);
  }
});

test('the Statistics switch goes to the other language and back and keeps the chart and the country', async (t) => {
  const page = await sitePage(t);
  const check = async (address, ready) => {
    await page.goto('about:blank');
    await page.goto(base + 'statistiky/' + address);
    await page.waitForFunction(ready);
    const hash = await page.evaluate(() => location.hash);
    for (const [lang, root] of [['en', 'en/statistiky/'], ['cs', 'statistiky/']]) {
      await page.locator(`.rail-head .lang-switch a[lang="${lang}"]`).click();
      await page.waitForURL((url) => url.href.startsWith(base + root + address.split('#')[0]));
      await page.waitForFunction(ready);
      assert.equal(await page.evaluate(() => location.hash), hash, lang + ' ' + address);
    }
  };
  await check('finance/#zobrazeni=srovnani&ukazatel=zdravi.doziti&stat=DE&typ=histogram',
    () => document.getElementById('compare-country')?.value === 'DE' && document.querySelector('#annual-visual[data-type="histogram"] svg'));
  await check('finance/#zobrazeni=mapa&ukazatel=ekonomika.inflace&stat=JP',
    () => document.getElementById('compare-country')?.value === 'JP' && document.querySelector('#annual-visual[data-type="mapa"] svg'));
  await check('staty/#stat=US&tema=zdravi&porovnat=FR', () => document.getElementById('stat')?.value === 'US' && !document.getElementById('country-sheet').hidden);
  await check('#pr-ukazatel=inflace&pr-stat=PL', () => document.getElementById('pr-stat')?.value === 'PL' && document.querySelector('#debt-chart svg'));
  await check('o-datech/#licence', () => document.getElementById('licence'));
});

test('the phone top bar fits the logo, the language switch and the menu side by side', async (t) => {
  for (const width of [320, 360, 390, 430]) {
    const page = await sitePage(t, width);
    for (const root of ['statistiky/', 'en/statistiky/']) for (const name of statistics) {
      await page.goto(base + root + name);
      await page.locator('.menu-toggle').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const boxes = await page.$$eval('.rail-head :is(.site-logo, #home, .lang-switch, .menu-toggle)', (all) => all.map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }));
      assert.equal(boxes.length, 4);
      boxes.forEach(([left, right], i) => assert.ok(left >= (boxes[i - 1]?.[1] ?? 0) && right <= width, `${width} ${root}${name} ${JSON.stringify(boxes)}`));
      if (width >= 360) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${root}${name}`);
    }
  }
});

test('the English search understands English names, synonyms and a country in the query', async (t) => {
  const page = await sitePage(t);
  await page.goto(base + 'en/statistiky/');
  const field = page.locator('#uvod-hledani input');
  for (const [query, first] of [['unemployment', 'Unemployment rate'], ['debt', 'Gross public debt'], ['life expectancy', 'Life expectancy at birth'],
    ['USA', 'United States'], ['United States', 'United States'], ['UK', 'United Kingdom'], ['Czech Republic', 'Czechia'], ['Turkey', 'Türkiye'],
    ['inflation in Germany', 'Inflation · Germany'], ['czech debt', 'Gross public debt · Czechia']]) {
    await field.fill(query);
    await page.waitForFunction((name) => document.querySelector('.hledani-volba .hledani-nazev')?.textContent === name, first, {timeout:5000})
      .catch(async () => assert.fail(query + ': ' + await page.locator('.hledani-volba').allInnerTexts()));
  }
  await field.fill('inflation in Germany');
  await field.press('Enter');
  await page.waitForURL(base + 'en/statistiky/finance/#zobrazeni=srovnani&ukazatel=ekonomika.inflace&stat=DE');
});
