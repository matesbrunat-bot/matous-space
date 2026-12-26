const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const docs = path.resolve(__dirname, "../docs");
const origin = "https://atlas.test";
const photos = require("../docs/data/objects.json");
const mime = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css", ".webp": "image/webp", ".woff2": "font/woff2" };
const now = "2026-11-30T01:30:00Z";
let browser;

before(async () => { browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL }); });
after(async () => { await browser?.close(); });

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { resolve, promise };
}

function forecast(url, fields) {
  const start = Date.parse("2026-11-29T00:00:00Z") / 1000;
  const time = Array.from({ length: 7 * 24 }, (_, i) => start + i * 3600);
  const hourly = { time };
  const models = url.searchParams.get("models").split(",");
  models.forEach((model, index) => {
    for (const [name, value] of Object.entries(fields(index))) {
      hourly[name + "_" + model] = time.map(() => value);
    }
  });
  return { hourly, timezone: "Europe/Prague" };
}

async function routedPage(t, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId: "Europe/Prague", locale: "cs-CZ" });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.clock.setFixedTime(new Date(now));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      const pathname = url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname;
      const file = path.resolve(docs, "." + pathname);
      assert.ok(file.startsWith(docs + path.sep));
      return route.fulfill({ body: await fs.readFile(file), contentType: mime[path.extname(file)] });
    }
    if (url.hostname === "api.open-meteo.com") {
      const data = options.weather ? await options.weather(url) : forecast(url, () => ({ cloud_cover: 20 }));
      return route.fulfill({ json: data }).catch(() => {});
    }
    return route.abort();
  });
  return page;
}

