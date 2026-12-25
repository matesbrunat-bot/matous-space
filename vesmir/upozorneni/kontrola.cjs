// Vyhodnotí příští noc stejným výpočtem jako záložka Podmínky na matous.space/vesmir (docs/assets/weather.js).
// Použití: node vesmir/upozorneni/kontrola.cjs [--zaloha | soubor s odpovědí Open-Meteo místo stažení]
// Když Open-Meteo neodpoví (sdílené adresy GitHubu mívají vyčerpaný denní limit), použije se předpověď MET Norway.
// Vypíše JSON. Kód 0 = vyhodnoceno (pole „dobra“), jiný kód = kontrola se nepovedla.
// Spouští ji .github/workflows/dobre-noci.yml.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const PRAH = 55; // od této hodnoty web píše „Dobré podmínky“
const MIN_HODIN = 5; // tolik dobrých hodin v kuse musí noc mít
const place = { id: "praha", name: "Praha", lat: 50.0755, lon: 14.4378 }; // místo pozorování

const source = fs.readFileSync(path.join(__dirname, "../../docs/assets/weather.js"), "utf8");
const end = source.lastIndexOf("})();");
if (end < 0) throw new Error("weather.js nemá očekávaný konec");
const names = "forecastState, HOURLY_VARIABLES, MODEL_GROUPS, FORECAST_DAYS, normalizeForecast, findBestWindow, nightKeyForDate, "
  + "verdictForScore, modelAgreement, riskSummary, dewSummary, darknessWindow, moonPhaseName, fullDateForKey, formatTime, average, minimum, maximum";
const stubWindow = { AtlasLanguage: require("../../docs/assets/jazyk.js"), AstroLocation: { presets: [place], getSelectedId: () => place.id, getPlace: () => place } };
const web = {};
new Function("window", "document", "out", `${source.slice(0, end)}\nObject.assign(out, { ${names} });\n})();`)(
  stubWindow, { addEventListener() {} }, web,
);

function fetchJson(url, headers = []) {
  return JSON.parse(execFileSync("curl", ["-sS", "--fail", "-m", "30", ...headers.flatMap((header) => ["-H", header]), url],
    { encoding: "utf8", maxBuffer: 5e7 }));
}

