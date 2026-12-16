const {after, before, test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const docs = path.resolve(__dirname, '../docs');
const base = process.env.FINANCE_TEST_URL || 'https://finance.test/statistiky/finance/';
const data = require('../docs/statistiky/finance/finance-eu.json');
// Zobrazená přesnost podle katalogu (decimals): stejné pravidlo jako countryIndicators.format.
const metricOf = (code) => data.indicators.items.find((i) => i.code === code);
function fixed(item, v) {
  const d = item.decimals, x = d < 0 ? Math.round(v / 10 ** -d) * 10 ** -d : v;
  const text = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:Math.max(0, d), maximumFractionDigits:Math.max(0, d)}).format(x);
  return (/^-0(,0*)?$/.test(text) ? text.slice(1) : text).replace('-', '−');
}
let browser;
before(async () => { browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL}); });
after(async () => { await browser?.close(); });

async function readerPage(t, width = 1280, extra = {}) {
  const page = await browser.newPage({locale:'cs-CZ', viewport:{width, height:850}, ...extra});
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

async function open(t, fragment, width = 1280) {
  const page = await readerPage(t, width);
  await page.goto(base + '#' + fragment);
  await page.locator('#view:visible').waitFor();
  return page;
}

// Srovnání, časové řady a tabulky se přepínají jen hlavním menu (odkazy si nesou zvolený ukazatel).
async function mode(page, view) {
  await page.evaluate((v) => { location.hash = new URL(document.querySelector('#finance-nav [data-view=' + v + ']').href).hash; }, view);
}

function tools(page, id) {
  return page.locator('#' + id + '-tools');
}

test('country sheets and chart drill-down use the same common observation and request only relevant data', async (t) => {
  const page = await readerPage(t, 390);
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  const metric = 'platby-domacnosti';
  const shared = data.years.filter((y) => ['CZ','IN'].every((c) => Number.isFinite(data.indicatorData[y]?.[c]?.[metric]?.[0]))).at(-1);
  await page.goto(new URL('../staty/#stat=CZ&tema=zdravi&porovnat=IN',base).href);
  const row = page.locator('#sheet-rows tr[data-code=' + metric + ']');
  await row.waitFor();
  assert.deepEqual(await row.locator('td strong').allTextContents(), ['CZ','IN'].map((c) => fixed(metricOf(metric), data.indicatorData[shared][c][metric][0])));
  assert.ok((await row.locator('td small').allTextContents()).includes(shared));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const sheets = requests.filter((p) => p.includes('/data/v1/staty/'));
  assert.equal(sheets.length, 2);
  assert.ok(sheets.every((p) => /\/staty\/(CZ|IN)\/zdravi\./.test(p)));
  // Cards now draw an EU27 median strip and lazily load the comparison file of each row
  // the reader can see (IntersectionObserver). Those requests must stay within the topic.
  const topicCodes = new Set(data.indicators.items.filter((i) => i.topic === 'zdravi').map((i) => i.code));
  const cardComparisons = requests.filter((p) => p.includes('/data/v1/srovnani/'));
  assert.ok(cardComparisons.every((p) => topicCodes.has(p.split('/').at(-1).replace(/\.[^.]+\.json$/, ''))), cardComparisons.join());
  assert.ok(cardComparisons.length < topicCodes.size + 1);
  // Řádek karty nabízí žebříček a časovou řadu ukazatele (návrh Kam dál); žebříček nese společný rok.
  const link = row.getByRole('link', {name:/^Žebříček států/});
  assert.ok((await link.getAttribute('href')).includes('rok=' + shared));
  await link.click();
  await page.locator('#view:visible').waitFor();
  assert.equal(await page.locator('#compare-year').inputValue(), shared);
  assert.equal(await page.locator('#compare-peer').inputValue(), 'IN');
  // The chart page starts with its own index.json; from there on only the chosen indicator is fetched.
  const chartRequests = requests.slice(requests.findLastIndex((p) => p.endsWith('/data/v1/index.json')));
  assert.equal(chartRequests.filter((p) => p.includes('/data/v1/srovnani/')).length, 1);
  assert.ok(requests.some((p) => p.includes('/srovnani/' + metric + '.')));
  assert.ok(!requests.some((p) => p.endsWith('/finance-eu.json')));
});

test('population pyramids compare the same year and scale on cards and graphs', async (t) => {
  const page = await readerPage(t, 390);
  const fmt = new Intl.NumberFormat('cs-CZ');
  const age = 25;
  const year = data.indicators.sources.WPP_AGE5.lastHistorical.toString();
  const params = 'stat=CZ&porovnat=IN&rok=' + year;
  const card = new URL('../staty/#tema=vek&' + params,base);
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  const totalOf = (geo) => Object.entries(data.indicatorData[year][geo])
    .filter(([code]) => code.startsWith('vek-muzi-') || code.startsWith('vek-zeny-')).reduce((sum,[,cell]) => sum + cell[0],0);
  // Country card: HTML pyramids with a shared percentage scale.
  await page.goto(card.href);
  await page.locator('.pyramid[data-geo=IN] .pyramid-band').first().waitFor();
  assert.deepEqual(await page.locator('.pyramid figcaption').allTextContents(), ['Česko · ' + year,'Indie · ' + year]);
  const ticks = await page.locator('.pyramid-ticks').allTextContents();
  assert.equal(ticks[0], ticks[1]);
  const shares = [];
  for (const geo of ['CZ','IN']) {
    const figure = page.locator('.pyramid[data-geo=' + geo + ']');
    assert.equal(await figure.locator('.pyramid-band').count(),21);
    const row = figure.locator('[data-age="' + age + '"]');
    await row.click();
    const value = data.indicatorData[year][geo]['vek-muzi-' + age][0];
    assert.ok((await figure.locator('output').textContent()).includes('muži ' + fmt.format(value)));
    shares.push(await row.locator('.pyramid-male i').evaluate((i) => parseFloat(i.style.width)) / (value / totalOf(geo)));
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.ok(Math.max(...shares) - Math.min(...shares) < .02);
  // Chart page: the new SVG pyramid (grafy/vek.js). It keeps one scale for both countries and for all
  // years of the slider, so its pixel scale differs from the card; what must hold is the same year,
  // the same 21 age bands, the same tick labels and the same pixels per percentage point for both countries.
  await page.goto(base + '#zobrazeni=srovnani&ukazatel=vek.vek-muzi-25&typ=pyramida&' + params);
  const chart = page.locator('#annual-visual svg.vek-pyramida');
  await chart.locator('.vek-radek[data-i="1"]').first().waitFor();
  assert.deepEqual(await chart.locator('.vek-nadpis').allTextContents(), ['Česko · ' + year,'Indie · ' + year]);
  assert.equal(await page.locator('#annual-visual .vek-rok').textContent(), year);
  const groups = chart.locator(':scope > g');
  const chartTicks = await groups.evaluateAll((gs) => gs.map((g) => [...g.querySelectorAll('.graf-mrizka text')].map((t) => t.textContent).join('|')));
  assert.equal(chartTicks[0], chartTicks[1]);
  const scales = [];
  for (const [i,geo] of ['CZ','IN'].entries()) {
    assert.equal(await chart.locator('.vek-radek[data-i="' + i + '"]').count(),21);
    const row = chart.locator('.vek-radek[data-i="' + i + '"][data-vek="' + age + '"]');
    const value = data.indicatorData[year][geo]['vek-muzi-' + age][0];
    assert.ok((await row.getAttribute('aria-label')).includes('muži ' + fmt.format(value)));
    // Bars come in male/female pairs from age 0 upwards; the male bar of age 25 is pair 25/5.
    const width = await groups.nth(i).evaluate((g, k) => Number(g.querySelectorAll(':scope > g[aria-hidden="true"]:not(.graf-mrizka) rect')[k * 2].getAttribute('width')), age / 5);
    scales.push(width / (value / totalOf(geo) * 100));
  }
  assert.ok(Math.abs(scales[0] / scales[1] - 1) < .001, scales.join());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.ok(requests.filter((p) => p.includes('/data/v1/srovnani/')).every((p) => p.includes('/vek-muzi-25.')));
  await page.goto(card.href.replace('rok=' + year, 'rok=' + data.years.at(-1)));
  if (Number(data.years.at(-1)) > Number(year)) {
    await page.locator('.pyramid[data-geo=CZ] p').filter({hasText:'chybí'}).waitFor();
    assert.equal(await page.locator('.pyramid-band').count(),0);
  }
});

test('world profiles show reported coverage and open the available budget year', async (t) => {
  const page = await readerPage(t);
  const url = new URL('../staty/#stat=BR&porovnat=NG&tema=demografie&rok=2024',base);
  await page.goto(url.href, {waitUntil:'domcontentloaded'});
  const people = page.locator('#sheet-rows tr[data-code=obyvatele] td strong');
  await people.first().waitFor();
  assert.deepEqual(await people.allTextContents(), ['BR','NG'].map((geo) => fixed(metricOf('obyvatele'), data.indicatorData['2024'][geo].obyvatele[0])));
  assert.equal(await page.locator('#stat option').count(),data.countries.length);

  const missing = data.countries.find((c) => c.hasBudget === false);
  if (missing) {
    url.hash = 'stat=' + missing.code + '&tema=demografie';
    await page.goto(url.href);
    await page.getByText(missing.name + ' · historické rozpočtové souhrny nedostupné', {exact:true}).waitFor();
    assert.equal(await page.locator('#sheet-links a[href*="zobrazeni=kniha"]').count(),0);
  }
  await page.goto(base + '#zobrazeni=kniha&stat=VE', {waitUntil:'domcontentloaded'});
  await page.locator('#view:visible').waitFor();
  const hasTotal = (y) => ['TR','TE'].some((key) => data.data[y]?.VE?.WEO?.[key]?.[1] != null);
  const year = hasTotal(data.defaultYear) ? data.defaultYear : [...data.years].reverse().find(hasTotal) || data.defaultYear;
  assert.equal(await page.locator('#year').inputValue(), year);
  await page.goto(base + '#zobrazeni=srovnani&ukazatel=demografie.obyvatele&stat=BR&rok=2024&typ=poradi');
  // The ranking is now an SVG (grafy/zebricek.js): one link per country row.
  const rows = page.locator('#annual-visual .zeb-graf a.zeb-radek[data-geo]');
  await rows.first().waitFor();
  assert.equal(await rows.count(), Object.values(data.indicatorData['2024']).filter((s) => s.obyvatele).length);
});

test('annual variants use shared filters and distinguish negative, missing and absolute values', async (t) => {
  const page = await open(t,'zobrazeni=srovnani&ukazatel=dluh.saldo-hdp&rok=2024&typ=poradi',390);
  const states = data.indicatorData['2024'];
  const available = data.countries.filter((c) => states[c.code]?.['saldo-hdp']);
  // The ranking, histogram and map are new SVG charts (grafy/zebricek.js, rozdeleni.js, mapa.js).
  const bars = page.locator('#annual-visual .zeb-graf a.zeb-radek[data-geo]');
  await bars.first().waitFor();
  assert.equal(await bars.count(),available.length);
  // Negative balances extend left of the zero line (positive bars all start on it).
  const starts = await bars.locator('.zeb-pruh').evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('x'))));
  const zero = Math.max(...starts);
  assert.equal(starts.filter((x) => x < zero - .01).length,available.filter((c) => states[c.code]['saldo-hdp'][0] < 0).length);
  assert.ok(starts.some((x) => x < zero - .01));
  // Tabulka pořadí (s filtry států) je ve výchozím stavu sbalená.
  await page.locator('#year-ranking > summary').click();
  await tools(page,'rank').getByLabel('Skupina států').selectOption('eu');
  await page.waitForFunction(() => document.querySelectorAll('#annual-visual .zeb-graf a.zeb-radek').length <= 27);
  assert.equal(await bars.count(),available.filter((c) => c.eu).length);
  await page.locator('#chart-types .chart-more summary').click();
  await page.locator('#chart-types [data-type=histogram]').click();
  const bins = page.locator('#annual-visual .roz-kos');
  await bins.first().waitFor();
  const counts = await bins.locator('.roz-pocet').evaluateAll((ts) => ts.map((t) => Number(t.textContent)));
  assert.equal(counts.reduce((sum,n) => sum+n,0),available.filter((c) => c.eu).length);
  const i = counts.findIndex((n) => n > 0);
  await bins.nth(i).click();
  assert.equal(await page.locator('#annual-visual .roz-staty a').count(),counts[i]);
  await page.locator('#chart-types [data-type=mapa]').click();
  const shapes = page.locator('#annual-visual .mapa-svg a[data-geo]');
  await shapes.and(page.locator('[data-geo=CZ]')).waitFor();
  assert.equal(await shapes.count(),27);
  await page.locator('#compare-item').selectOption('prijmy-hdp');
  await page.waitForFunction(() => document.querySelector('#compare-metric [data-term-code=prijmy-hdp]') && document.querySelector('#annual-visual .mapa-svg'));
  const missing = data.countries.filter((c) => c.eu && states[c.code]?.['prijmy-hdp'] == null);
  assert.equal(await page.locator('#annual-visual .mapa-svg a.mapa-chybi[data-geo]').count(),missing.length);
  // Na úzkém displeji je nastavení grafu sbalené.
  await page.locator('#annual-visual details.graf-nastaveni:not([open]) > summary').first().click();
  await page.locator('#annual-visual .graf-prepinac[aria-label="Výřez"] a').filter({hasText:'Evropa'}).click();
  await page.locator('#annual-visual .mapa-svg a[data-geo=EL][href*="vyrez=evropa"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#compare-peer').value === 'EL');
  assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('vyrez'),'evropa');
  await page.goto(base+'#zobrazeni=srovnani&rok=2024&ukazatel=demografie.obyvatele&typ=mapa');
  await page.locator('.mapa-kruh').first().waitFor();
  const radii = await page.locator('.mapa-kruh').evaluateAll((cs) => Object.fromEntries(cs.map((c) =>
    [c.parentNode.dataset.kod,c.r.baseVal.value])));
  // Circle area is proportional to population; radii are now rounded to 0.1 px, hence the rounding tolerance.
  const ratio = radii.IN/radii.DE, exact = Math.sqrt(states.IN.obyvatele[0]/states.DE.obyvatele[0]);
  assert.ok(Math.abs(ratio - exact) <= ratio * (.05/radii.IN + .05/radii.DE), radii.IN + '/' + radii.DE);
  await page.goto(base+'#zobrazeni=srovnani&rok=2026&ukazatel=dluh.dluh-hdp&typ=histogram');
  await page.locator('#annual-visual .roz-kos').first().waitFor();
  const count2026 = Object.values(data.indicatorData['2026']).filter((r) => r['dluh-hdp']).length;
  assert.equal(await page.locator('#annual-visual .roz-kos .roz-pocet').evaluateAll((ts) => ts.reduce((sum,t) => sum+Number(t.textContent),0)),count2026);
});

