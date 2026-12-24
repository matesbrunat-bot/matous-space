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
    if (url.pathname === "/v1/photos" && route.request().method() === "GET") {
      return route.fulfill({ json: { photos: options.photos ? await options.photos() : [] } });
    }
    if (url.hostname === "challenges.cloudflare.com" && options.challenge) return options.challenge(route);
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
  const country = quick.getByLabel("Stát", { exact: true });
  assert.equal(await country.inputValue(), "CZ");
  const links = quick.locator("#rychly-start-odkazy a");
  const countries = () => links.evaluateAll(as => as.map(a => new URLSearchParams(new URL(a.href).hash.slice(1)).get("stat")));
  assert.equal(await links.count(), 6);
  assert.deepEqual(await countries(), Array(6).fill("CZ"));
  assert.ok((await links.locator("strong").allTextContents()).includes("Mapa světa"));
  const address = page.url();
  await country.selectOption({ label: "Japonsko" });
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
  assert.deepEqual(await siteMenu.getByRole("link").evaluateAll(links => links.map(link => [link.textContent, new URL(link.href).pathname])),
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
  await page.getByRole("heading", { name: "Portfolio", exact: true }).waitFor();
  // Portfolio links to the other sections only through the site menu under the logo.
  await page.getByRole("button", { name: /rozcestník/ }).click();
  await page.getByRole("navigation", { name: "Rozcestník matous.space" }).getByRole("link", { name: "statistiky", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 710 });
  await page.reload();
  await page.getByRole("heading", { name: "Statistiky", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("link", { name: "Vesmír", exact: true }).click();
  await page.waitForFunction(() => typeof state !== "undefined" && state.catalog.targets.length === 650);
});

test("local gallery loads first and a new public photo respects the active target and selection", async (t) => {
  const remote = deferred();
  const page = await openAtlas(t, { photos: () => remote.promise });
  const cards = page.locator(".object-card");
  assert.equal(await cards.count(), photos.length);
  await page.locator("#catalogSidebarTab").click();
  await page.locator("#catalogSearchInput").fill("M86");
  await page.locator(".catalog-result[data-target-id=NGC4406]").click();
  await page.locator("[data-catalog-action=photos]").click();
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.first().getAttribute("data-id"), "markarians-chain");
  const extra = { ...photos.find((record) => record.id === "markarians-chain"), id: "new-field", title: "Nové pole" };
  remote.resolve([extra, extra]);
  await page.waitForFunction(() => state.objects.some((photo) => photo.id === "new-field"));
  assert.equal(await cards.count(), 2);
  assert.equal(await page.evaluate(() => state.selectedId), "markarians-chain");
  assert.equal(await page.evaluate(() => state.catalog.photoLinks.byTargetId.get("NGC4406").length), 2);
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
  const expectTemp = (value) => page.waitForFunction((v) => document.querySelector("#forecastBestWindow").textContent.startsWith(v + "–" + v), value);
  await expectTemp(8);
  await place.selectOption("custom");
  await page.locator("#forecastPlaceNameInput").fill("Moje místo");
  for (const [lat, lon, expected] of [["50.1", "14.45", 8], ["49.2", "16.6", 21]]) {
    await page.locator("#forecastLatitudeInput").fill(lat);
    await page.locator("#forecastLongitudeInput").fill(lon);
    await page.locator("#forecastApplyCoordinatesButton").click();
    await expectTemp(expected);
  }
  await place.selectOption("ostrava");
  await requested.promise;
  await place.selectOption("praha");
  release.resolve();
  await expectTemp(8);
  assert.equal(await page.locator("#forecastRefreshButton").isEnabled(), true);
  assert.equal(await page.locator("#forecastVerdict").innerText(), "Polojasno");
});

test("upload retries the verification script and keeps the last selected file after older processing completes", async (t) => {
  let attempts = 0;
  const page = await openAtlas(t, { challenge: (route) => {
    attempts++;
    return route.abort();
  } });
  const open = page.locator("#uploadButton");
  for (let i = 0; i < 2; i++) {
    await open.click();
    await page.locator("#publicUploadStatus.is-error").waitFor();
    if (i === 0) await page.locator("#publicUploadClose").click();
  }
  assert.equal(attempts, 2);
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (file, ...options) => {
      if (file.name !== "first.webp") return decode(file, ...options);
      await new Promise((resolve) => { window.finishFirstFile = resolve; });
      const bitmap = await decode(file, ...options);
      const close = bitmap.close.bind(bitmap);
      bitmap.close = () => { close(); window.firstFileClosed = true; };
      return bitmap;
    };
  });
  const picker = page.locator("#publicUploadFile");
  for (const [index, name] of ["first.webp", "second.webp"].entries()) {
    const buffer = await fs.readFile(path.join(docs, photos[index].thumbnail.split("?")[0]));
    await picker.setInputFiles({ name, mimeType: "image/webp", buffer });
    if (index === 0) await page.waitForFunction(() => typeof window.finishFirstFile === "function");
  }
  await page.waitForFunction(() => document.querySelector("#publicUploadPreviewName").textContent === "second.webp");
  await page.evaluate(() => window.finishFirstFile());
  await page.waitForFunction(() => window.firstFileClosed);
  assert.equal(await page.locator("#publicUploadPreviewName").innerText(), "second.webp");
  await picker.setInputFiles([]);
  assert.equal(await page.locator("#publicUploadPreviewWrap").isHidden(), true);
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
