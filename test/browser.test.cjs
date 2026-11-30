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

async function openAtlas(t, options = {}) {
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
  await page.goto(origin + "/vesmir/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction((count) => state.objects.length >= count && state.catalog.targets.length === 650, photos.length);
  return page;
}

test("the hub, atlas, portfolio and country comparison work from their own addresses", async (t) => {
  const page = await openAtlas(t);
  const galleryPhoto = page.locator(".object-card img").first();
  assert.equal(new URL(await galleryPhoto.evaluate(image => image.src)).pathname.startsWith("/photos/"), true);
  await page.getByRole("link", { name: /zpět na rozcestník/ }).click();
  assert.equal(new URL(page.url()).pathname, "/");
  const hubLinks = page.getByRole("navigation", { name: "Hlavní rozcestník" }).getByRole("link");
  assert.deepEqual(await hubLinks.evaluateAll(links => links.map(link => new URL(link.href).pathname)), ["/vesmir/", "/portfolio/", "/statistiky/"]);
  await hubLinks.filter({ hasText: "Portfolio" }).click();
  await page.reload();
  await page.locator("#probe-angle").focus();
  await page.keyboard.press("Home");
  assert.equal(await page.locator("#probe-speed").innerText(), "0,00 × U");
  await page.getByRole("link", { name: "Svět v číslech" }).click();
  await page.locator("#data-year").selectOption("2023");
  await page.locator("#country-a").selectOption("DE");
  await page.locator("#country-b").selectOption("FR");
  assert.deepEqual(await page.locator("[data-share]").allTextContents(), ["1,4 %", "64,4 %"]);
  await page.locator("#data-year").selectOption("2024");
  assert.equal(await page.locator("[data-share]").first().innerText(), "0,0 %");
  await page.locator("#all-data summary").click();
  assert.equal(await page.locator("#country-table tr").count(), 27);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("link", { name: "Vesmír" }).click();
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