async function openAtlas(t, options = {}) {
  const page = await routedPage(t, options);
  await page.goto(origin + "/vesmir/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction((count) => state.objects.length >= count && state.catalog.targets.length === 650, photos.length);
  return page;
}

test("finance menu isolates views, preserves selections and opens legacy chart links", async (t) => {
  const page = await routedPage(t);
  await page.goto(origin + "/statistiky/finance/#zobrazeni=kniha&graf=vyvoj&rok=2021&stat=DE&porovnat=SK&ukazatel=ucel.GF07");
  await page.locator("#trend-drawing path").first().waitFor();
  const menu = page.getByRole("navigation", { name: "Způsoby procházení statistik" });
  assert.equal(await menu.locator('[aria-current="page"]').textContent(), "Časové řady");
  assert.ok(await page.locator("#ledger").isHidden());
  assert.ok(await page.locator("#year-ranking").isHidden());
  await menu.getByRole("link", { name: "Srovnání států" }).click();
  await page.locator("#annual-visual .zeb-radek[data-geo=DE]").waitFor();
  assert.ok(await page.locator("#trend-panel").isHidden());
  assert.equal(await page.locator("#compare-item").inputValue(), "GF07");
  assert.equal(await page.locator("#compare-peer").inputValue(), "SK");
  await menu.getByRole("link", { name: "Rozpočtová kniha" }).click();
  await page.locator("#ledger").waitFor();
  assert.ok(await page.locator("#comparison").isHidden());
  assert.equal(await page.locator("#country").inputValue(), "DE");
  assert.equal(await page.locator("#year").inputValue(), "2021");
  await page.setViewportSize({ width: 360, height: 740 });
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  await toggle.click();
  await menu.getByRole("link", { name: "Datové tabulky" }).click();
  await page.locator("#detail-body button").first().waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.ok(await page.locator("#ledger").isHidden());
  await page.goBack();
  await page.locator("#ledger").waitFor();
  assert.equal(await page.locator("#year").inputValue(), "2021");
});

const statisticsModes = [
  ["Úvod", "/statistiky/", null],
  ["Rozpočtová kniha", "/statistiky/finance/", "kniha"],
  ["Srovnání států", "/statistiky/finance/", "srovnani"],
  ["Mapa světa", "/statistiky/finance/", "mapa"],
  ["Časové řady", "/statistiky/finance/", "vyvoj"],
  ["Datové tabulky", "/statistiky/finance/", "tabulky"],
  ["Karty států", "/statistiky/staty/", null],
  ["O datech", "/statistiky/o-datech/", null]
];

function statisticsMenu(page) {
  return page.getByRole("navigation", { name: "Způsoby procházení statistik" });
}

// The finance page rewrites its menu hrefs to keep the current selection, so read the view from either hash form.
function menuEntries(menu) {
  return menu.getByRole("link").evaluateAll(links => links.map(link => {
    const url = new URL(link.href);
    const hash = url.hash.slice(1);
    const view = hash.includes("=") ? new URLSearchParams(hash).get("zobrazeni") : hash || null;
    return [link.textContent.trim(), url.pathname, view];
  }));
}

test("statistics menu lists only the seven browsing modes and the data page on the overview, finance and country pages", async (t) => {
  const page = await routedPage(t);
  for (const [address, current, ready] of [
    ["/statistiky/", "Úvod", "#rychly-start:visible"],
    ["/statistiky/finance/#kniha", "Rozpočtová kniha", "#ledger:visible"],
    ["/statistiky/staty/", "Karty států", "#sheet-rows tr"]
  ]) {
    await page.goto(origin + address);
    await page.locator(ready).first().waitFor();
    const menu = statisticsMenu(page);
    assert.deepEqual(await menuEntries(menu), statisticsModes, address);
    assert.equal(await menu.locator("[data-topic], h2, h3").count(), 0, address);
    assert.deepEqual(await menu.locator('[aria-current="page"]').allTextContents(), [current], address);
  }
});

test("finance menu marks the comparison mode while a topic indicator is open", async (t) => {
  const page = await routedPage(t);
  await page.goto(origin + "/statistiky/finance/#zobrazeni=srovnani&ukazatel=zdravi.doziti");
  // Odečet hodnot je u rozdílu vpravo nahoře (#compare-pair), samostatný pruh nad grafem je skrytý.
  await page.locator("#compare-pair").waitFor();
  await page.waitForFunction(() => document.querySelector("#compare-item").value === "doziti");
  const menu = statisticsMenu(page);
  assert.deepEqual(await menu.locator('[aria-current="page"]').allTextContents(), ["Srovnání států"]);
  const topic = page.locator("#compare-section");
  assert.equal(await topic.evaluate(select => select.closest("label").firstChild.textContent.trim()), "Téma");
  assert.equal(await topic.inputValue(), "zdravi");
  assert.equal(await menu.locator("[data-topic]").count(), 0);
});

test("statistics overview offers one signpost of six browsing modes, topic rankings and closed chart examples", async (t) => {
  const page = await routedPage(t);
  await page.goto(origin + "/statistiky/");
  assert.deepEqual(await page.locator("#rychly-start-odkazy strong").allTextContents(),
    ["Rozpočtová kniha", "Srovnání států", "Mapa světa", "Časové řady", "Datové tabulky", "Karty států"]);
  assert.equal(await page.locator(".zpusoby, .pribehy-uvod").count(), 0);
  // Mapy se otevírají v samostatném pohledu Mapa světa, ne jako typ grafu ve Srovnání.
  const hashParams = async (links) => (await links.evaluateAll(as => as.map(a => new URL(a.href).hash.slice(1)))).map(h => new URLSearchParams(h));
  const hashes = await hashParams(page.locator("main a[href*='finance/#']"));
  assert.equal(hashes.filter(h => h.get("typ") === "mapa" || h.has("pribeh")).length, 0);
  // Každá oblast dat vede na žebříček svého ukazatele, žádná dvakrát.
  const topics = await hashParams(page.locator(".oblasti a[href*='finance/#']"));
  assert.ok(topics.every(h => h.get("zobrazeni") === "srovnani" && h.get("typ") === "poradi"));
  assert.equal(new Set(topics.map(h => h.get("ukazatel").split(".")[0])).size, 9);
  const examples = page.locator("#ukazky-grafu");
  assert.ok(await examples.locator("a").first().isHidden());
  await examples.locator("summary").click();
  assert.ok(await examples.locator("a").first().isVisible());
  const quick = page.locator("#rychly-start");
  await quick.waitFor({ state: "visible" });
  const country = quick.locator("#rychly-start-stat");
  assert.equal(await country.inputValue(), "CZ");
  const links = quick.locator("#rychly-start-odkazy a");
  const countries = () => links.evaluateAll(as => as.map(a => new URLSearchParams(new URL(a.href).hash.slice(1)).get("stat")));
  assert.equal(await links.count(), 6);
  assert.deepEqual(await countries(), Array(6).fill("CZ"));
  assert.ok((await links.locator("strong").allTextContents()).includes("Mapa světa"));
  const address = page.url();
  await quick.getByRole("button", {name: "Stát · Česko"}).click();
  const picker = page.getByRole("dialog", {name:"Stát"});
  await picker.getByRole("button", {name:"Asie"}).click();
  await picker.getByRole("button", {name:"Japonsko", exact:true}).click();
  assert.ok(await quick.getByRole("button", {name: "Stát · Japonsko"}).isVisible());
  assert.equal(await country.inputValue(), "JP");
  assert.equal(await links.count(), 6);
  assert.deepEqual(await countries(), Array(6).fill("JP"));
  assert.equal(page.url(), address);
  // Graf dole převezme stát vybraný nahoře.
  await page.waitForFunction(() => /Japonsko$/.test(document.getElementById("debt-title").textContent));
  await links.first().click();
  await page.locator("#ledger:visible").waitFor();
  assert.equal(await page.locator("#country").inputValue(), "JP");
});

test("statistics overview fits a 320 px screen with the menu closed and open", async (t) => {
  const page = await routedPage(t);
  await page.setViewportSize({ width: 320, height: 710 });
  await page.goto(origin + "/statistiky/");
  await page.locator("#rychly-start").waitFor({ state: "visible" });
  await page.locator("#debt-chart").scrollIntoViewIfNeeded();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.equal(await fits(), true);
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await statisticsMenu(page).getByRole("link", { name: "Karty států" }).waitFor();
  assert.equal(await fits(), true);
});

test("all three sections open directly and the atlas keeps its image addresses", async (t) => {
  const page = await openAtlas(t);
  const firstPhoto = page.locator(".object-card img").first();
  assert.ok(new URL(await firstPhoto.evaluate(image => image.src)).pathname.startsWith("/photos/"));
  await page.getByRole("button", { name: /rozcestník/ }).click();
  const siteMenu = page.getByRole("navigation", { name: "Rozcestník matous.space" });
  assert.deepEqual(await siteMenu.locator(".site-menu-domov, .site-menu-sekce a").evaluateAll(links => links.map(link => [link.textContent, new URL(link.href).pathname])),
    [["matous.space", "/"], ["astronomie", "/vesmir/"], ["portfolio", "/portfolio/"], ["statistiky", "/statistiky/"]]);
  await siteMenu.getByRole("link", { name: "matous.space" }).click();
  const navigation = page.getByRole("navigation", { name: "Hlavní rozcestník" });
  const gates = navigation.getByRole("link");
  assert.deepEqual(await gates.evaluateAll(links => links.map(link => new URL(link.href).pathname)),
    ["/vesmir/", "/portfolio/", "/statistiky/"]);
  const { width, height } = page.viewportSize();
  const panorama = await navigation.boundingBox();
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  assert.ok(panorama.x === 0 && panorama.y === 0 && panorama.width >= width - 1 && panorama.height >= height - 1);
  assert.ok(Math.abs(title.x + title.width / 2 - width / 2) < 1);
  await gates.getByText("Portfolio", { exact: true }).click();
  await page.reload();
  await page.getByRole("heading", { name: "Numerické simulace", exact: true }).waitFor();
  // Portfolio links to the other sections only through the site menu under the logo.
  await page.getByRole("button", { name: /rozcestník/ }).click();
  await page.getByRole("navigation", { name: "Rozcestník matous.space" }).getByRole("link", { name: "statistiky", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 710 });
  await page.reload();
  await page.getByRole("heading", { name: "Statistiky", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("button", { name: /rozcestník/ }).click();
  await page.getByRole("navigation", { name: "Rozcestník matous.space" }).getByRole("link", { name: "astronomie", exact: true }).click();
  await page.waitForFunction(() => typeof state !== "undefined" && state.catalog.targets.length === 650);
});

test("the gallery comes only from the repository and follows the selected catalogue target", async (t) => {
  const page = await openAtlas(t);
  const cards = page.locator(".object-card");
  assert.equal(await cards.count(), photos.length);
  // Fotky se přidávají jen přes GitHub, na stránce nesmí být žádné nahrávání.
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  assert.equal(await page.getByText(/nahrát/i).count(), 0);
  await page.locator("#catalogSidebarTab").click();
  await page.locator("#catalogSearchInput").fill("M86");
  await page.locator(".catalog-result[data-target-id=NGC4406]").click();
  await page.locator("[data-catalog-action=photos]").click();
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.first().getAttribute("data-id"), "markarians-chain");
});

test("catalogue search keeps typed spaces, is forgotten on the next visit and recommendations cover the coming night", async (t) => {
  const page = await openAtlas(t);
  await page.locator("#catalogSidebarTab").click();
  const search = page.locator("#catalogSearchInput");
  await search.pressSequentially("Orion Nebula");
  assert.equal(await search.inputValue(), "Orion Nebula");
  assert.equal(await page.evaluate(() => state.selectedCatalogId), "NGC1976");
  await page.locator("#recommendationsSidebarTab").click();
  await page.locator("#recommendationResetButton").click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "recommendationFilterButton");
  assert.equal(await search.inputValue(), "");
  await page.evaluate(() => setAtlasDateTime(new Date("2026-06-21T10:00:00Z")));
  assert.match(await page.locator("#recommendationTimeLabel").innerText(), /^21\. 6\. 23:0/);
  // Panel Místo a čas musí ukazovat stejné okno jako Doporučení.
  assert.equal(await page.locator("#timeWindowOutput").innerText(), `Doporučení pro ${await page.locator("#recommendationTimeLabel").innerText()}`);
  assert.ok(await page.locator(".recommendation-result").count() > 0);
  assert.equal(await page.evaluate(() => getVisibilityDate().toISOString()), "2026-06-21T10:00:00.000Z");
  await page.locator("#catalogSidebarTab").click();
  await search.fill("M1");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof state !== "undefined" && state.catalog.status === "ready");
  assert.equal(await page.evaluate(() => state.catalog.filtered.length), 650);
});