test('scatter chooses a jointly reported year and grouped columns keep individual observations', async (t) => {
  const page = await open(t,'zobrazeni=srovnani&stat=CZ&porovnat=IN&ukazatel=ekonomika.hdp-obyvatele&typ=body',320);
  const year = Object.keys(data.indicatorData).sort().reverse().find((y) => ['CZ','IN'].every((c) =>
    data.indicatorData[y][c]?.doziti && data.indicatorData[y][c]?.['hdp-obyvatele']));
  assert.equal(await page.locator('#compare-year').inputValue(),year);
  await page.locator('.scatter-values summary').click();
  const pairs = await csv(page,'scatter-csv');
  assert.equal(pairs.length,Object.values(data.indicatorData[year]).filter((r) => r.doziti && r['hdp-obyvatele']).length);
  // The scatter CSV now has the columns Rok; Kód; Stát; x; y; Oblast.
  const india = pairs.find((r) => JSON.parse(r[1]) === 'IN');
  assert.equal(JSON.parse(india[2]),'Indie');
  assert.ok(Math.abs(Number(india[4].replace(',','.'))-data.indicatorData[year].IN.doziti[0]) < 1e-8);
  await page.locator('#scatter-item').selectOption('plodnost');
  // The axis term buttons moved from the axis title to the sources under „Jak číst graf · zdroje“.
  await page.locator('#debt-scatter details').filter({has:page.locator('#scatter-sources')}).locator('summary').click();
  await page.locator('#scatter-sources [data-term-code=plodnost]').click();
  assert.match(await page.locator('#term-title').textContent(),/plodnost/i);
  await page.keyboard.press('Escape');
  await page.goto(base+'#zobrazeni=vyvoj&stat=CZ&porovnat=IN&od=2019&do=2021&ukazatel=ekonomika.rust-hdp&rada=sloupce');
  // Grouped columns are now rect.trend-bar[data-kind]; the year is in each bar's <title>.
  const series = page.locator('#trend-drawing rect.trend-bar');
  await series.first().waitFor();
  assert.equal(await series.count(),6);
  const value = async (year,key) => series.and(page.locator('[data-kind="'+key+'"]')).filter({has:page.locator('title', {hasText:' · '+year+' · '})}).getAttribute('y');
  assert.ok(Number(await value('2020','primary')) > Number(await value('2021','primary')));
  await page.locator('#trend-year').selectOption('2020');
  assert.match(await page.locator('#trend-stats .trend-stat:first-child strong').textContent(),/^[-−]/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
});

test('population and COFOG compositions preserve their totals and expose the underlying values', async (t) => {
  const page = await open(t,'zobrazeni=srovnani&rok=2024&stat=CZ&ukazatel=demografie.seniori&typ=skladba');
  // Age composition is now an SVG stacked bar per country (grafy/vek.js); segment widths share one 0–100 % axis.
  const czech = page.locator('#annual-visual svg.vek-skladba a[data-geo=CZ]');
  await czech.waitFor();
  const groups = await czech.evaluate((a) => {
    const ticks = [...a.ownerSVGElement.querySelectorAll('.graf-mrizka line')].map((l) => Number(l.getAttribute('x1')));
    const x0 = Math.min(...ticks), x100 = Math.max(...ticks);
    const starts = [...a.querySelectorAll('rect[fill^="rgb"]')].map((r) => Number(r.getAttribute('x')));
    return starts.map((x, i) => ((starts[i + 1] ?? x100) - x) / (x100 - x0) * 100);
  });
  assert.equal(groups.length,3);
  for (const [i,key] of ['deti','vek-15-64','seniori'].entries()) assert.ok(Math.abs(groups[i]-data.indicatorData['2024'].CZ[key][0]) < .0001);
  // COFOG composition (grafy/vydaje.js): by design six named functions plus one "Ostatní účely" slice
  // per ring (the old ring had five circles), and a table with all ten functions instead of the details list.
  await page.goto(base+'#zobrazeni=srovnani&rok=2024&stat=CZ&ukazatel=ucel.GF07&typ=prstenec');
  const slices = page.locator('#annual-visual svg.vyd-slozeni a.vyd-znacka[aria-label^="Česko · "]');
  await slices.first().waitFor();
  assert.equal(await slices.count(),7);
  const percent = (s) => Number(s.replace(/[^\d,]/g,'').replace(',','.'));
  const shares = (await slices.evaluateAll((as) => as.map((a) => a.getAttribute('aria-label')))).map(percent);
  assert.ok(Math.abs(shares.reduce((a,b) => a+b,0) - 100) < .05);
  const highlighted = await page.locator('#annual-visual svg.vyd-slozeni a.vyd-znacka.je-zvyrazneny[aria-label^="Česko · "]').getAttribute('aria-label');
  assert.match(highlighted,/Zdravotnictví/);
  const rows = page.locator('#annual-visual .vyd-tabulka tbody tr');
  assert.equal(await rows.count(),10);
  const table = await rows.evaluateAll((trs) => trs.map((tr) => [tr.classList.contains('je-ostatni'), tr.cells[1].textContent, tr.cells[0].textContent]));
  assert.ok(Math.abs(table.reduce((sum,[,v]) => sum+percent(v),0) - 100) < .05);
  assert.equal(percent(table.find(([,,name]) => name.includes('Zdravotnictví'))[1]),percent(highlighted));
  const rest = table.filter(([other]) => other).reduce((sum,[,v]) => sum+percent(v),0);
  assert.ok(Math.abs(rest - shares.at(-1)) < .02);
  await page.locator('#compare-country').selectOption('IN');
  await page.locator('#annual-visual p').filter({hasText:'chybí'}).waitFor();
  assert.equal(await page.locator('#annual-visual .vyd-znacka').count(),0);
});

async function csv(page, id = 'csv') {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#' + id).click()]);
  const text = await fs.readFile(await file.path(), 'utf8');
  const [head, ...lines] = text.trim().split('\r\n');
  return Object.assign(lines.map((line) => line.split(';')), {header:head.split(';').map((cell) => JSON.parse(cell))});
}

test('all country indicators keep their own scale, unit, period, EU median and source in both views', async (t) => {
  const page = await open(t, 'srovnani');
  const clean = (s) => s.replace(/\s/g,' ');
  const members = data.countries.filter((c) => c.eu);
  for (const item of data.indicators.items) {
    const key = item.topic + '.' + item.code;
    // Prefer 2024. Otherwise take the latest year with a Czech observation (some series end earlier for Czechia).
    const czech = (y) => Number.isFinite(data.indicatorData[y]?.CZ?.[item.code]?.[0]);
    const requestedYear = item.years.includes('2024') && czech('2024') ? '2024' : [...item.years].reverse().find(czech) || item.years.at(-1);
    await page.evaluate(([k,y]) => { location.hash = 'zobrazeni=srovnani&stat=CZ&rok=' + y + '&ukazatel=' + k; }, [key,requestedYear]);
    await page.waitForFunction((code) => document.querySelector('#compare-item').value === code &&
      !document.querySelector('#year-ranking').hidden, item.code);
    const year = await page.locator('#compare-year').inputValue();
    assert.equal(year,requestedYear);
    const value = (geo) => data.indicatorData[year]?.[geo]?.[item.code]?.[0];
    const values = members.map((c) => value(c.code)).filter(Number.isFinite).sort((a,b) => a-b);
    const median = (values[Math.floor(values.length/2)] + values[Math.floor((values.length-1)/2)]) / 2;
    const unit = item.unit.startsWith('%') ? '%' : item.unit;
    // Some series (adult literacy) are not reported by Czechia or any EU member.
    const shown = (v) => Number.isFinite(v) ? clean(fixed(item, v) + (/^(bezrozměrný|index )/.test(unit) ? '' : ' ' + unit)) : '—';
    assert.equal(clean(await page.locator('#compare-primary-value').textContent()),shown(value('CZ')),key);
    assert.equal(clean(await page.locator('#compare-peer-value').textContent()),shown(median),key);
    // Za jednotkou může následovat příznak, její vysvětlení, směr a referenční hranice (hranice.js).
    assert.ok((await page.locator('#compare-unit').textContent()).startsWith('Jednotka · ' + item.unit),key);
    await page.locator('#compare-metric button').click();
    assert.equal(await page.locator('#term-detail').textContent(),item.detail);
    assert.match(await page.locator('#term-guide').getAttribute('href'),/^https:\/\//);
    await page.keyboard.press('Escape');
    await mode(page,'vyvoj');
    await page.locator('#trend-panel:visible').waitFor();
    assert.equal(await page.locator('#trend-columns th').last().textContent(),'Rozdíl (' + (unit === '%' ? 'p. b.' : unit) + ')');
    assert.deepEqual(await page.locator('#trend-from option').evaluateAll((opts) => [opts[0].value,opts.at(-1).value]),
      [item.years[0],item.years.at(-1)]);
    // The trend readout is now generated per series inside #trend-stats (first = selected country).
    assert.equal(clean(await page.locator('#trend-stats .trend-stat:first-child strong').textContent()),shown(value('CZ')),key);
  }
});

test('debt pairs, country trails and fiscal periods reflect the underlying observations', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&stat=CZ&rok=2024&ukazatel=dluh.dluh-hdp&typ=body',390);
  const hasPair = (record) => record?.['dluh-hdp'] && record?.['uroky-prijmy'];
  const points = data.countries.filter((c) => c.eu && hasPair(data.indicatorData['2024'][c.code]));
  // The rebuilt scatter keeps hidden (display:none) marks for countries without a pair in the shown year,
  // so that the marks can move between years; only the visible marks are observations.
  assert.equal(await page.locator('#scatter-plot a.bod:visible').count(),points.length);
  await page.locator('#scatter-DE').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#compare-country').value === 'DE');
  assert.match(await page.locator('#scatter-readout').textContent(),/Německo.*2024/);
  // The country trail is now a path with one dot per earlier year; the shown year is the country's own mark.
  assert.equal(await page.locator('#scatter-plot .draha-hlavni circle').count() + 1,Object.entries(data.indicatorData)
    .filter(([y,c]) => y <= '2024' && hasPair(c.DE)).length);
  await page.locator('#scatter-scope').selectOption('svet');
  await page.locator('#scatter-US').waitFor();
  await page.locator('#compare-country').selectOption('IN');
  await page.locator('#compare-metric button').click();
  assert.match(await page.locator('#term-values').textContent(),/duben 2024 – březen 2025/);
  assert.match(await page.locator('#term-values').textContent(),/regionální vlády/);
  await page.keyboard.press('Escape');
  await page.locator('#compare-item').selectOption('uroky-prijmy');
  await page.waitForFunction(() => document.querySelector('#compare-metric button').dataset.termCode === 'uroky-prijmy');
  assert.equal(await page.locator('#compare-primary-value').textContent(),'—');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});

test('nonpercentage indicators export selected countries and time series with the correct units and missing values', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&stat=IN&rok=2024&ukazatel=zdravi.doziti',320);
  await mode(page,'tabulky');
  await page.locator('.comparison.table-mode:visible').waitFor();
  assert.ok(await page.locator('#compare-scale').isHidden());
  assert.equal(await page.locator('#compare-section option').count(),Object.keys(data.indicators.topics).length);
  await tools(page,'rank').getByLabel('Hledat stát').fill('indie');
  const [record] = await csv(page,'chart-csv');
  assert.equal(JSON.parse(record[1]),'IN');
  assert.equal(JSON.parse(record[6]),'let');
  assert.equal(Number(record[5].replace(',','.')),Number(data.indicatorData['2024'].IN.doziti[0].toFixed(8)));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mode(page,'vyvoj');
  await page.locator('#trend-panel:visible').waitFor();
  assert.ok(await page.locator('#gfs-note').isHidden());
  const times = await csv(page,'chart-csv');
  // The time-series CSV now carries status and source columns per series; look the unit columns up by name.
  const unitColumns = ['Jednotka','Jednotka rozdílu'].map((name) => times.header.indexOf(name));
  assert.ok(unitColumns.every((i) => i >= 0));
  assert.ok(times.every((r) => unitColumns.every((i) => JSON.parse(r[i]) === 'let')));
  assert.equal(JSON.parse(times.at(-1)[0]),data.indicators.items.find((i) => i.code === 'doziti').years.at(-1));
  await mode(page,'tabulky');
  await page.locator('#return-budget a').click();
  await page.locator('#tables:visible').waitFor();
  await page.locator('#table-topics a').click();
  await page.locator('.comparison.table-mode:visible').waitFor();
  assert.equal(await page.locator('#compare-item').inputValue(),'dluh-hdp');
});

