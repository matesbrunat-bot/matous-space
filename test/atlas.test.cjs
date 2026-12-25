const test = require("node:test");
const assert = require("node:assert/strict");
const astronomy = require("../docs/assets/vendor/astronomy-engine-2.1.19.min.js");
const visibility = require("../docs/assets/catalog-visibility.js");
const catalogMap = require("../docs/assets/catalog-map.js");
const gestures = require("../docs/assets/map-gestures.js");
const catalogNames = require("../docs/assets/catalog-names.js");
const recommendations = require("../docs/assets/catalog-recommendations.js");
const time = require("../docs/assets/time-controls.js");
const { targets, mapGroups } = require("../docs/data/catalog.json");
const photos = require("../docs/data/objects.json");
const { constellations } = require("../docs/data/constellations.json");

const prague = { lat: 50.0755, lon: 14.4378 };
const observation = new Date("2026-11-30T19:00:00Z");
const ic443 = targets.find((target) => target.targetId === "IC0443");

test("IC 443 falls below the 20-degree filter and its timeline follows the observing epoch", () => {
  const analysis = visibility.analyzeTarget(ic443, observation, prague, { windowHours: 10 });
  assert.ok(Math.abs(analysis.current.altitudeDeg - 19.915775) < 0.001);
  assert.equal(visibility.targetMatches(analysis, { mode: "above-now", minimumAltitudeDeg: 20 }), false);
  const equator = astronomy.VectorFromSphere(new astronomy.Spherical(ic443.coordinates.decDeg, ic443.coordinates.raDeg, 1), observation);
  const observer = new astronomy.Observer(prague.lat, prague.lon, 0);
  function expectedAltitude(date) {
    const eqd = astronomy.EquatorFromVector(astronomy.RotateVector(astronomy.Rotation_EQJ_EQD(date), equator));
    return astronomy.Horizon(date, observer, eqd.ra, eqd.dec, null).altitude;
  }
  for (const [index, altitude] of analysis.window.timelineAltitudes.entries()) {
    const date = new Date(observation.getTime() + (index + 0.5) * visibility.SAMPLE_MINUTES * 60000);
    assert.ok(Math.abs(expectedAltitude(date) - altitude) < 0.051);
  }
  for (const event of [analysis.events.rise, analysis.events.set]) assert.ok(Math.abs(expectedAltitude(event)) < 0.01);
  assert.ok(Math.abs(expectedAltitude(analysis.events.transit) - analysis.events.transitAltitudeDeg) < 0.01);
});

test("horizontal guides map back to J2000 and agree with the horizon mask at different latitudes", () => {
  for (const lat of [prague.lat, -34, 89.9]) {
    const place = { lat, lon: 14.4 };
    const rotation = visibility.horizonRotation(observation, place);
    const inverse = astronomy.InverseRotation(rotation);
    const zenith = visibility.catalogFromHorizontal(90, 0, observation, inverse);
    for (const [altitude, azimuth] of [[0, 90], [-20, 310], [45, 135]]) {
      const { raDeg, decDeg } = visibility.catalogFromHorizontal(altitude, azimuth, observation, inverse);
      const horizon = visibility.horizontalCoordinates(raDeg, decDeg, observation, place);
      assert.ok(Math.abs(horizon.altitudeDeg - altitude) < 1e-8);
      assert.ok(Math.abs(horizon.azimuthDeg - azimuth) < 1e-8);
      const mask = visibility.altitudeSineFromLst(raDeg, decDeg, zenith.raDeg, zenith.decDeg);
      assert.ok(Math.abs(mask - Math.sin(altitude * Math.PI / 180)) < 1e-8);
    }
  }
});

test("wide-field photos count once and are available through every catalogued subject", () => {
  const ids = new Set(targets.map((target) => target.targetId));
  const { byTargetId, linkedPhotoCount, invalidLinks } = catalogMap.buildPhotoLinkIndex(photos, ids);
  assert.deepEqual(invalidLinks, []);
  assert.equal(linkedPhotoCount, photos.filter((photo) => catalogMap.photoTargetIds(photo).length).length);
  const examples = [
    ["markarians-chain", ["NGC4374", "NGC4406", "NGC4435", "NGC4438"]],
    ["c33-eastern-veil", ["NGC6992", "NGC6995"]],
    ["m31-andromeda", ["NGC0224", "NGC0221", "NGC0205"]],
  ];
  for (const [photoId, targetIds] of examples) {
    for (const id of targetIds) assert.ok(byTargetId.get(id).some((photo) => photo.id === photoId));
  }
  const record = { image: "field.webp", catalogTargetId: "M1", additionalCatalogTargetIds: ["M1", "M2", "unknown"] };
  const index = catalogMap.buildPhotoLinkIndex([record], new Set(["M1", "M2"]));
  assert.deepEqual(index.byTargetId.get("M1"), [record]);
  assert.deepEqual(index.invalidLinks, [record]);
  assert.equal(index.photographedTargetCount, 2);
  assert.equal(index.linkedPhotoCount, 1);
});