test("gallery search ignores accents, spaces and leading zeros, and the device filter ignores the lens", async (t) => {
  const page = await openAtlas(t);
  const cards = page.locator(".object-card");
  const ids = () => cards.evaluateAll((items) => items.map((item) => item.dataset.id));
  for (const [query, id] of [["orli", "m16-eagle-nebula"], ["M 31", "m31-andromeda"], ["NGC224", "m31-andromeda"],
    ["labut", "c33-eastern-veil"], ["ic 5070", "ngc7000-north-america"], ["la palma", "milky-way-la-palma-2026"]]) {
    await page.locator("#searchInput").fill(query);
    assert.ok((await ids()).includes(id), query);
  }
  await page.locator("#searchInput").fill("");
  await page.locator("#photoFiltersToggleButton").click();
  await page.locator("#equipmentFilter").selectOption("Dwarf 3");
  assert.equal(await cards.count(), photos.filter((photo) => photo.equipment.startsWith("Dwarf 3")).length);
});

test("gallery selection keeps focus and zoom, starts the detail at the top and brings an off-screen object into the map", async (t) => {
  const page = await openAtlas(t);
  await page.evaluate(() => {
    zoomAt({ x: 1, y: 1 }, 6);
    elements.detailPanel.scrollTop = 200;
  });
  const scale = await page.evaluate(() => state.view.scale);
  await page.locator(".object-card[data-id=m27-dumbbell]").focus();
  await page.keyboard.press("Enter");
  const result = await page.evaluate(() => {
    const point = toScreen(getObjectPosition(state.objects.find((item) => item.id === "m27-dumbbell")));
    return { scale: state.view.scale, focus: document.activeElement.dataset.id, scrollTop: elements.detailPanel.scrollTop,
      inside: point.x > 0 && point.y > 0 && point.x < state.size.width && point.y < state.size.height };
  });
  assert.deepEqual(result, { scale, focus: "m27-dumbbell", scrollTop: 0, inside: true });
});