test('ranking filters its marks while keeping full-catalogue ranks and the EU median', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&stat=CZ&rok=2024&ukazatel=kryti.TR');
  const list = tools(page, 'rank');
  // Tabulka pořadí je ve výchozím stavu sbalená.
  await page.locator('#year-ranking > summary').click();
  // Státy bez údaje jsou sloučené do jednoho řádku „Bez údaje (n): …“; pro porovnání je rozepíšeme po státech.
  const countryRows = () => page.locator('#compare-ranking tr').evaluateAll((rs) =>
    rs.flatMap((r) => r.classList.contains('rank-missing')
      ? [...r.cells[1].querySelectorAll('span')].map((s) => ({rank:'—', name:s.textContent.replace(/, $/, ''), value:'—'}))
      : [{rank:r.cells[0].textContent, name:r.cells[1].textContent, value:r.cells[2].textContent}]));
  const original = await countryRows();
  const missingCount = original.filter((r) => r.value === '—' && r.name !== 'Česko').length;
  assert.equal(await page.locator('#compare-ranking tr.rank-missing').count(), missingCount ? 1 : 0);
  assert.match(await page.locator('#year-ranking > summary').textContent(), /^Pořadí států \(\d+ s údajem/);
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

test('World Bank and UN topics appear in the topic select, on cards with three-decimal indices and in comparisons', async (t) => {
  const page = await readerPage(t, 390);
  const metric = 'hdi';
  const year = data.indicators.items.find((i) => i.code === metric).years.filter((y) =>
    ['CZ','NG'].every((c) => Number.isFinite(data.indicatorData[y]?.[c]?.[metric]?.[0]))).at(-1);
  await page.goto(new URL('../staty/#stat=CZ&tema=spolecnost&porovnat=NG',base).href);
  const row = page.locator('#sheet-rows tr[data-code=' + metric + ']');
  await row.waitFor();
  assert.deepEqual(await row.locator('td strong').allTextContents(), ['CZ','NG'].map((c) => fixed(metricOf(metric), data.indicatorData[year][c][metric][0])));
  const topics = await page.locator('#tema option').evaluateAll((o) => o.map((x) => x.value));
  for (const topic of ['vzdelavani','prostredi','spolecnost']) assert.ok(topics.includes(topic), topic);
  for (const code of ['gini','vrazdy','zeny-parlament']) assert.equal(await page.locator('#sheet-rows tr[data-code=' + code + ']').count(), 1);
  await page.goto(base + '#zobrazeni=srovnani&ukazatel=prostredi.co2&stat=CZ&typ=poradi');
  await page.locator('#view:visible').waitFor();
  // Topics are no longer menu entries: the menu lists only browsing modes and the topic is chosen inside the view.
  assert.equal(await page.locator('#finance-nav [data-topic]').count(), 0);
  assert.equal(await page.locator('#finance-nav [aria-current="page"]').textContent(), 'Srovnání států');
  assert.equal(await page.locator('#compare-section').inputValue(), 'prostredi');
  assert.ok(await page.locator('#compare-section option[value=prostredi]').count() === 1);
  assert.match(await page.locator('#view').innerText(), /Emise CO₂ na obyvatele/);
});

// ---------- Pohled Mapa světa a příběhy na mapě ----------

test('map view opens from the menu with the map family only, a country link and the indicator carried over', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&ukazatel=zdravi.doziti&stat=CZ&typ=poradi');
  const menuMapa = page.locator('#finance-nav [data-view=mapa]');
  const cil = new URLSearchParams(new URL(await menuMapa.getAttribute('href'), base).hash.slice(1));
  assert.equal(cil.get('zobrazeni'), 'mapa');
  assert.equal(cil.get('ukazatel'), 'zdravi.doziti');
  assert.equal(cil.get('stat'), 'CZ');
  await mode(page, 'mapa');
  await page.locator('.mapa-svg a[data-kod=CZ]').first().waitFor();
  assert.equal(await menuMapa.getAttribute('aria-current'), 'page');
  assert.deepEqual(await page.locator('#finance-nav [aria-current="page"]').allTextContents(), ['Mapa světa']);
  assert.equal(await page.locator('#compare-item').inputValue(), 'doziti');
  const typy = await page.locator('#chart-types a[data-type]').evaluateAll((as) => as.map((a) => a.dataset.type));
  assert.ok(typy.includes('mapa'), typy.join());
  assert.ok(!typy.some((typ) => ['poradi', 'histogram', 'osa', 'body'].includes(typ)), typy.join());
  const odkaz = new URLSearchParams(new URL(await page.locator('.mapa-svg a[data-kod=DE]').first().getAttribute('href'), base).hash.slice(1));
  assert.equal(odkaz.get('zobrazeni'), 'mapa');
  assert.equal(odkaz.get('porovnat'), 'DE');
});

test('direct #mapa address marks the menu item and draws the map', async (t) => {
  const page = await open(t, 'mapa');
  await page.locator('.mapa-svg a[data-kod]').first().waitFor();
  assert.equal(await page.locator('#finance-nav [data-view=mapa]').getAttribute('aria-current'), 'page');
  assert.ok(await page.locator('.mapa-svg a[data-kod]').count() > 100);
  assert.equal(await page.locator('.mapa-pribehy-tlacitko').count(), 1);
});

test('map stories open from the menu, show a caption card and step through prev/next', async (t) => {
  const page = await open(t, 'zobrazeni=mapa&ukazatel=zdravi.doziti');
  const tlacitko = page.locator('.mapa-pribehy-tlacitko');
  await tlacitko.waitFor();
  assert.equal(await page.locator('.mapa-pribeh-karta').count(), 0);
  await tlacitko.click();
  assert.equal(await tlacitko.getAttribute('aria-expanded'), 'true');
  const polozky = page.locator('.mapa-pribehy-seznam a');
  assert.ok(await polozky.count() >= 4 && await polozky.count() <= 6);
  await polozky.first().click();
  const karta = page.locator('.mapa-pribeh-karta');
  await karta.waitFor();
  await page.waitForFunction(() => document.querySelector('#compare-item').value === 'inflace');
  assert.match(await karta.locator('.mapa-pribeh-poradi').textContent(), /^Příběh 1 z \d$/);
  assert.match(await karta.locator('.mapa-pribeh-zdroj').textContent(), /Spotřebitelská inflace · rok 2022/);
  assert.equal(await page.locator('.mapa-cas-vyber select').inputValue(), '2022');
  assert.equal(await page.locator('#finance-nav [aria-current="page"]').textContent(), 'Mapa světa');
  await karta.getByRole('link', {name:/^Další příběh: /}).click();
  await page.waitForFunction(() => document.querySelector('.mapa-pribeh-poradi')?.textContent.startsWith('Příběh 2 '));
  assert.equal(await page.locator('.mapa-cas-vyber select').inputValue(), '2023');
  await page.locator('.mapa-pribeh-karta').getByRole('link', {name:/^Předchozí příběh: /}).click();
  await page.waitForFunction(() => document.querySelector('.mapa-pribeh-poradi')?.textContent.startsWith('Příběh 1 '));
  await page.locator('.mapa-pribeh-karta').getByRole('link', {name:'Zavřít příběh'}).click();
  await page.waitForFunction(() => !new URLSearchParams(location.hash.slice(1)).has('pribeh'));
  // Pohled se po změně adresy překreslí; tlačítko existuje i ve starém DOM, proto čekej na zmizení karty.
  await page.waitForFunction(() => !document.querySelector('.mapa-pribeh-karta'));
  await page.locator('.mapa-pribehy-tlacitko').waitFor();
  assert.equal(await page.locator('.mapa-cas-vyber select').inputValue(), '2022');
});

test('map story captions quote numbers computed from the comparison data', async () => {
  const vm = require('node:vm');
  const fsSync = require('node:fs');
  const v1 = path.join(docs, 'statistiky/data/v1');
  const katalog = JSON.parse(fsSync.readFileSync(path.join(v1, JSON.parse(fsSync.readFileSync(path.join(v1, 'index.json'))).catalog)));
  const jmena = new Map(katalog.countries.map((c) => [c.code, c.name]));
  const eu = new Set(katalog.countries.filter((c) => c.eu).map((c) => c.code));
  const rada = (kod) => {
    const soubor = fsSync.readdirSync(path.join(v1, 'srovnani')).find((f) => f.startsWith(kod + '.') && f.endsWith('.json'));
    const roky = JSON.parse(fsSync.readFileSync(path.join(v1, 'srovnani', soubor))).years;
    return (rok) => new Map(Object.entries(roky[rok] || {}).filter(([, v]) => Number.isFinite(v?.[0])).map(([k, v]) => [k, v[0]]));
  };
  const kontext = {StatGrafy:{mapa:{rozsir() {}}}};
  vm.runInNewContext(fsSync.readFileSync(path.join(docs, 'statistiky/finance/grafy/mapa-pribehy.js'), 'utf8'), kontext);
  const pribehy = new Map(kontext.StatGrafy.mapa.pribehy.map((p) => [p.id, p]));
  assert.ok(pribehy.size >= 4 && pribehy.size <= 6);
  const f1 = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:1, maximumFractionDigits:1});
  const cislo = (v) => f1.format(v).replace('-', '−');
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const euHodnoty = (m) => [...m].filter(([k]) => eu.has(k));
  const sestupne = (m) => [...m].sort((a, b) => b[1] - a[1]);
  const obsahuje = (id, ...casti) => { for (const c of casti) assert.ok(pribehy.get(id).text.includes(c), id + ': „' + c + '“ v „' + pribehy.get(id).text + '“'); };
  const kat = katalog.indicators.items;
  for (const p of pribehy.values()) {
    const [, kod] = p.ukazatel.split('.');
    const ukazatel = kat.find((i) => i.code === kod);
    assert.ok(ukazatel?.years.includes(p.rok), p.id);
    assert.equal(ukazatel.name, p.nazevUkazatele, p.id);
  }

  const inflace = rada('inflace');
  const i21 = euHodnoty(inflace('2021')), i22 = euHodnoty(inflace('2022')), i23 = euHodnoty(inflace('2023'));
  assert.equal(i22.length, 27);
  obsahuje('inflace-2022', cislo(median(i21.map((e) => e[1]))) + ' % v roce 2021', 'na ' + cislo(median(i22.map((e) => e[1]))) + ' %',
    ...sestupne(i22).slice(0, 3).map(([k, v]) => jmena.get(k) + ' ' + cislo(v) + ' %'), i22.filter((e) => e[1] >= 10).length + ' z 27 států EU');
  obsahuje('inflace-2023', 'klesl na ' + cislo(median(i23.map((e) => e[1]))) + ' %', ...sestupne(i23).slice(0, 4).map(([k, v]) => jmena.get(k) + ' ' + cislo(v) + ' %'));

  const dluh = euHodnoty(rada('dluh-hdp')('2025'));
  assert.equal(dluh.length, 27);
  const [prvni, druhy] = sestupne(dluh);
  obsahuje('dluh-2025', dluh.filter((e) => e[1] > 60).length + ' z 27 států EU', 'pět z nich', jmena.get(prvni[0]) + ' (' + cislo(prvni[1]) + ' %)',
    jmena.get(druhy[0]) + ' (' + cislo(druhy[1]) + ' %)', 'Česko má ' + cislo(new Map(dluh).get('CZ')) + ' %');
  assert.equal(dluh.filter((e) => e[1] > 100).length, 5);

  const doziti = rada('doziti'), d19 = doziti('2019'), d21 = doziti('2021');
  const pokles = [...d21].filter(([k]) => d19.has(k)).map(([k, v]) => [k, v - d19.get(k)]).sort((a, b) => a[1] - b[1]);
  assert.equal(pokles.length, jmena.size);
  const [bo, py, mx] = pokles;
  assert.deepEqual([bo[0], py[0], mx[0]], ['BO', 'PY', 'MX']);
  obsahuje('doziti-2021', 've ' + pokles.filter((e) => e[1] < 0).length + ' ze ' + pokles.length + ' států', 'z ' + cislo(d19.get('BO')) + ' na ' + cislo(d21.get('BO')) + ' roku',
    'o ' + cislo(-py[1]), 'o ' + cislo(-mx[1]) + ' roku', 'Česko ztratilo ' + cislo(d19.get('CZ') - d21.get('CZ')) + ' roku');

  const rust = rada('rust-populace')('2024');
  const vzestupne = sestupne(rust).reverse();
  obsahuje('populace-2024', 've ' + vzestupne.filter((e) => e[1] < 0).length + ' ze ' + rust.size + ' států', 'v ' + euHodnoty(rust).filter((e) => e[1] < 0).length + ' státech EU',
    ...vzestupne.slice(0, 3).map(([k, v], i) => (i === 0 ? jmena.get(k) : '') + ' (' + cislo(v) + ' %)'));
  const nejvic = sestupne(rust);
  // Jen státy Perského zálivu (výřez Blízký východ); Katar je zároveň nejrychlejší ze všech.
  const zaliv = sestupne(new Map(['QA', 'AE', 'SA', 'OM', 'KW', 'BH'].filter((k) => rust.has(k)).map((k) => [k, rust.get(k)])));
  assert.equal(nejvic[0][0], 'QA');
  assert.deepEqual(zaliv.slice(0, 4).map(([k]) => k), ['QA', 'AE', 'SA', 'OM']);
  obsahuje('populace-zaliv-2024', 'Katar (' + cislo(rust.get('QA')) + ' %)', ...zaliv.slice(1, 4).map(([, v]) => ' (' + cislo(v) + ' %)'),
    'v Kuvajtu jen o ' + cislo(rust.get('KW')) + ' %', 've ' + nejvic.filter((e) => e[1] > 2.5).length + ' ze ' + rust.size + ' států');
  assert.ok(!/Čad/.test(pribehy.get('populace-zaliv-2024').text));
});

