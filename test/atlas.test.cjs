const test = require("node:test");
const assert = require("node:assert/strict");
const astronomy = require("../docs/assets/vendor/astronomy-engine-2.1.19.min.js");
const visibility = require("../docs/assets/catalog-visibility.js");
const catalogMap = require("../docs/assets/catalog-map.js");
const time = require("../docs/assets/time-controls.js");
const { targets } = require("../docs/data/catalog.json");
const photos = require("../docs/data/objects.json");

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
    assert.equal(time.toInputValues(time.addCalendarDays(first, 1)).time, "02:30");
    assert.equal(time.parseLocal("2026-03-29", "02:30"), null);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