test("gallery and map controls on a phone: a map tap never scrolls the page, a card shows its detail and centring shows the map", async (t) => {
  const page = await openAtlas(t);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#collapseAllMapPanelsButton").click();
  const point = await page.evaluate(() => {
    const rect = elements.canvas.getBoundingClientRect();
    for (let y = 10; y < rect.height; y += 4) for (let x = 10; x < rect.width; x += 4) {
      const covered = document.elementFromPoint(rect.left + x, rect.top + y) !== elements.canvas;
      if (!covered && findMapTargetAt({ x, y })?.kind === "catalog") return { x: rect.left + x, y: rect.top + y };
    }
  });
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(() => state.sidebarMode === "catalog");
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.locator("#photosSidebarTab").click();
  await page.locator(".object-card[data-id=m13]").click();
  await page.waitForFunction(() => {
    const rect = document.querySelector("#detailPanel h1").getBoundingClientRect();
    return rect.top >= 0 && rect.bottom < innerHeight / 2;
  });
  await page.locator("[data-detail-toggle]").click();
  assert.equal(await page.locator(".meta-grid").isVisible(), true);
  await page.locator("[data-detail-toggle]").click();
  assert.equal(await page.locator(".meta-grid").isVisible(), false);
  await page.locator("[data-action=center]").click();
  await page.waitForFunction(() => Math.abs(document.querySelector(".sky-stage").getBoundingClientRect().top) < 2);
});