// Řádek „kde jsem“ (kde-jsem.js) a hledání ukazatele a státu (hledani.js) jen mění parametry adresy.
test('breadcrumb names the shown indicator and the search picks an indicator or a state by keyboard', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&ukazatel=zdravi.doziti&stat=DE&rok=2024');
  const crumbs = page.locator('#kde-jsem li');
  await page.waitForFunction(() => /Německo/.test(document.querySelector('#kde-jsem')?.textContent || ''));
  assert.deepEqual((await crumbs.allTextContents()).map((s) => s.trim()),
    ['Statistiky', 'Srovnání států', 'Zdraví', 'Naděje dožití při narození · Německo · 2024']);
  assert.match(await page.locator('#kde-jsem a', {hasText:'Německo'}).getAttribute('href'), /staty\/#stat=DE&tema=zdravi$/);
  assert.equal(await page.locator('#kde-jsem [aria-current=page]').textContent(), 'Naděje dožití při narození');
  // Hledání bez diakritiky, výběr šipkou a Enterem.
  const field = page.getByRole('combobox', {name:'Najít ukazatel nebo stát'});
  await field.fill('nezamestnanost mladych');
  await page.locator('.hledani-volba').first().waitFor();
  assert.match(await page.locator('.hledani-volba').first().textContent(), /Míra nezaměstnanosti mladých/);
  await field.press('Enter');
  await page.waitForFunction(() => document.querySelector('#compare-item').value === 'nezamestnanost-mladych');
  let params = new URLSearchParams(new URL(page.url()).hash.slice(1));
  assert.deepEqual([params.get('zobrazeni'), params.get('ukazatel'), params.get('stat')], ['srovnani', 'prace.nezamestnanost-mladych', 'DE']);
  await field.fill('SVYCAR');
  await page.locator('.hledani-volba', {hasText:'Švýcarsko'}).waitFor();
  await field.press('ArrowDown');
  await field.press('ArrowUp');
  await field.press('Enter');
  await page.waitForFunction(() => document.querySelector('#compare-country').value === 'CH');
  params = new URLSearchParams(new URL(page.url()).hash.slice(1));
  assert.equal(params.get('ukazatel'), 'prace.nezamestnanost-mladych');
  await field.fill('xyzxyz');
  await page.getByText('Nic nenalezeno', {exact:false}).waitFor();
  assert.equal(await field.getAttribute('aria-expanded'), 'false');
});