function openMeteo() {
  let lastError;
  for (const models of web.MODEL_GROUPS) {
    const params = new URLSearchParams({
      latitude: place.lat, longitude: place.lon, timezone: "auto", timeformat: "unixtime",
      past_days: "1", forecast_days: String(web.FORECAST_DAYS), wind_speed_unit: "kmh",
      hourly: web.HOURLY_VARIABLES.join(","), models: models.join(","),
    });
    try {
      return fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

// Jeden model převedený do tvaru odpovědi Open-Meteo. Podmínky služby vyžadují User-Agent s adresou projektu.
function metNorway() {
  const params = new URLSearchParams({ lat: place.lat, lon: place.lon });
  const { properties } = fetchJson(`https://api.met.no/weatherapi/locationforecast/2.0/complete?${params}`,
    ["User-Agent: matous.space github.com/matesbrunat-bot/matous-space"]);
  const rows = properties.timeseries.filter((row) => row.data.next_1_hours);
  const kmh = (value) => (Number.isFinite(value) ? value * 3.6 : null);
  const columns = {
    cloud_cover: (now) => now.cloud_area_fraction,
    cloud_cover_low: (now) => now.cloud_area_fraction_low,
    cloud_cover_mid: (now) => now.cloud_area_fraction_medium,
    cloud_cover_high: (now) => now.cloud_area_fraction_high,
    cloud_cover_2m: (now) => now.fog_area_fraction,
    temperature_2m: (now) => now.air_temperature,
    relative_humidity_2m: (now) => now.relative_humidity,
    dew_point_2m: (now) => now.dew_point_temperature,
    wind_speed_10m: (now) => kmh(now.wind_speed),
    wind_gusts_10m: (now) => kmh(now.wind_speed_of_gust),
    precipitation: (now, row) => row.data.next_1_hours.details?.precipitation_amount,
  };
  const hourly = { time: rows.map((row) => Date.parse(row.time) / 1000) };
  for (const [name, read] of Object.entries(columns)) {
    hourly[`${name}_ecmwf_ifs`] = rows.map((row) => read(row.data.instant.details, row) ?? null);
  }
  return { timezone: "Europe/Prague", hourly };
}

function load(argument) {
  if (argument && argument !== "--zaloha") return { source: "soubor", data: JSON.parse(fs.readFileSync(argument, "utf8")) };
  if (!argument) {
    try {
      return { source: "Open-Meteo", data: openMeteo() };
    } catch (error) {
      console.error(`Open-Meteo neodpovědělo, použije se MET Norway: ${error.message.split("\n").slice(1).join(" ").trim()}`);
    }
  }
  return { source: "MET Norway (jen jeden model)", data: metNorway() };
}

const { source: zdroj, data } = load(process.argv[2]);
const forecast = web.normalizeForecast(data, place);
web.forecastState.forecast = forecast;
const key = web.nightKeyForDate(new Date());
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
const nightKey = key < today ? today : key; // dopoledne patří ještě k minulé noci, zajímá nás ta příští
const hours = forecast.rows
  .filter((row) => web.nightKeyForDate(row.date) === nightKey && row.sunAltitude < -0.833);
const nearest = web.findBestWindow(hours); // nejlepší tříhodinové okno z webu, pro noc bez dobrých hodin
if (!nearest || nearest.hours.length < 3) throw new Error(`Pro noc ${nightKey} chybí předpověď`);

// Nejdelší souvislý úsek hodin, z nichž každá má aspoň PRAH.
let run = [];
let longest = [];
for (const hour of hours) {
  const follows = run.length && hour.date - run[run.length - 1].date === 3600000;
  run = hour.score >= PRAH ? [...(follows ? run : []), hour] : [];
  if (run.length > longest.length) longest = run;
}
const best = longest.length ? {
  score: web.average(longest.map((hour) => hour.score)),
  hours: longest,
  start: longest[0].date,
  end: new Date(longest[longest.length - 1].date.getTime() + 3600000),
} : nearest;
const middle = best.hours[Math.floor(best.hours.length / 2)];
const pct = (value) => (Number.isFinite(value) ? Math.round(value) : null);

const vysledek = {
  dobra: longest.length >= MIN_HODIN,
  dobrych_hodin_v_kuse: longest.length,
  misto: place.name,
  zdroj,
  noc: web.fullDateForKey(nightKey),
  skore: Math.round(best.score),
  hodnoceni: web.verdictForScore(best.score),
  okno: `${web.formatTime(best.start)}–${web.formatTime(best.end)}`,
  oblacnost_procent: pct(web.average(best.hours.map((hour) => hour.cloud))),
  shoda_modelu: web.modelAgreement(best.hours),
  srazky: web.riskSummary(best.hours, "rainCount", "rainModelCount", "srážky", "bez srážek"),
  mlha: web.riskSummary(best.hours, "fogCount", "fogModelCount", "mlha", "bez mlhy"),
  rosa: web.dewSummary(web.minimum(best.hours.map((hour) => hour.dewGap))),
  vitr_kmh: pct(web.average(best.hours.map((hour) => hour.wind))),
  teplota_c: pct(web.average(best.hours.map((hour) => hour.temperature))),
  astronomicka_tma: web.darknessWindow(hours),
  mesic: `${web.moonPhaseName(middle.moon.age)}, ${pct(middle.moon.illumination * 100)} %, ${middle.moon.altitude > 0 ? "nad obzorem" : "pod obzorem"}`,
};
vysledek.zprava = [
  `**${vysledek.noc}, ${vysledek.misto}: ${vysledek.hodnoceni.toLowerCase()} ${vysledek.okno}**`,
  "",
  `- Dobrých hodin v kuse: ${vysledek.dobrych_hodin_v_kuse}`,
  `- Oblačnost: ${vysledek.oblacnost_procent} %, modely: ${vysledek.shoda_modelu}`,
  `- ${vysledek.srazky}, ${vysledek.mlha}, ${vysledek.rosa}`,
  `- Teplota ${vysledek.teplota_c} °C, vítr ${vysledek.vitr_kmh} km/h`,
  `- Měsíc: ${vysledek.mesic}`,
  `- Astronomická tma: ${vysledek.astronomicka_tma}`,
  `- Zdroj předpovědi: ${vysledek.zdroj}`,
  "",
  "[Podmínky na webu](https://matous.space/vesmir/#podminky)",
].join("\n");
console.log(JSON.stringify(vysledek, null, 2));