test("forecast distinguishes missing values, measured zero and partial model agreement during the current night", async (t) => {
  let fields = () => ({ cloud_cover: 10 });
  const page = await openAtlas(t, { weather: (url) => forecast(url, fields) });
  await page.locator("[data-view-target=forecast]").click();
  const summary = page.locator("#forecastSummaryLine");
  async function expectSummary(pattern) {
    await page.waitForFunction((text) => document.querySelector("#forecastSummaryLine").textContent.includes(text), pattern);
    return summary.innerText();
  }
  assert.match(await expectSummary("srážky – bez dat"), /mlha – bez dat/);
  assert.match(await page.locator("#forecastNightTabs button").first().innerText(), /Probíhající noc/);
  fields = () => ({ cloud_cover: 10, visibility: 20000, precipitation: 0 });
  await page.locator("#forecastRefreshButton").click();
  assert.match(await expectSummary("bez srážek"), /bez mlhy/);
  fields = (i) => ({ cloud_cover: 10, visibility: i === 0 ? 500 : null, precipitation: i < 2 ? 1 - i : null });
  await page.locator("#forecastRefreshButton").click();
  assert.match(await expectSummary("srážky podle 1/2"), /mlha podle 1\/1/);
  fields = () => ({});
  await page.locator("#forecastRefreshButton").click();
  await page.waitForFunction(() => document.querySelector("#forecastVerdict").textContent === "Nedostatek dat");
  assert.equal(await page.locator("#forecastBestWindow").innerText(), "--");
  await page.locator("[data-forecast-kind=general]").click();
  assert.match(await page.locator("#forecastNightTabs button").first().innerText(), /Dnes/);
});