test('ranking shows the selected country, keeps values by the bars and shortens long charts on phones', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&stat=CZ&rok=2024&ukazatel=dluh.dluh-hdp&typ=poradi');
  const cz = page.locator('#annual-visual .zeb-radek[data-geo=CZ]');
  await cz.waitFor();
  // Okno žebříčku je posunuté tak, aby byl vybraný stát vidět.
  const [list, row] = await Promise.all([page.locator('#annual-visual .zeb-seznam').boundingBox(), cz.boundingBox()]);
  assert.ok(row.y >= list.y && row.y + row.height <= list.y + list.height, 'Česko je v zobrazeném výřezu');
  // Hodnota stojí hned za koncem pruhu, ne v pevném sloupci u pravého okraje.
  const [bar, label] = await Promise.all([cz.locator('.zeb-pruh').boundingBox(), cz.locator('.zeb-hodnota').boundingBox()]);
  assert.ok(label.x >= bar.x + bar.width && label.x - (bar.x + bar.width) < 12);
  // Tabulka pořadí je sbalená a nastavení grafu shrnuté do jednoho řádku.
  assert.equal(await page.locator('#year-ranking').getAttribute('open'), null);
  assert.equal(await page.locator('#annual-visual details.graf-nastaveni[open]').count(), 0);

  // Telefon: bez vnitřního posuvu, prvních 20 států (a vybraný stát), zbytek na tlačítko.
  const phone = await readerPage(t, 375, {hasTouch:true, isMobile:true});
  for (const [type, rows] of [['poradi', '.zeb-radek[data-geo]'], ['zmena', 'svg.zm-svg [data-geo]'], ['teplo', '.tep-radek[data-geo]']]) {
    await phone.goto(base + '#zobrazeni=' + (type === 'teplo' ? 'vyvoj&rada=' : 'srovnani&typ=') + type + '&stat=CZ&ukazatel=dluh.dluh-hdp');
    const button = phone.locator('#annual-visual .graf-vsechny');
    await button.waitFor();
    const shown = await phone.locator('#annual-visual ' + rows).count();
    assert.ok(shown >= 20 && shown <= 22, type + ': ' + shown);
    assert.equal(await phone.locator('#annual-visual ' + rows + '[data-geo=CZ]').count(), 1);
    assert.equal(await phone.evaluate(() => [...document.querySelectorAll('#annual-visual *')].filter((e) =>
      e.scrollHeight > e.clientHeight + 2 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY)).length), 0);
    const total = Number((await button.textContent()).match(/\d+/)[0]);
    await button.click();
    await phone.waitForFunction(([sel, n]) => document.querySelectorAll('#annual-visual ' + sel).length === n, [rows, total]);
  }
});

