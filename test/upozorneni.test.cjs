// Upozornění na dobré noci bere výpočet přímo z docs/assets/weather.js. Test hlídá, že ho úprava stránky nerozbila.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const script = path.join(__dirname, "../vesmir/upozorneni/kontrola.cjs");
const MODELS = ["chmi_aladin_cz_1km", "dwd_icon_seamless", "dmi_harmonie_arome_europe", "ecmwf_ifs", "ncep_gfs_seamless"];
const CALM = {
  precipitation: 0, cloud_cover_2m: 0, visibility: 30000, temperature_2m: 5, dew_point_2m: -5, wind_speed_10m: 5, wind_gusts_10m: 10,
};

function evaluate(cloud) {
  const start = Math.floor(Date.now() / 86400000) * 86400 - 86400;
  const time = Array.from({ length: 168 }, (_, index) => start + index * 3600);
  const hourly = { time };
  for (const model of MODELS) {
    for (const [name, value] of Object.entries({ ...CALM, cloud_cover: cloud })) hourly[`${name}_${model}`] = time.map(() => value);
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "noc-"));
  try {
    const file = path.join(directory, "predpoved.json");
    fs.writeFileSync(file, JSON.stringify({ timezone: "Europe/Prague", hourly }));
    return JSON.parse(execFileSync(process.execPath, [script, file], { encoding: "utf8" }));
  } finally {
    fs.rmSync(directory, { recursive: true });
  }
}

test("jasná noc vyvolá upozornění", () => {
  const night = evaluate(0);
  assert.equal(night.dobra, true);
  assert.ok(night.dobrych_hodin_v_kuse >= 5);
  assert.match(night.zprava, /Oblačnost: 0 %, modely: 5\/5 jasno/);
});

test("zatažená noc upozornění nevyvolá", () => {
  const night = evaluate(100);
  assert.equal(night.dobra, false);
  assert.equal(night.dobrych_hodin_v_kuse, 0);
});