test("general forecast says which part of the day it covers and negative ranges stay readable", async (t) => {
  let empty = false;
  const page = await openAtlas(t, { weather: (url) => empty
    ? {}
    : forecast(url, (i) => i > 2 ? {} : { cloud_cover: 20, temperature_2m: -3, relative_humidity_2m: 80 }) });
  // 14:45, hodina od 14:00 ještě běží.
  await page.clock.setFixedTime(new Date("2026-11-30T13:45:00Z"));
  await page.locator("[data-view-target=forecast]").click();
  await page.locator("[data-forecast-kind=general]").click();
  const text = (id) => page.locator(id).innerText();
  assert.match(await text("#forecastSummaryLine"), /^Zbytek dne: .*vlhkost 80 %/);
  assert.equal(await text("#forecastBestWindow"), "-3 °C");
  assert.equal(await text("#forecastStatus"), "3 modely · 24 hodin");
  await page.locator("#forecastNightTabs button").nth(1).click();
  assert.match(await text("#forecastSummaryLine"), /^Celý den: /);
  empty = true;
  await page.locator("#forecastRefreshButton").click();
  await page.waitForFunction(() => document.querySelector("#forecastRefreshNote").textContent.includes("Obnovení se nepovedlo"));
  assert.equal(await text("#forecastBestWindow"), "-3 °C");
});

test("editing saved coordinates refetches weather and an older request cannot overwrite a cached place", async (t) => {
  const requested = deferred();
  const release = deferred();
  const page = await openAtlas(t, { weather: async (url) => {
    const lat = Number(url.searchParams.get("latitude"));
    if (Number(url.searchParams.get("longitude")) > 18) {
      requested.resolve();
      await release.promise;
    }
    return forecast(url, () => ({ cloud_cover: 20, temperature_2m: lat > 50 ? 8 : 21, weather_code: 1 }));
  } });
  await page.locator("[data-view-target=forecast]").click();
  await page.locator("[data-forecast-kind=general]").click();
  const place = page.locator("#forecastPlaceSelect");
  const expectTemp = (value) => page.waitForFunction((v) => document.querySelector("#forecastBestWindow").textContent === v + " °C", value);
  await expectTemp(8);
  await place.selectOption("custom");
  await page.locator("#forecastPlaceNameInput").fill("Moje místo");
  for (const [lat, lon, expected] of [["50.1", "14.45", 8], ["49.2", "16.6", 21]]) {
    // Po uložení se editor zavře, znovu ho otevře Upravit.
    const edit = page.locator("#forecastEditPlaceButton");
    if (await edit.isVisible()) await edit.click();
    await page.locator("#forecastLatitudeInput").fill(lat);
    await page.locator("#forecastLongitudeInput").fill(lon);
    await page.locator("#forecastApplyCoordinatesButton").click();
    await expectTemp(expected);
    assert.equal(await page.locator("#forecastCoordinateEditor").isVisible(), false);
  }
  await place.selectOption("ostrava");
  await requested.promise;
  await place.selectOption("praha");
  release.resolve();
  await expectTemp(8);
  assert.equal(await page.locator("#forecastRefreshButton").isEnabled(), true);
  assert.equal(await page.locator("#forecastVerdict").innerText(), "Polojasno");
});

test("forecast has its own address, Back returns to the untouched atlas and playback stops", async (t) => {
  const page = await openAtlas(t);
  const view = () => page.evaluate(() => [location.pathname + location.hash, document.querySelector("#forecastView").hidden]);
  for (let i = 0; i < 4; i++) await page.locator("#zoomInButton").click();
  const ratio = () => page.evaluate(() => state.view.scale / state.view.fitScale);
  const zoomed = await ratio();
  await page.evaluate(() => document.querySelector("#timePlaybackButton").click());
  await page.locator("[data-view-target=forecast]").click();
  assert.equal(await page.evaluate(() => state.time.playing), false);
  await page.locator("[data-forecast-kind=general]").click();
  assert.deepEqual(await view(), ["/vesmir/#podminky-obecna", false]);
  await page.setViewportSize({ width: 1300, height: 768 });
  await page.goBack();
  assert.deepEqual(await view(), ["/vesmir/", true]);
  assert.ok(Math.abs(await ratio() - zoomed) < 1e-6);
  await page.goForward();
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#forecastTitle").offsetParent);
  assert.equal(await page.locator("[data-forecast-kind=general]").getAttribute("aria-selected"), "true");
});