test('color vocabulary: EU median is gray, heatmap defaults to quintiles and the mobile rank chart shows the latest year', async (t) => {
  const page = await open(t, 'zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp&rada=cara');
  await page.locator('#trend-drawing .trend-line[data-kind="median"]').first().waitFor();
  const slovnik = await page.evaluate(() => StatGrafy.slovnik);
  const css = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--barva-median').trim());
  assert.equal(slovnik.median, css);
  assert.notEqual(slovnik.median, slovnik.stat2);
  assert.notEqual(slovnik.pokles, slovnik.stat2);
  const median = await page.locator('#trend-drawing .trend-line[data-kind="median"]').first().evaluate((e) => getComputedStyle(e).stroke);
  const hex = (rgb) => '#' + rgb.match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  assert.equal(hex(median), slovnik.median);

  await page.evaluate(() => { location.hash = '#zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp&rada=teplo'; });
  await page.locator('.tep-trida').first().waitFor();
  // Výchozí škála jsou pětiny: legenda má pět tříd „od až do“.
  assert.equal(await page.locator('.tep-trida').filter({hasText:' až '}).count(), 5);

  const mobile = await open(t, 'zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp&rada=poradi-cas', 375);
  const posuv = mobile.locator('.bump-posuv');
  await posuv.waitFor();
  await mobile.waitForTimeout(100);
  const stav = await posuv.evaluate((e) => ({left:e.scrollLeft, max:e.scrollWidth - e.clientWidth}));
  assert.ok(stav.max > 0, 'graf je na telefonu širší než obrazovka');
  assert.ok(stav.left >= stav.max - 2, 'graf začíná u nejnovějšího roku');
  assert.equal(await mobile.locator('.bump-posun-napoveda').count(), 1);
});