test("time controls preserve both occurrences of 02:30 during Prague's autumn clock change", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Europe/Prague";
  try {
    const first = time.parseLocal("2026-10-25", "02:30");
    const second = time.addElapsedMinutes(first, 60);
    assert.equal(first.toISOString(), "2026-10-25T00:30:00.000Z");
    assert.equal(time.parseLocal("2026-10-25", "02:30", second).toISOString(), "2026-10-25T01:30:00.000Z");
    assert.equal(time.atMinuteOfDay(second, 155).toISOString(), "2026-10-25T01:35:00.000Z");
    assert.equal(time.toInputValues(time.addElapsedMinutes(second, 60)).time, "03:30");
    // Osa od poledne do poledne: z večera se dojede za půlnoc, i v noci změny času.
    const evening = time.parseLocal("2026-12-25", "18:30");
    assert.equal(time.minuteFromNoon(evening), 390);
    assert.deepEqual(time.toInputValues(time.atMinuteFromNoon(evening, 810)), { date: "2026-12-26", time: "01:30" });
    assert.deepEqual(time.toInputValues(time.atMinuteFromNoon(time.parseLocal("2026-12-26", "01:30"), 390)), { date: "2026-12-25", time: "18:30" });
    assert.equal(time.atMinuteFromNoon(second, 875).toISOString(), "2026-10-25T01:35:00.000Z");
    assert.ok(time.atMinuteFromNoon(time.parseLocal("2026-03-28", "20:00"), 870));
    assert.equal(time.toInputValues(time.addCalendarDays(first, 1)).time, "02:30");
    assert.equal(time.parseLocal("2026-03-29", "02:30"), null);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("a click picks the nearest symbol and a photo wins only at nearly the same place", () => {
  const photo = { kind: "photo", distance: 3 };
  const solar = { kind: "solar", distance: 12 };
  const catalog = { kind: "catalog", distance: 0 };
  assert.equal(catalogMap.resolveMapHit([photo, solar, catalog]), photo);
  assert.equal(catalogMap.resolveMapHit([{ ...photo, distance: 8 }, solar, catalog]), catalog);
  assert.equal(catalogMap.resolveMapHit([null, solar, null]), solar);
  assert.equal(catalogMap.resolveMapHit([null, null, null]), null);
});

test("the map cannot be dragged away and small touchpad steps zoom gently", () => {
  const options = { size: { width: 1000, height: 800 }, world: { width: 2400, height: 1200 } };
  assert.deepEqual(gestures.clampView({ ...options, view: { x: 5000, y: -5000, scale: 0.5 } }), { x: 500, y: -200 });
  assert.deepEqual(gestures.clampView({ ...options, view: { x: -100, y: 100, scale: 0.5 } }), { x: -100, y: 100 });
  assert.ok(gestures.wheelZoomFactor({ deltaY: -5 }) ** 20 < 1.15);
  assert.ok(Math.abs(gestures.wheelZoomFactor({ deltaY: -100 }) - 1.14) < 0.01);
  assert.equal(gestures.wheelZoomFactor({ deltaY: 5000 }), 0.88);
  assert.equal(gestures.wheelZoomFactor({ deltaY: 0 }), 1);
});

test("catalogue search puts the exact designation first and knows Czech, English and constellation names", () => {
  const named = catalogNames.applyNames(structuredClone(targets), "cs", constellations);
  const search = (query) => catalogMap.filterCatalogTargets(named, { query }, null).map((target) => target.targetId);
  for (const [query, id] of [
    ["M1", "NGC1952"], ["m 3", "NGC5272"], ["C14", "C014"], ["ngc 224", "NGC0224"], ["NGC0224", "NGC0224"],
    ["krabí", "NGC1952"], ["orli", "NGC6611"], ["Plejády", "Mel022"], ["Orion Nebula", "NGC1976"], ["Wild Duck", "NGC6705"],
    ["Herkules", "NGC6205"], ["M13 Hercules", "NGC6205"],
  ]) assert.equal(search(query)[0], id, query);
  assert.deepEqual(search("NGC 6205"), ["NGC6205"]);
  assert.equal(search("").length, targets.length);
});

test("target names follow the page language and leave foreign nicknames out of the Czech heading", () => {
  const ids = new Set(targets.map((target) => target.targetId));
  for (const id of Object.keys(catalogNames.CZECH_NAMES)) assert.ok(ids.has(id), id);
  const named = structuredClone(targets);
  const title = (id) => named.find((target) => target.targetId === id).displayName;
  catalogNames.applyNames(named, "cs", constellations);
  assert.deepEqual([title("NGC6705"), title("NGC2301"), title("NGC5457")], ["M11 – Divoká kachna", "NGC 2301", "M101 – Galaxie Větrník"]);
  assert.deepEqual([title("NGC0281"), title("ESO056-115"), title("C009")], ["NGC 281 – Mlhovina Pacman", "ESO 56-115 – Velký Magellanův oblak", "C9"]);
  assert.equal(named.find((target) => target.targetId === "NGC6611").constellation, "Had");
  catalogNames.applyNames(named, "en", constellations);
  assert.deepEqual([title("NGC6705"), title("NGC2301"), title("NGC5457")], ["M11 – Wild Duck Cluster", "NGC 2301 – Great Bird Cluster", "M101 – Pinwheel Galaxy"]);
});

test("English labels leave the filters and Czech search working and can be switched back", () => {
  const named = structuredClone(targets);
  const label = (target) => [target.objectType.label, target.mapGroup.label, target.dwarf3.framing, target.dwarf3.filter, target.dwarf3.dualBandUse, target.dwarf3.priority.label, target.sameFrameGroup];
  const ids = (list, filters) => catalogMap.filterCatalogTargets(list, filters, null).map((target) => target.targetId).sort();
  catalogNames.applyNames(named, "en", constellations);
  // Mimo češtinu smí mít diakritiku jen Boötes.
  for (const target of named) assert.doesNotMatch([target.displayName, ...label(target)].join(" "), /[ěščřžýáíéúůťďň]/i, target.targetId);
  for (const filters of [{ framings: ["Tele – ořez"] }, { captureMode: "dual-band" }, { captureMode: "astro" }]) {
    assert.deepEqual(ids(named, filters), ids(targets, filters));
  }
  const first = (query) => catalogMap.filterCatalogTargets(named, { query }, null)[0]?.targetId;
  assert.deepEqual(["krabí", "Pinwheel Galaxy", "Jesličky"].map(first), ["NGC1952", "NGC5457", "NGC2632"]);
  assert.ok(ids(named, { query: "planetární mlhovina" }).length >= 35);
  catalogNames.applyNames(named, "cs", constellations);
  assert.deepEqual(named.map(label), targets.map(label));
});

test("English photo texts change only what differs and use the catalogue's names of types", () => {
  const keys = ["title", "objectId", "commonName", "type", "equipment", "exposure", "location", "notes"];
  for (const photo of photos) {
    assert.ok(photo.en?.type, `${photo.id}: chybí pole en`);
    for (const [key, value] of Object.entries(photo.en)) {
      assert.ok(keys.includes(key) && value !== photo[key], `${photo.id}: ${key}`);
      assert.doesNotMatch(value, /[ěščřžýáíéúůťďň]/i, photo.id);
    }
  }
});

test("every nebula type belongs to the nebula group and group counts match the data", () => {
  for (const target of targets) {
    if (["HII", "SNR", "RfN", "DrkN", "Neb"].includes(target.objectType.code)) assert.equal(target.mapGroup.id, "nebulae", target.targetId);
  }
  for (const group of mapGroups) assert.equal(group.count, targets.filter((target) => target.mapGroup.id === group.id).length, group.id);
});

test("recommendations wait for the nearest night in daylight and start at once when it is dark", () => {
  const start = (value, place = prague) => recommendations.nearestDarkStart(new Date(value), place)?.toISOString() ?? null;
  assert.match(start("2026-06-21T10:00:00Z"), /^2026-06-21T21:0/);
  assert.equal(start("2026-12-25T17:30:00Z"), "2026-12-25T17:30:00.000Z");
  // Do svítání zbývá méně než 20 minut, platí až další noc.
  assert.match(start("2026-12-25T05:35:00Z"), /^2026-12-25T16:2/);
  assert.equal(start("2026-06-21T10:00:00Z", { lat: 65, lon: 14 }), null);
});