test("a failed forecast refresh keeps the last data and a returning tab catches up with the new day", async (t) => {
  let fail = false;
  const page = await openAtlas(t, {
    weather: (url) => forecast(url, () => ({ cloud_cover: 10, precipitation: 0, visibility: 20000, temperature_2m: 5, dew_point_2m: -5 })),
  });
  await page.locator("[data-view-target=forecast]").click();
  const verdict = page.locator("#forecastVerdict");
  await page.waitForFunction(() => document.querySelector("#forecastVerdict").textContent === "Výborné podmínky");
  assert.match(await page.locator("#forecastNightTabs button").first().innerText(), /výborné/);
  await page.locator("#forecastNightTabs button").nth(3).click();
  const chosen = await page.locator("#forecastSummaryDate").innerText();
  await page.route("https://api.open-meteo.com/**", (route) => fail ? route.abort() : route.fallback());
  fail = true;
  await page.locator("#forecastRefreshButton").click();
  await page.waitForFunction(() => document.querySelector("#forecastRefreshNote").textContent.includes("platí předpověď z 02:30"));
  assert.equal(await verdict.innerText(), "Výborné podmínky");
  fail = false;
  await page.clock.setFixedTime(new Date("2026-12-01T01:30:00Z"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => document.querySelector("#forecastUpdated").textContent.includes("1. 12."));
  assert.equal(await page.locator("#forecastRefreshNote").innerText(), "");
  assert.equal(await page.locator("#forecastSummaryDate").innerText(), chosen);
  assert.equal(await page.locator("#visibilityDate").inputValue(), "2026-12-01");
});

test("map controls: labels of all layers neither overlap nor leave the map", async (t) => {
  const page = await openAtlas(t);
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const zoom of [1, 1.6, 2.5]) {
      const { count, problems } = await page.evaluate((factor) => {
        fitView();
        zoomAt({ x: state.size.width / 2, y: state.size.height / 2 }, factor);
        const { photos, solar, catalog, ranks, stars, guides, grid, constellations } = mapLabels;
        const all = [photos, solar, catalog, ranks, stars].flatMap((group) => [...group.values()]).concat(guides, grid, constellations);
        const wrong = all.filter((label, index) => !labelFitsMap(label) || all.some((other, otherIndex) => otherIndex > index && rectanglesOverlap(label, other)));
        return { count: all.length, problems: wrong.map((label) => label.text) };
      }, zoom);
      assert.ok(count > 10);
      assert.deepEqual(problems, []);
    }
  }
});