test('chart frames share one layout: heading above settings, tight small-multiple axes and no dead CSV button', async (t) => {
  const page = await open(t, 'zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp&rada=nasobky');
  const panel = page.locator('#annual-visual');
  await panel.locator('.nas-svg').waitFor();
  // Společná osa končí kousek nad nejvyšší hodnotou, ne na dvojnásobku (dřív 400 % u dat do 210 %).
  const top = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.nas-znacka')]
    .map((e) => Number(e.textContent.replace(/\s/g, ''))).filter((v) => Number.isFinite(v) && v < 1900)));  // bez popisků roků
  const values = data.years.flatMap((y) => data.countries.filter((c) => c.eu).map((c) => data.indicatorData[y]?.[c.code]?.['dluh-hdp']?.[0])).filter(Number.isFinite);
  assert.ok(top >= Math.max(...values) * .7 && top <= Math.max(...values) * 1.25, 'nejvyšší značka ' + top + ' k maximu ' + Math.max(...values));
  for (const type of ['nasobky', 'teplo', 'poradi-cas']) {
    await page.evaluate((r) => { location.hash = 'zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp&rada=' + r; }, type);
    await panel.locator('.graf-nastaveni').first().waitFor();
    const order = await panel.evaluate((p) => {
      const h = p.querySelector('.visual-heading'), s = p.querySelector('.graf-nastaveni');
      return Boolean(h.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.equal(order, true, type + ': nadpis má být nad nastavením');
    assert.equal(await page.locator('#chart-csv').isVisible(), false, type + ': zakázané CSV tabulky se skryje');
  }
  await page.evaluate(() => { location.hash = 'zobrazeni=vyvoj&ukazatel=dluh.dluh-hdp'; });
  await page.locator('#chart-csv:visible').waitFor();
  assert.equal(await page.locator('#chart-csv').isEnabled(), true);
});

// ---------- Rozpočtová kniha: výchozí rok a měřítko ----------

test('budget book opens on the newest year with totals and converts amounts to % of GDP and per person', async (t) => {
  const latest = [...data.years].reverse().find((y) => data.data[y]?.CZ?.gov_10a_main?.TR);
  const page = await open(t, 'zobrazeni=kniha&stat=CZ');
  await page.locator('#TR .amount strong').waitFor();
  assert.equal(await page.locator('#year').inputValue(), latest);
  const revenue = data.data[latest].CZ.gov_10a_main.TR[1];
  const decimal = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:1, maximumFractionDigits:1});
  assert.equal(await page.locator('#TR .amount strong').textContent(), decimal.format(revenue / 1000));
  // Bez COFOG za nejnovější rok odkaz na složení výdajů vede na poslední rok s členěním.
  if (!data.data[latest].CZ.gov_10a_exp) assert.match(await page.locator('#book-chart').textContent(), new RegExp('za rok ' + latest));
  await page.locator('#book-measure').locator('a', {hasText:'% HDP'}).click();
  await page.waitForFunction((v) => document.querySelector('#TR .amount strong')?.textContent === v, decimal.format(data.indicatorData[latest].CZ['prijmy-hdp'][0])).catch(() => {});
  // Celek příjmů v % HDP je přesně ukazatel příjmy v % HDP.
  assert.equal(await page.locator('#TR .amount strong').textContent(), decimal.format(data.indicatorData[latest].CZ['prijmy-hdp'][0]));
  await page.locator('#book-measure').locator('a', {hasText:'Na obyvatele'}).click();
  const perPerson = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:0}).format(revenue / data.indicatorData[latest].CZ.obyvatele[0]);
  await page.waitForFunction((v) => document.querySelector('#TR .amount strong')?.textContent === v, perPerson).catch(() => {});
  assert.equal(await page.locator('#TR .amount strong').textContent(), perPerson);
  // Proužky podílu mají v obou stranách stejně dlouhou stopu (měřítko proužku je pro každou stranu vlastní).
  const widths = await page.locator('#ledger .mini-rule').evaluateAll((r) => [...new Set(r.map((e) => e.getBoundingClientRect().width))]);
  assert.equal(widths.length, 1);
});