test("map controls accept clicks at desktop and mobile sizes, and a one-hour step crosses both October 02:30s", async (t) => {
  const page = await openAtlas(t);
  for (const [width, height] of [[1366, 768], [1300, 860], [1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const id of ["zoomInButton", "resetViewButton", "zoomOutButton"]) await page.locator("#" + id).click();
  }
  const times = await page.evaluate(() => {
    elements.visibilityDate.value = "2026-10-25";
    elements.visibilityTime.value = "02:30";
    elements.visibilityTime.dispatchEvent(new Event("input"));
    const result = [getVisibilityDate().toISOString()];
    for (let i = 0; i < 2; i++) {
      document.querySelector('[data-time-step-minutes="60"]').click();
      result.push(getVisibilityDate().toISOString());
    }
    return result;
  });
  assert.deepEqual(times, ["2026-10-25T00:30:00.000Z", "2026-10-25T01:30:00.000Z", "2026-10-25T02:30:00.000Z"]);
});

test("map controls: only the time panel is open at first, the choice and the horizon layer are remembered", async (t) => {
  const page = await openAtlas(t);
  const open = () => page.evaluate(() => [".visibility-panel", "#layersPanel", "#orientationHud", "#mapHud"]
    .filter(selector => document.querySelector(selector).offsetParent !== null));
  await page.setViewportSize({ width: 1280, height: 720 });
  assert.deepEqual(await open(), [".visibility-panel", "#mapHud"]);
  await page.locator("#resetViewButton").click();
  assert.equal(await page.evaluate(() => state.view.y >= elements.visibilityPanel.offsetTop + elements.visibilityPanel.offsetHeight), true);
  await page.locator("#layersDockButton").click();
  await page.locator("#orientationDockButton").click();
  const overlaps = await page.evaluate(() => {
    const boxes = [".visibility-panel", "#layersPanel", "#orientationHud", "#mapHud"].map(s => document.querySelector(s).getBoundingClientRect());
    return boxes.some((a, i) => boxes.slice(i + 1).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
  });
  assert.equal(overlaps, false);
  await page.locator("#orientationHudToggle").click();
  await page.locator("#visibilityToggle").uncheck();
  await page.reload();
  await page.waitForFunction(() => typeof state !== "undefined" && state.catalog.targets.length === 650);
  assert.deepEqual(await open(), [".visibility-panel", "#layersPanel", "#mapHud"]);
  assert.equal(await page.locator("#visibilityToggle").isChecked(), false);
});

test("map controls: choosing an object hidden under an open panel moves the map, a visible one does not", async (t) => {
  const page = await openAtlas(t);
  await page.setViewportSize({ width: 1280, height: 720 });
  const result = await page.evaluate(() => {
    fitView();
    const record = state.objects.find((item) => item.id === "m13");
    const move = () => { const before = state.view.y; selectRecord("m13", true); return state.view.y !== before; };
    const visible = move();
    state.view.y += 80 - toScreen(getObjectPosition(record)).y;
    drawSky();
    return { visible, covered: move() };
  });
  assert.deepEqual(result, { visible: false, covered: true });
});

test("map controls: full screen names the selected object, coordinates accept the printed form", async (t) => {
  const page = await openAtlas(t);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#mapFullscreenButton").click();
  await page.evaluate(() => selectMapTargetAt(state.solar.rendered.find(item => item.body.id === "Moon").point));
  assert.match(await page.locator("#catalogSelectionPanel").innerText(), /Měsíc[^]*obzorem/);
  await page.locator("#catalogClearSelectionButton").click();
  assert.equal(await page.locator("#catalogSelectionPanel").isVisible(), false);
  const parsed = await page.evaluate(() => [["49.5000° N", "15.0000° E"], ["49.8123, 14.5122", ""], ["49.8123,14.5122", "1"],
    ["49,5 14,25", ""], ["49,5; 14,25", ""], ["33,9° S", "W 18,4"], ["−33,9", "18"], [50, 14.5]].map(([a, b]) => AstroLocation.validate(a, b)));
  assert.deepEqual(parsed, [{ lat: 49.5, lon: 15 }, { lat: 49.8123, lon: 14.5122 }, { lat: 49.8123, lon: 14.5122 },
    { lat: 49.5, lon: 14.25 }, { lat: 49.5, lon: 14.25 }, { lat: -33.9, lon: -18.4 }, { lat: -33.9, lon: 18 }, { lat: 50, lon: 14.5 }]);
  assert.match(await page.evaluate(() => AstroLocation.validate("abc", "14").error), /třeba 50,0755/);
});

test("map controls: on a phone, search fields stay put while typing and the map leaves room to scroll", async (t) => {
  const page = await openAtlas(t);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [mode, input] of [["catalog", "#catalogSearchInput"], ["photos", "#searchInput"]]) {
    await page.locator(`[data-sidebar-mode="${mode}"]`).click();
    await page.locator(input).click();
    const top = () => page.locator(input).evaluate((element) => Math.round(element.getBoundingClientRect().top));
    const before = await top();
    for (const query of ["M31", "xxqq"]) {
      await page.locator(input).fill(query);
      assert.equal(await top(), before, `${mode} ${query}`);
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  assert.ok(await page.locator("#skyCanvas").evaluate((canvas) => canvas.getBoundingClientRect().height < window.innerHeight - 80));
});