test('country card explains the EU27 strip once and keeps value, trend and strip on one line', async (t) => {
  const page = await readerPage(t);
  await page.goto(new URL('../staty/#stat=CZ&tema=demografie',base).href);
  const row = page.locator('#sheet-rows tr[data-code=obyvatele]');
  await row.locator('.karta-pas svg').waitFor();
  assert.match(await page.locator('#karta-klic').textContent(), /medián EU27.*prostřední polovina/);
  const box = await row.boundingBox();
  assert.ok(box.height < 100, 'row height ' + box.height);
  assert.equal(await row.locator('.karta-spark text').count() >= 3, true);
});

test('graphs are one Tab stop with arrow keys, chart options are button groups and keep focus after redrawing', async (t) => {
  const page = await open(t, 'zobrazeni=srovnani&ukazatel=dluh.dluh-hdp');
  const graf = page.locator('#annual-visual svg.graf-hlavni');
  await graf.locator('a[data-zastavka]').first().waitFor({state:'attached'});
  assert.equal(await graf.locator('a[data-zastavka][tabindex="0"]').count(), 1);
  assert.ok(await graf.locator('a[data-zastavka][tabindex="-1"]').count() > 100);
  await graf.locator('a[tabindex="0"]').focus();
  await page.keyboard.press('End');
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /pořadí 130\./);
  assert.equal(await graf.locator('a[data-zastavka][tabindex="0"]').count(), 1);

  // Volby grafu nejsou navigace: skupina tlačítek s aria-pressed, mezerník je přepne a fokus zůstane na volbě.
  const cary = page.locator('#annual-visual [role=group][aria-label="Referenční čáry"]');
  assert.equal(await page.locator('#annual-visual nav').count(), 0);
  // Nastavení grafu je ve výchozím stavu sbalené; otevřít.
  await page.locator('#annual-visual details.graf-nastaveni > summary').click();
  const svet = cary.locator('a', {hasText:'Medián světa'});
  assert.equal(await svet.getAttribute('aria-pressed'), 'false');
  await svet.focus();
  await page.keyboard.press(' ');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-pressed') === 'true');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Medián světa');
  await page.locator('#annual-visual button[aria-label="Vyšší graf"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Vyšší graf');
});

test('summary table values are plain text and a narrow screen offers one column and a scroll hint', async (t) => {
  const page = await open(t, 'zobrazeni=tabulky', 375);
  await page.locator('#summary-body tr td').first().waitFor();
  assert.equal(await page.locator('#summary-body button').count(), 0);
  assert.ok(await page.locator('#summary-head [data-term-code]').count() >= 3);
  await page.locator('.posun-napoveda').waitFor();
  assert.match(await page.locator('.posun-napoveda').textContent(), /Výdaje, Saldo/);
  await page.locator('.sloupec-volba button', {hasText:'Saldo'}).click();
  assert.equal(await page.locator('#summary-body tr:first-child td:visible').count(), 1);
  await page.locator('.posun-napoveda').waitFor({state:'detached'});
});

// ---------- Líné načítání modulů grafů (grafy-moduly.js) ----------

test('chart modules load only when needed and the module list matches the registered chart types', async (t) => {
  const page = await readerPage(t);
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  // Kniha nekreslí žádný z grafů srovnání: stáhne jen vlastní grafy knihy (kniha-grafy), žádný modul ani jeho styl.
  await page.goto(base + '#zobrazeni=kniha&stat=CZ');
  await page.locator('#view:visible').waitFor();
  await page.waitForTimeout(600);
  assert.deepEqual(requests.filter((p) => p.includes('/finance/grafy/') && !p.endsWith('/rozdeleni.css') && !p.includes('/kniha-grafy.')), []);
  // Pohled Mapa stáhne jen rodinu map, ne grafy časových řad ani žebříček.
  await mode(page, 'mapa');
  await page.locator('.mapa-svg a[data-kod]').first().waitFor();
  await page.waitForTimeout(600);
  const loaded = requests.filter((p) => p.includes('/finance/grafy/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  assert.ok(loaded.includes('mapa.js') && loaded.includes('mapa-zaklad.js'), loaded.join());
  assert.ok(!loaded.some((f) => ['zebricek.js', 'heatmapa.js', 'vek.js', 'vydaje.js'].includes(f)), loaded.join());
  // Seznam modulů v index.html odpovídá typům, které moduly opravdu přihlásí (id i druh).
  const result = await page.evaluate(async () => {
    const list = JSON.parse(document.getElementById('grafy-moduly').textContent).moduly;
    const declared = Object.fromEntries(list.flatMap((m) => Object.entries(m.typy)));
    await StatGrafy.moduly.nacti(Object.keys(declared));
    const registered = Object.fromEntries([...StatGrafy.typy.values()].map((d) => [d.id, d.rada ? 'rada' : d.rodina === 'mapa' ? 'mapa' : 'rok']));
    return {declared, registered};
  });
  assert.deepEqual(result.registered, result.declared);
});

test('budget book: one GDP for both sides, rest row, per-side bar scale, equation and chapters', async (t) => {
  // Kostarika: příjmy − výdaje v % HDP musí dát saldo v % HDP (jedno HDP pro celý stát a rok).
  const cr = await open(t, 'zobrazeni=kniha&stat=CR&rok=2024&kniha-meritko=hdp');
  await cr.locator('#book-equation').waitFor();
  const num = (s) => Number(s.replace(/\s/g, '').replace('−', '-').replace(',', '.'));
  const [p, v, b] = await cr.locator('#book-equation strong').evaluateAll((e) => e.slice(0, 3).map((x) => x.textContent));
  assert.ok(Math.abs(num(p) - num(v) - num(b)) < 0.15, p + ' − ' + v + ' ≠ ' + b);
  // Daně z produktů: DPH a „Ostatní, bez rozpisu“ dají dohromady celek.
  const cz = await open(t, 'zobrazeni=kniha&stat=CZ&rok=2024&prijmy=D21REC');
  await cz.locator('#TR .ledger-rest').waitFor();
  const shares = await cz.locator('#TR .row-share').evaluateAll((e) => e.map((x) => Number(x.textContent.match(/([\d,]+) %/)[1].replace(',', '.'))));
  assert.ok(Math.abs(shares.reduce((a, c) => a + c, 0) - 100) < 0.3);
  // Rozkliknutí příjmů nemění měřítko proužků u výdajů.
  const scale = await cz.locator('#TE .bar-scale').textContent();
  const fresh = await open(t, 'zobrazeni=kniha&stat=CZ&rok=2024');
  assert.equal(await fresh.locator('#TE .bar-scale').textContent(), scale);
  for (const id of ['kniha-saldo', 'kniha-sto', 'kniha-dluh', 'kniha-evropa']) await fresh.locator('#' + id).waitFor();
  // Rok bez dat má vysvětlení a odkaz na poslední rok s údaji.
  const missing = data.years.find((y) => !data.data[y]?.CZ?.gov_10a_main?.TR && !data.data[y]?.CZ?.gov_10a_main?.TE);
  if (missing) {
    const empty = await open(t, 'zobrazeni=kniha&stat=CZ&rok=' + missing);
    await empty.locator('#book-empty a').waitFor();
  }
});
