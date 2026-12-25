const { L, plural, locale: LOCALE, localizePhoto } = window.AtlasLanguage;

const BASE_WIDTH = 2400;
const BASE_HEIGHT = 1200;
const MIN_ZOOM = 0.28;
const MAX_ZOOM = 8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const VISIBILITY_MASK_WIDTH = 1200;
const VISIBILITY_MASK_HEIGHT = 600;
const MILKY_WAY_MASK_WIDTH = 720;
const MILKY_WAY_MASK_HEIGHT = 360;
const ALTITUDE_CONTOUR_COLUMNS = 360;
const ALTITUDE_CONTOUR_ROWS = 180;
const POLAR_DIRECTION_LIMIT = 89.5;
const CATALOG_LABEL_PADDING = 4;
const RECOMMENDATION_MAP_LIMIT = 12;

const catalogVisibilityApi = window.CatalogVisibility;
if (!catalogVisibilityApi) {
  throw new Error("Chybí modul dynamické viditelnosti katalogu.");
}
const catalogNamesApi = window.CatalogNames;
if (!catalogNamesApi) {
  throw new Error("Chybí modul názvů katalogových cílů.");
}
const catalogRecommendationsApi = window.CatalogRecommendations;
if (!catalogRecommendationsApi) {
  throw new Error("Chybí modul doporučení katalogových cílů.");
}
const catalogMapApi = window.CatalogMap;
if (!catalogMapApi) {
  throw new Error("Chybí modul katalogové mapy.");
}
const solarSystemApi = window.AstroSolarSystem;
if (!solarSystemApi) {
  throw new Error("Chybí modul Sluneční soustavy.");
}
const milkyWayApi = window.AstroMilkyWay;
if (!milkyWayApi) {
  throw new Error("Chybí modul masky Mléčné dráhy.");
}
const constellationAtlasApi = window.AstroConstellations;
if (!constellationAtlasApi) {
  throw new Error("Chybí modul souhvězdného atlasu.");
}

const OBSERVING_PLACES = [
  { id: "praha", name: L("Praha", "Prague"), lat: 50.0755, lon: 14.4378 },
  { id: "brno", name: "Brno", lat: 49.1951, lon: 16.6068 },
  { id: "ostrava", name: "Ostrava", lat: 49.8209, lon: 18.2625 },
  { id: "plzen", name: "Plzeň", lat: 49.7384, lon: 13.3736 },
  { id: "hradec-kralove", name: "Hradec Králové", lat: 50.2092, lon: 15.8328 },
];

const CUSTOM_PLACE_ID = "custom";
const LOCATION_CHANGE_EVENT = "astroAtlas:locationchange";
const LOCATION_STORAGE_KEY = "astroAtlas.observingPlace";
const CUSTOM_LOCATION_STORAGE_KEY = "astroAtlas.customPlace";
const SAVED_LOCATIONS_STORAGE_KEY = "astroAtlas.savedPlaces.v1";
const MAX_SAVED_PLACES = 50;
const MOBILE_VISIBILITY_PANEL_KEY = "astroAtlas.mobile.visibilityPanelCollapsed";
const MOBILE_ORIENTATION_PANEL_KEY = "astroAtlas.mobile.orientationPanelCollapsed";
const MOBILE_LAYERS_PANEL_KEY = "astroAtlas.mobile.layersPanelCollapsed";
const MAP_STATUS_PANEL_KEY = "astroAtlas.map.statusPanelCollapsed";
const HORIZON_STORAGE_KEY = "astroAtlas.layers.horizon";
const PHOTO_LAYER_STORAGE_KEY = "astroAtlas.layers.photos";
const CATALOG_LAYER_STORAGE_KEY = "astroAtlas.layers.catalog";
const SOLAR_LAYER_STORAGE_KEY = "astroAtlas.layers.solarSystem";
const MILKY_WAY_LAYER_STORAGE_KEY = "astroAtlas.layers.milkyWay";
const CONSTELLATION_LABELS_STORAGE_KEY = "astroAtlas.layers.constellationLabels";
const CONSTELLATION_FIGURES_STORAGE_KEY = "astroAtlas.layers.constellationFigures";
const CONSTELLATION_BOUNDARIES_STORAGE_KEY = "astroAtlas.layers.constellationBoundaries";
const CATALOG_SHOW_ALL_STORAGE_KEY = "astroAtlas.layers.catalogShowAll";
const CATALOG_PHOTO_STATUS_STORAGE_KEY = "astroAtlas.catalog.photoStatus";
const CATALOG_FILTERS_STORAGE_KEY = "astroAtlas.catalog.filters";
const RECOMMENDATION_LIMIT_STORAGE_KEY = "astroAtlas.recommendations.limit";
const TIME_PLAYBACK_STEP_STORAGE_KEY = "astroAtlas.time.playbackStep";
const TIME_PLAYBACK_INTERVAL_MS = 850;
const TIMELINE_RENDER_DELAY_MS = 90;
const MOBILE_LAYOUT_QUERY = "(max-width: 720px)";
const NARROW_LAYOUT_QUERY = "(max-width: 1180px)";
// Mapa, detail a seznam jsou pod sebou (stejná šířka jako ve styles.css).
const stackedLayout = window.matchMedia("(max-width: 1180px)");
const COMPACT_FULLSCREEN_QUERY = "(max-width: 920px)";
const MAP_FULLSCREEN_CHANGE_EVENT = "astroAtlas:mapfullscreenchange";
const PHOTO_VIEWER_MAX_SCALE = 6;

const timeControlsApi = window.AstroTimeControls;
if (!timeControlsApi) {
  throw new Error("Chybí modul časové osy atlasu.");
}
const mapGesturesApi = window.AstroMapGestures;
if (!mapGesturesApi) {
  throw new Error("Chybí modul dotykového ovládání mapy.");
}

function readLocationStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocationStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // The selected location still works for the current session.
    return false;
  }
}

function readBooleanPreference(key, fallback) {
  const value = readLocationStorage(key);
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function readNumberPreference(key, fallback, minimum, maximum) {
  const stored = readLocationStorage(key);
  if (stored === null || stored === "") return fallback;
  const value = Number(stored);
  return Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback;
}

function readCatalogFiltersPreference() {
  let stored = null;
  try {
    stored = JSON.parse(readLocationStorage(CATALOG_FILTERS_STORAGE_KEY) || "null");
  } catch {
    stored = null;
  }
  const legacyPhotoStatus = catalogMapApi.normalizePhotoStatus(readLocationStorage(CATALOG_PHOTO_STATUS_STORAGE_KEY));
  return catalogMapApi.normalizeCatalogFilters({
    ...(stored && typeof stored === "object" ? stored : {}),
    photoStatus: stored?.photoStatus || legacyPhotoStatus,
    query: "",
  });
}

// Přijímá i tvary „49,5000° N“ a „W 3.7“.
function parseLocationCoordinate(value) {
  const match = /^([NSEW])?\s*([+-]?)\s*(\d+(?:[.,]\d+)?)\s*°?\s*([NSEW])?$/i
    .exec(String(value ?? "").trim().replace(/[−–]/g, "-"));
  if (!match) return null;
  const number = Number(match[3].replace(",", "."));
  const negative = match[2] === "-" || /[SW]/i.test(match[1] || match[4] || "");
  return negative ? -number : number;
}

// Dvojice zkopírovaná z map do jednoho pole: „49.8123, 14.5122“.
function splitCoordinatePair(value) {
  const text = String(value ?? "").trim();
  const match = /^([^;]+);([^;]+)$/.exec(text)
    || /^(.+?),\s+(.+)$/.exec(text)
    || /^([^,;]*\d\.\d[^,;]*),([^,;]+)$/.exec(text)
    || /^(\S+(?:\s*[°NSEW]+)?)\s+(\S+(?:\s*[°NSEW]+)?)$/i.exec(text);
  const parts = match?.slice(1);
  return parts?.every((part) => parseLocationCoordinate(part) !== null) ? parts : null;
}

function validateLocationCoordinates(latitude, longitude) {
  const [latitudeValue, longitudeValue] = splitCoordinatePair(latitude) || [latitude, longitude];
  const lat = parseLocationCoordinate(latitudeValue);
  const lon = parseLocationCoordinate(longitudeValue);
  if (lat === null || lon === null) {
    return { error: L("Zadej souřadnice jako čísla, třeba 50,0755 a 14,4378.", "Enter the coordinates as numbers, such as 50.0755 and 14.4378.") };
  }
  if (lat < -90 || lat > 90) {
    return { error: L("Zeměpisná šířka musí být od −90 do 90°.", "Latitude must be between −90 and 90°.") };
  }
  if (lon < -180 || lon > 180) {
    return { error: L("Zeměpisná délka musí být od −180 do 180°.", "Longitude must be between −180 and 180°.") };
  }
  return { lat, lon };
}

function coordinateText(value, positive, negative) {
  return `${Math.abs(value).toFixed(4).replace(".", L(",", "."))}° ${value >= 0 ? positive : negative}`;
}

function normalizePlaceName(value) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: L("Zadej název místa.", "Enter a name for the place.") };
  if (name.length > 50) return { error: L("Název místa může mít nejvýše 50 znaků.", "The name can have at most 50 characters.") };
  return { name };
}

function readLegacyCustomObservingPlace() {
  try {
    const stored = JSON.parse(readLocationStorage(CUSTOM_LOCATION_STORAGE_KEY) || "null");
    const validation = validateLocationCoordinates(stored?.lat, stored?.lon);
    if (validation.error) return null;
    return {
      id: "saved:legacy",
      name: L("Vlastní místo", "My place"),
      lat: validation.lat,
      lon: validation.lon,
    };
  } catch {
    return null;
  }
}

let savedPlacesMemory = null;

function normalizeSavedPlace(record) {
  const id = String(record?.id || "").trim();
  const name = normalizePlaceName(record?.name);
  const coordinates = validateLocationCoordinates(record?.lat, record?.lon);
  if (!id.startsWith("saved:") || name.error || coordinates.error) return null;
  return {
    id,
    name: name.name,
    lat: coordinates.lat,
    lon: coordinates.lon,
  };
}

function persistSavedObservingPlaces(places) {
  savedPlacesMemory = places.map((place) => ({ ...place }));
  writeLocationStorage(SAVED_LOCATIONS_STORAGE_KEY, JSON.stringify(savedPlacesMemory));
}

function readSavedObservingPlaces() {
  if (savedPlacesMemory) return savedPlacesMemory.map((place) => ({ ...place }));
  let parsed = null;
  try {
    parsed = JSON.parse(readLocationStorage(SAVED_LOCATIONS_STORAGE_KEY) || "null");
  } catch {
    parsed = null;
  }

  const seenIds = new Set();
  const places = (Array.isArray(parsed) ? parsed : [])
    .map(normalizeSavedPlace)
    .filter((place) => place && !seenIds.has(place.id) && seenIds.add(place.id))
    .slice(0, MAX_SAVED_PLACES);

  if (!Array.isArray(parsed)) {
    const legacy = readLegacyCustomObservingPlace();
    if (legacy) {
      places.push(legacy);
      if (readLocationStorage(LOCATION_STORAGE_KEY) === CUSTOM_PLACE_ID) {
        writeLocationStorage(LOCATION_STORAGE_KEY, legacy.id);
      }
    }
  }

  persistSavedObservingPlaces(places);
  return places.map((place) => ({ ...place }));
}

function createSavedPlaceId() {
  const uuid = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `saved:${uuid}`;
}

const AstroLocation = {
  presets: OBSERVING_PLACES,
  customId: CUSTOM_PLACE_ID,
  eventName: LOCATION_CHANGE_EVENT,
  limit: MAX_SAVED_PLACES,
  validate: validateLocationCoordinates,
  getSavedPlaces: readSavedObservingPlaces,
  isSavedId(id) {
    return readSavedObservingPlaces().some((place) => place.id === id);
  },
  getCustomPlace() {
    const selectedId = this.getSelectedId();
    return this.isSavedId(selectedId) ? this.getPlace(selectedId) : null;
  },
  getPlace(id) {
    return OBSERVING_PLACES.find((place) => place.id === id)
      || readSavedObservingPlaces().find((place) => place.id === id)
      || OBSERVING_PLACES[0];
  },
  getSelectedId() {
    const saved = readSavedObservingPlaces();
    const stored = readLocationStorage(LOCATION_STORAGE_KEY) || readLocationStorage("astroAtlas.forecastPlace");
    if (saved.some((place) => place.id === stored)) return stored;
    return OBSERVING_PLACES.some((place) => place.id === stored) ? stored : OBSERVING_PLACES[0].id;
  },
  formatPlace(place, includeCoordinates = false) {
    if (!includeCoordinates || !this.isSavedId(place.id)) return place.name;
    return `${place.name} · ${coordinateText(place.lat, "N", "S")} · ${coordinateText(place.lon, "E", "W")}`;
  },
  customOptionLabel() {
    return L("Přidat vlastní místo…", "Add your own place…");
  },
  select(id, source = "unknown") {
    if (id === CUSTOM_PLACE_ID) return this.getPlace(this.getSelectedId());
    const selectedId = this.getPlace(id).id;
    const place = this.getPlace(selectedId);
    writeLocationStorage(LOCATION_STORAGE_KEY, selectedId);
    window.dispatchEvent(new CustomEvent(LOCATION_CHANGE_EVENT, { detail: { id: selectedId, place, source } }));
    return place;
  },
  savePlace(nameValue, latitude, longitude, id = null, source = "unknown") {
    const name = normalizePlaceName(nameValue);
    if (name.error) return name;
    const coordinates = validateLocationCoordinates(latitude, longitude);
    if (coordinates.error) return coordinates;
    const places = readSavedObservingPlaces();
    const existingIndex = id ? places.findIndex((place) => place.id === id) : -1;
    if (existingIndex < 0 && places.length >= MAX_SAVED_PLACES) {
      return { error: L(`Lze uložit nejvýše ${MAX_SAVED_PLACES} míst.`, `You can save at most ${MAX_SAVED_PLACES} places.`) };
    }
    const duplicateName = places.some((place, index) => (
      index !== existingIndex && place.name.localeCompare(name.name, LOCALE, { sensitivity: "base" }) === 0
    ));
    if (duplicateName) return { error: L("Místo s tímto názvem už existuje.", "A place with this name already exists.") };
    const place = {
      id: existingIndex >= 0 ? places[existingIndex].id : createSavedPlaceId(),
      name: name.name,
      lat: coordinates.lat,
      lon: coordinates.lon,
    };
    if (existingIndex >= 0) places[existingIndex] = place;
    else places.push(place);
    persistSavedObservingPlaces(places);
    writeLocationStorage(LOCATION_STORAGE_KEY, place.id);
    window.dispatchEvent(new CustomEvent(LOCATION_CHANGE_EVENT, {
      detail: { id: place.id, place, source, action: existingIndex >= 0 ? "update" : "create" },
    }));
    return { place, count: places.length };
  },
  saveCustom(latitude, longitude, source = "unknown") {
    return this.savePlace(L("Vlastní místo", "My place"), latitude, longitude, null, source);
  },
  deletePlace(id, source = "unknown") {
    const places = readSavedObservingPlaces();
    const deleted = places.find((place) => place.id === id);
    if (!deleted) return { error: L("Uložené místo nebylo nalezeno.", "The saved place was not found.") };
    persistSavedObservingPlaces(places.filter((place) => place.id !== id));
    const selectedId = this.getSelectedId();
    const place = this.getPlace(selectedId);
    writeLocationStorage(LOCATION_STORAGE_KEY, selectedId);
    window.dispatchEvent(new CustomEvent(LOCATION_CHANGE_EVENT, {
      detail: { id: selectedId, place, source, action: "delete", deletedId: id },
    }));
    return { place, deleted, count: places.length - 1 };
  },
};

window.AstroLocation = AstroLocation;

const state = {
  objects: [],
  objectsLoadVersion: 0,
  filtered: [],
  catalog: {
    status: "loading",
    metadata: null,
    targets: [],
    filtered: [],
    byId: new Map(),
    rendered: [],
    photoLinks: catalogMapApi.buildPhotoLinkIndex([]),
    filters: readCatalogFiltersPreference(),
    visibility: {
      byId: new Map(),
      calculationKey: "",
      error: null,
    },
  },
  constellations: {
    metadata: null,
    items: [],
    boundarySegments: [],
    error: null,
  },
  selectedId: null,
  hoveredId: null,
  selectedCatalogId: null,
  hoveredCatalogId: null,
  selectedSolarId: null,
  hoveredSolarId: null,
  sidebarMode: "photos",
  photoTargetFilterId: null,
  photoViewer: {
    scale: 1,
    x: 0,
    y: 0,
    pointers: new Map(),
    pinchDistance: 0,
    pinchMidpoint: null,
  },
  mapGesture: {
    pointers: new Map(),
    pinchDistance: 0,
    pinchMidpoint: null,
    hadMultiplePointers: false,
  },
  mapFullscreen: {
    active: false,
    native: false,
  },
  selectionSummary: {
    tappedKey: null,
    dismissedKey: null,
  },
  view: { scale: 1, fitScale: 1, x: 0, y: 0 },
  dragging: false,
  dragMoved: false,
  dragStart: { x: 0, y: 0 },
  dpr: 1,
  size: { width: 0, height: 0 },
  visibility: {
    enabled: readBooleanPreference(HORIZON_STORAGE_KEY, true),
    placeId: AstroLocation.getSelectedId(),
  },
  layers: {
    photos: readBooleanPreference(PHOTO_LAYER_STORAGE_KEY, true),
    catalog: readBooleanPreference(CATALOG_LAYER_STORAGE_KEY, true),
    solar: readBooleanPreference(SOLAR_LAYER_STORAGE_KEY, true),
    milkyWay: readBooleanPreference(MILKY_WAY_LAYER_STORAGE_KEY, true),
    constellationLabels: readBooleanPreference(CONSTELLATION_LABELS_STORAGE_KEY, true),
    constellationFigures: readBooleanPreference(CONSTELLATION_FIGURES_STORAGE_KEY, true),
    constellationBoundaries: readBooleanPreference(CONSTELLATION_BOUNDARIES_STORAGE_KEY, false),
    catalogShowAll: readBooleanPreference(CATALOG_SHOW_ALL_STORAGE_KEY, false),
  },
  solar: {
    bodies: [],
    byId: new Map(),
    rendered: [],
    calculationKey: "",
    error: null,
  },
  recommendations: {
    items: [],
    byTargetId: new Map(),
    eligibleCount: 0,
    consideredCount: 0,
    limit: readNumberPreference(RECOMMENDATION_LIMIT_STORAGE_KEY, 20, 5, 30),
    skyTimeline: null,
    skyKey: "",
    startsLater: false,
    visibility: { byId: new Map(), calculationKey: "" },
    calculationKey: "",
    error: null,
  },
  time: {
    instant: null,
    // Čas nikdo ručně neměnil, po návratu na kartu se proto smí posunout na aktuální.
    followsNow: true,
    playing: false,
    timerId: null,
    timelineRenderId: null,
    playbackStepMinutes: timeControlsApi.normalizePlaybackStep(
      readNumberPreference(TIME_PLAYBACK_STEP_STORAGE_KEY, 60, 15, 180),
    ),
  },
};

const elements = {
  skyStage: document.querySelector(".sky-stage"),
  canvas: document.querySelector("#skyCanvas"),
  searchInput: document.querySelector("#searchInput"),
  constellationFilter: document.querySelector("#constellationFilter"),
  typeFilter: document.querySelector("#typeFilter"),
  yearFilter: document.querySelector("#yearFilter"),
  equipmentFilter: document.querySelector("#equipmentFilter"),
  resetViewButton: document.querySelector("#resetViewButton"),
  mapPanelDock: document.querySelector("#mapPanelDock"),
  visibilityDockButton: document.querySelector("#visibilityDockButton"),
  layersDockButton: document.querySelector("#layersDockButton"),
  filtersDockButton: document.querySelector("#filtersDockButton"),
  orientationDockButton: document.querySelector("#orientationDockButton"),
  statusDockButton: document.querySelector("#statusDockButton"),
  mapFullscreenButton: document.querySelector("#mapFullscreenButton"),
  collapseAllMapPanelsButton: document.querySelector("#collapseAllMapPanelsButton"),
  visibilityPanel: document.querySelector(".visibility-panel"),
  visibilityPanelToggle: document.querySelector("#visibilityPanelToggle"),
  visibilityToggle: document.querySelector("#visibilityToggle"),
  placeSelect: document.querySelector("#placeSelect"),
  atlasCoordinateEditor: document.querySelector("#atlasCoordinateEditor"),
  atlasPlaceNameInput: document.querySelector("#atlasPlaceNameInput"),
  atlasLatitudeInput: document.querySelector("#atlasLatitudeInput"),
  atlasLongitudeInput: document.querySelector("#atlasLongitudeInput"),
  atlasApplyCoordinatesButton: document.querySelector("#atlasApplyCoordinatesButton"),
  atlasDeletePlaceButton: document.querySelector("#atlasDeletePlaceButton"),
  atlasPlaceCount: document.querySelector("#atlasPlaceCount"),
  atlasCoordinateError: document.querySelector("#atlasCoordinateError"),
  layersPanel: document.querySelector("#layersPanel"),
  layersPanelToggle: document.querySelector("#layersPanelToggle"),
  photoLayerToggle: document.querySelector("#photoLayerToggle"),
  catalogLayerToggle: document.querySelector("#catalogLayerToggle"),
  solarLayerToggle: document.querySelector("#solarLayerToggle"),
  milkyWayLayerToggle: document.querySelector("#milkyWayLayerToggle"),
  constellationLabelsToggle: document.querySelector("#constellationLabelsToggle"),
  constellationFiguresToggle: document.querySelector("#constellationFiguresToggle"),
  constellationBoundariesToggle: document.querySelector("#constellationBoundariesToggle"),
  constellationLabelsCount: document.querySelector("#constellationLabelsCount"),
  constellationFiguresCount: document.querySelector("#constellationFiguresCount"),
  catalogShowAllToggle: document.querySelector("#catalogShowAllToggle"),
  catalogShowAllLabel: document.querySelector("#catalogShowAllLabel"),
  catalogPhotoFilter: document.querySelector("#catalogPhotoFilter"),
  catalogPhotoStatusInputs: [...document.querySelectorAll('input[name="catalogPhotoStatus"]')],
  catalogAllCount: document.querySelector("#catalogAllCount"),
  catalogPhotographedCount: document.querySelector("#catalogPhotographedCount"),
  catalogUnphotographedCount: document.querySelector("#catalogUnphotographedCount"),
  catalogFiltersButton: document.querySelector("#catalogFiltersButton"),
  catalogQuickResetButton: document.querySelector("#catalogQuickResetButton"),
  catalogFilterSummary: document.querySelector("#catalogFilterSummary"),
  photoLayerCount: document.querySelector("#photoLayerCount"),
  solarLayerCount: document.querySelector("#solarLayerCount"),
  catalogLayerStatus: document.querySelector("#catalogLayerStatus"),
  catalogDensityStatus: document.querySelector("#catalogDensityStatus"),
  catalogSelectionPanel: document.querySelector("#catalogSelectionPanel"),
  catalogSelectionName: document.querySelector("#catalogSelectionName"),
  catalogSelectionStatus: document.querySelector("#catalogSelectionStatus"),
  catalogOpenPhotosButton: document.querySelector("#catalogOpenPhotosButton"),
  catalogClearSelectionButton: document.querySelector("#catalogClearSelectionButton"),
  visibilityDate: document.querySelector("#visibilityDate"),
  visibilityTime: document.querySelector("#visibilityTime"),
  nowVisibilityButton: document.querySelector("#nowVisibilityButton"),
  visibilityStatus: document.querySelector("#visibilityStatus"),
  timeStepButtons: [...document.querySelectorAll("[data-time-step-minutes], [data-time-step-days]")],
  timePlaybackButton: document.querySelector("#timePlaybackButton"),
  timePlaybackStep: document.querySelector("#timePlaybackStep"),
  timeTimeline: document.querySelector("#timeTimeline"),
  timeWindowTrack: document.querySelector("#timeWindowTrack"),
  timeWindowPrimary: document.querySelector("#timeWindowPrimary"),
  timeAxisMidnight: document.querySelector("#timeAxisMidnight"),
  timeWindowOutput: document.querySelector("#timeWindowOutput"),
  orientationHud: document.querySelector("#orientationHud"),
  orientationHudToggle: document.querySelector("#orientationHudToggle"),
  mapHud: document.querySelector("#mapHud"),
  mapPositionReadout: document.querySelector("#mapPositionReadout"),
  orientationDirections: document.querySelector(".orientation-directions"),
  meridianLegend: document.querySelector(".orientation-legend .is-meridian")?.closest("span"),
  zenithLegend: document.querySelector(".orientation-legend .legend-zenith")?.closest("span"),
  zoomInButton: document.querySelector("#zoomInButton"),
  zoomOutButton: document.querySelector("#zoomOutButton"),
  visibleCount: document.querySelector("#visibleCount"),
  placedCount: document.querySelector("#placedCount"),
  catalogMapCount: document.querySelector("#catalogMapCount"),
  recommendationMapCount: document.querySelector("#recommendationMapCount"),
  solarMapCount: document.querySelector("#solarMapCount"),
  listCount: document.querySelector("#listCount"),
  photoListTitle: document.querySelector("#photoListTitle"),
  photoFiltersToggleButton: document.querySelector("#photoFiltersToggleButton"),
  photoFiltersPanel: document.querySelector("#photoFiltersPanel"),
  clearPhotoTargetFilterButton: document.querySelector("#clearPhotoTargetFilterButton"),
  objectList: document.querySelector("#objectList"),
  detailPanel: document.querySelector("#detailPanel"),
  sidebarTabs: [...document.querySelectorAll("[data-sidebar-mode]")],
  photoResultsWrap: document.querySelector("#photoResultsWrap"),
  catalogResultsWrap: document.querySelector("#catalogResultsWrap"),
  recommendationResultsWrap: document.querySelector("#recommendationResultsWrap"),
  solarResultsWrap: document.querySelector("#solarResultsWrap"),
  catalogResultsCount: document.querySelector("#catalogResultsCount"),
  catalogResultsList: document.querySelector("#catalogResultsList"),
  recommendationResultsCount: document.querySelector("#recommendationResultsCount"),
  recommendationResultsList: document.querySelector("#recommendationResultsList"),
  recommendationFilterButton: document.querySelector("#recommendationFilterButton"),
  recommendationResetButton: document.querySelector("#recommendationResetButton"),
  recommendationPlaceLabel: document.querySelector("#recommendationPlaceLabel"),
  recommendationTimeLabel: document.querySelector("#recommendationTimeLabel"),
  recommendationWindowLabel: document.querySelector("#recommendationWindowLabel"),
  recommendationLimitsLabel: document.querySelector("#recommendationLimitsLabel"),
  recommendationPhotoStatusInputs: [...document.querySelectorAll('input[name="recommendationPhotoStatus"]')],
  recommendationLimit: document.querySelector("#recommendationLimit"),
  recommendationLimitOutput: document.querySelector("#recommendationLimitOutput"),
  recommendationActiveFilters: document.querySelector("#recommendationActiveFilters"),
  solarResultsCount: document.querySelector("#solarResultsCount"),
  solarResultsList: document.querySelector("#solarResultsList"),
  solarPlaceLabel: document.querySelector("#solarPlaceLabel"),
  solarTimeLabel: document.querySelector("#solarTimeLabel"),
  catalogSearchInput: document.querySelector("#catalogSearchInput"),
  catalogActiveFilters: document.querySelector("#catalogActiveFilters"),
  catalogResultsFilterButton: document.querySelector("#catalogResultsFilterButton"),
  catalogResultsResetButton: document.querySelector("#catalogResultsResetButton"),
  catalogFiltersDialog: document.querySelector("#catalogFiltersDialog"),
  catalogFiltersForm: document.querySelector("#catalogFiltersForm"),
  catalogFiltersCloseButton: document.querySelector("#catalogFiltersCloseButton"),
  catalogFiltersCancelButton: document.querySelector("#catalogFiltersCancelButton"),
  catalogFiltersResetButton: document.querySelector("#catalogFiltersResetButton"),
  catalogVisibilityHint: document.querySelector("#catalogVisibilityHint"),
  catalogGroupFilter: document.querySelector("#catalogGroupFilter"),
  catalogTypeFilter: document.querySelector("#catalogTypeFilter"),
  catalogPriorityInputs: [...document.querySelectorAll('input[name="catalogPriority"]')],
  catalogMembershipInputs: [...document.querySelectorAll('input[name="catalogMembership"]')],
  catalogFramingInputs: [...document.querySelectorAll('input[name="catalogFraming"]')],
  catalogCaptureFilter: document.querySelector("#catalogCaptureFilter"),
  catalogDifficultyFilter: document.querySelector("#catalogDifficultyFilter"),
  catalogDifficultyOutput: document.querySelector("#catalogDifficultyOutput"),
  catalogSuitabilityFilter: document.querySelector("#catalogSuitabilityFilter"),
  catalogSuitabilityOutput: document.querySelector("#catalogSuitabilityOutput"),
  catalogIntegrationFilter: document.querySelector("#catalogIntegrationFilter"),
  catalogIntegrationOutput: document.querySelector("#catalogIntegrationOutput"),
  catalogAngularMinFilter: document.querySelector("#catalogAngularMinFilter"),
  catalogAngularMaxFilter: document.querySelector("#catalogAngularMaxFilter"),
  catalogVisibilityMode: document.querySelector("#catalogVisibilityMode"),
  catalogMinimumAltitude: document.querySelector("#catalogMinimumAltitude"),
  catalogMinimumAltitudeOutput: document.querySelector("#catalogMinimumAltitudeOutput"),
  catalogWindowHours: document.querySelector("#catalogWindowHours"),
  catalogWindowHoursOutput: document.querySelector("#catalogWindowHoursOutput"),
  catalogMinimumDuration: document.querySelector("#catalogMinimumDuration"),
  catalogMinimumDurationOutput: document.querySelector("#catalogMinimumDurationOutput"),
  catalogDurationSetting: document.querySelector("[data-duration-setting]"),
  catalogDirectionMode: document.querySelector("#catalogDirectionMode"),
  catalogCustomAzimuth: document.querySelector("#catalogCustomAzimuth"),
  catalogAzimuthStart: document.querySelector("#catalogAzimuthStart"),
  catalogAzimuthEnd: document.querySelector("#catalogAzimuthEnd"),
  catalogHorizonEnabled: document.querySelector("#catalogHorizonEnabled"),
  catalogHorizonProfile: document.querySelector("#catalogHorizonProfile"),
  catalogHorizonInputs: [...document.querySelectorAll("[data-horizon-direction]")],
  catalogPolarVisibilityStatus: document.querySelector("#catalogPolarVisibilityStatus"),
  photoViewerDialog: document.querySelector("#photoViewerDialog"),
  photoViewerTitle: document.querySelector("#photoViewerTitle"),
  photoViewerDimensions: document.querySelector("#photoViewerDimensions"),
  photoViewerToolbar: document.querySelector(".photo-viewer-toolbar"),
  photoViewerViewport: document.querySelector("#photoViewerViewport"),
  photoViewerImage: document.querySelector("#photoViewerImage"),
  photoViewerZoomOut: document.querySelector("#photoViewerZoomOut"),
  photoViewerZoomOutput: document.querySelector("#photoViewerZoomOutput"),
  photoViewerZoomIn: document.querySelector("#photoViewerZoomIn"),
  photoViewerReset: document.querySelector("#photoViewerReset"),
  photoViewerClose: document.querySelector("#photoViewerClose"),
};

function readPanelCollapsedPreference(key) {
  const value = readLocationStorage(key);
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function setMapPanelCollapsed(config, collapsed) {
  const expanded = !collapsed;
  config.panel.classList.toggle("is-collapsed", collapsed);
  config.dockButton.classList.toggle("is-active", expanded);
  config.dockButton.setAttribute("aria-expanded", String(expanded));
  config.dockButton.setAttribute("aria-pressed", String(expanded));
  config.dockButton.setAttribute("aria-label", expanded ? config.labels.hide : config.labels.show);
  config.dockButton.title = expanded ? config.labels.hide : config.labels.show;
  if (config.panelButton) {
    config.panelButton.setAttribute("aria-expanded", String(expanded));
    config.panelButton.setAttribute("aria-label", config.labels.hide);
    config.panelButton.title = config.labels.hide;
    config.panelButton.querySelector("span").textContent = "\u2212";
  }
}

function setupCollapsibleMapPanels() {
  const mobileLayout = window.matchMedia(MOBILE_LAYOUT_QUERY);
  const narrowLayout = window.matchMedia(NARROW_LAYOUT_QUERY);
  const compactFullscreenLayout = window.matchMedia(COMPACT_FULLSCREEN_QUERY);
  const panels = [
    {
      panel: elements.visibilityPanel,
      panelButton: elements.visibilityPanelToggle,
      dockButton: elements.visibilityDockButton,
      storageKey: MOBILE_VISIBILITY_PANEL_KEY,
      mobileExclusive: true,
      openByDefault: true,
      labels: {
        show: L("Zobrazit panel Místo a čas", "Show the Place & time panel"),
        hide: L("Minimalizovat panel Místo a čas do lišty", "Minimise the Place & time panel to the bar"),
      },
    },
    {
      panel: elements.orientationHud,
      panelButton: elements.orientationHudToggle,
      dockButton: elements.orientationDockButton,
      storageKey: MOBILE_ORIENTATION_PANEL_KEY,
      mobileExclusive: true,
      labels: {
        show: L("Zobrazit panel Orientace", "Show the Directions panel"),
        hide: L("Minimalizovat panel Orientace do lišty", "Minimise the Directions panel to the bar"),
      },
    },
    {
      panel: elements.layersPanel,
      panelButton: elements.layersPanelToggle,
      dockButton: elements.layersDockButton,
      storageKey: MOBILE_LAYERS_PANEL_KEY,
      mobileExclusive: true,
      labels: {
        show: L("Zobrazit panel Vrstvy", "Show the Layers panel"),
        hide: L("Minimalizovat panel Vrstvy do lišty", "Minimise the Layers panel to the bar"),
      },
    },
    {
      panel: elements.mapHud,
      panelButton: null,
      dockButton: elements.statusDockButton,
      storageKey: MAP_STATUS_PANEL_KEY,
      mobileExclusive: false,
      openByDefault: true,
      labels: {
        show: L("Zobrazit stav mapy", "Show map status"),
        hide: L("Skrýt stav mapy", "Hide map status"),
      },
    },
  ];

  function updateCollapseAllButton() {
    const hasVisiblePanel = panels.some((config) => !config.panel.classList.contains("is-collapsed"));
    elements.collapseAllMapPanelsButton.disabled = !hasVisiblePanel;
  }

  function storePanelState(config, collapsed) {
    writeLocationStorage(config.storageKey, String(collapsed));
  }

  function collapseOtherMobilePanels(activeConfig) {
    const useExclusivePanels = mobileLayout.matches
      || (state.mapFullscreen.active && compactFullscreenLayout.matches);
    if (!useExclusivePanels || !activeConfig.mobileExclusive) return;
    for (const config of panels) {
      if (
        config === activeConfig
        || !config.mobileExclusive
        || config.panel.classList.contains("is-collapsed")
      ) continue;
      setMapPanelCollapsed(config, true);
      storePanelState(config, true);
    }
  }

  for (const config of panels) {
    const preference = readPanelCollapsedPreference(config.storageKey);
    // Bez uložené volby má být vidět hlavně obloha.
    const initialCollapsed = preference ?? (narrowLayout.matches || !config.openByDefault);
    setMapPanelCollapsed(config, initialCollapsed);

    config.dockButton.addEventListener("click", () => {
      const collapsed = !config.panel.classList.contains("is-collapsed");
      setMapPanelCollapsed(config, collapsed);
      storePanelState(config, collapsed);
      if (!collapsed) collapseOtherMobilePanels(config);
      updateCollapseAllButton();
    });

    if (config.panelButton) {
      config.panelButton.addEventListener("click", () => {
        setMapPanelCollapsed(config, true);
        storePanelState(config, true);
        updateCollapseAllButton();
        config.dockButton.focus({ preventScroll: true });
      });
    }
  }

  if (mobileLayout.matches) {
    const expandedPanels = panels.filter(
      (config) => config.mobileExclusive && !config.panel.classList.contains("is-collapsed"),
    );
    if (expandedPanels[0]) collapseOtherMobilePanels(expandedPanels[0]);
  }

  elements.collapseAllMapPanelsButton.addEventListener("click", () => {
    for (const config of panels) {
      setMapPanelCollapsed(config, true);
      storePanelState(config, true);
    }
    updateCollapseAllButton();
  });

  mobileLayout.addEventListener("change", () => {
    const expandedPanels = panels.filter(
      (config) => config.mobileExclusive && !config.panel.classList.contains("is-collapsed"),
    );
    if (expandedPanels[0]) collapseOtherMobilePanels(expandedPanels[0]);
    updateCollapseAllButton();
  });

  window.addEventListener(MAP_FULLSCREEN_CHANGE_EVENT, () => {
    if (!state.mapFullscreen.active || !compactFullscreenLayout.matches) return;
    const expandedPanels = panels.filter(
      (config) => config.mobileExclusive && !config.panel.classList.contains("is-collapsed"),
    );
    if (expandedPanels[0]) collapseOtherMobilePanels(expandedPanels[0]);
    updateCollapseAllButton();
  });

  updateCollapseAllButton();
}

function updateMapFullscreenInterface() {
  const active = state.mapFullscreen.active;
  elements.mapFullscreenButton.setAttribute("aria-pressed", String(active));
  elements.mapFullscreenButton.setAttribute(
    "aria-label",
    active ? L("Ukončit celou obrazovku mapy", "Exit full-screen map") : L("Roztáhnout mapu na celou obrazovku", "Expand the map to full screen"),
  );
  elements.mapFullscreenButton.title = active ? L("Ukončit celou obrazovku", "Exit full screen") : L("Celá obrazovka", "Full screen");
  elements.mapFullscreenButton.querySelector("span").textContent = active ? "×" : "⛶";
}

function setMapFullscreenActive(active) {
  if (state.mapFullscreen.active === active) return;
  state.mapFullscreen.active = active;
  document.body.classList.toggle("map-fullscreen", active);
  updateMapFullscreenInterface();
  window.dispatchEvent(new CustomEvent(MAP_FULLSCREEN_CHANGE_EVENT, { detail: { active } }));
  requestAnimationFrame(() => resizeCanvas(true));
}

async function enterMapFullscreen() {
  setMapFullscreenActive(true);
  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return;
  state.mapFullscreen.native = true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    state.mapFullscreen.native = Boolean(document.fullscreenElement);
  } catch {
    state.mapFullscreen.native = false;
  }
}

async function exitMapFullscreen() {
  const shouldExitNative = Boolean(document.fullscreenElement && document.exitFullscreen);
  state.mapFullscreen.native = false;
  setMapFullscreenActive(false);
  if (!shouldExitNative) return;
  try {
    await document.exitFullscreen();
  } catch {
    // The CSS fullscreen fallback has already been closed.
  }
}

function toggleMapFullscreen() {
  if (state.mapFullscreen.active) exitMapFullscreen();
  else enterMapFullscreen();
}

function handleNativeFullscreenChange() {
  if (document.fullscreenElement) {
    state.mapFullscreen.native = true;
    return;
  }
  if (!state.mapFullscreen.native) return;
  state.mapFullscreen.native = false;
  setMapFullscreenActive(false);
}

const ctx = elements.canvas.getContext("2d");
const visibilityMaskCanvas = document.createElement("canvas");
const visibilityMaskContext = visibilityMaskCanvas.getContext("2d");
visibilityMaskCanvas.width = VISIBILITY_MASK_WIDTH;
visibilityMaskCanvas.height = VISIBILITY_MASK_HEIGHT;
const milkyWayMaskCanvas = document.createElement("canvas");
const milkyWayMaskContext = milkyWayMaskCanvas.getContext("2d");
milkyWayMaskCanvas.width = MILKY_WAY_MASK_WIDTH;
milkyWayMaskCanvas.height = MILKY_WAY_MASK_HEIGHT;
let visibilityMaskKey = "";
let horizonFrame = null;
let milkyWayMaskReady = false;
let altitudeContourCache = { key: "", segments: [] };

let mapLabels = null;
const labelWidths = new Map();

const STAR_CATALOG = [
  { name: "Sirius", ra: "06h 45m 08s", dec: "-16° 42' 58\"", mag: -1.46, con: "Canis Major" },
  { name: "Canopus", ra: "06h 23m 57s", dec: "-52° 41' 44\"", mag: -0.74, con: "Carina" },
  { name: "Arcturus", ra: "14h 15m 40s", dec: "+19° 10' 56\"", mag: -0.05, con: "Boötes" },
  { name: "Vega", ra: "18h 36m 56s", dec: "+38° 47' 01\"", mag: 0.03, con: "Lyra" },
  { name: "Capella", ra: "05h 16m 41s", dec: "+45° 59' 53\"", mag: 0.08, con: "Auriga" },
  { name: "Rigel", ra: "05h 14m 32s", dec: "-08° 12' 06\"", mag: 0.13, con: "Orion" },
  { name: "Procyon", ra: "07h 39m 18s", dec: "+05° 13' 30\"", mag: 0.34, con: "Canis Minor" },
  { name: "Betelgeuse", ra: "05h 55m 10s", dec: "+07° 24' 25\"", mag: 0.42, con: "Orion" },
  { name: "Altair", ra: "19h 50m 47s", dec: "+08° 52' 06\"", mag: 0.77, con: "Aquila" },
  { name: "Aldebaran", ra: "04h 35m 55s", dec: "+16° 30' 33\"", mag: 0.86, con: "Taurus" },
  { name: "Spica", ra: "13h 25m 12s", dec: "-11° 09' 41\"", mag: 0.98, con: "Virgo" },
  { name: "Antares", ra: "16h 29m 24s", dec: "-26° 25' 55\"", mag: 1.06, con: "Scorpius" },
  { name: "Pollux", ra: "07h 45m 19s", dec: "+28° 01' 34\"", mag: 1.14, con: "Gemini" },
  { name: "Fomalhaut", ra: "22h 57m 39s", dec: "-29° 37' 20\"", mag: 1.16, con: "Piscis Austrinus" },
  { name: "Deneb", ra: "20h 41m 26s", dec: "+45° 16' 49\"", mag: 1.25, con: "Cygnus" },
  { name: "Regulus", ra: "10h 08m 22s", dec: "+11° 58' 02\"", mag: 1.35, con: "Leo" },
  { name: "Castor", ra: "07h 34m 36s", dec: "+31° 53' 18\"", mag: 1.58, con: "Gemini" },
  { name: "Bellatrix", ra: "05h 25m 08s", dec: "+06° 20' 59\"", mag: 1.64, con: "Orion" },
  { name: "Elnath", ra: "05h 26m 18s", dec: "+28° 36' 27\"", mag: 1.65, con: "Taurus" },
  { name: "Alnilam", ra: "05h 36m 12s", dec: "-01° 12' 07\"", mag: 1.69, con: "Orion" },
  { name: "Alnitak", ra: "05h 40m 45s", dec: "-01° 56' 34\"", mag: 1.74, con: "Orion" },
  { name: "Alioth", ra: "12h 54m 02s", dec: "+55° 57' 35\"", mag: 1.77, con: "Ursa Major" },
  { name: "Mirfak", ra: "03h 24m 19s", dec: "+49° 51' 40\"", mag: 1.79, con: "Perseus" },
  { name: "Dubhe", ra: "11h 03m 44s", dec: "+61° 45' 04\"", mag: 1.79, con: "Ursa Major" },
  { name: "Mirzam", ra: "06h 22m 42s", dec: "-17° 57' 21\"", mag: 1.98, con: "Canis Major" },
  { name: "Alkaid", ra: "13h 47m 32s", dec: "+49° 18' 48\"", mag: 1.86, con: "Ursa Major" },
  { name: "Sadr", ra: "20h 22m 14s", dec: "+40° 15' 24\"", mag: 2.23, con: "Cygnus" },
  { name: "Mizar", ra: "13h 23m 56s", dec: "+54° 55' 31\"", mag: 2.23, con: "Ursa Major" },
  { name: "Merak", ra: "11h 01m 51s", dec: "+56° 22' 57\"", mag: 2.37, con: "Ursa Major" },
  { name: "Phecda", ra: "11h 53m 49s", dec: "+53° 41' 41\"", mag: 2.44, con: "Ursa Major" },
  { name: "Megrez", ra: "12h 15m 25s", dec: "+57° 01' 57\"", mag: 3.31, con: "Ursa Major" },
  { name: "Alpheratz", ra: "00h 08m 23s", dec: "+29° 05' 26\"", mag: 2.06, con: "Andromeda" },
  { name: "Mirach", ra: "01h 09m 44s", dec: "+35° 37' 14\"", mag: 2.07, con: "Andromeda" },
  { name: "Almach", ra: "02h 03m 54s", dec: "+42° 19' 47\"", mag: 2.1, con: "Andromeda" },
  { name: "Markab", ra: "23h 04m 45s", dec: "+15° 12' 19\"", mag: 2.49, con: "Pegasus" },
  { name: "Scheat", ra: "23h 03m 46s", dec: "+28° 04' 58\"", mag: 2.42, con: "Pegasus" },
  { name: "Algenib", ra: "00h 13m 14s", dec: "+15° 11' 01\"", mag: 2.83, con: "Pegasus" },
  { name: "Caph", ra: "00h 09m 10s", dec: "+59° 08' 59\"", mag: 2.27, con: "Cassiopeia" },
  { name: "Schedar", ra: "00h 40m 30s", dec: "+56° 32' 14\"", mag: 2.24, con: "Cassiopeia" },
  { name: "Cih", ra: "00h 56m 42s", dec: "+60° 43' 00\"", mag: 2.15, con: "Cassiopeia" },
  { name: "Ruchbah", ra: "01h 25m 49s", dec: "+60° 14' 07\"", mag: 2.68, con: "Cassiopeia" },
  { name: "Segin", ra: "01h 54m 23s", dec: "+63° 40' 12\"", mag: 3.35, con: "Cassiopeia" },
  { name: "Alhena", ra: "06h 37m 43s", dec: "+16° 23' 57\"", mag: 1.93, con: "Gemini" },
  { name: "Mintaka", ra: "05h 32m 00s", dec: "-00° 17' 57\"", mag: 2.23, con: "Orion" },
  { name: "Saiph", ra: "05h 47m 45s", dec: "-09° 40' 11\"", mag: 2.07, con: "Orion" },
  { name: "Meissa", ra: "05h 35m 08s", dec: "+09° 56' 03\"", mag: 3.39, con: "Orion" },
  { name: "Maia", ra: "03h 45m 49s", dec: "+24° 22' 03\"", mag: 3.87, con: "Taurus" },
  { name: "Alcyone", ra: "03h 47m 29s", dec: "+24° 06' 18\"", mag: 2.87, con: "Taurus" },
  { name: "Electra", ra: "03h 44m 52s", dec: "+24° 06' 48\"", mag: 3.7, con: "Taurus" },
  { name: "Merope", ra: "03h 46m 19s", dec: "+23° 56' 54\"", mag: 4.18, con: "Taurus" },
  { name: "Kornephoros", ra: "16h 30m 13s", dec: "+21° 29' 22\"", mag: 2.78, con: "Hercules" },
  { name: "Ras Algethi", ra: "17h 14m 38s", dec: "+14° 23' 25\"", mag: 3.48, con: "Hercules" },
  { name: "Sarin", ra: "17h 15m 02s", dec: "+24° 50' 21\"", mag: 3.12, con: "Hercules" },
  { name: "Pi Her", ra: "17h 15m 02s", dec: "+36° 48' 33\"", mag: 3.16, con: "Hercules" },
  { name: "Eta Her", ra: "16h 42m 54s", dec: "+38° 55' 20\"", mag: 3.49, con: "Hercules" },
  { name: "Zeta Her", ra: "16h 41m 17s", dec: "+31° 36' 09\"", mag: 2.81, con: "Hercules" },
  { name: "Epsilon Her", ra: "17h 00m 17s", dec: "+30° 55' 35\"", mag: 3.92, con: "Hercules" },
  { name: "Nekkar", ra: "15h 01m 57s", dec: "+40° 23' 26\"", mag: 3.49, con: "Boötes" },
  { name: "Seginus", ra: "14h 32m 04s", dec: "+38° 18' 29\"", mag: 3.03, con: "Boötes" },
  { name: "Izar", ra: "14h 44m 59s", dec: "+27° 04' 27\"", mag: 2.37, con: "Boötes" },
  { name: "Muphrid", ra: "13h 54m 41s", dec: "+18° 23' 51\"", mag: 2.68, con: "Boötes" },
  { name: "Delta Boo", ra: "15h 15m 30s", dec: "+33° 18' 54\"", mag: 3.47, con: "Boötes" },
  { name: "Porrima", ra: "12h 41m 40s", dec: "-01° 26' 58\"", mag: 2.74, con: "Virgo" },
  { name: "Vindemiatrix", ra: "13h 02m 10s", dec: "+10° 57' 33\"", mag: 2.85, con: "Virgo" },
  { name: "Zavijava", ra: "11h 50m 41s", dec: "+01° 45' 53\"", mag: 3.61, con: "Virgo" },
  { name: "Auva", ra: "12h 55m 36s", dec: "+03° 23' 51\"", mag: 3.38, con: "Virgo" },
  { name: "Heze", ra: "13h 34m 42s", dec: "-00° 35' 45\"", mag: 3.38, con: "Virgo" },
  { name: "Syrma", ra: "14h 16m 00s", dec: "-06° 00' 02\"", mag: 4.08, con: "Virgo" },
  { name: "Alphecca", ra: "15h 34m 41s", dec: "+26° 42' 53\"", mag: 2.23, con: "Corona Borealis" },
  { name: "Nusakan", ra: "15h 27m 49s", dec: "+29° 06' 20\"", mag: 3.68, con: "Corona Borealis" },
  { name: "Gienah", ra: "20h 46m 12s", dec: "+33° 58' 13\"", mag: 2.48, con: "Cygnus" },
  { name: "Albireo", ra: "19h 30m 43s", dec: "+27° 57' 35\"", mag: 3.05, con: "Cygnus" },
  { name: "Eltanin", ra: "17h 56m 36s", dec: "+51° 29' 20\"", mag: 2.24, con: "Draco" },
  { name: "Shaula", ra: "17h 33m 37s", dec: "-37° 06' 13\"", mag: 1.62, con: "Scorpius" },
  { name: "Sargas", ra: "17h 37m 19s", dec: "-42° 59' 52\"", mag: 1.86, con: "Scorpius" },
  { name: "Kaus Australis", ra: "18h 24m 10s", dec: "-34° 23' 05\"", mag: 1.79, con: "Sagittarius" },
  { name: "Nunki", ra: "18h 55m 16s", dec: "-26° 17' 48\"", mag: 2.05, con: "Sagittarius" },
];

for (const star of STAR_CATALOG) {
  star.raDeg = parseRA(star.ra);
  star.decDeg = parseDec(star.dec);
}

const backgroundStars = createBackgroundStars();

function createBackgroundStars() {
  let seed = 20260620;
  const stars = [];
  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 900; i += 1) {
    const raDeg = random() * 360;
    const decDeg = Math.asin(random() * 2 - 1) * (180 / Math.PI);
    const tone = random();
    stars.push({
      raDeg,
      decDeg,
      size: 0.45 + random() * 1.2,
      alpha: 0.16 + tone * 0.52,
    });
  }
  return stars;
}

function parseRA(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const normalized = raw
    .replace(",", ".")
    .replace(/[−–]/g, "-")
    .replace(/[hms]/gi, " ")
    .replace(/[°º]/g, " ")
    .replace(/[:]/g, " ");
  const numbers = normalized.match(/[+-]?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (numbers.length === 0 || numbers.some(Number.isNaN)) return null;
  if (numbers.length === 1) {
    const single = numbers[0];
    const deg = Math.abs(single) <= 24 ? single * 15 : single;
    return normalizeDegrees(deg);
  }
  const sign = numbers[0] < 0 ? -1 : 1;
  const hours = Math.abs(numbers[0]) + (numbers[1] || 0) / 60 + (numbers[2] || 0) / 3600;
  return normalizeDegrees(sign * hours * 15);
}

function parseDec(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const normalized = raw
    .replace(",", ".")
    .replace(/[−–]/g, "-")
    .replace(/[d°º'"]/gi, " ")
    .replace(/[:]/g, " ");
  const numbers = normalized.match(/[+-]?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (numbers.length === 0 || numbers.some(Number.isNaN)) return null;
  const sign = normalized.startsWith("-") || numbers[0] < 0 ? -1 : 1;
  const degrees = Math.abs(numbers[0]) + (numbers[1] || 0) / 60 + (numbers[2] || 0) / 3600;
  return Math.max(-90, Math.min(90, sign * degrees));
}

function normalizeDegrees(value) {
  return ((value % 360) + 360) % 360;
}

function normalizeSignedDegrees(value) {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTimeInput(date) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function julianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

function greenwichSiderealTimeDeg(date) {
  return catalogVisibilityApi.greenwichSiderealTimeDeg(date);
}

function localSiderealTimeDeg(date, lonDeg) {
  return catalogVisibilityApi.localSiderealTimeDeg(date, lonDeg);
}

function formatSiderealTime(deg) {
  const totalMinutes = Math.round((normalizeDegrees(deg) / 15) * 60) % (24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} h ${String(minutes).padStart(2, "0")} min`;
}

function getSelectedPlace() {
  return AstroLocation.getPlace(state.visibility.placeId);
}

function getVisibilityDate() {
  const date = elements.visibilityDate.value;
  const time = elements.visibilityTime.value || "00:00";
  return timeControlsApi.parseLocal(date, time, state.time.instant);
}

function getAtlasCalculationContext() {
  const place = getSelectedPlace();
  const date = getVisibilityDate();
  return date ? { place, date } : null;
}

function getVisibilityContext() {
  if (!state.visibility.enabled) return null;
  const calculationContext = getAtlasCalculationContext();
  if (!calculationContext) return null;
  const { place, date } = calculationContext;
  const key = `${date.getTime()}:${place.lat}:${place.lon}`;
  if (horizonFrame?.key !== key) {
    const rotation = catalogVisibilityApi.horizonRotation(date, place);
    const inverse = window.Astronomy.InverseRotation(rotation);
    const zenith = catalogVisibilityApi.catalogFromHorizontal(90, 0, date, inverse);
    horizonFrame = { key, rotation, inverse, zenith, lstDeg: localSiderealTimeDeg(date, place.lon) };
  }
  return { ...horizonFrame, place, date };
}

function altitudeSine(raDeg, decDeg, visibilityContext) {
  return catalogVisibilityApi.altitudeSineFromLst(
    raDeg, decDeg, visibilityContext.zenith.raDeg, visibilityContext.zenith.decDeg,
  );
}

function horizontalCoordinates(raDeg, decDeg, visibilityContext) {
  const horizontal = catalogVisibilityApi.horizontalCoordinates(
    raDeg, decDeg, visibilityContext.date, visibilityContext.place, visibilityContext.rotation,
  );
  return {
    alt: horizontal.altitudeDeg,
    az: horizontal.azimuthDeg,
  };
}

function equatorialFromHorizontal(altDeg, azDeg, visibilityContext) {
  return catalogVisibilityApi.catalogFromHorizontal(altDeg, azDeg, visibilityContext.date, visibilityContext.inverse);
}

function altitudeDeg(raDeg, decDeg, visibilityContext) {
  return horizontalCoordinates(raDeg, decDeg, visibilityContext).alt;
}

function isSkyPositionVisible(raDeg, decDeg, visibilityContext) {
  return altitudeSine(raDeg, decDeg, visibilityContext) >= 0;
}

function hasStableCardinalDirections(visibilityContext) {
  return Math.abs(visibilityContext.place.lat) < POLAR_DIRECTION_LIMIT;
}

function project(raDeg, decDeg) {
  return {
    x: ((360 - normalizeDegrees(raDeg)) / 360) * BASE_WIDTH,
    y: ((90 - decDeg) / 180) * BASE_HEIGHT,
  };
}

function toScreen(point) {
  return {
    x: point.x * state.view.scale + state.view.x,
    y: point.y * state.view.scale + state.view.y,
  };
}

function toWorld(point) {
  return {
    x: (point.x - state.view.x) / state.view.scale,
    y: (point.y - state.view.y) / state.view.scale,
  };
}

function compassDirectionName(azimuthDeg) {
  const directions = L(
    ["sever", "severovýchod", "východ", "jihovýchod", "jih", "jihozápad", "západ", "severozápad"],
    ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"],
  );
  return directions[Math.round(normalizeDegrees(azimuthDeg) / 45) % directions.length];
}

function skyPositionAtScreenPoint(point) {
  const world = toWorld(point);
  if (world.x < 0 || world.x > BASE_WIDTH || world.y < 0 || world.y > BASE_HEIGHT) return null;
  return {
    raDeg: normalizeDegrees(360 - (world.x / BASE_WIDTH) * 360),
    decDeg: 90 - (world.y / BASE_HEIGHT) * 180,
  };
}

function updateMapPositionReadout(point = null) {
  const visibilityContext = getVisibilityContext();
  elements.orientationHud.hidden = !visibilityContext;
  const stableDirections = visibilityContext ? hasStableCardinalDirections(visibilityContext) : true;
  elements.orientationDirections.hidden = !stableDirections;
  if (elements.meridianLegend) elements.meridianLegend.hidden = !stableDirections;
  if (elements.zenithLegend) elements.zenithLegend.hidden = !stableDirections;
  if (!visibilityContext || !point) {
    elements.mapPositionReadout.textContent = L("Výška — · azimut —", "Altitude — · azimuth —");
    elements.mapPositionReadout.classList.remove("is-below");
    return;
  }

  const skyPosition = skyPositionAtScreenPoint(point);
  if (!skyPosition) {
    elements.mapPositionReadout.textContent = L("Výška — · azimut —", "Altitude — · azimuth —");
    elements.mapPositionReadout.classList.remove("is-below");
    return;
  }

  const horizontal = horizontalCoordinates(skyPosition.raDeg, skyPosition.decDeg, visibilityContext);
  const altitude = Math.round(horizontal.alt);
  const azimuth = Math.round(horizontal.az) % 360;
  const altitudeLabel = `${altitude > 0 ? "+" : ""}${altitude}°`;
  elements.mapPositionReadout.textContent = stableDirections
    ? L(`Výška ${altitudeLabel} · azimut ${azimuth}° · ${compassDirectionName(horizontal.az)}`, `Altitude ${altitudeLabel} · azimuth ${azimuth}° · ${compassDirectionName(horizontal.az)}`)
    : L(`Výška ${altitudeLabel} · světové strany na pólu neurčité`, `Altitude ${altitudeLabel} · no compass directions at the pole`);
  elements.mapPositionReadout.classList.toggle("is-below", horizontal.alt < 0);
}

function imageSrc(path) {
  const value = String(path || "").trim();
  if (/^https?:\/\//i.test(value)) return value;
  const match = value.match(/^([^?#]*)([?#].*)?$/);
  const pathname = String(match?.[1] || "").replace(/^\/+/, "");
  const suffix = match?.[2] || "";
  return `/${pathname.split("/").map(encodeURIComponent).join("/")}${suffix}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function display(value, fallback = "—") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function formatDecimal(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString(LOCALE, { maximumFractionDigits: digits });
}

function getObjectPosition(record) {
  const raDeg = parseRA(record.ra);
  const decDeg = parseDec(record.dec);
  if (raDeg === null || decDeg === null) {
    return null;
  }
  return { raDeg, decDeg, ...project(raDeg, decDeg) };
}

function getYear(record) {
  const match = String(record.date || "").match(/^(\d{4})/);
  return match ? match[1] : "";
}

function validateCatalogPayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.targets)) {
    throw new Error("Katalog objektů nemá očekávanou strukturu.");
  }
  if (!Number.isInteger(payload.targetCount) || payload.targetCount !== payload.targets.length) {
    throw new Error("Nesouhlasí počet objektů v katalogu.");
  }

  const targetIds = new Set();
  for (const target of payload.targets) {
    const targetId = String(target?.targetId || "");
    const raDeg = target?.coordinates?.raDeg;
    const decDeg = target?.coordinates?.decDeg;
    if (!targetId || targetIds.has(targetId)) {
      throw new Error(`Katalog obsahuje neplatné nebo duplicitní ID: ${targetId || "—"}.`);
    }
    if (!Number.isFinite(raDeg) || raDeg < 0 || raDeg >= 360 || !Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
      throw new Error(`Katalogový cíl ${targetId} má neplatné souřadnice.`);
    }
    targetIds.add(targetId);
  }
}

function applyCatalogNames() {
  catalogNamesApi.applyNames(state.catalog.targets, document.documentElement.lang, state.constellations.items);
}

async function loadCatalog() {
  let payload;
  try {
    const response = await fetch("data/catalog.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Katalog objektů: HTTP ${response.status}.`);
    payload = await response.json();
    validateCatalogPayload(payload);
  } catch (error) {
    console.error(error);
    state.catalog.status = "error";
    renderAll();
    return;
  }
  const { targets, ...metadata } = payload;
  state.catalog.metadata = metadata;
  state.catalog.targets = targets;
  state.catalog.filtered = targets;
  state.catalog.byId = new Map(targets.map((target) => [target.targetId, target]));
  state.catalog.status = "ready";
  applyCatalogNames();
  refreshPhotoLinkIndex();
  populateCatalogFilterOptions();
  syncCatalogFilterControls();
  applyCatalogFilters({ preserveSelection: state.sidebarMode !== "catalog", render: false });
  updateLayerPanel();
}

async function loadConstellations() {
  const response = await fetch("data/constellations.json");
  if (!response.ok) {
    throw new Error(L("Nepovedlo se načíst souhvězdný atlas.", "The constellation atlas could not be loaded."));
  }
  const normalized = constellationAtlasApi.validateDocument(await response.json());
  state.constellations.metadata = normalized.metadata;
  state.constellations.items = normalized.items;
  state.constellations.boundarySegments = normalized.boundarySegments;
  state.constellations.error = null;
  applyCatalogNames();
  state.solar.calculationKey = "";
  rebuildFilters();
}

// Přijme zkratku (Cyg) i latinské jméno (Cygnus). Had má v katalogu dvě části Se1 a Se2.
function constellationName(value) {
  const key = /^Se[12]$/.test(value) ? "Ser" : String(value || "");
  const item = state.constellations.items.find((candidate) => candidate.abbreviation === key || candidate.latinName === key || candidate.czechName === key);
  if (!item) return key;
  return catalogNamesApi.isCzech(document.documentElement.lang) ? item.czechName : item.latinName;
}

async function loadObjects() {
  const version = ++state.objectsLoadVersion;
  const response = await fetch("data/objects.json", { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(L("Nepovedlo se načíst data atlasu.", "The atlas data could not be loaded."));
  }
  const localObjects = await response.json();
  if (version !== state.objectsLoadVersion) return;
  applyPhotoRecords(localObjects);
}

function applyPhotoRecords(records) {
  const recordsById = new Map();
  for (const record of records) {
    if (record && typeof record === "object" && record.id) recordsById.set(String(record.id), localizePhoto(record));
  }
  state.objects = [...recordsById.values()];
  refreshPhotoLinkIndex();
  if (!state.selectedId && state.objects.length) {
    state.selectedId = state.objects[0].id;
  }
  rebuildFilters();
  applyCatalogFilters({ preserveSelection: true, render: false });
  applyFilters();
  updateLayerPanel();
}

function refreshPhotoLinkIndex() {
  state.catalog.photoLinks = catalogMapApi.buildPhotoLinkIndex(
    state.objects,
    new Set(state.catalog.byId.keys()),
  );
}

// Souhrn skupin v katalogu je česky, jméno v jazyce stránky nesou cíle.
function catalogGroupLabel(group) {
  return state.catalog.targets.find((target) => target.mapGroup?.id === group.id)?.mapGroup.label || group.label;
}

function populateCatalogFilterOptions() {
  elements.catalogGroupFilter.innerHTML = `<option value="">${L("Všechny skupiny", "All groups")}</option>`;
  for (const group of state.catalog.metadata?.mapGroups || []) {
    const option = document.createElement("option");
    option.value = group.id;
    option.textContent = `${catalogGroupLabel(group)} (${group.count})`;
    elements.catalogGroupFilter.append(option);
  }
  populateCatalogTypeOptions();
}

function populateCatalogTypeOptions(selectedCode = elements.catalogTypeFilter.value) {
  const groupId = elements.catalogGroupFilter.value;
  const typeCounts = new Map();
  for (const target of state.catalog.targets) {
    const code = String(target.objectType?.code || "");
    if (!code || (groupId && target.mapGroup?.id !== groupId)) continue;
    const entry = typeCounts.get(code) || { code, label: target.objectType.label, count: 0 };
    entry.count += 1;
    typeCounts.set(code, entry);
  }
  elements.catalogTypeFilter.innerHTML = `<option value="">${L("Všechny typy", "All types")}</option>`;
  for (const entry of [...typeCounts.values()].sort((left, right) => left.label.localeCompare(right.label, LOCALE))) {
    const option = document.createElement("option");
    option.value = entry.code;
    option.textContent = `${entry.label} (${entry.count})`;
    elements.catalogTypeFilter.append(option);
  }
  elements.catalogTypeFilter.value = typeCounts.has(selectedCode) ? selectedCode : "";
}

function checkedValues(inputs) {
  return inputs.filter((input) => input.checked).map((input) => input.value);
}

function updateCatalogFilterOutputs() {
  elements.catalogDifficultyOutput.textContent = `${elements.catalogDifficultyFilter.value} / 5`;
  elements.catalogSuitabilityOutput.textContent = `${formatDecimal(elements.catalogSuitabilityFilter.value)} / 5`;
  elements.catalogIntegrationOutput.textContent = `${elements.catalogIntegrationFilter.value} min`;
  elements.catalogMinimumAltitudeOutput.textContent = `${elements.catalogMinimumAltitude.value}°`;
  elements.catalogWindowHoursOutput.textContent = `${elements.catalogWindowHours.value} h`;
  const maximumDuration = Number(elements.catalogWindowHours.value) * 60;
  elements.catalogMinimumDuration.max = String(maximumDuration);
  if (Number(elements.catalogMinimumDuration.value) > maximumDuration) {
    elements.catalogMinimumDuration.value = String(maximumDuration);
  }
  elements.catalogMinimumDurationOutput.textContent = formatDurationMinutes(elements.catalogMinimumDuration.value);
  updateCatalogVisibilityControlState();
}

function formatDurationMinutes(value) {
  const minutes = Math.max(0, Math.round(Number(value) || 0));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder} min`;
  if (!remainder) return `${hours} h`;
  return `${hours} h ${remainder} min`;
}

function updateCatalogVisibilityControlState() {
  const mode = elements.catalogVisibilityMode.value;
  const belowNow = mode === "below-now";
  const durationMode = mode === "window-duration";
  const customDirection = elements.catalogDirectionMode.value === "custom";
  const stableDirections = catalogVisibilityApi.hasStableCardinalDirections(getSelectedPlace());

  elements.catalogDurationSetting.classList.toggle("is-setting-disabled", !durationMode);
  elements.catalogMinimumDuration.disabled = !durationMode;
  elements.catalogCustomAzimuth.hidden = !customDirection;
  for (const input of [elements.catalogAzimuthStart, elements.catalogAzimuthEnd]) {
    input.disabled = !customDirection || !stableDirections || belowNow;
  }
  elements.catalogDirectionMode.disabled = !stableDirections || belowNow;
  elements.catalogMinimumAltitude.disabled = belowNow;
  elements.catalogHorizonEnabled.disabled = !stableDirections || belowNow;
  elements.catalogHorizonProfile.hidden = !elements.catalogHorizonEnabled.checked;
  for (const input of elements.catalogHorizonInputs) {
    input.disabled = !elements.catalogHorizonEnabled.checked || !stableDirections || belowNow;
  }
  elements.catalogPolarVisibilityStatus.hidden = stableDirections;
  elements.catalogVisibilityHint.hidden = mode !== "all";
}

function syncCatalogFilterControls() {
  const filters = state.catalog.filters;
  // Při psaní se pole nepřepisuje, jinak by mizela mezera na konci a skákal kurzor.
  if (elements.catalogSearchInput.value.trim() !== filters.query) elements.catalogSearchInput.value = filters.query;
  elements.catalogGroupFilter.value = filters.groupId;
  populateCatalogTypeOptions(filters.typeCode);
  for (const input of elements.catalogPriorityInputs) input.checked = filters.priorities.includes(input.value);
  for (const input of elements.catalogMembershipInputs) input.checked = filters.memberships.includes(input.value);
  for (const input of elements.catalogFramingInputs) input.checked = filters.framings.includes(input.value);
  elements.catalogCaptureFilter.value = filters.captureMode;
  elements.catalogDifficultyFilter.value = String(filters.difficultyMax);
  elements.catalogSuitabilityFilter.value = String(filters.suitabilityMin);
  elements.catalogIntegrationFilter.value = String(filters.integrationMax);
  elements.catalogAngularMinFilter.value = filters.angularSizeMin ?? "";
  elements.catalogAngularMaxFilter.value = filters.angularSizeMax ?? "";
  const visibility = catalogVisibilityApi.normalizeSettings(filters.visibility);
  elements.catalogVisibilityMode.value = visibility.mode;
  elements.catalogMinimumAltitude.value = String(visibility.minimumAltitudeDeg);
  elements.catalogWindowHours.value = String(visibility.windowHours);
  elements.catalogMinimumDuration.value = String(visibility.minimumDurationMinutes);
  elements.catalogDirectionMode.value = visibility.directionMode;
  elements.catalogAzimuthStart.value = String(visibility.azimuthStartDeg);
  elements.catalogAzimuthEnd.value = String(visibility.azimuthEndDeg);
  elements.catalogHorizonEnabled.checked = visibility.horizonEnabled;
  for (const input of elements.catalogHorizonInputs) {
    input.value = String(visibility.horizonProfile[input.dataset.horizonDirection] || 0);
  }
  for (const input of elements.catalogPhotoStatusInputs) input.checked = input.value === filters.photoStatus;
  for (const input of elements.recommendationPhotoStatusInputs) input.checked = input.value === filters.photoStatus;
  updateCatalogFilterOutputs();
}

function readCatalogDialogFilters() {
  const horizonProfile = Object.fromEntries(
    elements.catalogHorizonInputs.map((input) => [input.dataset.horizonDirection, input.value]),
  );
  return catalogMapApi.normalizeCatalogFilters({
    ...state.catalog.filters,
    angularSizeMax: elements.catalogAngularMaxFilter.value,
    angularSizeMin: elements.catalogAngularMinFilter.value,
    captureMode: elements.catalogCaptureFilter.value,
    difficultyMax: elements.catalogDifficultyFilter.value,
    framings: checkedValues(elements.catalogFramingInputs),
    groupId: elements.catalogGroupFilter.value,
    integrationMax: elements.catalogIntegrationFilter.value,
    memberships: checkedValues(elements.catalogMembershipInputs),
    priorities: checkedValues(elements.catalogPriorityInputs),
    suitabilityMin: elements.catalogSuitabilityFilter.value,
    typeCode: elements.catalogTypeFilter.value,
    visibility: {
      mode: elements.catalogVisibilityMode.value,
      minimumAltitudeDeg: elements.catalogMinimumAltitude.value,
      windowHours: elements.catalogWindowHours.value,
      minimumDurationMinutes: elements.catalogMinimumDuration.value,
      directionMode: elements.catalogDirectionMode.value,
      azimuthStartDeg: elements.catalogAzimuthStart.value,
      azimuthEndDeg: elements.catalogAzimuthEnd.value,
      horizonEnabled: elements.catalogHorizonEnabled.checked,
      horizonProfile,
    },
  });
}

function visibilityLimitDescriptions(visibility, includeWindow) {
  const descriptions = [];
  if (includeWindow) descriptions.push(L(`Okno ${formatDecimal(visibility.windowHours)} h`, `Window ${formatDecimal(visibility.windowHours)} h`));
  if (visibility.directionMode !== "all") {
    const directionLabels = L(
      { north: "sever", east: "východ", south: "jih", west: "západ" },
      { north: "north", east: "east", south: "south", west: "west" },
    );
    descriptions.push(visibility.directionMode === "custom"
      ? L(`Azimut ${formatDecimal(visibility.azimuthStartDeg)}–${formatDecimal(visibility.azimuthEndDeg)}°`, `Azimuth ${formatDecimal(visibility.azimuthStartDeg)}–${formatDecimal(visibility.azimuthEndDeg)}°`)
      : L(`Směr ${directionLabels[visibility.directionMode]}`, `Direction: ${directionLabels[visibility.directionMode]}`));
  }
  if (visibility.horizonEnabled) descriptions.push(L("Překážky kolem", "Obstacles around"));
  return descriptions;
}

function catalogFilterDescriptions(filters = state.catalog.filters, moment = L("ve zvoleném čase", "at the chosen time")) {
  const descriptions = [];
  if (filters.query) descriptions.push(L(`Hledání: ${filters.query}`, `Search: ${filters.query}`));
  if (filters.groupId) {
    const group = state.catalog.metadata?.mapGroups?.find((item) => item.id === filters.groupId);
    descriptions.push(group ? catalogGroupLabel(group) : filters.groupId);
  }
  if (filters.typeCode) {
    descriptions.push(state.catalog.targets.find((target) => target.objectType.code === filters.typeCode)?.objectType.label || filters.typeCode);
  }
  if (filters.priorities.length !== catalogMapApi.CATALOG_PRIORITIES.length) {
    descriptions.push(filters.priorities.length ? L(`Priorita ${filters.priorities.join("+")}`, `Priority ${filters.priorities.join("+")}`) : L("Žádná priorita", "No priority"));
  }
  if (filters.memberships.length) descriptions.push(filters.memberships.join(" + ").replace("Fotografický doplněk", L("Doplněk pro focení", "Imaging extras")));
  if (filters.framings.length !== catalogMapApi.CATALOG_FRAMINGS.length) {
    descriptions.push(filters.framings.length ? L(`Velikost záběru: ${filters.framings.length} z 5`, `Frame size: ${filters.framings.length} of 5`) : L("Žádná velikost záběru", "No frame size"));
  }
  if (filters.captureMode === "astro") descriptions.push(L("Běžný filtr", "Standard filter"));
  if (filters.captureMode === "dual-band") descriptions.push(L("Úzkopásmový filtr", "Narrowband filter"));
  if (filters.difficultyMax < 5) descriptions.push(L(`Obtížnost nejvýš ${filters.difficultyMax} z 5`, `Difficulty at most ${filters.difficultyMax} of 5`));
  if (filters.suitabilityMin > 2) descriptions.push(L(`Vhodnost aspoň ${formatDecimal(filters.suitabilityMin)} z 5`, `Suitability at least ${formatDecimal(filters.suitabilityMin)} of 5`));
  if (filters.integrationMax < 150) descriptions.push(L(`Snímání nejvýš ${filters.integrationMax} min`, `Exposure time at most ${filters.integrationMax} min`));
  if (filters.angularSizeMin !== null || filters.angularSizeMax !== null) {
    descriptions.push(filters.angularSizeMax === null
      ? L(`Velikost aspoň ${formatDecimal(filters.angularSizeMin)}′`, `Size at least ${formatDecimal(filters.angularSizeMin)}′`)
      : filters.angularSizeMin === null
        ? L(`Velikost nejvýš ${formatDecimal(filters.angularSizeMax)}′`, `Size at most ${formatDecimal(filters.angularSizeMax)}′`)
        : L(`Velikost ${formatDecimal(filters.angularSizeMin)}–${formatDecimal(filters.angularSizeMax)}′`, `Size ${formatDecimal(filters.angularSizeMin)}–${formatDecimal(filters.angularSizeMax)}′`));
  }
  if (filters.photoStatus === "photographed") descriptions.push(L("Vyfocené", "Photographed"));
  if (filters.photoStatus === "unphotographed") descriptions.push(L("Dosud nevyfocené", "Not photographed yet"));
  const visibility = catalogVisibilityApi.normalizeSettings(filters.visibility);
  const visibilityLabels = {
    "above-now": L(`Dost vysoko ${moment}`, `High enough ${moment}`),
    "below-now": L(`Pod obzorem ${moment}`, `Below the horizon ${moment}`),
    "window-any": L("Viditelné v časovém okně", "Visible in the time window"),
    "window-duration": L("Viditelné dost dlouho", "Visible for long enough"),
  };
  if (visibility.mode !== "all") {
    descriptions.push(visibilityLabels[visibility.mode]);
    if (visibility.mode !== "below-now") {
      descriptions.push(L(`Výška aspoň ${formatDecimal(visibility.minimumAltitudeDeg)}°`, `Altitude at least ${formatDecimal(visibility.minimumAltitudeDeg)}°`));
      descriptions.push(...visibilityLimitDescriptions(visibility, ["window-any", "window-duration"].includes(visibility.mode)));
    }
    if (visibility.mode === "window-duration") descriptions.push(L(`Aspoň ${formatDurationMinutes(visibility.minimumDurationMinutes)}`, `At least ${formatDurationMinutes(visibility.minimumDurationMinutes)}`));
  }
  return descriptions;
}

function renderCatalogFilterStatus() {
  const activeCount = catalogMapApi.activeCatalogFilterCount(state.catalog.filters);
  const visibility = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  let recommendationActiveCount = activeCount;
  if (visibility.mode === "all") {
    if (visibility.minimumAltitudeDeg !== 20) recommendationActiveCount += 1;
    if (visibility.windowHours !== 10) recommendationActiveCount += 1;
    if (visibility.directionMode !== "all") recommendationActiveCount += 1;
    if (visibility.horizonEnabled) recommendationActiveCount += 1;
  }
  const descriptions = catalogFilterDescriptions();
  elements.catalogFiltersButton.textContent = activeCount ? L(`Filtry katalogu · ${activeCount}`, `Catalogue filters · ${activeCount}`) : L("Filtry katalogu", "Catalogue filters");
  elements.catalogResultsFilterButton.textContent = activeCount ? L(`Filtry · ${activeCount}`, `Filters · ${activeCount}`) : L("Filtry", "Filters");
  elements.recommendationFilterButton.textContent = recommendationActiveCount ? L(`Filtry · ${recommendationActiveCount}`, `Filters · ${recommendationActiveCount}`) : L("Filtry", "Filters");
  elements.catalogFilterSummary.textContent = activeCount
    ? L(`Aktivních: ${activeCount} · cílů: ${state.catalog.filtered.length}`, `Active: ${activeCount} · targets: ${state.catalog.filtered.length}`)
    : L("Bez dalších filtrů", "No other filters");
  elements.catalogQuickResetButton.hidden = activeCount === 0;
  elements.catalogResultsResetButton.hidden = activeCount === 0;
  elements.recommendationResetButton.hidden = recommendationActiveCount === 0;
  elements.catalogResultsCount.textContent = String(state.catalog.filtered.length);
  elements.catalogActiveFilters.innerHTML = descriptions.length
    ? descriptions.map((description) => `<span>${escapeHtml(description)}</span>`).join("")
    : `<span class="is-empty">${L("Bez dalších filtrů", "No other filters")}</span>`;
}

function updateCatalogVisibility() {
  const context = getAtlasCalculationContext();
  const settings = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  state.catalog.filters.visibility = settings;
  if (!context || !state.catalog.targets.length) {
    const changed = state.catalog.visibility.byId.size > 0 || state.catalog.visibility.calculationKey !== "";
    state.catalog.visibility.byId = new Map();
    state.catalog.visibility.calculationKey = "";
    state.catalog.visibility.error = context ? null : L("Neplatné datum nebo čas.", "Invalid date or time.");
    return changed;
  }

  const key = [
    context.date.getTime(),
    context.place.lat.toFixed(6),
    context.place.lon.toFixed(6),
    state.catalog.targets.length,
    JSON.stringify(settings),
  ].join(":");
  if (key === state.catalog.visibility.calculationKey) return false;

  try {
    const moon = state.solar.byId.get("Moon");
    const moonPosition = moon ? { raDeg: moon.raDeg, decDeg: moon.decDeg } : null;
    state.catalog.visibility.byId = catalogVisibilityApi.buildVisibilityIndex(
      state.catalog.targets,
      context.date,
      context.place,
      settings,
      moonPosition,
    );
    state.catalog.visibility.calculationKey = key;
    state.catalog.visibility.error = null;
  } catch (error) {
    state.catalog.visibility.byId = new Map();
    state.catalog.visibility.calculationKey = key;
    state.catalog.visibility.error = error instanceof Error ? error.message : L("Výpočet viditelnosti se nepovedl.", "The visibility calculation failed.");
  }
  return true;
}

// Doporučení se vždy týkají tmy: přes den začínají až s příští nocí. Čas mapy se nemění.
let recommendationStartCache = { key: "", date: null };
function getRecommendationStart(context) {
  const key = `${context.date.getTime()}:${context.place.lat}:${context.place.lon}`;
  if (recommendationStartCache.key !== key) {
    recommendationStartCache = { key, date: catalogRecommendationsApi.nearestDarkStart(context.date, context.place) };
  }
  return recommendationStartCache.date;
}

function recommendationVisibility(context, settings) {
  if (context.date.getTime() === getAtlasCalculationContext()?.date.getTime()) return state.catalog.visibility;
  const calculationKey = [
    context.date.getTime(),
    context.place.lat.toFixed(6),
    context.place.lon.toFixed(6),
    JSON.stringify(settings),
  ].join(":");
  if (calculationKey !== state.recommendations.visibility.calculationKey) {
    state.recommendations.visibility = {
      calculationKey,
      byId: catalogVisibilityApi.buildVisibilityIndex(state.catalog.targets, context.date, context.place, settings),
    };
  }
  return state.recommendations.visibility;
}

function buildRecommendationSkyTimeline(context, visibilitySettings) {
  const sampleMinutes = catalogVisibilityApi.SAMPLE_MINUTES;
  const durationMinutes = visibilitySettings.windowHours * 60;
  const sampleCount = Math.ceil(durationMinutes / sampleMinutes);
  const samples = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const startMinute = index * sampleMinutes;
    const endMinute = Math.min(durationMinutes, (index + 1) * sampleMinutes);
    const sampleDate = new Date(context.date.getTime() + ((startMinute + endMinute) / 2) * 60000);
    samples.push(solarSystemApi.calculatePlanningSample(sampleDate, context.place));
  }
  return {
    start: context.date,
    end: new Date(context.date.getTime() + durationMinutes * 60000),
    durationMinutes,
    sampleMinutes,
    samples,
  };
}

function updateRecommendations() {
  if (state.sidebarMode !== "recommendations") return;
  const atlasContext = getAtlasCalculationContext();
  const nightStart = atlasContext ? getRecommendationStart(atlasContext) : null;
  const context = nightStart ? { ...atlasContext, date: nightStart } : null;
  const visibilitySettings = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  state.recommendations.startsLater = Boolean(context && nightStart > atlasContext.date);
  if (!context || !state.catalog.targets.length || !state.catalog.visibility.byId.size) {
    state.recommendations.items = [];
    state.recommendations.byTargetId = new Map();
    state.recommendations.eligibleCount = 0;
    state.recommendations.consideredCount = 0;
    state.recommendations.calculationKey = "";
    state.recommendations.error = context
      ? state.catalog.visibility.error
      : atlasContext
        ? L("Na tomto místě se v nejbližších dvou dnech nesetmí.", "It will not get dark here in the next two days.")
        : L("Neplatné datum nebo čas.", "Invalid date or time.");
    return;
  }

  const skyKey = [
    context.date.getTime(),
    context.place.lat.toFixed(6),
    context.place.lon.toFixed(6),
    visibilitySettings.windowHours,
  ].join(":");

  try {
    if (skyKey !== state.recommendations.skyKey) {
      state.recommendations.skyTimeline = buildRecommendationSkyTimeline(context, visibilitySettings);
      state.recommendations.skyKey = skyKey;
    }
    const visibility = recommendationVisibility(context, visibilitySettings);
    const targets = visibility === state.catalog.visibility
      ? state.catalog.filtered
      : catalogMapApi.filterCatalogTargets(state.catalog.targets, state.catalog.filters, state.catalog.photoLinks, visibility.byId);
    const filteredIds = targets.map((target) => target.targetId).join("|");
    const linkedIds = [...state.catalog.photoLinks.byTargetId.entries()]
      .map(([targetId, photos]) => `${targetId}:${photos.length}`)
      .sort()
      .join("|");
    const calculationKey = [
      skyKey,
      visibility.calculationKey,
      state.recommendations.limit,
      state.catalog.filters.photoStatus,
      filteredIds,
      linkedIds,
    ].join(":");
    if (calculationKey === state.recommendations.calculationKey) return;

    const result = catalogRecommendationsApi.buildRecommendations(
      targets,
      visibility.byId,
      state.recommendations.skyTimeline,
      state.catalog.photoLinks,
      {
        limit: state.recommendations.limit,
        minimumAltitudeDeg: visibilitySettings.minimumAltitudeDeg,
        photoStatus: state.catalog.filters.photoStatus,
      },
    );
    state.recommendations.items = result.items;
    state.recommendations.byTargetId = new Map(result.items.map((item) => [item.targetId, item]));
    state.recommendations.eligibleCount = result.eligibleCount;
    state.recommendations.consideredCount = result.consideredCount;
    state.recommendations.calculationKey = calculationKey;
    state.recommendations.error = null;
    if (!state.recommendations.byTargetId.has(state.selectedCatalogId)) {
      state.selectedCatalogId = state.recommendations.items[0]?.targetId || null;
    }
  } catch (error) {
    state.recommendations.items = [];
    state.recommendations.byTargetId = new Map();
    state.recommendations.eligibleCount = 0;
    state.recommendations.consideredCount = 0;
    state.recommendations.calculationKey = skyKey;
    state.recommendations.error = error instanceof Error ? error.message : L("Výpočet doporučení se nepovedl.", "The suggestions calculation failed.");
  }
}

// Při hledání první shoda, jinak první cíl, který je právě nad obzorem.
function suggestedCatalogTargetId() {
  const targets = state.catalog.filtered;
  const suggested = state.catalog.filters.query
    ? targets[0]
    : targets.find((target) => catalogVisibilityFor(target)?.current.aboveHorizon) || targets[0];
  return suggested?.targetId || null;
}

function applyCatalogFilters(options = {}) {
  const preserveSelection = options.preserveSelection === true;
  const shouldRender = options.render !== false;
  state.catalog.filters = catalogMapApi.normalizeCatalogFilters(state.catalog.filters);
  const { groupId, typeCode } = state.catalog.filters;
  if (groupId && typeCode && state.catalog.targets.length
    && !state.catalog.targets.some((target) => target.mapGroup.id === groupId && target.objectType.code === typeCode)) {
    state.catalog.filters.typeCode = "";
  }
  updateCatalogVisibility();
  state.catalog.filtered = catalogMapApi.filterCatalogTargets(
    state.catalog.targets,
    state.catalog.filters,
    state.catalog.photoLinks,
    state.catalog.visibility.byId,
  );
  writeLocationStorage(CATALOG_FILTERS_STORAGE_KEY, JSON.stringify({ ...state.catalog.filters, query: "" }));
  writeLocationStorage(CATALOG_PHOTO_STATUS_STORAGE_KEY, state.catalog.filters.photoStatus);

  const selectedStillVisible = state.catalog.filtered.some((target) => target.targetId === state.selectedCatalogId);
  const keepDetail = searchingBelowDetail(elements.catalogSearchInput) && state.selectedCatalogId;
  if (!keepDetail && (options.selectFirst || (!selectedStillVisible && (!preserveSelection || state.selectedCatalogId)))) {
    state.selectedCatalogId = state.sidebarMode === "catalog" ? suggestedCatalogTargetId() : null;
  }
  syncCatalogFilterControls();
  renderCatalogFilterStatus();
  if (shouldRender) renderAll();
  if (!preserveSelection) {
    elements.catalogResultsList.scrollTop = 0;
    elements.recommendationResultsList.scrollTop = 0;
  }
}

function resetCatalogFilters() {
  resetKeepingFocus(() => {
    state.catalog.filters = catalogMapApi.defaultCatalogFilters();
    applyCatalogFilters();
  });
}

// Tlačítko na zrušení po použití zmizí, fokus převezme sousední tlačítko Filtry.
function resetKeepingFocus(reset) {
  const focused = document.activeElement;
  const filterButton = focused?.closest(".catalog-filter-launch, .atlas-panel > section")?.querySelector(".ghost-button");
  reset();
  if (filterButton && (focused.hidden || !focused.isConnected)) filterButton.focus({ preventScroll: true });
}

function openCatalogFiltersDialog() {
  syncCatalogFilterControls();
  elements.filtersDockButton.classList.add("is-active");
  elements.filtersDockButton.setAttribute("aria-expanded", "true");
  if (!elements.catalogFiltersDialog.open) elements.catalogFiltersDialog.showModal();
}

function syncFiltersDockButton() {
  const open = elements.catalogFiltersDialog.open;
  elements.filtersDockButton.classList.toggle("is-active", open);
  elements.filtersDockButton.setAttribute("aria-expanded", String(open));
}

function formatPhotoCount(count) {
  return `${count} ${plural(count, ["snímek", "snímky", "snímků"], ["photo", "photos"])}`;
}

function solarBodiesByAltitude() {
  return [...state.solar.bodies].sort((first, second) => second.altitudeDeg - first.altitudeDeg);
}

function updateSolarSystem() {
  const context = getAtlasCalculationContext();
  if (!context) {
    state.solar.bodies = [];
    state.solar.byId = new Map();
    state.solar.rendered = [];
    state.solar.calculationKey = "";
    state.solar.error = L("Neplatné datum nebo čas.", "Invalid date or time.");
    return;
  }

  const key = `${context.date.getTime()}:${context.place.lat.toFixed(6)}:${context.place.lon.toFixed(6)}`;
  if (state.solar.calculationKey === key) return;

  try {
    const bodies = solarSystemApi.calculate(context.date, context.place);
    state.solar.bodies = bodies;
    state.solar.byId = new Map(bodies.map((body) => [body.id, body]));
    state.solar.calculationKey = key;
    state.solar.error = null;
    if (state.selectedSolarId && !state.solar.byId.has(state.selectedSolarId)) state.selectedSolarId = null;
  } catch (error) {
    state.solar.bodies = [];
    state.solar.byId = new Map();
    state.solar.rendered = [];
    state.solar.calculationKey = key;
    state.solar.error = error instanceof Error ? error.message : L("Výpočet poloh se nepovedl.", "The position calculation failed.");
  }
}

function currentCatalogDensity() {
  const showAll = state.layers.catalogShowAll || state.catalog.filters.photoStatus === "photographed";
  return catalogMapApi.densityForScale(state.view.scale, state.view.fitScale, showAll);
}

function catalogTargetsForCurrentView(density = currentCatalogDensity()) {
  if (!state.layers.catalog) return [];
  const targets = catalogMapApi.targetsForDensity(state.catalog.filtered, density, state.selectedCatalogId);
  if (state.sidebarMode !== "recommendations") return targets;
  const byId = new Map(targets.map((target) => [target.targetId, target]));
  for (const recommendation of state.recommendations.items.slice(0, RECOMMENDATION_MAP_LIMIT)) {
    byId.set(recommendation.targetId, recommendation.target);
  }
  return [...byId.values()];
}

function catalogLoadMessage() {
  if (state.catalog.status === "loading") return L("Katalog se načítá…", "Loading catalogue…");
  if (state.catalog.status === "error") return L("Katalog se nepodařilo načíst. Obnov stránku.", "The catalogue could not be loaded. Reload the page.");
  return "";
}

function updateLayerPanel(density = currentCatalogDensity(), renderedCount = null) {
  const total = state.catalog.metadata?.targetCount || state.catalog.targets.length || 650;
  const photographedCount = state.catalog.photoLinks.photographedTargetCount;
  const filteredTotal = state.catalog.filtered.length;
  const targetCount = renderedCount ?? catalogTargetsForCurrentView(density).length;
  elements.photoLayerToggle.checked = state.layers.photos;
  elements.catalogLayerToggle.checked = state.layers.catalog;
  elements.solarLayerToggle.checked = state.layers.solar;
  elements.milkyWayLayerToggle.checked = state.layers.milkyWay;
  elements.constellationLabelsToggle.checked = state.layers.constellationLabels;
  elements.constellationFiguresToggle.checked = state.layers.constellationFigures;
  elements.constellationBoundariesToggle.checked = state.layers.constellationBoundaries;
  const visibleConstellationCount = constellationAtlasApi.visibleItems(
    state.constellations.items,
    state.view.scale,
    state.view.fitScale,
  ).length;
  const constellationTotal = state.constellations.metadata?.constellationCount || 88;
  elements.constellationLabelsCount.textContent = state.layers.constellationLabels
    ? L(`${visibleConstellationCount} z ${constellationTotal}, podle přiblížení`, `${visibleConstellationCount} of ${constellationTotal}, depending on zoom`)
    : L("Vrstva vypnuta", "Layer off");
  elements.constellationFiguresCount.textContent = state.layers.constellationFigures
    ? L(`${visibleConstellationCount} z ${constellationTotal}, podle přiblížení`, `${visibleConstellationCount} of ${constellationTotal}, depending on zoom`)
    : L("Vrstva vypnuta", "Layer off");
  elements.catalogShowAllToggle.checked = state.layers.catalogShowAll;
  elements.catalogShowAllToggle.disabled = !state.layers.catalog;
  for (const input of elements.catalogPhotoStatusInputs) {
    input.checked = input.value === state.catalog.filters.photoStatus;
  }
  for (const input of elements.recommendationPhotoStatusInputs) {
    input.checked = input.value === state.catalog.filters.photoStatus;
  }
  const catalogReady = state.catalog.status === "ready";
  elements.catalogAllCount.textContent = catalogReady ? String(total) : "–";
  elements.catalogPhotographedCount.textContent = catalogReady ? String(photographedCount) : "–";
  elements.catalogUnphotographedCount.textContent = catalogReady ? String(Math.max(0, total - photographedCount)) : "–";
  elements.photoLayerCount.textContent = formatPhotoCount(state.objects.length);

  elements.catalogLayerStatus.textContent = state.catalog.status === "error"
    ? L("Katalog nenačten", "Catalogue not loaded")
    : catalogLoadMessage() || (state.layers.catalog ? L(`${targetCount} z ${filteredTotal}`, `${targetCount} of ${filteredTotal}`) : L("Katalog vypnut", "Catalogue off"));
  elements.catalogLayerStatus.dataset.renderedCount = String(targetCount);
  elements.catalogLayerStatus.dataset.totalCount = String(filteredTotal);
  elements.catalogLayerStatus.dataset.density = density.id;
  elements.catalogDensityStatus.textContent = state.catalog.filters.photoStatus === "photographed"
    ? L(`${formatPhotoCount(state.catalog.photoLinks.linkedPhotoCount)} u ${photographedCount} cílů`, `${formatPhotoCount(state.catalog.photoLinks.linkedPhotoCount)} of ${photographedCount} ${plural(photographedCount, [], ["target", "targets"])}`)
    : state.layers.catalogShowAll
      ? L(`Všechny shody · ${filteredTotal}`, `All matches · ${filteredTotal}`)
      : L("Podle přiblížení", "Depending on zoom");
  elements.catalogMapCount.textContent = state.layers.catalog ? L(`${targetCount} z ${filteredTotal} cílů`, `${targetCount} of ${filteredTotal} targets`) : L("katalog vypnut", "catalogue off");
  elements.recommendationMapCount.hidden = state.sidebarMode !== "recommendations";
  elements.recommendationMapCount.textContent = L(`${Math.min(RECOMMENDATION_MAP_LIMIT, state.recommendations.items.length)} z ${state.recommendations.items.length} doporučení`, `${Math.min(RECOMMENDATION_MAP_LIMIT, state.recommendations.items.length)} of ${state.recommendations.items.length} suggestions`);
  const solarAboveCount = state.solar.bodies.filter((body) => body.aboveHorizon).length;
  elements.solarLayerCount.textContent = state.solar.error
    ? L("Výpočet není dostupný", "Calculation unavailable")
    : L(`${solarAboveCount} z ${state.solar.bodies.length || 9} nad obzorem`, `${solarAboveCount} of ${state.solar.bodies.length || 9} above the horizon`);
  elements.solarMapCount.textContent = state.layers.solar
    ? L(`${solarAboveCount} z ${state.solar.bodies.length || 9} těles nad obzorem`, `${solarAboveCount} of ${state.solar.bodies.length || 9} bodies above the horizon`)
    : L("soustava vypnuta", "Solar System off");
  elements.catalogShowAllLabel.textContent = filteredTotal === total
    ? L(`Zobrazit všech ${total} cílů`, `Show all ${total} targets`)
    : L(`Zobrazit všechny shody (${filteredTotal})`, `Show all matches (${filteredTotal})`);

  updateSelectionSummary();
}

function selectedMapObject() {
  if (state.sidebarMode === "solar") {
    const body = state.solar.byId.get(state.selectedSolarId);
    return body ? { key: `solar:${body.id}`, body } : null;
  }
  if (state.sidebarMode === "catalog" || state.sidebarMode === "recommendations") {
    const target = state.catalog.byId.get(state.selectedCatalogId);
    return target ? { key: `catalog:${target.targetId}`, target } : null;
  }
  const record = state.objects.find((item) => item.id === state.selectedId);
  return record ? { key: `photo:${record.id}`, record } : null;
}

function selectedObjectAltitudeText(selected) {
  const context = getAtlasCalculationContext();
  if (!context) return "";
  let { altitudeDeg: altitude, azimuthDeg: azimuth } = selected.body || {};
  if (!selected.body) {
    const position = selected.target ? selected.target.coordinates : getObjectPosition(selected.record);
    if (!position) return L("bez polohy", "no position");
    ({ altitudeDeg: altitude, azimuthDeg: azimuth } = catalogVisibilityApi.horizontalCoordinates(
      position.raDeg, position.decDeg, context.date, context.place,
    ));
  }
  if (altitude < 0) return L("pod obzorem", "below the horizon");
  const height = L(`výška ${formatDecimal(altitude, 0)}° nad obzorem`, `${formatDecimal(altitude, 0)}° above the horizon`);
  return Math.abs(context.place.lat) < POLAR_DIRECTION_LIMIT ? `${height} · ${compassDirectionName(azimuth)}` : height;
}

// Souhrn je vidět tam, kde není vidět detail: v celé obrazovce a na užších displejích po klepnutí do mapy.
function updateSelectionSummary() {
  const selected = selectedMapObject();
  const summary = state.selectionSummary;
  const visible = Boolean(selected) && (state.mapFullscreen.active
    ? selected.key !== summary.dismissedKey
    : window.matchMedia(NARROW_LAYOUT_QUERY).matches && selected.key === summary.tappedKey);
  elements.catalogSelectionPanel.hidden = !visible;
  if (!visible) return;
  const { target, body, record } = selected;
  const photos = target ? state.catalog.photoLinks.byTargetId.get(target.targetId) || [] : [];
  const name = target?.displayName || body?.name || display(record?.title, L("Snímek", "Photo"));
  const status = [
    target?.objectType.label,
    selectedObjectAltitudeText(selected),
    target && (photos.length ? formatPhotoCount(photos.length) : L("dosud bez snímku", "no photo yet")),
  ].filter(Boolean).join(" · ");
  // Kreslení mapy volá tuto funkci často, čtečka má dostat jen skutečnou změnu.
  if (elements.catalogSelectionName.textContent !== name) elements.catalogSelectionName.textContent = name;
  if (elements.catalogSelectionStatus.textContent !== status) elements.catalogSelectionStatus.textContent = status;
  elements.catalogOpenPhotosButton.hidden = photos.length === 0;
  elements.catalogOpenPhotosButton.textContent = photos.length === 1
    ? L("Otevřít vlastní snímek", "Open own photo")
    : L(`Otevřít vlastní snímky (${photos.length})`, `Open own photos (${photos.length})`);
}

function dismissSelectionSummary() {
  state.selectionSummary.dismissedKey = selectedMapObject()?.key || null;
  state.selectionSummary.tappedKey = null;
  updateSelectionSummary();
}

function updateLayerSettings() {
  state.layers.photos = elements.photoLayerToggle.checked;
  state.layers.catalog = elements.catalogLayerToggle.checked;
  state.layers.solar = elements.solarLayerToggle.checked;
  state.layers.milkyWay = elements.milkyWayLayerToggle.checked;
  state.layers.constellationLabels = elements.constellationLabelsToggle.checked;
  state.layers.constellationFigures = elements.constellationFiguresToggle.checked;
  state.layers.constellationBoundaries = elements.constellationBoundariesToggle.checked;
  state.layers.catalogShowAll = elements.catalogShowAllToggle.checked;
  const nextPhotoStatus = catalogMapApi.normalizePhotoStatus(
    elements.catalogPhotoStatusInputs.find((input) => input.checked)?.value,
  );
  writeLocationStorage(PHOTO_LAYER_STORAGE_KEY, String(state.layers.photos));
  writeLocationStorage(CATALOG_LAYER_STORAGE_KEY, String(state.layers.catalog));
  writeLocationStorage(SOLAR_LAYER_STORAGE_KEY, String(state.layers.solar));
  writeLocationStorage(MILKY_WAY_LAYER_STORAGE_KEY, String(state.layers.milkyWay));
  writeLocationStorage(CONSTELLATION_LABELS_STORAGE_KEY, String(state.layers.constellationLabels));
  writeLocationStorage(CONSTELLATION_FIGURES_STORAGE_KEY, String(state.layers.constellationFigures));
  writeLocationStorage(CONSTELLATION_BOUNDARIES_STORAGE_KEY, String(state.layers.constellationBoundaries));
  writeLocationStorage(CATALOG_SHOW_ALL_STORAGE_KEY, String(state.layers.catalogShowAll));
  writeLocationStorage(CATALOG_PHOTO_STATUS_STORAGE_KEY, nextPhotoStatus);
  if (nextPhotoStatus !== state.catalog.filters.photoStatus) {
    state.catalog.filters = catalogMapApi.normalizeCatalogFilters({
      ...state.catalog.filters,
      photoStatus: nextPhotoStatus,
    });
    applyCatalogFilters();
    return;
  }
  state.hoveredId = null;
  state.hoveredCatalogId = null;
  state.hoveredSolarId = null;
  updateLayerPanel();
  drawSky();
}

function updateRecommendationPhotoStatus() {
  const nextPhotoStatus = catalogMapApi.normalizePhotoStatus(
    elements.recommendationPhotoStatusInputs.find((input) => input.checked)?.value,
  );
  if (nextPhotoStatus === state.catalog.filters.photoStatus) return;
  state.catalog.filters = catalogMapApi.normalizeCatalogFilters({
    ...state.catalog.filters,
    photoStatus: nextPhotoStatus,
  });
  applyCatalogFilters();
}

function rebuildFilters() {
  fillSelect(elements.constellationFilter, uniqueValues((record) => constellationName(record.constellation)), L("Všechna", "All"));
  fillSelect(elements.typeFilter, uniqueValues((record) => record.type), L("Všechny", "All"));
  fillSelect(elements.yearFilter, [...new Set(state.objects.map(getYear).filter(Boolean))].sort().reverse(), L("Všechny", "All"));
  fillSelect(elements.equipmentFilter, uniqueValues(photoDevice), L("Všechno", "All"));
}

// Za tečkou je jen objektiv, ten do filtru nepatří.
function photoDevice(record) {
  return String(record.equipment || "").split(" · ")[0].trim();
}

function uniqueValues(getValue) {
  return [...new Set(state.objects.map((item) => String(getValue(item) || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, LOCALE),
  );
}

function fillSelect(select, values, label) {
  const current = select.value;
  select.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = "";
  allOption.textContent = label;
  select.append(allOption);
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.append(option);
  }
  if (values.includes(current)) {
    select.value = current;
  }
}

function setupVisibilityControls() {
  populateAtlasPlaceSelect();
  syncAtlasLocationControls();
  elements.visibilityToggle.checked = state.visibility.enabled;
  setVisibilityToNow(false);
  updateVisibilityState();
}

let atlasPlaceEditorId = null;

function populateAtlasPlaceSelect() {
  const selectedValue = elements.placeSelect.value || state.visibility.placeId;
  elements.placeSelect.replaceChildren();
  for (const place of OBSERVING_PLACES) {
    const option = document.createElement("option");
    option.value = place.id;
    option.textContent = place.name;
    elements.placeSelect.append(option);
  }
  const savedPlaces = AstroLocation.getSavedPlaces();
  if (savedPlaces.length) {
    const group = document.createElement("optgroup");
    group.label = L("Moje místa", "My places");
    for (const place of savedPlaces) {
      const option = document.createElement("option");
      option.value = place.id;
      option.textContent = place.name;
      group.append(option);
    }
    elements.placeSelect.append(group);
  }
  const customOption = document.createElement("option");
  customOption.value = CUSTOM_PLACE_ID;
  customOption.textContent = AstroLocation.customOptionLabel();
  elements.placeSelect.append(customOption);
  elements.placeSelect.value = [...elements.placeSelect.options].some((option) => option.value === selectedValue)
    ? selectedValue
    : state.visibility.placeId;
}

function fillAtlasCoordinateInputs(place) {
  elements.atlasPlaceNameInput.value = AstroLocation.isSavedId(place.id) ? place.name : "";
  elements.atlasLatitudeInput.value = Number(place.lat).toFixed(4).replace(".", L(",", "."));
  elements.atlasLongitudeInput.value = Number(place.lon).toFixed(4).replace(".", L(",", "."));
}

function showAtlasPlaceEditor(place, id) {
  atlasPlaceEditorId = id;
  elements.atlasCoordinateEditor.hidden = false;
  fillAtlasCoordinateInputs(place);
  if (id === CUSTOM_PLACE_ID) elements.atlasPlaceNameInput.value = "";
  elements.atlasDeletePlaceButton.hidden = id === CUSTOM_PLACE_ID;
  elements.atlasPlaceCount.textContent = `${AstroLocation.getSavedPlaces().length}/${AstroLocation.limit}`;
  elements.atlasCoordinateError.textContent = "";
}

function syncAtlasLocationControls() {
  populateAtlasPlaceSelect();
  elements.placeSelect.value = state.visibility.placeId;
  const saved = AstroLocation.getSavedPlaces().find((place) => place.id === state.visibility.placeId);
  atlasPlaceEditorId = saved?.id || null;
  elements.atlasCoordinateEditor.hidden = !saved;
  elements.atlasDeletePlaceButton.hidden = !saved;
  elements.atlasPlaceCount.textContent = `${AstroLocation.getSavedPlaces().length}/${AstroLocation.limit}`;
  if (saved) fillAtlasCoordinateInputs(saved);
}

function handleAtlasPlaceSelection() {
  elements.atlasCoordinateError.textContent = "";
  if (elements.placeSelect.value === CUSTOM_PLACE_ID) {
    showAtlasPlaceEditor(getSelectedPlace(), CUSTOM_PLACE_ID);
    return;
  }
  AstroLocation.select(elements.placeSelect.value, "atlas");
}

function applyAtlasCoordinates() {
  const result = AstroLocation.savePlace(
    elements.atlasPlaceNameInput.value,
    elements.atlasLatitudeInput.value,
    elements.atlasLongitudeInput.value,
    AstroLocation.isSavedId(atlasPlaceEditorId) ? atlasPlaceEditorId : null,
    "atlas",
  );
  elements.atlasCoordinateError.textContent = result.error || "";
  if (result.place) showAtlasPlaceEditor(result.place, result.place.id);
}

function deleteAtlasPlace() {
  if (!AstroLocation.isSavedId(atlasPlaceEditorId)) return;
  const place = AstroLocation.getPlace(atlasPlaceEditorId);
  if (!window.confirm(L(`Smazat uložené místo „${place.name}“?`, `Delete the saved place “${place.name}”?`))) return;
  const result = AstroLocation.deletePlace(atlasPlaceEditorId, "atlas");
  elements.atlasCoordinateError.textContent = result.error || "";
}

function handleSharedAtlasLocation(event) {
  state.visibility.placeId = event.detail?.id || AstroLocation.getSelectedId();
  syncAtlasLocationControls();
  updateVisibilityState();
}

function formatDayMonth(date) {
  return date.toLocaleDateString(LOCALE, { day: "numeric", month: L("numeric", "short") });
}

function syncTimeControls() {
  const date = getVisibilityDate();
  const playbackLabel = state.time.playing ? L("Pozastavit pohyb oblohy", "Pause sky motion") : L("Spustit pohyb oblohy", "Play sky motion");
  elements.timePlaybackButton.setAttribute("aria-pressed", String(state.time.playing));
  elements.timePlaybackButton.setAttribute("aria-label", playbackLabel);
  elements.timePlaybackButton.title = playbackLabel;
  elements.timePlaybackButton.classList.toggle("is-playing", state.time.playing);
  elements.timePlaybackButton.querySelector("span").textContent = state.time.playing ? "Ⅱ" : "▶";
  elements.timePlaybackStep.value = String(state.time.playbackStepMinutes);
  elements.timeTimeline.disabled = !date;
  elements.timePlaybackButton.disabled = !date;

  if (!date) {
    elements.timeWindowPrimary.style.width = "0%";
    elements.timeWindowOutput.textContent = "";
    elements.timeTimeline.removeAttribute("aria-valuetext");
    return;
  }

  const context = getAtlasCalculationContext();
  const windowStart = context ? getRecommendationStart(context) : null;
  const visibilitySettings = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  const durationMinutes = visibilitySettings.windowHours * 60;
  const axisStart = timeControlsApi.noonBefore(date);
  // Ráno začíná další noc až za koncem osy, úsek pak na ose není.
  const segment = windowStart
    ? timeControlsApi.windowSegment((windowStart - axisStart) / 60000, durationMinutes)
    : { leftPercent: 0, widthPercent: 0 };

  elements.timeTimeline.value = String(timeControlsApi.minuteFromNoon(date));
  elements.timeTimeline.setAttribute("aria-valuetext", formatVisibilityMoment(date));
  elements.timeAxisMidnight.textContent = `00 · ${formatDayMonth(timeControlsApi.addCalendarDays(axisStart, 1))}`;
  elements.timeWindowPrimary.style.left = `${segment.leftPercent}%`;
  elements.timeWindowPrimary.style.width = `${segment.widthPercent}%`;
  elements.timeWindowOutput.textContent = windowStart
    ? L(`Doporučení pro ${formatVisibilityMoment(windowStart)} až ${formatVisibilityMoment(timeControlsApi.addElapsedMinutes(windowStart, durationMinutes))}`, `Suggestions for ${formatVisibilityMoment(windowStart)} to ${formatVisibilityMoment(timeControlsApi.addElapsedMinutes(windowStart, durationMinutes))}`)
    : context ? L("Nejbližší dva dny se nesetmí, doporučení nejsou", "No darkness in the next two days, so no suggestions") : "";
  elements.timeWindowTrack.title = L(`Okno doporučení: ${formatDecimal(visibilitySettings.windowHours)} h`, `Suggestions window: ${formatDecimal(visibilitySettings.windowHours)} h`);
}

function setAtlasDateTime(date, shouldDraw = true, followsNow = false) {
  const values = timeControlsApi.toInputValues(date);
  if (!values) return false;
  state.time.followsNow = followsNow;
  state.time.instant = new Date(Math.floor(date.getTime() / 60000) * 60000);
  elements.visibilityDate.value = values.date;
  elements.visibilityTime.value = values.time;
  syncTimeControls();
  if (shouldDraw) updateVisibilityState();
  return true;
}

function stopTimePlayback() {
  if (state.time.timerId !== null) {
    window.clearTimeout(state.time.timerId);
    state.time.timerId = null;
  }
  if (!state.time.playing) return;
  state.time.playing = false;
  syncTimeControls();
}

function scheduleTimePlaybackTick() {
  if (!state.time.playing) return;
  state.time.timerId = window.setTimeout(() => {
    state.time.timerId = null;
    if (!state.time.playing) return;
    const currentDate = getVisibilityDate();
    const nextDate = timeControlsApi.addElapsedMinutes(currentDate, state.time.playbackStepMinutes);
    if (!nextDate || !setAtlasDateTime(nextDate, true)) {
      stopTimePlayback();
      return;
    }
    scheduleTimePlaybackTick();
  }, TIME_PLAYBACK_INTERVAL_MS);
}

function toggleTimePlayback() {
  if (state.time.playing) {
    stopTimePlayback();
    return;
  }
  if (!getVisibilityDate()) return;
  state.time.playing = true;
  syncTimeControls();
  scheduleTimePlaybackTick();
}

function shiftAtlasTime({ minutes = 0, days = 0 }) {
  stopTimePlayback();
  let date = getVisibilityDate() || new Date();
  if (days) date = timeControlsApi.addCalendarDays(date, days);
  if (minutes) date = timeControlsApi.addElapsedMinutes(date, minutes);
  setAtlasDateTime(date, true);
}

function clearTimelineRender() {
  if (state.time.timelineRenderId === null) return;
  window.clearTimeout(state.time.timelineRenderId);
  state.time.timelineRenderId = null;
}

function applyTimelineValue(shouldDraw) {
  const currentDate = getVisibilityDate() || new Date();
  const nextDate = timeControlsApi.atMinuteFromNoon(currentDate, elements.timeTimeline.value);
  setAtlasDateTime(nextDate, false);
  if (shouldDraw) updateVisibilityState();
}

function handleTimelineInput() {
  stopTimePlayback();
  applyTimelineValue(false);
  clearTimelineRender();
  state.time.timelineRenderId = window.setTimeout(() => {
    state.time.timelineRenderId = null;
    updateVisibilityState();
  }, TIMELINE_RENDER_DELAY_MS);
}

function handleTimelineChange() {
  clearTimelineRender();
  applyTimelineValue(true);
}

function setVisibilityToNow(shouldDraw = true) {
  stopTimePlayback();
  setAtlasDateTime(new Date(), shouldDraw, true);
}

function catchUpWithNow() {
  if (document.hidden || !state.time.followsNow || state.time.playing || !state.time.instant) return;
  // Krátký odskok na jinou kartu nestojí za překreslení.
  if (Math.abs(Date.now() - state.time.instant.getTime()) < 5 * 60000) return;
  setVisibilityToNow(true);
}

function updateVisibilityState() {
  state.visibility.enabled = elements.visibilityToggle.checked;
  writeLocationStorage(HORIZON_STORAGE_KEY, String(state.visibility.enabled));
  const context = getAtlasCalculationContext();
  elements.visibilityStatus.hidden = Boolean(context);
  elements.visibilityStatus.textContent = context ? "" : L("Neplatné datum nebo čas", "Invalid date or time");
  elements.visibilityTime.title = context
    ? L(`Místní hvězdný čas ${formatSiderealTime(localSiderealTimeDeg(context.date, context.place.lon))}`, `Local sidereal time ${formatSiderealTime(localSiderealTimeDeg(context.date, context.place.lon))}`)
    : "";
  syncTimeControls();
  updateMapPositionReadout();
  renderAll();
}

// Bez háčků, mezer a úvodních nul, aby „ngc224“ našlo „NGC 0224“ a „orli“ našlo „Orlí“.
function photoSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f\s]/g, "")
    .toLowerCase()
    .replace(/(ngc|ic)0+/g, "$1");
}

// Pod mapou je detail nad hledáním. Kdyby se při psaní měnil, měnila by se výška a pole by uskočilo.
function searchingBelowDetail(input) {
  return stackedLayout.matches && document.activeElement === input;
}

function applyFilters() {
  const query = photoSearchText(elements.searchInput.value);
  const constellation = elements.constellationFilter.value;
  const type = elements.typeFilter.value;
  const year = elements.yearFilter.value;
  const equipment = elements.equipmentFilter.value;

  state.filtered = state.objects.filter((record) => {
    const constellationLabel = constellationName(record.constellation);
    const targetIds = catalogMapApi.photoTargetIds(record);
    const text = [
      record.title, record.objectId, record.commonName, record.constellation, constellationLabel, record.type,
      record.equipment, record.notes, record.location, record.date, record.searchText,
      ...targetIds, ...targetIds.map((id) => state.catalog.byId.get(id)?.displayName),
    ].map(photoSearchText).join("|");
    return (
      (!state.photoTargetFilterId || targetIds.includes(state.photoTargetFilterId)) &&
      (!query || text.includes(query)) &&
      (!constellation || constellationLabel === constellation) &&
      (!type || record.type === type) &&
      (!year || getYear(record) === year) &&
      (!equipment || photoDevice(record) === equipment)
    );
  });

  const keepDetail = searchingBelowDetail(elements.searchInput) && state.selectedId;
  if (!keepDetail && !state.filtered.some((item) => item.id === state.selectedId)) {
    state.selectedId = state.filtered[0]?.id || null;
  }

  syncPhotoFilterInterface();
  renderAll();
}

function activePhotoFilterCount() {
  return [
    elements.searchInput.value.trim(),
    elements.constellationFilter.value,
    elements.typeFilter.value,
    elements.yearFilter.value,
    elements.equipmentFilter.value,
    state.photoTargetFilterId,
  ].filter(Boolean).length;
}

function syncPhotoFilterInterface() {
  const activeCount = activePhotoFilterCount();
  const expanded = !elements.photoFiltersPanel.hidden;
  elements.photoFiltersToggleButton.textContent = activeCount ? L(`Filtry · ${activeCount}`, `Filters · ${activeCount}`) : L("Filtry", "Filters");
  elements.photoFiltersToggleButton.classList.toggle("is-active", activeCount > 0);
  elements.photoFiltersToggleButton.setAttribute("aria-expanded", String(expanded));
  elements.clearPhotoTargetFilterButton.hidden = activeCount === 0;
}

function togglePhotoFilters() {
  elements.photoFiltersPanel.hidden = !elements.photoFiltersPanel.hidden;
  syncPhotoFilterInterface();
}

// Seznamy i detail se překreslují celé, fokus se proto musí vrátit na stejnou položku.
function rememberFocus() {
  const focused = document.activeElement;
  const container = focused?.closest("#detailPanel, #objectList, #catalogResultsList, #recommendationResultsList, #solarResultsList");
  const selector = container && [...focused.attributes]
    .filter((attribute) => attribute.name.startsWith("data-"))
    .map((attribute) => `[${attribute.name}="${CSS.escape(attribute.value)}"]`)
    .join("");
  if (!selector) return () => {};
  return () => {
    if (focused.isConnected) return;
    // Když položka zmizela, fokus převezme vybraná položka seznamu.
    const next = container.querySelector(selector) || document.querySelector(".atlas-panel > section:not([hidden]) button.is-active");
    next?.focus({ preventScroll: true });
  };
}

function renderAll() {
  const restoreFocus = rememberFocus();
  syncTimeControls();
  updateSolarSystem();
  if (updateCatalogVisibility()) {
    applyCatalogFilters({ preserveSelection: true, render: false });
  }
  updateRecommendations();
  syncSidebarMode();
  renderCounts();
  renderDetail();
  renderObjectList();
  renderCatalogResults();
  renderRecommendationResults();
  renderSolarResults();
  restoreFocus();
  drawSky();
}

function syncSidebarMode() {
  const catalogMode = state.sidebarMode === "catalog";
  const recommendationMode = state.sidebarMode === "recommendations";
  const solarMode = state.sidebarMode === "solar";
  document.body.classList.toggle("is-catalog-mode", catalogMode);
  document.body.classList.toggle("is-recommendation-mode", recommendationMode);
  document.body.classList.toggle("is-solar-mode", solarMode);
  elements.photoResultsWrap.hidden = catalogMode || recommendationMode || solarMode;
  elements.catalogResultsWrap.hidden = !catalogMode;
  elements.recommendationResultsWrap.hidden = !recommendationMode;
  elements.solarResultsWrap.hidden = !solarMode;
  for (const tab of elements.sidebarTabs) {
    const active = tab.dataset.sidebarMode === state.sidebarMode;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  }
}

function setSidebarMode(mode) {
  state.sidebarMode = ["photos", "catalog", "recommendations", "solar"].includes(mode) ? mode : "photos";
  if (state.sidebarMode === "photos") {
    state.selectedCatalogId = null;
    state.selectedSolarId = null;
  }
  if (state.sidebarMode === "catalog" && !state.catalog.byId.has(state.selectedCatalogId)) {
    state.selectedSolarId = null;
    state.selectedCatalogId = suggestedCatalogTargetId();
  }
  updateRecommendations();
  if (state.sidebarMode === "recommendations" && !state.recommendations.byTargetId.has(state.selectedCatalogId)) {
    state.selectedSolarId = null;
    state.selectedCatalogId = state.recommendations.items[0]?.targetId || null;
  }
  if (state.sidebarMode === "solar" && !state.solar.byId.has(state.selectedSolarId)) {
    state.selectedCatalogId = null;
    state.selectedSolarId = solarBodiesByAltitude()[0]?.id || null;
  }
  renderAll();
}

function renderCounts() {
  const positions = state.filtered.map((record) => getObjectPosition(record)).filter(Boolean);
  const visibilityContext = getVisibilityContext();
  const visiblePositions = visibilityContext
    ? positions.filter((position) => isSkyPositionVisible(position.raDeg, position.decDeg, visibilityContext)).length
    : null;
  elements.visibleCount.textContent = formatPhotoCount(state.filtered.length);
  elements.placedCount.textContent =
    visiblePositions === null ? L(`${positions.length} snímků v mapě`, `${formatPhotoCount(positions.length)} on the map`) : L(`${visiblePositions} z ${positions.length} snímků nad obzorem`, `${visiblePositions} of ${positions.length} photos above the horizon`);
  elements.listCount.textContent = String(state.filtered.length);
  const target = state.catalog.byId.get(state.photoTargetFilterId);
  elements.photoListTitle.textContent = target ? L(`Snímky · ${target.displayName}`, `Photos · ${target.displayName}`) : L("Snímky", "Photos");
  syncPhotoFilterInterface();
}

// Nová položka začíná nahoře a na úzkém displeji sbalená. Změna času nechá detail, jak je.
function resetDetailForNewSelection() {
  const selectedId = { photos: state.selectedId, solar: state.selectedSolarId }[state.sidebarMode] ?? state.selectedCatalogId;
  const key = `${state.sidebarMode}:${selectedId}`;
  if (key === state.detailKey) return;
  state.detailKey = key;
  elements.detailPanel.scrollTop = 0;
  elements.detailPanel.classList.remove("is-expanded");
}

function detailToggleLabel() {
  return elements.detailPanel.classList.contains("is-expanded") ? L("Skrýt podrobnosti", "Hide details") : L("Podrobnosti", "Details");
}

function detailToggleButton() {
  const expanded = elements.detailPanel.classList.contains("is-expanded");
  return `<button class="ghost-button detail-toggle" type="button" data-detail-toggle="" aria-expanded="${expanded}">${detailToggleLabel()}</button>`;
}

function toggleDetail(button) {
  // Podrobnosti se otevřou v místě tlačítka. Je-li u spodního okraje, nebyly by vidět.
  const opensBelowEdge = button.getBoundingClientRect().top > window.innerHeight * 0.7;
  const expanded = elements.detailPanel.classList.toggle("is-expanded");
  button.setAttribute("aria-expanded", String(expanded));
  button.textContent = detailToggleLabel();
  if (!expanded) showDetail();
  else if (opensBelowEdge && stackedLayout.matches) scrollPageTo(elements.detailPanel);
}

function renderDetail() {
  resetDetailForNewSelection();
  if (state.sidebarMode === "recommendations") {
    renderRecommendationDetail();
    return;
  }
  if (state.sidebarMode === "catalog") {
    renderCatalogDetail();
    return;
  }
  if (state.sidebarMode === "solar") {
    renderSolarDetail();
    return;
  }
  const record = state.objects.find((item) => item.id === state.selectedId);
  if (!record) {
    elements.detailPanel.innerHTML = `
      <div class="empty-detail">
        <strong>${L("Žádný snímek", "No photo")}</strong>
        <span>${L("Vybraným filtrům nic neodpovídá", "Nothing matches the chosen filters")}</span>
      </div>
    `;
    return;
  }

  const position = getObjectPosition(record);
  const catalogNames = photoCatalogNames(record);
  const coords = position ? `${display(record.ra)} / ${display(record.dec)}` : "";
  const visibilityContext = getVisibilityContext();
  const positionStatus =
    position && visibilityContext
      ? isSkyPositionVisible(position.raDeg, position.decDeg, visibilityContext)
        ? L("nad obzorem", "above the horizon")
        : L("pod obzorem", "below the horizon")
      : position
        ? L("připnuto", "pinned")
        : L("bez pozice", "no position");
  elements.detailPanel.innerHTML = `
    <button class="selected-photo-button" type="button" data-action="view-photo" title="${L("Zvětšit fotografii", "Enlarge photo")}" aria-label="${L("Zvětšit fotografii", "Enlarge photo")} ${escapeHtml(record.title)}">
      <img class="selected-photo" src="${imageSrc(record.image)}" alt="${escapeHtml(record.title)}" loading="eager" />
      <span class="selected-photo-open" aria-hidden="true">⛶</span>
    </button>
    <div class="selected-meta">
      <div class="selected-title-row">
        <div>
          <h1>${escapeHtml(display(record.title, L("Snímek", "Photo")))}</h1>
          <p>${escapeHtml(display(record.commonName || record.objectId || constellationName(record.constellation)))}</p>
        </div>
        <span class="status-pill">${positionStatus}</span>
      </div>
      <div class="meta-grid">
        ${metaItem(L("Objekt", "Object"), record.objectId)}
        ${metaItem(L("Typ", "Type"), record.type)}
        ${metaItem(L("Souhvězdí", "Constellation"), constellationName(record.constellation))}
        ${metaItem(L("Souřadnice", "Coordinates"), coords)}
        ${metaItem(L("Datum", "Date"), record.date)}
        ${metaItem(L("Vybavení", "Equipment"), record.equipment)}
        ${metaItem(L("Expozice", "Exposure"), record.exposure)}
        ${metaItem(L("Místo", "Place"), record.location)}
      </div>
      ${record.notes ? `<div class="notes-box">${escapeHtml(record.notes)}</div>` : ""}
      ${catalogNames ? `<div class="catalog-link-note">${L("Katalog", "Catalogue")} · ${escapeHtml(catalogNames)}</div>` : ""}
      <div class="detail-actions photo-detail-actions">
        ${position ? `<button class="ghost-button" type="button" data-action="center">${L("Vycentrovat", "Centre")}</button>` : ""}
        ${detailToggleButton()}
      </div>
    </div>
  `;
}

function metaItem(label, value) {
  if (!String(value || "").trim()) return "";
  return `
    <div class="meta-item">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function fitPhotoViewerImage() {
  const naturalWidth = elements.photoViewerImage.naturalWidth;
  const naturalHeight = elements.photoViewerImage.naturalHeight;
  if (!naturalWidth || !naturalHeight) return false;

  const visualWidth = window.visualViewport?.width || window.innerWidth;
  const visualHeight = window.visualViewport?.height || window.innerHeight;
  const outerGap = visualWidth <= 720 ? 0 : 24;
  const toolbarHeight = elements.photoViewerToolbar.offsetHeight;
  const dialogStyle = window.getComputedStyle(elements.photoViewerDialog);
  const borderWidth = parseFloat(dialogStyle.borderLeftWidth) + parseFloat(dialogStyle.borderRightWidth);
  const borderHeight = parseFloat(dialogStyle.borderTopWidth) + parseFloat(dialogStyle.borderBottomWidth);
  const maxImageWidth = Math.max(1, visualWidth - outerGap - borderWidth);
  const maxImageHeight = Math.max(1, visualHeight - outerGap - toolbarHeight - borderHeight);
  const fitScale = Math.min(maxImageWidth / naturalWidth, maxImageHeight / naturalHeight);
  const fittedWidth = Math.max(1, Math.floor(naturalWidth * fitScale));
  const fittedHeight = Math.max(1, Math.floor(naturalHeight * fitScale));

  // Na dotykovém displeji okno vyplní obrazovku, aby po zvětšení bylo vidět co nejvíc z fotky.
  const fillScreen = visualWidth <= 720 || window.matchMedia("(pointer: coarse)").matches;
  const dialogWidth = fillScreen ? visualWidth - outerGap : fittedWidth + borderWidth;
  const dialogHeight = fillScreen ? visualHeight - outerGap : fittedHeight + toolbarHeight + borderHeight;
  elements.photoViewerDialog.style.width = `${dialogWidth}px`;
  elements.photoViewerDialog.style.height = `${dialogHeight}px`;
  elements.photoViewerImage.style.width = `${fittedWidth}px`;
  elements.photoViewerImage.style.height = `${fittedHeight}px`;
  return true;
}

function clampPhotoViewerPosition() {
  const viewportWidth = elements.photoViewerViewport.clientWidth;
  const viewportHeight = elements.photoViewerViewport.clientHeight;
  const imageWidth = elements.photoViewerImage.offsetWidth;
  const imageHeight = elements.photoViewerImage.offsetHeight;
  const maxX = Math.max(0, (imageWidth * state.photoViewer.scale - viewportWidth) / 2);
  const maxY = Math.max(0, (imageHeight * state.photoViewer.scale - viewportHeight) / 2);
  state.photoViewer.x = Math.max(-maxX, Math.min(maxX, state.photoViewer.x));
  state.photoViewer.y = Math.max(-maxY, Math.min(maxY, state.photoViewer.y));
}

function updatePhotoViewerTransform() {
  clampPhotoViewerPosition();
  const { scale, x, y } = state.photoViewer;
  elements.photoViewerImage.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  elements.photoViewerZoomOutput.textContent = `${Math.round(scale * 100)} %`;
  elements.photoViewerZoomOut.disabled = scale <= 1.001;
  elements.photoViewerZoomIn.disabled = scale >= PHOTO_VIEWER_MAX_SCALE - 0.001;
  elements.photoViewerViewport.classList.toggle("is-zoomed", scale > 1.001);
}

function resetPhotoViewer() {
  fitPhotoViewerImage();
  state.photoViewer.scale = 1;
  state.photoViewer.x = 0;
  state.photoViewer.y = 0;
  state.photoViewer.pointers.clear();
  state.photoViewer.pinchDistance = 0;
  state.photoViewer.pinchMidpoint = null;
  elements.photoViewerViewport.classList.remove("is-dragging");
  updatePhotoViewerTransform();
}

function setPhotoViewerScale(value, clientPoint = null) {
  const previousScale = state.photoViewer.scale;
  const nextScale = Math.max(1, Math.min(PHOTO_VIEWER_MAX_SCALE, Number(value) || 1));
  if (Math.abs(nextScale - previousScale) < 0.0001) return;

  const rect = elements.photoViewerViewport.getBoundingClientRect();
  const pointX = clientPoint ? clientPoint.x - (rect.left + rect.width / 2) : 0;
  const pointY = clientPoint ? clientPoint.y - (rect.top + rect.height / 2) : 0;
  const ratio = nextScale / previousScale;
  state.photoViewer.x = pointX - (pointX - state.photoViewer.x) * ratio;
  state.photoViewer.y = pointY - (pointY - state.photoViewer.y) * ratio;
  state.photoViewer.scale = nextScale;
  updatePhotoViewerTransform();
}

function stepPhotoViewerZoom(factor, clientPoint = null) {
  setPhotoViewerScale(state.photoViewer.scale * factor, clientPoint);
}

function panPhotoViewer(deltaX, deltaY) {
  if (state.photoViewer.scale <= 1.001) return;
  state.photoViewer.x += deltaX;
  state.photoViewer.y += deltaY;
  updatePhotoViewerTransform();
}

function openPhotoViewer(record) {
  elements.photoViewerTitle.textContent = display(record.title, L("Fotografie", "Photo"));
  elements.photoViewerDimensions.textContent = "";
  elements.photoViewerImage.alt = display(record.title, L("Fotografie", "Photo"));
  elements.photoViewerImage.src = imageSrc(record.image);
  if (!elements.photoViewerDialog.open) elements.photoViewerDialog.showModal();
  requestAnimationFrame(() => {
    resetPhotoViewer();
    elements.photoViewerViewport.focus({ preventScroll: true });
  });
}

function closePhotoViewer() {
  if (elements.photoViewerDialog.open) elements.photoViewerDialog.close();
}

function photoViewerPointerDistance(points) {
  if (points.length < 2) return 0;
  return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
}

function photoViewerPointerMidpoint(points) {
  return {
    x: (points[0].x + points[1].x) / 2,
    y: (points[0].y + points[1].y) / 2,
  };
}

function beginPhotoViewerPointer(event) {
  elements.photoViewerViewport.setPointerCapture(event.pointerId);
  state.photoViewer.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const points = [...state.photoViewer.pointers.values()];
  if (points.length === 2) {
    state.photoViewer.pinchDistance = photoViewerPointerDistance(points);
    state.photoViewer.pinchMidpoint = photoViewerPointerMidpoint(points);
  }
  elements.photoViewerViewport.classList.toggle("is-dragging", state.photoViewer.scale > 1.001);
}

function movePhotoViewerPointer(event) {
  const previous = state.photoViewer.pointers.get(event.pointerId);
  if (!previous) return;
  state.photoViewer.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const points = [...state.photoViewer.pointers.values()];
  if (points.length === 1) {
    panPhotoViewer(event.clientX - previous.x, event.clientY - previous.y);
  } else if (points.length === 2) {
    const midpoint = photoViewerPointerMidpoint(points);
    if (state.photoViewer.pinchMidpoint) {
      panPhotoViewer(
        midpoint.x - state.photoViewer.pinchMidpoint.x,
        midpoint.y - state.photoViewer.pinchMidpoint.y,
      );
    }
    const distance = photoViewerPointerDistance(points);
    if (state.photoViewer.pinchDistance > 0) {
      setPhotoViewerScale(
        state.photoViewer.scale * distance / state.photoViewer.pinchDistance,
        midpoint,
      );
    }
    state.photoViewer.pinchDistance = distance;
    state.photoViewer.pinchMidpoint = midpoint;
  }
  event.preventDefault();
}

function endPhotoViewerPointer(event) {
  state.photoViewer.pointers.delete(event.pointerId);
  const points = [...state.photoViewer.pointers.values()];
  state.photoViewer.pinchDistance = 0;
  state.photoViewer.pinchMidpoint = points.length === 1 ? points[0] : null;
  elements.photoViewerViewport.classList.toggle(
    "is-dragging",
    points.length > 0 && state.photoViewer.scale > 1.001,
  );
}

const SOLAR_GLYPHS = Object.freeze({
  Sun: "☉",
  Moon: "☾",
  Mercury: "☿",
  Venus: "♀",
  Mars: "♂",
  Jupiter: "♃",
  Saturn: "♄",
  Uranus: "⛢",
  Neptune: "♆",
});

function formatSolarRa(hoursValue) {
  let totalSeconds = Math.round(normalizeDegrees(Number(hoursValue) * 15) / 15 * 3600) % 86400;
  const hours = Math.floor(totalSeconds / 3600);
  totalSeconds -= hours * 3600;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function formatSolarDec(degreesValue) {
  const degreesNumber = Number(degreesValue);
  if (!Number.isFinite(degreesNumber)) return "—";
  let totalSeconds = Math.round(Math.abs(degreesNumber) * 3600);
  const degrees = Math.floor(totalSeconds / 3600);
  totalSeconds -= degrees * 3600;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return `${degreesNumber >= 0 ? "+" : "−"}${String(degrees).padStart(2, "0")}° ${String(minutes).padStart(2, "0")}′ ${String(seconds).padStart(2, "0")}″`;
}

function formatSignedDegrees(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const sign = number > 0 ? "+" : number < 0 ? "−" : "";
  return `${sign}${Math.abs(number).toLocaleString(LOCALE, { maximumFractionDigits: digits })}°`;
}

function formatSolarAngularDiameter(arcsecValue) {
  const arcsec = Number(arcsecValue);
  if (!Number.isFinite(arcsec)) return "—";
  if (arcsec >= 60) return `${formatDecimal(arcsec / 60, 2)}′`;
  return `${formatDecimal(arcsec, 2)}″`;
}

function formatSolarDistance(body) {
  if (!Number.isFinite(body.distanceAu)) return "—";
  if (body.id === "Moon") {
    const kilometers = Math.round(body.distanceAu * solarSystemApi.AU_KM);
    return `${kilometers.toLocaleString(LOCALE)} km`;
  }
  return `${formatDecimal(body.distanceAu, body.distanceAu < 0.1 ? 5 : 3)} AU`;
}

function formatSolarEvent(dateValue) {
  if (!dateValue) return L("není v následujících 48 h", "not in the next 48 h");
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleString(LOCALE, {
    day: "numeric",
    month: L("numeric", "short"),
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSolarDateTime(date) {
  return date.toLocaleString(LOCALE, {
    day: "numeric",
    month: L("numeric", "short"),
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function solarAzimuthText(body) {
  const basic = `${formatDecimal(body.azimuthDeg, 1)}°`;
  const context = getAtlasCalculationContext();
  return context && Math.abs(context.place.lat) < POLAR_DIRECTION_LIMIT
    ? `${basic} · ${compassDirectionName(body.azimuthDeg)}`
    : basic;
}

function solarStatusText(body) {
  return body.aboveHorizon ? L("nad obzorem", "above the horizon") : L("pod obzorem", "below the horizon");
}

function renderSolarResults() {
  const context = getAtlasCalculationContext();
  const bodies = solarBodiesByAltitude();
  const aboveCount = bodies.filter((body) => body.aboveHorizon).length;
  elements.solarResultsCount.textContent = state.solar.error ? "—" : L(`${aboveCount} z ${bodies.length} nad obzorem`, `${aboveCount} of ${bodies.length} above the horizon`);
  elements.solarPlaceLabel.textContent = context ? AstroLocation.formatPlace(context.place, true) : L("Neplatné místo", "Invalid place");
  elements.solarTimeLabel.textContent = context ? formatSolarDateTime(context.date) : "";
  elements.solarTimeLabel.dateTime = context?.date.toISOString() || "";

  if (state.solar.error) {
    elements.solarResultsList.innerHTML = `
      <div class="empty-detail"><strong>${L("Výpočet není dostupný", "Calculation unavailable")}</strong><span>${escapeHtml(state.solar.error)}</span></div>
    `;
    return;
  }

  elements.solarResultsList.innerHTML = bodies.map((body) => {
    const active = body.id === state.selectedSolarId ? " is-active" : "";
    const below = body.aboveHorizon ? "" : " is-below";
    const direction = Math.abs(context.place.lat) < POLAR_DIRECTION_LIMIT
      ? compassDirectionName(body.azimuthDeg)
      : L(`${formatDecimal(body.azimuthDeg, 0)}° azimut`, `${formatDecimal(body.azimuthDeg, 0)}° azimuth`);
    return `
      <button class="solar-result${active}${below}" type="button" data-solar-id="${body.id}">
        <span class="solar-result-symbol" style="--solar-color: ${body.color}" title="${escapeHtml(body.name)}" aria-hidden="true">${SOLAR_GLYPHS[body.id]}</span>
        <span class="solar-result-copy">
          <strong>${escapeHtml(body.name)}</strong>
          <small title="${L("Souhvězdí a jasnost (magnituda, menší číslo znamená jasnější)", "Constellation and brightness (magnitude, a lower number means brighter)")}">${escapeHtml(constellationName(body.constellation))} · ${escapeHtml(formatDecimal(body.magnitude, 1).replace("-", "−"))} mag</small>
        </span>
        <span class="solar-result-position">
          <b>${escapeHtml(formatSignedDegrees(body.altitudeDeg, 1))}</b>
          <small>${escapeHtml(direction)}</small>
        </span>
      </button>
    `;
  }).join("");
}

function renderSolarDetail() {
  const body = state.solar.byId.get(state.selectedSolarId);
  const context = getAtlasCalculationContext();
  if (!body || !context) {
    elements.detailPanel.innerHTML = `
      <div class="empty-detail">
        <strong>${state.solar.error ? L("Výpočet není dostupný", "Calculation unavailable") : L("Vyber těleso", "Choose a body")}</strong>
        <span>${escapeHtml(state.solar.error || L("9 těles", "9 bodies"))}</span>
      </div>
    `;
    return;
  }

  const constellation = constellationName(body.constellation);
  const moonFacts = body.id === "Moon" ? `
    ${catalogFact(L("Fáze", "Phase"), body.moonPhaseName)}
    ${catalogFact(L("Fázový úhel", "Phase angle"), `${formatDecimal(body.moonPhaseDeg, 1)}°`)}
  ` : "";
  const saturnFacts = body.id === "Saturn" && Number.isFinite(body.ringTiltDeg)
    ? catalogFact(L("Náklon prstenců", "Ring tilt"), formatSignedDegrees(body.ringTiltDeg, 1))
    : "";
  const safetyWarning = body.id === "Sun" ? `
    <aside class="solar-safety-warning">
      <strong>${L("Bezpečné pozorování Slunce", "Safe solar observing")}</strong>
      <span>${L("Nikdy nemiř teleskopem na Slunce bez bezpečného solárního filtru určeného pro celý objektiv.", "Never point a telescope at the Sun without a safe solar filter that covers the whole front lens.")}</span>
    </aside>
  ` : "";

  elements.detailPanel.innerHTML = `
    <article class="solar-detail">
      <header class="solar-detail-head">
        <span class="solar-detail-symbol" style="--solar-color: ${body.color}" aria-hidden="true">${SOLAR_GLYPHS[body.id]}</span>
        <div>
          <span>${L("Sluneční soustava", "Solar System")} · ${escapeHtml(constellation)}</span>
          <h1>${escapeHtml(body.name)}</h1>
          <p>${escapeHtml(AstroLocation.formatPlace(context.place, true))} · ${escapeHtml(formatSolarDateTime(context.date))}</p>
        </div>
        <span class="status-pill${body.aboveHorizon ? "" : " is-below"}">${solarStatusText(body)}</span>
      </header>

      ${safetyWarning}

      <section class="catalog-detail-section">
        <h2>${L("Poloha ve zvoleném čase", "Position at the chosen time")}</h2>
        <dl class="catalog-facts solar-facts">
          ${catalogFact(L("RA / Dec (k datu)", "RA / Dec (of date)"), `${formatSolarRa(body.raOfDateHours)} / ${formatSolarDec(body.decOfDateDeg)}`)}
          ${catalogFact(L("Výška", "Altitude"), formatSignedDegrees(body.altitudeDeg, 2))}
          ${catalogFact(L("Azimut", "Azimuth"), solarAzimuthText(body))}
          ${catalogFact(L("Souhvězdí", "Constellation"), constellation)}
          ${catalogFact(L("Vzdálenost od Země", "Distance from Earth"), formatSolarDistance(body))}
          ${catalogFact(L("Úhlový průměr", "Angular diameter"), formatSolarAngularDiameter(body.angularDiameterArcsec))}
        </dl>
      </section>

      <section class="catalog-detail-section">
        <h2>${L("Jas a fáze", "Brightness and phase")}</h2>
        <dl class="catalog-facts solar-facts">
          ${catalogFact(L("Zdánlivá magnituda", "Apparent magnitude"), `${formatDecimal(body.magnitude, 2)} mag`)}
          ${catalogFact(L("Osvětlená část", "Illuminated part"), L(`${formatDecimal(body.illuminatedFraction * 100, 1)} %`, `${formatDecimal(body.illuminatedFraction * 100, 1)}%`))}
          ${body.id === "Sun" ? "" : catalogFact(L("Úhlová vzdálenost od Slunce", "Angular distance from the Sun"), `${formatDecimal(body.elongationDeg, 1)}°`)}
          ${moonFacts}
          ${saturnFacts}
        </dl>
      </section>

      <section class="catalog-detail-section">
        <h2>${L("Následující události", "Coming events")}</h2>
        <dl class="catalog-facts solar-facts">
          ${catalogFact(L("Východ", "Rise"), formatSolarEvent(body.events.rise))}
          ${catalogFact(L("Kulminace", "Highest point"), `${formatSolarEvent(body.events.transit)}${Number.isFinite(body.events.transitAltitude) ? ` · ${formatSignedDegrees(body.events.transitAltitude, 1)}` : ""}`)}
          ${catalogFact(L("Západ", "Set"), formatSolarEvent(body.events.set))}
        </dl>
      </section>

      <div class="solar-calculation-note">${L("Vypočteno pro zvolené místo", "Calculated for the chosen place")}</div>
      <div class="detail-actions catalog-detail-actions">
        <button class="ghost-button" type="button" data-solar-action="center">${L("Vycentrovat", "Centre")}</button>
        ${detailToggleButton()}
      </div>
    </article>
  `;
}

function catalogFact(label, value) {
  if (value === null || value === undefined || String(value).trim() === "") return "";
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function catalogIdentifierRows(target) {
  const rows = [];
  const catalogs = target.catalogs || {};
  if (catalogs.messier) rows.push(["Messier", catalogs.messier]);
  if (catalogs.caldwell) rows.push(["Caldwell", catalogs.caldwell]);
  if (target.memberships?.includes("Herschel 400")) {
    rows.push(["Herschel 400", (catalogs.herschel400 || []).map(catalogNamesApi.formatDesignation).join(", ") || L("ano", "yes")]);
  }
  if (catalogs.ngc?.length) rows.push(["NGC", catalogs.ngc.map(catalogNamesApi.formatDesignation).join(", ")]);
  if (catalogs.ic?.length) rows.push(["IC", catalogs.ic.map(catalogNamesApi.formatDesignation).join(", ")]);
  if (catalogs.other?.length) rows.push([L("Další", "Other"), catalogs.other.join(", ")]);
  return rows;
}

// Označení se vynechá, když je stejné jako v nadpisu.
function catalogSubtitle(target, includeConstellation = true) {
  const designation = catalogNamesApi.formatDesignation(target.targetId);
  return [
    designation === target.displayName.split(" – ")[0] ? "" : designation,
    includeConstellation ? target.constellation : "",
    target.objectType.label,
  ].filter(Boolean).join(" · ");
}

function formatAngularSize(target) {
  const rawMajor = target.angularSizeArcmin?.major;
  const rawMinor = target.angularSizeArcmin?.minor;
  const major = rawMajor === null || rawMajor === undefined ? Number.NaN : Number(rawMajor);
  const minor = rawMinor === null || rawMinor === undefined ? Number.NaN : Number(rawMinor);
  if (!Number.isFinite(major)) return "—";
  return Number.isFinite(minor)
    ? `${formatDecimal(major)}′ × ${formatDecimal(minor)}′`
    : `${formatDecimal(major)}′`;
}

function ratingMeter(value, label) {
  const rating = Math.max(0, Math.min(5, Number(value) || 0));
  const cells = Array.from({ length: 5 }, (_, index) => `<i class="${index < Math.round(rating) ? "is-filled" : ""}"></i>`).join("");
  return `<span class="catalog-rating" title="${escapeHtml(label)} ${formatDecimal(rating)} ${L("z", "of")} 5"><span>${cells}</span><strong>${formatDecimal(rating)} / 5</strong></span>`;
}

function catalogVisibilityFor(target) {
  return state.catalog.visibility.byId.get(target?.targetId) || null;
}

function formatCatalogAzimuth(analysis, azimuthDegValue) {
  const basic = `${formatDecimal(azimuthDegValue, 1)}°`;
  return analysis?.stableDirections ? `${basic} · ${compassDirectionName(azimuthDegValue)}` : basic;
}

function formatCatalogEvent(dateValue, horizonState) {
  if (dateValue) return formatSolarEvent(dateValue);
  if (horizonState === "always-above") return L("nezapadá", "never sets");
  if (horizonState === "always-below") return L("nevychází", "never rises");
  return "—";
}

function formatVisibilityMoment(dateValue, referenceDate) {
  if (!dateValue) return "—";
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  const sameDay = referenceDate &&
    date.getFullYear() === referenceDate.getFullYear() &&
    date.getMonth() === referenceDate.getMonth() &&
    date.getDate() === referenceDate.getDate();
  return date.toLocaleString(LOCALE, sameDay
    ? { hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: L("numeric", "short"), hour: "2-digit", minute: "2-digit" });
}

function formatBestVisibilityInterval(interval, referenceDate) {
  if (!interval) return "—";
  return `${formatVisibilityMoment(interval.start, referenceDate)}–${formatVisibilityMoment(interval.end, referenceDate)} · ${formatDurationMinutes(interval.durationMinutes)}`;
}

function renderCatalogVisibilityTimeline(analysis) {
  if (!analysis?.window?.timeline?.length) return "";
  const cells = analysis.window.timeline.map((usable, index) => {
    const time = new Date(analysis.window.start.getTime() + index * analysis.window.sampleMinutes * 60000);
    const label = `${formatVisibilityMoment(time, analysis.window.start)} · ${formatSignedDegrees(analysis.window.timelineAltitudes[index], 1)}`;
    return `<i class="${usable ? "is-usable" : ""}" title="${escapeHtml(label)}"></i>`;
  }).join("");
  const accessibleLabel = L(`Dost vysoko ${formatDurationMinutes(analysis.window.usableMinutes)} z ${formatDurationMinutes(analysis.window.durationMinutes)}`, `High enough for ${formatDurationMinutes(analysis.window.usableMinutes)} of ${formatDurationMinutes(analysis.window.durationMinutes)}`);
  return `
    <div class="catalog-visibility-chart" role="img" aria-label="${escapeHtml(accessibleLabel)}">
      <div class="catalog-visibility-strip" style="--visibility-samples: ${analysis.window.timeline.length}">${cells}</div>
      <div class="catalog-visibility-axis">
        <time>${escapeHtml(formatVisibilityMoment(analysis.window.start, analysis.window.start))}</time>
        <span>${escapeHtml(accessibleLabel)}</span>
        <time>${escapeHtml(formatVisibilityMoment(analysis.window.end, analysis.window.start))}</time>
      </div>
    </div>
  `;
}

function renderCatalogDetail() {
  const target = state.catalog.byId.get(state.selectedCatalogId);
  if (!target) {
    elements.detailPanel.innerHTML = `
      <div class="empty-detail">
        <strong>${L("Žádný katalogový cíl", "No catalogue target")}</strong>
        <span>${state.catalog.filtered.length} ${L("výsledků", "results")}</span>
      </div>
    `;
    return;
  }

  const commonNames = [...new Set([target.names?.curated, ...(target.names?.common || [])].filter(Boolean))];
  const identifiers = catalogIdentifierRows(target);
  const photos = state.catalog.photoLinks.byTargetId.get(target.targetId) || [];
  const visibility = catalogVisibilityFor(target);
  const visibilityDate = getVisibilityDate();
  const sameFrameTargets = target.sameFrameGroup
    ? state.catalog.targets.filter((candidate) => candidate.sameFrameGroup === target.sameFrameGroup && candidate.targetId !== target.targetId)
    : [];
  const photometry = [
    target.photometry?.vMag !== null ? catalogFact(L("Jasnost V", "Magnitude V"), `${formatDecimal(target.photometry.vMag, 2)} mag`) : "",
    target.photometry?.bMag !== null ? catalogFact(L("Jasnost B", "Magnitude B"), `${formatDecimal(target.photometry.bMag, 2)} mag`) : "",
    target.photometry?.surfaceBrightnessB !== null
      ? catalogFact(L("Plošný jas B", "Surface brightness B"), `${formatDecimal(target.photometry.surfaceBrightnessB, 2)} mag/arcsec²`)
      : "",
  ].join("");

  elements.detailPanel.innerHTML = `
    <article class="catalog-detail">
      <header class="catalog-detail-head">
        <span>${escapeHtml(target.mapGroup.label)} · ${escapeHtml(constellationName(target.constellation))}</span>
        <h1>${escapeHtml(target.displayName)}</h1>
        <p>${escapeHtml(commonNames.join(" · ") || catalogNamesApi.formatDesignation(target.targetId))}</p>
        <div class="catalog-detail-badges">
          <span class="is-priority-${target.dwarf3.priority.level.toLowerCase()}">${L("Priorita", "Priority")} ${escapeHtml(target.dwarf3.priority.level)}</span>
          <span>${L("Skóre", "Score")} ${escapeHtml(target.dwarf3.score)} / 100</span>
          ${photos.length ? `<span class="is-photographed">${escapeHtml(formatPhotoCount(photos.length))}</span>` : ""}
          ${visibility ? `<span class="${visibility.current.aboveHorizon ? "is-visible-now" : "is-below-now"}" title="${L("Výška nad obzorem ve zvoleném čase", "Altitude above the horizon at the chosen time")}">${L("Výška", "Altitude")} ${escapeHtml(formatSignedDegrees(visibility.current.altitudeDeg, 1))}</span>` : ""}
        </div>
      </header>

      ${identifiers.length ? `
        <section class="catalog-detail-section">
          <h2>${L("Označení v katalozích", "Catalogue designations")}</h2>
          <dl class="catalog-facts">${identifiers.map(([label, value]) => catalogFact(label, value)).join("")}</dl>
        </section>
      ` : ""}

      <section class="catalog-detail-section">
        <h2>${L("Objekt", "Object")}</h2>
        <dl class="catalog-facts">
          ${catalogFact(L("Přesný typ", "Exact type"), target.objectType.label)}
          ${catalogFact(L("Skupina objektů", "Object group"), target.mapGroup.label)}
          ${catalogFact(L("Souhvězdí", "Constellation"), constellationName(target.constellation))}
          ${catalogFact("RA / Dec (J2000)", `${target.coordinates.raText} / ${target.coordinates.decText}`)}
          ${catalogFact(L("Velikost na obloze", "Size in the sky"), formatAngularSize(target))}
          ${photometry}
        </dl>
      </section>

      <section class="catalog-detail-section catalog-visibility-detail">
        <div class="catalog-section-heading">
          <h2>${L("Viditelnost", "Visibility")}</h2>
          <span>${escapeHtml(AstroLocation.formatPlace(getSelectedPlace(), true))}${visibilityDate ? ` · ${escapeHtml(formatSolarDateTime(visibilityDate))}` : ""}</span>
        </div>
        ${visibility ? `
          ${renderCatalogVisibilityTimeline(visibility)}
          <dl class="catalog-facts catalog-dynamic-facts">
            ${catalogFact(L("Ve zvoleném čase", "At the chosen time"), `${formatSignedDegrees(visibility.current.altitudeDeg, 2)} · ${L("azimut", "azimuth")} ${formatCatalogAzimuth(visibility, visibility.current.azimuthDeg)}`)}
            ${catalogFact(L("Potřebná výška", "Altitude needed"), `${formatDecimal(visibility.current.thresholdDeg, 1)}°${visibility.current.directionMatch ? "" : L(" · mimo zvolený směr", " · outside the chosen direction")}`)}
            ${catalogFact(L("Východ (0°)", "Rise (0°)"), formatCatalogEvent(visibility.events.rise, visibility.events.horizonState))}
            ${catalogFact(L("Kulminace", "Highest point"), visibility.events.transit
              ? `${formatSolarEvent(visibility.events.transit)} · ${formatSignedDegrees(visibility.events.transitAltitudeDeg, 1)}`
              : formatCatalogEvent(null, visibility.events.horizonState))}
            ${catalogFact(L("Západ (0°)", "Set (0°)"), formatCatalogEvent(visibility.events.set, visibility.events.horizonState))}
            ${catalogFact(L(`Maximum v okně ${formatDecimal(state.catalog.filters.visibility.windowHours)} h`, `Highest in the ${formatDecimal(state.catalog.filters.visibility.windowHours)} h window`), `${formatSignedDegrees(visibility.window.maximum.altitudeDeg, 1)} · ${formatVisibilityMoment(visibility.window.maximum.date, visibility.window.start)} · ${formatCatalogAzimuth(visibility, visibility.window.maximum.azimuthDeg)}`)}
            ${catalogFact(L("Dost vysoko", "High enough"), L(`${formatDurationMinutes(visibility.window.usableMinutes)} z ${formatDurationMinutes(visibility.window.durationMinutes)}`, `${formatDurationMinutes(visibility.window.usableMinutes)} of ${formatDurationMinutes(visibility.window.durationMinutes)}`))}
            ${catalogFact(L("Nejlepší souvislý interval", "Best continuous window"), formatBestVisibilityInterval(visibility.window.bestInterval, visibility.window.start))}
            ${catalogFact(L("Vzdálenost od Měsíce", "Distance from the Moon"), Number.isFinite(visibility.moonSeparationDeg) ? `${formatDecimal(visibility.moonSeparationDeg, 1)}°` : "—")}
            ${catalogFact(L("Vlastní fotografie", "Own photos"), formatPhotoCount(photos.length))}
          </dl>
        ` : `<div class="catalog-visibility-error">${escapeHtml(state.catalog.visibility.error || L("Výpočet není dostupný.", "Calculation unavailable."))}</div>`}
      </section>

      <section class="catalog-detail-section catalog-dwarf-section">
        <div class="catalog-section-heading">
          <h2>DWARF 3</h2>
          <span>${escapeHtml(target.dwarf3.filter)}</span>
        </div>
        <div class="catalog-rating-grid">
          <div><span>${L("Vhodnost", "Suitability")}</span>${ratingMeter(target.dwarf3.suitability, L("Vhodnost", "Suitability"))}</div>
          <div><span>${L("Obtížnost", "Difficulty")}</span>${ratingMeter(target.dwarf3.difficulty, L("Obtížnost", "Difficulty"))}</div>
        </div>
        <dl class="catalog-facts">
          ${catalogFact(L("Velikost v záběru", "Size in the frame"), target.dwarf3.framing)}
          ${catalogFact(L("Úzkopásmový filtr (dual-band)", "Narrowband filter (dual-band)"), target.dwarf3.dualBandUse)}
          ${catalogFact(L("Doba snímání aspoň", "Minimum exposure time"), `${target.dwarf3.minimumIntegrationMinutes} min`)}
          ${catalogFact(L("Priorita", "Priority"), target.dwarf3.priority.label)}
        </dl>
      </section>

      ${sameFrameTargets.length ? `
        <section class="catalog-detail-section">
          <h2>${L("Stejný záběr", "Same frame")} · ${escapeHtml(target.sameFrameGroup)}</h2>
          <div class="same-frame-targets">
            ${sameFrameTargets.map((candidate) => `<button type="button" data-catalog-target-id="${escapeHtml(candidate.targetId)}">${escapeHtml(candidate.displayName)}</button>`).join("")}
          </div>
        </section>
      ` : ""}

      <div class="detail-actions catalog-detail-actions">
        <button class="ghost-button" type="button" data-catalog-action="center">${L("Vycentrovat", "Centre")}</button>
        ${detailToggleButton()}
        ${photos.length ? `<button class="ghost-button" type="button" data-catalog-action="photos">${photos.length === 1 ? L("Otevřít snímek", "Open photo") : L(`Otevřít snímky (${photos.length})`, `Open photos (${photos.length})`)}</button>` : ""}
      </div>
    </article>
  `;
}

function catalogSymbolClass(target) {
  const symbol = catalogMapApi.GROUP_STYLES[target.mapGroup.id]?.symbol || "other";
  return `is-${symbol}`;
}

function filtersResetButtonHtml() {
  return `<button class="ghost-button compact-button" type="button" data-reset-catalog-filters>${L("Zrušit filtry a hledání", "Clear filters and search")}</button>`;
}

function renderCatalogResults() {
  // Skrytý seznam 650 cílů by zbytečně brzdil každou změnu času.
  if (state.sidebarMode !== "catalog") return;
  const loadMessage = catalogLoadMessage();
  if (loadMessage) {
    elements.catalogResultsCount.textContent = "–";
    elements.catalogResultsList.innerHTML = `<div class="empty-detail" role="status"><strong>${loadMessage}</strong></div>`;
    return;
  }
  const html = state.catalog.filtered.map((target) => {
    const active = target.targetId === state.selectedCatalogId ? " is-active" : "";
    const photographed = state.catalog.photoLinks.byTargetId.has(target.targetId);
    const visibility = catalogVisibilityFor(target);
    const below = visibility && !visibility.current.aboveHorizon ? " is-below-horizon" : "";
    return `
      <button class="catalog-result${active}${below}" type="button" data-target-id="${escapeHtml(target.targetId)}">
        <i class="catalog-symbol ${catalogSymbolClass(target)}" aria-hidden="true"></i>
        <span class="catalog-result-copy">
          <strong>${escapeHtml(target.displayName)}</strong>
          <small>${escapeHtml(catalogSubtitle(target))}</small>
        </span>
        <span class="catalog-result-score">
          <b title="${L("Priorita", "Priority")} ${escapeHtml(target.dwarf3.priority.label)}">${escapeHtml(target.dwarf3.priority.level)}</b>
          <small title="${L("Výška nad obzorem ve zvoleném čase", "Altitude above the horizon at the chosen time")}">${visibility ? escapeHtml(formatSignedDegrees(visibility.current.altitudeDeg, 0)) : "—"}</small>
          ${photographed ? `<i title="${L("Vyfoceno", "Photographed")}" aria-label="${L("Vyfoceno", "Photographed")}"></i>` : ""}
        </span>
      </button>
    `;
  }).join("");
  elements.catalogResultsList.innerHTML = html || `
    <div class="empty-detail">
      <strong>${L("Nic neodpovídá hledání a filtrům", "Nothing matches the search and filters")}</strong>
      ${filtersResetButtonHtml()}
    </div>
  `;
}

function recommendationMoonLabel(recommendation) {
  if (!recommendation.moonAboveMinutes) return L("Měsíc pod obzorem", "Moon below the horizon");
  if (Number.isFinite(recommendation.minimumMoonSeparationDeg)) {
    return L(`aspoň ${formatDecimal(recommendation.minimumMoonSeparationDeg, 1)}° od cíle`, `at least ${formatDecimal(recommendation.minimumMoonSeparationDeg, 1)}° from the target`);
  }
  return L("bez souřadnic Měsíce", "no Moon coordinates");
}

function recommendationScoreRows(recommendation) {
  return recommendation.components.map((component) => {
    const percentage = Math.max(0, Math.min(100, component.points / component.maximum * 100));
    return `
      <div class="recommendation-score-row">
        <div><span>${escapeHtml(component.label)}</span><small>${escapeHtml(component.detail)}</small></div>
        <div class="recommendation-score-track" aria-hidden="true"><i style="width:${percentage.toFixed(1)}%"></i></div>
        <strong>${escapeHtml(formatDecimal(component.points, 1))}<small>/${escapeHtml(component.maximum)}</small></strong>
      </div>
    `;
  }).join("");
}

function renderRecommendationDetail() {
  const recommendation = state.recommendations.byTargetId.get(state.selectedCatalogId);
  if (!recommendation) {
    const message = state.recommendations.error || (state.recommendations.consideredCount
      ? L("V nastaveném okně není žádný cíl alespoň 20 minut za tmy.", "No target is up for at least 20 minutes in darkness in the chosen window.")
      : L("Aktuální filtry neobsahují žádné katalogové cíle.", "The current filters contain no catalogue targets."));
    elements.detailPanel.innerHTML = `
      <div class="empty-detail">
        <strong>${L("Žádné doporučení", "No suggestions")}</strong>
        <span>${escapeHtml(message)}</span>
      </div>
    `;
    return;
  }

  const target = recommendation.target;
  const photos = state.catalog.photoLinks.byTargetId.get(target.targetId) || [];
  const visibilitySettings = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  elements.detailPanel.innerHTML = `
    <article class="recommendation-detail">
      <header class="recommendation-detail-head">
        <span class="recommendation-rank">${escapeHtml(recommendation.rank)}</span>
        <div>
          <span>${escapeHtml(target.mapGroup.label)} · ${escapeHtml(constellationName(target.constellation))}</span>
          <h1>${escapeHtml(target.displayName)}</h1>
          <p>${escapeHtml(catalogSubtitle(target, false))}</p>
        </div>
        <strong class="recommendation-total-score">${escapeHtml(recommendation.score)}<small>/100</small></strong>
      </header>

      <div class="recommendation-detail-badges">
        <span>${L("Priorita", "Priority")} ${escapeHtml(target.dwarf3.priority.level)}</span>
        <span>${escapeHtml(target.dwarf3.filter)}</span>
        <span>${escapeHtml(target.dwarf3.framing)}</span>
        ${photos.length ? `<span class="is-photographed">${escapeHtml(formatPhotoCount(photos.length))}</span>` : `<span>${L("dosud bez snímku", "no photo yet")}</span>`}
      </div>

      <section class="recommendation-primary-metrics">
        <div><span>${L("Nejlepší interval", "Best window")}</span><strong>${escapeHtml(formatBestVisibilityInterval(recommendation.bestInterval, state.recommendations.skyTimeline?.start))}</strong></div>
        <div><span>${L("Maximum za tmy", "Highest in darkness")}</span><strong>${escapeHtml(formatSignedDegrees(recommendation.maximumAltitudeDeg, 1))} · ${escapeHtml(formatVisibilityMoment(recommendation.maximumAltitudeDate, state.recommendations.skyTimeline?.start))}</strong></div>
        <div><span>${L("Použitelná tma", "Usable darkness")}</span><strong>${escapeHtml(formatDurationMinutes(recommendation.darkUsableMinutes))}</strong><small>${escapeHtml(formatDurationMinutes(recommendation.astronomicalDarkMinutes))} ${L("astronomická", "astronomical")}</small></div>
        <div><span>${L("Měsíc", "Moon")}</span><strong>${escapeHtml(recommendationMoonLabel(recommendation))}</strong><small>${escapeHtml(formatDurationMinutes(recommendation.moonAboveMinutes))} ${L("nad obzorem", "above the horizon")}</small></div>
      </section>

      <section class="recommendation-score-section">
        <div class="catalog-section-heading">
          <h2>${L("Bodování", "Scoring")}</h2>
          <span>${escapeHtml(L(
            `Délka ${formatDecimal(visibilitySettings.windowHours)} h · výška aspoň ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}° · za tmy`,
            `Length ${formatDecimal(visibilitySettings.windowHours)} h · altitude at least ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}° · in darkness`,
          ))}</span>
        </div>
        <div class="recommendation-score-table">${recommendationScoreRows(recommendation)}</div>
      </section>

      <section class="catalog-detail-section">
        <div class="catalog-section-heading">
          <h2>DWARF 3</h2>
          <span>${escapeHtml(target.dwarf3.priority.label)}</span>
        </div>
        <dl class="catalog-facts">
          ${catalogFact(L("Vhodnost", "Suitability"), `${formatDecimal(target.dwarf3.suitability)} / 5`)}
          ${catalogFact(L("Obtížnost", "Difficulty"), `${formatDecimal(target.dwarf3.difficulty)} / 5`)}
          ${catalogFact(L("Doba snímání aspoň", "Minimum exposure time"), `${target.dwarf3.minimumIntegrationMinutes} min`)}
          ${catalogFact(L("Velikost v záběru", "Size in the frame"), target.dwarf3.framing)}
          ${catalogFact(L("Filtr", "Filter"), target.dwarf3.filter)}
        </dl>
      </section>

      <div class="detail-actions catalog-detail-actions">
        <button class="ghost-button" type="button" data-recommendation-action="center">${L("Vycentrovat", "Centre")}</button>
        ${detailToggleButton()}
        <button class="ghost-button" type="button" data-recommendation-action="catalog">${L("Otevřít katalog", "Open catalogue")}</button>
        ${photos.length ? `<button class="ghost-button" type="button" data-recommendation-action="photos">${photos.length === 1 ? L("Otevřít snímek", "Open photo") : L(`Otevřít snímky (${photos.length})`, `Open photos (${photos.length})`)}</button>` : ""}
      </div>
    </article>
  `;
}

function renderRecommendationResults() {
  if (state.sidebarMode !== "recommendations") return;
  const timeline = state.recommendations.error ? null : state.recommendations.skyTimeline;
  const visibilitySettings = catalogVisibilityApi.normalizeSettings(state.catalog.filters.visibility);
  elements.recommendationLimit.value = String(state.recommendations.limit);
  elements.recommendationLimitOutput.textContent = String(state.recommendations.limit);
  for (const input of elements.recommendationPhotoStatusInputs) {
    input.checked = input.value === state.catalog.filters.photoStatus;
  }
  elements.recommendationResultsCount.textContent = state.recommendations.eligibleCount > state.recommendations.items.length
    ? L(`${state.recommendations.items.length} z ${state.recommendations.eligibleCount}`, `${state.recommendations.items.length} of ${state.recommendations.eligibleCount}`)
    : String(state.recommendations.items.length);
  elements.recommendationPlaceLabel.textContent = AstroLocation.formatPlace(getSelectedPlace(), true);
  elements.recommendationTimeLabel.textContent = timeline
    ? L(`${formatVisibilityMoment(timeline.start)} až ${formatVisibilityMoment(timeline.end)}`, `${formatVisibilityMoment(timeline.start)} to ${formatVisibilityMoment(timeline.end)}`)
    : "—";
  elements.recommendationWindowLabel.textContent = !timeline
    ? ""
    : state.recommendations.startsLater
      ? L("Ve zvoleném čase není tma. Doporučení platí pro nejbližší noc.", "It is not dark at the chosen time. Suggestions are for the next night.")
      : L("Doporučení platí od zvoleného času.", "Suggestions start from the chosen time.");
  elements.recommendationLimitsLabel.textContent = L(`Délka ${formatDecimal(visibilitySettings.windowHours)} h · výška aspoň ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}° · jen za tmy`, `Length ${formatDecimal(visibilitySettings.windowHours)} h · altitude at least ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}° · in darkness only`);
  const descriptions = catalogFilterDescriptions(
    state.catalog.filters,
    state.recommendations.startsLater ? L("na začátku noci", "at the start of the night") : undefined,
  );
  if (visibilitySettings.mode === "all") {
    if (visibilitySettings.minimumAltitudeDeg !== 20) descriptions.push(L(`Výška aspoň ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}°`, `Altitude at least ${formatDecimal(visibilitySettings.minimumAltitudeDeg)}°`));
    descriptions.push(...visibilityLimitDescriptions(visibilitySettings, visibilitySettings.windowHours !== 10));
  }
  elements.recommendationActiveFilters.innerHTML = descriptions.length
    ? descriptions.map((description) => `<span>${escapeHtml(description)}</span>`).join("")
    : `<span class="is-empty">${L("Bez dalších filtrů", "No other filters")}</span>`;

  elements.recommendationResultsList.innerHTML = state.recommendations.items.map((recommendation) => {
    const target = recommendation.target;
    const active = recommendation.targetId === state.selectedCatalogId ? " is-active" : "";
    const photographed = recommendation.photoCount > 0;
    return `
      <button class="recommendation-result${active}" type="button" data-recommendation-target-id="${escapeHtml(recommendation.targetId)}">
        <span class="recommendation-result-rank">${escapeHtml(recommendation.rank)}</span>
        <span class="recommendation-result-copy">
          <strong>${escapeHtml(target.displayName)}</strong>
          <small>${escapeHtml(catalogSubtitle(target))}</small>
          <span><b>${escapeHtml(formatVisibilityMoment(recommendation.bestInterval?.start, state.recommendations.skyTimeline?.start))}–${escapeHtml(formatVisibilityMoment(recommendation.bestInterval?.end, state.recommendations.skyTimeline?.start))}</b><small title="${L("Největší výška nad obzorem a doba za tmy", "Greatest altitude above the horizon and time in darkness")}">${escapeHtml(formatSignedDegrees(recommendation.maximumAltitudeDeg, 0))} · ${escapeHtml(formatDurationMinutes(recommendation.darkUsableMinutes))}</small></span>
        </span>
        <span class="recommendation-result-score"><strong>${escapeHtml(recommendation.score)}</strong><small>/100</small>${photographed ? `<i title="${L("Vyfoceno", "Photographed")}" aria-label="${L("Vyfoceno", "Photographed")}"></i>` : ""}</span>
      </button>
    `;
  }).join("") || `
    <div class="empty-detail">
      <strong>${escapeHtml(catalogLoadMessage() || L("Žádné doporučené cíle", "No suggested targets"))}</strong>
      ${catalogLoadMessage() ? "" : `<span>${escapeHtml(state.recommendations.error || L("Žádný cíl není ve zvoleném okně aspoň 20 minut za tmy dost vysoko.", "No target is high enough for at least 20 minutes in darkness in the chosen window."))}</span>`}
      ${catalogLoadMessage() || state.recommendations.error || elements.recommendationResetButton.hidden ? "" : filtersResetButtonHtml()}
    </div>
  `;
}

// Jen označení. Jméno za pomlčkou je v katalogu většinou anglicky a snímek má vlastní český název.
function photoCatalogNames(record) {
  return catalogMapApi.photoTargetIds(record)
    .map((id) => (state.catalog.byId.get(id)?.displayName || id).split(" – ")[0])
    .join(", ");
}

function renderObjectList() {
  const html = state.filtered
    .map((record) => {
      const position = getObjectPosition(record);
      const active = record.id === state.selectedId ? " is-active" : "";
      const subtitle = [record.objectId, record.commonName].filter(Boolean).join(" · ");
      const facts = [constellationName(record.constellation), record.type, getYear(record) || photoDevice(record), position ? "" : L("bez pozice", "no position")]
        .filter(Boolean)
        .join(" · ");
      const catalogNames = photoCatalogNames(record);
      return `
        <button class="object-card${active}" type="button" data-id="${escapeHtml(record.id)}">
          <img src="${imageSrc(record.thumbnail || record.image)}" alt="${escapeHtml(record.title)}" loading="lazy" />
          <span class="card-text">
            <span class="card-title">${escapeHtml(display(record.title, L("Snímek", "Photo")))}</span>
            <span class="card-subtitle">${escapeHtml(display(subtitle))}</span>
            <span class="card-facts">${escapeHtml(display(facts))}</span>
            ${catalogNames ? `<span class="card-catalog-link">${L("Katalog", "Catalogue")} · ${escapeHtml(catalogNames)}</span>` : ""}
          </span>
        </button>
      `;
    })
    .join("");
  elements.objectList.innerHTML = html || `<div class="empty-detail"><strong>${L("Žádné výsledky", "No results")}</strong><span>${L("Zkus jiné hledání nebo zruš filtry", "Try another search or clear the filters")}</span></div>`;
}

function drawSky() {
  const { width, height } = state.size;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#050706";
  ctx.fillRect(0, 0, width, height);
  mapLabels = layoutMapLabels();

  drawMilkyWayLayer();
  drawBackgroundStars();
  drawVisibilityLayer();
  drawConstellationBoundaries();
  drawGrid();
  drawConstellations();
  drawVisibilityGuides();
  drawCatalogTargets();
  drawRecommendationOverlay();
  drawSolarSystem();
  drawObjects();
  drawFrame();
  drawCatalogInteractionOverlay();
  drawSolarInteractionOverlay();
}

function updateMilkyWayMask() {
  if (milkyWayMaskReady) return;
  const mask = milkyWayApi.createMask(MILKY_WAY_MASK_WIDTH, MILKY_WAY_MASK_HEIGHT);
  const image = milkyWayMaskContext.createImageData(mask.width, mask.height);
  image.data.set(mask.data);
  milkyWayMaskContext.putImageData(image, 0, 0);
  milkyWayMaskReady = true;
}

function drawMilkyWayLayer() {
  if (!state.layers.milkyWay) return;
  updateMilkyWayMask();
  const origin = toScreen({ x: 0, y: 0 });
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    milkyWayMaskCanvas,
    origin.x,
    origin.y,
    BASE_WIDTH * state.view.scale,
    BASE_HEIGHT * state.view.scale,
  );
  ctx.restore();
}

function drawBackgroundStars() {
  ctx.save();
  for (const star of backgroundStars) {
    const p = toScreen(project(star.raDeg, star.decDeg));
    if (p.x < -4 || p.y < -4 || p.x > state.size.width + 4 || p.y > state.size.height + 4) continue;
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = "#dfe8df";
    ctx.beginPath();
    ctx.arc(p.x, p.y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVisibilityLayer() {
  const visibilityContext = getVisibilityContext();
  if (!visibilityContext) return;
  updateVisibilityMask(visibilityContext);
  const origin = toScreen({ x: 0, y: 0 });
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    visibilityMaskCanvas,
    origin.x,
    origin.y,
    BASE_WIDTH * state.view.scale,
    BASE_HEIGHT * state.view.scale,
  );
  ctx.restore();
}

function updateVisibilityMask(visibilityContext) {
  const key = visibilityContext.key;
  if (visibilityMaskKey === key) return;

  const image = visibilityMaskContext.createImageData(VISIBILITY_MASK_WIDTH, VISIBILITY_MASK_HEIGHT);
  const data = image.data;
  const zenithDec = visibilityContext.zenith.decDeg * DEG_TO_RAD;
  const sinLatitude = Math.sin(zenithDec);
  const cosLatitude = Math.cos(zenithDec);
  const cosHourAngles = new Float64Array(VISIBILITY_MASK_WIDTH);
  const edgeSine = Math.sin(0.45 * DEG_TO_RAD);

  for (let x = 0; x < VISIBILITY_MASK_WIDTH; x += 1) {
    const raDeg = 360 - ((x + 0.5) / VISIBILITY_MASK_WIDTH) * 360;
    const hourAngle = (visibilityContext.zenith.raDeg - raDeg) * DEG_TO_RAD;
    cosHourAngles[x] = Math.cos(hourAngle);
  }

  for (let y = 0; y < VISIBILITY_MASK_HEIGHT; y += 1) {
    const decRad = (90 - ((y + 0.5) / VISIBILITY_MASK_HEIGHT) * 180) * DEG_TO_RAD;
    const latitudeTerm = sinLatitude * Math.sin(decRad);
    const hourAngleTerm = cosLatitude * Math.cos(decRad);
    for (let x = 0; x < VISIBILITY_MASK_WIDTH; x += 1) {
      const sinAltitude = latitudeTerm + hourAngleTerm * cosHourAngles[x];
      const visibleBlend = Math.max(0, Math.min(1, 0.5 + sinAltitude / (2 * edgeSine)));
      const offset = (y * VISIBILITY_MASK_WIDTH + x) * 4;
      data[offset] = Math.round(92 * visibleBlend);
      data[offset + 1] = Math.round(169 * visibleBlend);
      data[offset + 2] = Math.round(113 * visibleBlend);
      data[offset + 3] = Math.round(92 + (34 - 92) * visibleBlend);
    }
  }

  visibilityMaskContext.putImageData(image, 0, 0);
  visibilityMaskKey = key;
}

function drawProjectedGuide(points, strokeStyle, lineWidth, dash = []) {
  const wrapDistance = (BASE_WIDTH * state.view.scale) / 2;
  let previous = null;
  ctx.beginPath();
  for (const coordinates of points) {
    const point = toScreen(project(coordinates.raDeg, coordinates.decDeg));
    if (!previous || Math.abs(point.x - previous.x) > wrapDistance) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
    previous = point;
  }
  ctx.setLineDash(dash);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.setLineDash([]);
}

function altitudeContourSegments(visibilityContext, altitudeDegValue) {
  const cacheKey = `${visibilityContext.key}:${altitudeDegValue}`;
  if (altitudeContourCache.key === cacheKey) return altitudeContourCache.segments;
  const columns = ALTITUDE_CONTOUR_COLUMNS;
  const rows = ALTITUDE_CONTOUR_ROWS;
  const values = new Float32Array((columns + 1) * (rows + 1));
  const zenithDec = visibilityContext.zenith.decDeg * DEG_TO_RAD;
  const sinLatitude = Math.sin(zenithDec);
  const cosLatitude = Math.cos(zenithDec);
  const target = Math.sin(altitudeDegValue * DEG_TO_RAD);
  const cosHourAngles = new Float64Array(columns + 1);

  for (let x = 0; x <= columns; x += 1) {
    const raDeg = 360 - (x / columns) * 360;
    cosHourAngles[x] = Math.cos((visibilityContext.zenith.raDeg - raDeg) * DEG_TO_RAD);
  }
  for (let y = 0; y <= rows; y += 1) {
    const decRad = (90 - (y / rows) * 180) * DEG_TO_RAD;
    const latitudeTerm = sinLatitude * Math.sin(decRad);
    const hourAngleTerm = cosLatitude * Math.cos(decRad);
    for (let x = 0; x <= columns; x += 1) {
      values[y * (columns + 1) + x] = latitudeTerm + hourAngleTerm * cosHourAngles[x] - target;
    }
  }

  function edgePoint(edge, x, y, topLeft, topRight, bottomRight, bottomLeft) {
    let gridX = x;
    let gridY = y;
    if (edge === 0) {
      gridX += crossingFraction(topLeft, topRight);
    } else if (edge === 1) {
      gridX += 1;
      gridY += crossingFraction(topRight, bottomRight);
    } else if (edge === 2) {
      gridX += crossingFraction(bottomLeft, bottomRight);
      gridY += 1;
    } else {
      gridY += crossingFraction(topLeft, bottomLeft);
    }
    return {
      x: (gridX / columns) * BASE_WIDTH,
      y: (gridY / rows) * BASE_HEIGHT,
    };
  }

  const segments = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const topLeft = values[y * (columns + 1) + x];
      const topRight = values[y * (columns + 1) + x + 1];
      const bottomLeft = values[(y + 1) * (columns + 1) + x];
      const bottomRight = values[(y + 1) * (columns + 1) + x + 1];
      const edges = [];
      if ((topLeft >= 0) !== (topRight >= 0)) edges.push(0);
      if ((topRight >= 0) !== (bottomRight >= 0)) edges.push(1);
      if ((bottomLeft >= 0) !== (bottomRight >= 0)) edges.push(2);
      if ((topLeft >= 0) !== (bottomLeft >= 0)) edges.push(3);
      if (edges.length === 2) {
        segments.push([
          edgePoint(edges[0], x, y, topLeft, topRight, bottomRight, bottomLeft),
          edgePoint(edges[1], x, y, topLeft, topRight, bottomRight, bottomLeft),
        ]);
      } else if (edges.length === 4) {
        const centerPositive = (topLeft + topRight + bottomRight + bottomLeft) / 4 >= 0;
        const pairs = centerPositive === (topLeft >= 0)
          ? [[0, 1], [2, 3]]
          : [[0, 3], [1, 2]];
        for (const [first, second] of pairs) {
          segments.push([
            edgePoint(first, x, y, topLeft, topRight, bottomRight, bottomLeft),
            edgePoint(second, x, y, topLeft, topRight, bottomRight, bottomLeft),
          ]);
        }
      }
    }
  }
  altitudeContourCache = { key: cacheKey, segments };
  return segments;
}

function crossingFraction(first, second) {
  const distance = first - second;
  return Math.abs(distance) < 1e-12 ? 0.5 : Math.max(0, Math.min(1, first / distance));
}

function drawAltitudeContour(visibilityContext, altitude, strokeStyle, lineWidth, dash = []) {
  const segments = altitudeContourSegments(visibilityContext, altitude);
  ctx.beginPath();
  for (const [fromWorld, toWorld] of segments) {
    const from = toScreen(fromWorld);
    const to = toScreen(toWorld);
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
  }
  ctx.setLineDash(dash);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawGuideLabel(rectangle) {
  ctx.font = "700 10px Inter, system-ui, sans-serif";
  ctx.fillStyle = "rgba(7, 11, 8, 0.88)";
  ctx.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
  ctx.strokeStyle = "rgba(67, 86, 72, 0.92)";
  ctx.lineWidth = 1;
  ctx.strokeRect(rectangle.x + 0.5, rectangle.y + 0.5, rectangle.width - 1, rectangle.height - 1);
  ctx.fillStyle = rectangle.color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(rectangle.text, rectangle.x + rectangle.width / 2, rectangle.y + rectangle.height / 2 + 0.5);
}

function drawCardinalMarker(visibilityContext, code, azimuthDeg) {
  const coordinates = equatorialFromHorizontal(0, azimuthDeg, visibilityContext);
  const point = toScreen(project(coordinates.raDeg, coordinates.decDeg));
  if (point.x < -20 || point.y < -20 || point.x > state.size.width + 20 || point.y > state.size.height + 20) return;
  ctx.shadowColor = "rgba(226, 189, 104, 0.48)";
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 12, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(9, 13, 10, 0.96)";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(226, 189, 104, 0.94)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#f3d991";
  ctx.font = "700 11px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(code, point.x, point.y + 0.5);
}

function drawVisibilityGuides() {
  const visibilityContext = getVisibilityContext();
  if (!visibilityContext) return;
  const stableDirections = hasStableCardinalDirections(visibilityContext);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const altitude of [30, 60]) {
    const contour = [];
    for (let azimuth = 0; azimuth <= 360; azimuth += 2) {
      contour.push(equatorialFromHorizontal(altitude, azimuth, visibilityContext));
    }
    drawProjectedGuide(contour, "rgba(143, 227, 170, 0.38)", 1, [5, 7]);
  }

  if (stableDirections) {
    const meridian = [];
    for (let altitude = 0; altitude <= 90; altitude += 2) {
      meridian.push(equatorialFromHorizontal(altitude, 180, visibilityContext));
    }
    for (let altitude = 88; altitude >= 0; altitude -= 2) {
      meridian.push(equatorialFromHorizontal(altitude, 0, visibilityContext));
    }
    drawProjectedGuide(meridian, "rgba(226, 189, 104, 0.48)", 1.2, [2, 5]);
  }

  ctx.shadowColor = "rgba(226, 189, 104, 0.46)";
  ctx.shadowBlur = 8;
  drawAltitudeContour(visibilityContext, 0, "rgba(226, 189, 104, 0.96)", 2);
  ctx.shadowBlur = 0;

  if (stableDirections) {
    drawCardinalMarker(visibilityContext, L("S", "N"), 0);
    drawCardinalMarker(visibilityContext, L("V", "E"), 90);
    drawCardinalMarker(visibilityContext, L("J", "S"), 180);
    drawCardinalMarker(visibilityContext, L("Z", "W"), 270);
  }

  if (stableDirections) {
    const zenith = equatorialFromHorizontal(90, 0, visibilityContext);
    const zenithPoint = toScreen(project(zenith.raDeg, zenith.decDeg));
    if (zenithPoint.x >= -80 && zenithPoint.y >= -30 && zenithPoint.x <= state.size.width + 80 && zenithPoint.y <= state.size.height + 30) {
      ctx.strokeStyle = "#8fe3aa";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(zenithPoint.x, zenithPoint.y, 8, 0, Math.PI * 2);
      ctx.moveTo(zenithPoint.x - 13, zenithPoint.y);
      ctx.lineTo(zenithPoint.x + 13, zenithPoint.y);
      ctx.moveTo(zenithPoint.x, zenithPoint.y - 13);
      ctx.lineTo(zenithPoint.x, zenithPoint.y + 13);
      ctx.stroke();
    }
  }

  for (const rectangle of mapLabels.guides) {
    if (!rectangle.vertical) {
      drawGuideLabel(rectangle);
      continue;
    }
    ctx.save();
    ctx.translate(rectangle.x + rectangle.width / 2, rectangle.y + rectangle.height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = rectangle.color;
    ctx.font = "700 9px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rectangle.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawGrid() {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(143, 227, 170, 0.14)";
  ctx.fillStyle = "rgba(154, 168, 158, 0.72)";
  ctx.font = "12px Inter, system-ui, sans-serif";

  for (let dec = -60; dec <= 60; dec += 30) {
    const start = toScreen(project(0, dec));
    const y = start.y;
    ctx.beginPath();
    ctx.moveTo(state.view.x, y);
    ctx.lineTo(state.view.x + BASE_WIDTH * state.view.scale, y);
    ctx.stroke();
  }

  for (let hour = 0; hour < 24; hour += 2) {
    const x = toScreen(project(hour * 15, 0)).x;
    ctx.beginPath();
    ctx.moveTo(x, state.view.y);
    ctx.lineTo(x, state.view.y + BASE_HEIGHT * state.view.scale);
    ctx.stroke();
  }
  for (const rectangle of mapLabels.grid) ctx.fillText(rectangle.text, rectangle.x, rectangle.y + rectangle.height - 2);
  ctx.restore();
}

function drawConstellations() {
  if (state.layers.constellationFigures) drawConstellationFigures();
  drawNamedStars();
  if (state.layers.constellationLabels) drawConstellationLabels();
}

function appendWrappedSkyPath(path) {
  const segments = constellationAtlasApi.wrappedSegments(path, BASE_WIDTH);
  for (const [worldStart, worldEnd] of segments) {
    const start = toScreen(worldStart);
    const end = toScreen(worldEnd);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  }
}

function drawConstellationBoundaries() {
  if (!state.layers.constellationBoundaries || !state.constellations.boundarySegments.length) return;
  ctx.save();
  ctx.beginPath();
  for (const segment of state.constellations.boundarySegments) appendWrappedSkyPath(segment);
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = "rgba(143, 199, 217, 0.26)";
  ctx.stroke();
  ctx.restore();
}

function drawConstellationFigures() {
  if (!state.constellations.items.length) return;
  const constellations = constellationAtlasApi.visibleItems(
    state.constellations.items,
    state.view.scale,
    state.view.fitScale,
  );
  ctx.save();
  ctx.beginPath();
  for (const constellation of constellations) {
    for (const path of constellation.lines) appendWrappedSkyPath(path);
  }
  ctx.lineWidth = 1.05;
  ctx.strokeStyle = "rgba(143, 227, 170, 0.28)";
  ctx.stroke();
  ctx.restore();
}

function drawNamedStars() {
  ctx.save();
  for (const star of STAR_CATALOG) {
    const p = toScreen(project(star.raDeg, star.decDeg));
    if (p.x < -20 || p.y < -20 || p.x > state.size.width + 20 || p.y > state.size.height + 20) continue;
    const radius = Math.max(1.3, 4.2 - star.mag * 0.6);
    ctx.fillStyle = star.mag < 1 ? "#f0d58c" : "#e6efe5";
    ctx.globalAlpha = star.mag < 2 ? 0.95 : 0.74;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();

    const label = mapLabels.stars.get(star.name);
    if (label) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "#cdd9cf";
      ctx.font = "11px Inter, system-ui, sans-serif";
      ctx.fillText(star.name, label.x, label.y + label.height - 2);
    }
  }
  ctx.restore();
}

function constellationLabelText(constellation, label) {
  const latin = constellation.latinName;
  // Anglicky stačí latinské jméno, jen dvě části Hada mají každá svoje.
  if (AtlasLanguage.english) return { primary: (constellation.labels.length > 1 && label.latinName) || latin, secondary: "" };
  const primary = label.name || constellation.czechName;
  const secondary = primary === latin
    ? constellation.abbreviation
    : `${latin} · ${constellation.abbreviation}`;
  return { primary, secondary };
}

function drawConstellationLabels() {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const rectangle of mapLabels.constellations) {
    const centerX = rectangle.x + rectangle.width / 2;
    const centerY = rectangle.y + rectangle.height / 2;
    ctx.fillStyle = "rgba(5, 9, 6, 0.62)";
    ctx.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
    ctx.fillStyle = "rgba(226, 189, 104, 0.68)";
    ctx.font = "650 10px Inter, system-ui, sans-serif";
    ctx.fillText(rectangle.text.primary, centerX, rectangle.text.secondary ? centerY - 4 : centerY);
    if (!rectangle.text.secondary) continue;
    ctx.fillStyle = "rgba(164, 178, 167, 0.66)";
    ctx.font = "8px SFMono-Regular, Consolas, monospace";
    ctx.fillText(rectangle.text.secondary, centerX, centerY + 6);
  }
  ctx.restore();
}

function catalogTargetPosition(target) {
  const raDeg = target?.coordinates?.raDeg;
  const decDeg = target?.coordinates?.decDeg;
  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) return null;
  return { raDeg, decDeg, ...project(raDeg, decDeg) };
}

function isPointOnMap(point, margin = 28) {
  return (
    point.x >= -margin &&
    point.y >= -margin &&
    point.x <= state.size.width + margin &&
    point.y <= state.size.height + margin
  );
}

function catalogSymbolSize(target, emphasized = false) {
  if (emphasized) return 7;
  const priority = catalogMapApi.priorityOf(target);
  if (priority === "A") return 4.5;
  if (priority === "B") return 4;
  return 3.5;
}

function drawCatalogSymbol(item, options = {}) {
  const { target, point } = item;
  const style = catalogMapApi.GROUP_STYLES[target.mapGroup.id] || catalogMapApi.GROUP_STYLES.other;
  const selected = options.selected === true;
  const hovered = options.hovered === true;
  const emphasized = selected || hovered;
  const size = catalogSymbolSize(target, emphasized);
  const alpha = options.alpha ?? item.alpha ?? 1;

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (emphasized) {
    ctx.strokeStyle = selected ? "rgba(245, 217, 138, 0.42)" : "rgba(238, 245, 236, 0.32)";
    ctx.lineWidth = selected ? 7 : 5;
    ctx.beginPath();
    ctx.arc(0, 0, size + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = selected ? "#f5d98a" : style.color;
  ctx.fillStyle = style.color;
  ctx.lineWidth = selected ? 1.8 : 1.25;
  ctx.setLineDash([]);

  ctx.save();
  if (style.symbol === "galaxy") {
    ctx.rotate(-0.38);
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 1.45, size * 0.65, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 1.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (style.symbol === "open-cluster") {
    ctx.setLineDash([1.4, 2.2]);
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [[-1.8, -1.2], [1.8, -0.4], [0.2, 2]]) {
      ctx.beginPath();
      ctx.arc(x, y, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style.symbol === "globular-cluster") {
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.lineTo(size, 0);
    ctx.moveTo(0, -size);
    ctx.lineTo(0, size);
    ctx.stroke();
  } else if (style.symbol === "planetary-nebula") {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size * 1.35, 0);
    ctx.lineTo(-size * 0.72, 0);
    ctx.moveTo(size * 0.72, 0);
    ctx.lineTo(size * 1.35, 0);
    ctx.moveTo(0, -size * 1.35);
    ctx.lineTo(0, -size * 0.72);
    ctx.moveTo(0, size * 0.72);
    ctx.lineTo(0, size * 1.35);
    ctx.stroke();
  } else if (style.symbol === "nebula") {
    ctx.strokeRect(-size, -size, size * 2, size * 2);
  } else if (style.symbol === "cluster-nebula") {
    ctx.strokeRect(-size, -size, size * 2, size * 2);
    ctx.beginPath();
    ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.15);
    ctx.lineTo(size, size * 0.85);
    ctx.lineTo(-size, size * 0.85);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  if (item.photoCount > 0) {
    ctx.fillStyle = "#e2bd68";
    ctx.strokeStyle = "#071008";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(size + 2.8, size + 2.8, emphasized ? 3.4 : 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function catalogLabelCandidate(target, density) {
  const priority = catalogMapApi.priorityOf(target);
  const score = Number(target?.dwarf3?.score || 0);
  const isMessier = Boolean(target?.catalogs?.messier);
  if (density.id === "priority-a") return priority === "A" && score >= 97;
  if (density.id === "priority-ab") return priority === "A";
  return priority === "A" || (priority === "B" && isMessier);
}

function catalogLabelText(target, full = false) {
  const name = target.displayName || target.targetId;
  return full ? name : name.split(" – ")[0];
}

function catalogLabelFont(selected, hovered) {
  return `${selected || hovered ? 700 : 600} ${selected ? 13 : hovered ? 12 : 10}px Inter, system-ui, sans-serif`;
}

function photoLabelText(record) {
  return record.title || record.objectId || L("Snímek", "Photo");
}

function photoLabelFont(selected) {
  return selected ? "700 13px Inter, system-ui, sans-serif" : "12px Inter, system-ui, sans-serif";
}

function solarLabelFont(selected) {
  return `${selected ? "750" : "650"} 11px Inter, system-ui, sans-serif`;
}

function labelTextWidth(text, font) {
  const key = `${font}|${text}`;
  if (!labelWidths.has(key)) {
    ctx.font = font;
    labelWidths.set(key, Math.ceil(ctx.measureText(text).width));
  }
  return labelWidths.get(key);
}

// Možná místa popisku kolem bodu: vpravo nahoře, vlevo nahoře, vpravo dole, vlevo dole.
function labelPlaces(point, text, width, height, dx, dy) {
  return [
    { x: point.x + dx, y: point.y - dy - height },
    { x: point.x - dx - width, y: point.y - dy - height },
    { x: point.x + dx, y: point.y + dy },
    { x: point.x - dx - width, y: point.y + dy },
  ].map((place, side) => ({ ...place, width, height, text, side }));
}

function catalogLabelPlaces(item, selected = false, hovered = false) {
  const emphasized = selected || hovered;
  const text = catalogLabelText(item.target, emphasized);
  const width = labelTextWidth(text, catalogLabelFont(selected, hovered)) + CATALOG_LABEL_PADDING * 2;
  const height = (selected ? 13 : hovered ? 12 : 10) + CATALOG_LABEL_PADDING * 2;
  return labelPlaces(item.point, text, width, height, emphasized ? 12 : 5, 4);
}

function photoLabelPlaces(item, selected = false) {
  const text = photoLabelText(item.record);
  const places = (label) => labelPlaces(item.point, label, labelTextWidth(label, photoLabelFont(selected)), 14, 12, 7);
  const short = text.split(" – ")[0];
  return short === text ? places(text) : [...places(text), ...places(short)];
}

function solarLabelPlaces(item, selected = false) {
  const text = item.body.name;
  const width = labelTextWidth(text, solarLabelFont(selected)) + 12;
  return [2, 21].flatMap((dy) => labelPlaces(item.point, text, width, 18, 14, dy));
}

function labelFitsMap(rectangle) {
  return rectangle.x >= 2 && rectangle.y >= 2
    && rectangle.x + rectangle.width <= state.size.width - 2
    && rectangle.y + rectangle.height <= state.size.height - 2;
}

// Z volných míst má přednost to, které nezakrývají symboly v avoid.
function freeLabelPlace(places, occupied, avoid = []) {
  const free = places.filter((candidate) =>
    labelFitsMap(candidate) && !occupied.some((other) => rectanglesOverlap(candidate, other)));
  const place = free.find((candidate) => !avoid.some((other) => rectanglesOverlap(candidate, other))) || free[0];
  if (place) occupied.push(place);
  return place || null;
}

// Popisek vybraného nebo najetého objektu se ukáže vždy, v krajním případě přes jiné.
function forcedLabelPlace(places, occupied) {
  const free = freeLabelPlace(places, occupied);
  if (free) return free;
  const fallback = places.find(labelFitsMap) || {
    ...places[0],
    x: Math.max(2, Math.min(state.size.width - 2 - places[0].width, places[0].x)),
    y: Math.max(2, Math.min(state.size.height - 2 - places[0].height, places[0].y)),
  };
  occupied.push(fallback);
  return fallback;
}

function squareAround(point, radius) {
  return { x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 };
}

function guideLabelRequests(visibilityContext) {
  const stableDirections = hasStableCardinalDirections(visibilityContext);
  const font = "700 10px Inter, system-ui, sans-serif";
  const pointAt = (altitude, azimuth) => {
    const coordinates = equatorialFromHorizontal(altitude, azimuth, visibilityContext);
    return toScreen(project(coordinates.raDeg, coordinates.decDeg));
  };
  const centered = (text, color, points) => {
    const width = labelTextWidth(text, font) + 10;
    return points.map((point) => ({ x: point.x - width / 2, y: point.y - 9, width, height: 18, text, color }));
  };
  const requests = [];
  if (stableDirections) {
    const zenith = pointAt(90, 0);
    if (isPointOnMap(zenith, 0)) {
      requests.push(L(["ZENIT · NAD HLAVOU", "ZENIT"], ["ZENITH · OVERHEAD", "ZENITH"])
        .flatMap((text) => labelPlaces(zenith, text, labelTextWidth(text, font) + 10, 18, 13, 9))
        .map((place) => ({ ...place, color: "#b9edc6" })));
    }
  }
  for (const altitude of [30, 60]) {
    requests.push(centered(`${altitude}°`, "#a9ddb7", [135, 225, 90, 270, 45, 315].map((azimuth) => pointAt(altitude, azimuth))));
  }
  if (stableDirections) {
    const text = L("MÍSTNÍ POLEDNÍK", "LOCAL MERIDIAN");
    const height = labelTextWidth(text, "700 9px Inter, system-ui, sans-serif");
    requests.push([44, 30, 60, 16].map((altitude) => {
      const point = pointAt(altitude, 180);
      return { x: point.x + 4, y: point.y - height / 2, width: 12, height, text, color: "rgba(231, 210, 160, 0.68)", vertical: true };
    }));
  }
  requests.push(centered(L("POD OBZOREM", "BELOW HORIZON"), "rgba(170, 181, 172, 0.72)", [270, 250, 290, 230, 310, 90].map((azimuth) => pointAt(-52, azimuth))));
  return requests;
}

function gridLabelRectangles() {
  const font = "12px Inter, system-ui, sans-serif";
  const rectangles = [];
  for (let dec = -60; dec <= 60; dec += 30) {
    const text = `${dec > 0 ? "+" : ""}${dec}°`;
    rectangles.push({ x: state.view.x + 10, y: toScreen(project(0, dec)).y - 18, width: labelTextWidth(text, font), height: 13, text });
  }
  for (let hour = 0; hour < 24; hour += 2) {
    const text = `${hour}h`;
    rectangles.push({ x: toScreen(project(hour * 15, 0)).x + 6, y: state.view.y + 7, width: labelTextWidth(text, font), height: 13, text });
  }
  return rectangles;
}

function constellationLabelRectangles() {
  const constellations = constellationAtlasApi.visibleItems(state.constellations.items, state.view.scale, state.view.fitScale);
  return constellations.flatMap((constellation) => constellation.labels.flatMap((label) => {
    const point = toScreen(project(label.raDeg, label.decDeg));
    if (!isPointOnMap(point, 0)) return [];
    const text = constellationLabelText(constellation, label);
    const width = Math.max(
      labelTextWidth(text.primary, "650 10px Inter, system-ui, sans-serif"),
      labelTextWidth(text.secondary, "8px SFMono-Regular, Consolas, monospace"),
    ) + 10;
    const height = text.secondary ? 26 : 15;
    return { x: point.x - width / 2, y: point.y - height / 2, width, height, text };
  }));
}

function selectedPhotoId() {
  return state.selectedCatalogId || state.selectedSolarId ? null : state.selectedId;
}

// Rozmístí popisky všech vrstev najednou podle důležitosti. Co se nevejde, zůstane jen jako symbol.
function layoutMapLabels() {
  const visibilityContext = getVisibilityContext();
  const density = currentCatalogDensity();
  const photos = collectPhotoItems(visibilityContext);
  const solar = collectSolarItems();
  const catalog = collectCatalogItems(density);
  const labels = {
    photos: new Map(), solar: new Map(), catalog: new Map(), ranks: new Map(), stars: new Map(),
    guides: [], grid: [], constellations: [], photoItems: photos, catalogItems: catalog, solarItems: solar,
  };
  const occupied = [
    ...photos.map((item) => squareAround(item.point, 8)),
    ...solar.map((item) => squareAround(item.point, 9)),
  ];
  if (visibilityContext && hasStableCardinalDirections(visibilityContext)) {
    for (const azimuth of [0, 90, 180, 270]) {
      const coordinates = equatorialFromHorizontal(0, azimuth, visibilityContext);
      occupied.push(squareAround(toScreen(project(coordinates.raDeg, coordinates.decDeg)), 13));
    }
  }

  const activePhotoId = selectedPhotoId();
  const sameCatalogTarget = (record, targetId) => Boolean(targetId) && record.catalogTargetId === targetId;
  const isActivePhoto = (item) => item.record.id === activePhotoId;
  const selectedItem = catalog.find((item) => item.target.targetId === state.selectedCatalogId);
  const selectedBody = solar.find((item) => item.body.id === state.selectedSolarId);
  const activePhoto = photos.find(isActivePhoto);
  let selectedRectangle = null;
  if (selectedItem) {
    selectedRectangle = forcedLabelPlace(catalogLabelPlaces(selectedItem, true), occupied);
    labels.catalog.set(selectedItem.target.targetId, selectedRectangle);
  }
  if (selectedBody) {
    selectedRectangle = forcedLabelPlace(solarLabelPlaces(selectedBody, true), occupied);
    labels.solar.set(selectedBody.body.id, selectedRectangle);
  }
  if (activePhoto) {
    selectedRectangle = forcedLabelPlace(photoLabelPlaces(activePhoto, true), occupied);
    labels.photos.set(activePhoto.record.id, selectedRectangle);
  }

  for (const item of [...photos].sort((left, right) => Number(right.aboveHorizon) - Number(left.aboveHorizon))) {
    if (isActivePhoto(item) || (selectedItem && sameCatalogTarget(item.record, state.selectedCatalogId))) continue;
    const place = freeLabelPlace(photoLabelPlaces(item), occupied);
    if (place) labels.photos.set(item.record.id, place);
  }
  for (const item of solar) {
    if (item === selectedBody) continue;
    const place = freeLabelPlace(solarLabelPlaces(item), occupied);
    if (place) labels.solar.set(item.body.id, place);
  }
  if (state.layers.catalog && state.sidebarMode === "recommendations") {
    const itemsById = new Map(catalog.map((item) => [item.target.targetId, item]));
    for (const recommendation of state.recommendations.items.slice(0, RECOMMENDATION_MAP_LIMIT)) {
      const item = itemsById.get(recommendation.targetId);
      if (!item) continue;
      const place = freeLabelPlace([{ x: item.point.x - 26, y: item.point.y - 20, width: 18, height: 14 }], occupied);
      if (place) labels.ranks.set(recommendation.targetId, place);
    }
  }
  const symbols = catalog.map((item) => squareAround(item.point, 5));
  if (visibilityContext) {
    for (const places of guideLabelRequests(visibilityContext)) {
      const place = freeLabelPlace(places, occupied, symbols);
      if (place) labels.guides.push(place);
    }
  }

  const photosByCatalogId = new Map(photos.map((item) => [item.record.catalogTargetId, item]));
  const nearPhoto = (point, distance) => photos.some((item) => Math.hypot(item.point.x - point.x, item.point.y - point.y) < distance);
  const labelLimit = Math.max(8, Math.min(32, Math.floor((state.size.width * state.size.height) / 36000)));
  let catalogLabels = 0;
  for (const item of [...catalog].reverse()) {
    if (catalogLabels >= labelLimit) break;
    if (item === selectedItem || !catalogLabelCandidate(item.target, density)) continue;
    // Pod horizontem se v celkovém pohledu katalog nepopisuje, po přiblížení ano.
    if (visibilityContext && !item.aboveHorizon && !item.recommended && density.ratio < 1.5) continue;
    // Objekt s vlastní fotkou už popisuje špendlík fotky.
    if (item.photoCount > 0 && (photosByCatalogId.has(item.target.targetId) || nearPhoto(item.point, 20))) continue;
    const place = freeLabelPlace(catalogLabelPlaces(item), occupied);
    if (!place) continue;
    labels.catalog.set(item.target.targetId, place);
    catalogLabels += 1;
  }

  for (const rectangle of gridLabelRectangles()) {
    if (freeLabelPlace([rectangle], occupied)) labels.grid.push(rectangle);
  }
  const photoTitles = new Set(photos.map((item) => item.record.title));
  for (const star of STAR_CATALOG) {
    if (star.mag > 1.2 && !["Arcturus", "Vega", "Spica", "Deneb", "Altair"].includes(star.name)) continue;
    const point = toScreen(project(star.raDeg, star.decDeg));
    if (!isPointOnMap(point, 0) || photoTitles.has(star.name)) continue;
    const width = labelTextWidth(star.name, "11px Inter, system-ui, sans-serif");
    const place = freeLabelPlace(labelPlaces(point, star.name, width, 12, 8, 5), occupied, symbols);
    if (place) labels.stars.set(star.name, place);
  }
  if (state.layers.constellationLabels) {
    for (const rectangle of constellationLabelRectangles()) {
      if (freeLabelPlace([rectangle], occupied)) labels.constellations.push(rectangle);
    }
  }

  placeHoveredLabel(labels, selectedRectangle);
  return labels;
}

// Najetí nepřeskládá ostatní popisky, jen schová ty, které by překáželo.
function placeHoveredLabel(labels, selectedRectangle) {
  const photo = labels.photoItems.find((item) => item.record.id === state.hoveredId);
  const catalog = labels.catalogItems.find((item) => item.target.targetId === state.hoveredCatalogId);
  const solar = labels.solarItems.find((item) => item.body.id === state.hoveredSolarId);
  const [group, id, places] = photo
    ? [labels.photos, photo.record.id, photoLabelPlaces(photo)]
    : solar
      ? [labels.solar, solar.body.id, solarLabelPlaces(solar)]
      : catalog
        ? [labels.catalog, catalog.target.targetId, catalogLabelPlaces(catalog, false, true)]
        : [];
  if (!group || (selectedRectangle && group.get(id) === selectedRectangle)) return;
  const side = group.get(id)?.side ?? 0;
  const preferred = [...places.filter((place) => place.side === side), ...places.filter((place) => place.side !== side)];
  const rectangle = forcedLabelPlace(preferred, selectedRectangle ? [selectedRectangle] : []);
  const clear = (other) => other === selectedRectangle || !rectanglesOverlap(other, rectangle);
  for (const key of ["photos", "solar", "catalog", "ranks", "stars"]) {
    for (const [otherId, other] of labels[key]) if (!clear(other)) labels[key].delete(otherId);
  }
  for (const key of ["guides", "grid", "constellations"]) labels[key] = labels[key].filter(clear);
  group.set(id, rectangle);
}

function rectanglesOverlap(left, right) {
  return !(
    left.x + left.width < right.x ||
    right.x + right.width < left.x ||
    left.y + left.height < right.y ||
    right.y + right.height < left.y
  );
}

function drawCatalogLabel(item, options = {}) {
  const rectangle = mapLabels.catalog.get(item.target.targetId);
  if (!rectangle) return;
  const selected = options.selected === true;
  const hovered = options.hovered === true;
  const style = catalogMapApi.GROUP_STYLES[item.target.mapGroup.id] || catalogMapApi.GROUP_STYLES.other;

  ctx.save();
  ctx.globalAlpha = options.alpha ?? item.alpha ?? 1;
  ctx.fillStyle = selected ? "rgba(18, 17, 11, 0.94)" : "rgba(5, 7, 6, 0.82)";
  ctx.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
  ctx.font = catalogLabelFont(selected, hovered);
  ctx.fillStyle = selected ? "#f5d98a" : hovered ? "#edf5eb" : style.color;
  ctx.textBaseline = "top";
  ctx.fillText(rectangle.text, rectangle.x + CATALOG_LABEL_PADDING, rectangle.y + CATALOG_LABEL_PADDING);
  ctx.restore();
}

function collectCatalogItems(density) {
  const rendered = [];
  for (const target of catalogTargetsForCurrentView(density)) {
    const position = catalogTargetPosition(target);
    if (!position) continue;
    const point = toScreen(position);
    if (!isPointOnMap(point)) continue;
    const visibility = catalogVisibilityFor(target);
    const aboveHorizon = visibility ? visibility.current.aboveHorizon : true;
    const usable = visibility ? visibility.current.usable : aboveHorizon;
    const priority = catalogMapApi.priorityOf(target);
    const baseAlpha = priority === "A" ? 0.9 : priority === "B" ? 0.72 : 0.56;
    const recommended = state.sidebarMode === "recommendations" && state.recommendations.byTargetId.has(target.targetId);
    const alpha = recommended ? 1 : aboveHorizon ? baseAlpha * (usable ? 1 : 0.62) : 0.25;
    const photoCount = state.catalog.photoLinks.byTargetId.get(target.targetId)?.length || 0;
    rendered.push({ target, position, point, alpha, aboveHorizon, usable, visibility, photoCount, recommended });
  }
  return rendered;
}

function drawCatalogTargets() {
  const rendered = mapLabels.catalogItems;
  const regular = rendered.filter((item) =>
    item.target.targetId !== state.selectedCatalogId && item.target.targetId !== state.hoveredCatalogId);
  for (const item of regular) drawCatalogSymbol(item);
  for (const item of regular) {
    drawCatalogLabel(item, { alpha: item.aboveHorizon ? Math.min(0.88, item.alpha + 0.12) : Math.max(0.6, item.alpha) });
  }
  state.catalog.rendered = rendered;
  updateLayerPanel();
}

function drawRecommendationOverlay() {
  if (!state.layers.catalog || state.sidebarMode !== "recommendations") return;
  for (const recommendation of state.recommendations.items.slice(0, RECOMMENDATION_MAP_LIMIT)) {
    const item = state.catalog.rendered.find((candidate) => candidate.target.targetId === recommendation.targetId);
    if (!item) continue;
    const selected = recommendation.targetId === state.selectedCatalogId;
    const radius = selected ? 13 : 10.5;
    ctx.save();
    ctx.translate(item.point.x, item.point.y);
    ctx.strokeStyle = selected ? "#f5d98a" : "rgba(226, 189, 104, 0.78)";
    ctx.lineWidth = selected ? 2 : 1.25;
    ctx.setLineDash(selected ? [] : [2.5, 2.5]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const marker = mapLabels.ranks.get(recommendation.targetId);
    if (!marker) continue;
    ctx.save();
    ctx.fillStyle = selected ? "#e2bd68" : "rgba(22, 26, 20, 0.94)";
    ctx.strokeStyle = "rgba(226, 189, 104, 0.82)";
    ctx.lineWidth = 1;
    ctx.fillRect(marker.x, marker.y, marker.width, marker.height);
    ctx.strokeRect(marker.x + 0.5, marker.y + 0.5, marker.width - 1, marker.height - 1);
    ctx.fillStyle = selected ? "#09100b" : "#f1d58d";
    ctx.font = "700 9px SFMono-Regular, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(recommendation.rank), marker.x + marker.width / 2, marker.y + marker.height / 2 + 0.5);
    ctx.restore();
  }
}

function drawCatalogInteractionOverlay() {
  if (!state.layers.catalog) return;
  const ids = [state.hoveredCatalogId, state.selectedCatalogId].filter(Boolean);
  const drawn = new Set();
  for (const targetId of ids) {
    if (drawn.has(targetId)) continue;
    const item = state.catalog.rendered.find((candidate) => candidate.target.targetId === targetId);
    if (!item) continue;
    const selected = targetId === state.selectedCatalogId;
    const hovered = targetId === state.hoveredCatalogId;
    drawCatalogSymbol(item, { selected, hovered, alpha: 1 });
    drawCatalogLabel(item, { selected, hovered, alpha: 1 });
    drawn.add(targetId);
  }
}

function solarSymbolSize(body, emphasized = false) {
  if (emphasized) return body.id === "Sun" || body.id === "Moon" ? 11 : 9;
  if (["Sun", "Moon", "Jupiter", "Saturn"].includes(body.id)) return 8;
  return 6.5;
}

function drawMoonPhaseGlyph(body, size) {
  const phase = normalizeDegrees(body.moonPhaseDeg || 0);
  ctx.fillStyle = "#202822";
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = body.color;
  ctx.lineWidth = 1.25;
  for (let y = -size; y <= size; y += 1) {
    const edge = Math.sqrt(Math.max(0, size * size - y * y));
    if (phase <= 180) {
      const terminator = Math.cos(phase * DEG_TO_RAD) * edge;
      ctx.beginPath();
      ctx.moveTo(terminator, y);
      ctx.lineTo(edge, y);
      ctx.stroke();
    } else {
      const terminator = -Math.cos(phase * DEG_TO_RAD) * edge;
      ctx.beginPath();
      ctx.moveTo(-edge, y);
      ctx.lineTo(terminator, y);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = "#f1f4ef";
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.stroke();
}

function drawSolarGlyph(body, point, options = {}) {
  const selected = options.selected === true;
  const hovered = options.hovered === true;
  const emphasized = selected || hovered;
  const size = solarSymbolSize(body, emphasized);
  const alpha = options.alpha ?? (body.aboveHorizon ? 0.94 : 0.26);

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (emphasized) {
    ctx.strokeStyle = selected ? "rgba(245, 217, 138, 0.5)" : "rgba(238, 245, 236, 0.35)";
    ctx.lineWidth = selected ? 8 : 6;
    ctx.beginPath();
    ctx.arc(0, 0, size + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = selected ? "#f5d98a" : body.color;
  ctx.fillStyle = body.color;
  ctx.lineWidth = emphasized ? 1.8 : 1.3;

  if (body.id === "Sun") {
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * (size + 2), Math.sin(angle) * (size + 2));
      ctx.lineTo(Math.cos(angle) * (size + 5), Math.sin(angle) * (size + 5));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#6c561e";
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  } else if (body.id === "Moon") {
    drawMoonPhaseGlyph(body, size);
  } else if (body.id === "Mercury") {
    ctx.beginPath();
    ctx.arc(0, -1, size * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -size * 0.76, size * 0.42, Math.PI * 0.1, Math.PI * 0.9, true);
    ctx.moveTo(0, size * 0.1);
    ctx.lineTo(0, size);
    ctx.moveTo(-size * 0.4, size * 0.62);
    ctx.lineTo(size * 0.4, size * 0.62);
    ctx.stroke();
  } else if (body.id === "Venus") {
    ctx.beginPath();
    ctx.arc(0, -size * 0.2, size * 0.65, 0, Math.PI * 2);
    ctx.moveTo(0, size * 0.45);
    ctx.lineTo(0, size * 1.15);
    ctx.moveTo(-size * 0.4, size * 0.82);
    ctx.lineTo(size * 0.4, size * 0.82);
    ctx.stroke();
  } else if (body.id === "Mars") {
    ctx.beginPath();
    ctx.arc(-size * 0.15, size * 0.15, size * 0.62, 0, Math.PI * 2);
    ctx.moveTo(size * 0.3, -size * 0.3);
    ctx.lineTo(size, -size);
    ctx.moveTo(size * 0.55, -size);
    ctx.lineTo(size, -size);
    ctx.lineTo(size, -size * 0.55);
    ctx.stroke();
  } else if (body.id === "Jupiter") {
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(12, 16, 13, 0.9)";
    ctx.fill();
    ctx.stroke();
    for (const y of [-size * 0.34, size * 0.25]) {
      const edge = Math.sqrt(size * size - y * y);
      ctx.beginPath();
      ctx.moveTo(-edge, y);
      ctx.lineTo(edge, y);
      ctx.stroke();
    }
    ctx.fillStyle = body.color;
    ctx.beginPath();
    ctx.arc(size * 0.32, size * 0.02, 1.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (body.id === "Saturn") {
    ctx.save();
    ctx.rotate(-0.25);
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 1.65, size * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(12, 16, 13, 0.96)";
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (body.id === "Uranus") {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size * 1.25, 0);
    ctx.lineTo(size * 1.25, 0);
    ctx.moveTo(-size, -size * 0.42);
    ctx.lineTo(-size, size * 0.42);
    ctx.moveTo(size, -size * 0.42);
    ctx.lineTo(size, size * 0.42);
    ctx.stroke();
  } else if (body.id === "Neptune") {
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(0, size);
    ctx.moveTo(-size, -size * 0.65);
    ctx.quadraticCurveTo(-size * 0.8, size * 0.05, 0, size * 0.05);
    ctx.quadraticCurveTo(size * 0.8, size * 0.05, size, -size * 0.65);
    ctx.moveTo(-size * 0.35, size * 0.62);
    ctx.lineTo(size * 0.35, size * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSolarLabel(item, options = {}) {
  const selected = options.selected === true;
  const hovered = options.hovered === true;
  const rectangle = mapLabels.solar.get(item.body.id);
  if (!rectangle) return;
  ctx.save();
  ctx.globalAlpha = options.alpha ?? (item.body.aboveHorizon ? 0.9 : 0.6);
  ctx.fillStyle = selected ? "rgba(42, 35, 17, 0.96)" : "rgba(7, 11, 8, 0.9)";
  ctx.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
  ctx.strokeStyle = selected ? "rgba(245, 217, 138, 0.82)" : hovered ? "rgba(238, 245, 236, 0.56)" : "rgba(77, 100, 84, 0.76)";
  ctx.strokeRect(rectangle.x + 0.5, rectangle.y + 0.5, rectangle.width - 1, rectangle.height - 1);
  ctx.fillStyle = selected ? "#f5d98a" : "#e7eee6";
  ctx.font = solarLabelFont(selected);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(item.body.name, rectangle.x + 6, rectangle.y + rectangle.height / 2 + 0.5);
  ctx.restore();
}

function collectSolarItems() {
  if (!state.layers.solar) return [];
  return state.solar.bodies.map((body) => {
    const position = { raDeg: body.raDeg, decDeg: body.decDeg, ...project(body.raDeg, body.decDeg) };
    return { body, position, point: toScreen(position) };
  }).filter((item) => isPointOnMap(item.point, 40));
}

function drawSolarSystem() {
  const rendered = mapLabels.solarItems;
  const regular = rendered.filter((item) => item.body.id !== state.selectedSolarId && item.body.id !== state.hoveredSolarId);
  for (const item of regular) drawSolarGlyph(item.body, item.point);
  for (const item of regular) drawSolarLabel(item);
  state.solar.rendered = rendered;
  updateLayerPanel();
}

function drawSolarInteractionOverlay() {
  if (!state.layers.solar) return;
  const ids = [state.hoveredSolarId, state.selectedSolarId].filter(Boolean);
  const drawn = new Set();
  for (const bodyId of ids) {
    if (drawn.has(bodyId)) continue;
    const item = state.solar.rendered.find((candidate) => candidate.body.id === bodyId);
    if (!item) continue;
    const selected = bodyId === state.selectedSolarId;
    const hovered = bodyId === state.hoveredSolarId;
    drawSolarGlyph(item.body, item.point, { selected, hovered, alpha: 1 });
    drawSolarLabel(item, { selected, hovered, alpha: 1 });
    drawn.add(bodyId);
  }
}

function collectPhotoItems(visibilityContext) {
  if (!state.layers.photos) return [];
  return state.filtered.flatMap((record) => {
    const position = getObjectPosition(record);
    if (!position) return [];
    const point = toScreen(position);
    if (!isPointOnMap(point, 40)) return [];
    const aboveHorizon = !visibilityContext || isSkyPositionVisible(position.raDeg, position.decDeg, visibilityContext);
    return [{ record, position, point, aboveHorizon }];
  });
}

function drawObjects() {
  const activePhotoId = selectedPhotoId();
  ctx.save();
  for (const item of mapLabels.photoItems) {
    const p = item.point;
    const active = item.record.id === activePhotoId;
    const hovered = item.record.id === state.hoveredId;
    const radius = active ? 8 : hovered ? 7 : 6;
    const dimmed = !item.aboveHorizon && !active && !hovered;

    ctx.globalAlpha = dimmed ? 0.5 : 1;
    ctx.fillStyle = active ? "#e2bd68" : "#8fe3aa";
    ctx.strokeStyle = active ? "rgba(226, 189, 104, 0.35)" : "rgba(143, 227, 170, 0.28)";
    ctx.lineWidth = active ? 10 : 7;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#071008";
    ctx.fill();
    ctx.stroke();

    const label = mapLabels.photos.get(item.record.id);
    if (!label) continue;
    ctx.globalAlpha = dimmed ? 0.6 : 1;
    ctx.fillStyle = active ? "#f5d98a" : "#d9eadc";
    ctx.font = photoLabelFont(active);
    ctx.fillText(label.text, label.x, label.y + label.height - 3);
  }
  ctx.restore();
}

function drawFrame() {
  ctx.save();
  ctx.strokeStyle = "rgba(143, 227, 170, 0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(state.view.x, state.view.y, BASE_WIDTH * state.view.scale, BASE_HEIGHT * state.view.scale);
  ctx.restore();
}

function fitView() {
  const scale = Math.min(state.size.width / BASE_WIDTH, state.size.height / BASE_HEIGHT) * 0.94;
  state.view.scale = Math.max(MIN_ZOOM, scale);
  state.view.fitScale = state.view.scale;
  state.view.x = (state.size.width - BASE_WIDTH * state.view.scale) / 2;
  const skyHeight = BASE_HEIGHT * state.view.scale;
  const centeredY = (state.size.height - skyHeight) / 2;
  // Pod oblohou je volno, tak ji posunout zpod otevřeného panelu Místo a čas.
  const panel = elements.visibilityPanel;
  const panelBottom = panel.classList.contains("is-collapsed") ? 0 : panel.offsetTop + panel.offsetHeight + 24;
  state.view.y = Math.max(centeredY, Math.min(panelBottom, state.size.height - skyHeight - 40));
  drawSky();
}

function keepSkyInView() {
  Object.assign(state.view, mapGesturesApi.clampView({
    view: state.view,
    size: state.size,
    world: { width: BASE_WIDTH, height: BASE_HEIGHT },
  }));
}

function zoomAt(screenPoint, factor) {
  const oldScale = state.view.scale;
  const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldScale * factor));
  if (nextScale === oldScale) return;
  const world = toWorld(screenPoint);
  state.view.scale = nextScale;
  state.view.x = screenPoint.x - world.x * nextScale;
  state.view.y = screenPoint.y - world.y * nextScale;
  keepSkyInView();
  drawSky();
}

function moveMapTo(position) {
  state.view.x = state.size.width / 2 - position.x * state.view.scale;
  state.view.y = state.size.height / 2 - position.y * state.view.scale;
  drawSky();
}

function centerMapOn(position) {
  if (!position) return;
  state.view.scale = Math.max(state.view.scale, Math.min(MAX_ZOOM, 1.15));
  moveMapTo(position);
  showMap();
}

function centerOnRecord(record) {
  centerMapOn(getObjectPosition(record));
}

function centerOnCatalogTarget(target) {
  centerMapOn(catalogTargetPosition(target));
}

function centerOnSolarBody(body) {
  if (body) centerMapOn(project(body.raDeg, body.decDeg));
}

// Po výběru ze seznamu posune mapu, jen když je objekt mimo ni. Přiblížení nechá.
function revealOnMap(position) {
  if (!position) return;
  const point = toScreen(position);
  const margin = 24;
  const visible = point.x >= margin && point.y >= margin &&
    point.x <= state.size.width - margin && point.y <= state.size.height - margin;
  const rect = elements.canvas.getBoundingClientRect();
  const covering = document.elementFromPoint(rect.left + point.x, rect.top + point.y);
  const underPanel = Boolean(covering?.closest(".visibility-panel, .layers-panel, .orientation-hud"));
  if (!visible || underPanel) moveMapTo(position);
}

function scrollPageTo(element) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
}

// Tyto dvě funkce posouvají stránku. Volat jen po klepnutí na položku nebo tlačítko.
function showDetail() {
  if (!stackedLayout.matches || document.body.classList.contains("map-fullscreen")) return;
  const rect = elements.detailPanel.getBoundingClientRect();
  const visible = rect.top >= -1 && rect.top + Math.min(rect.height, 240) <= window.innerHeight;
  if (!visible) scrollPageTo(elements.detailPanel);
}

function showMap() {
  if (!stackedLayout.matches || document.body.classList.contains("map-fullscreen")) return;
  const rect = elements.canvas.getBoundingClientRect();
  const middle = rect.top + rect.height / 2;
  if (middle < 40 || middle > window.innerHeight - 40) scrollPageTo(elements.canvas.closest(".sky-stage"));
}

// Posune jen vnitřek seznamu, nikdy stránku.
function revealInList(list, attribute, id) {
  const item = list.querySelector(`[${attribute}="${CSS.escape(id)}"]`);
  if (!item) return;
  const listRect = list.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  if (itemRect.top < listRect.top) list.scrollTop -= listRect.top - itemRect.top;
  else if (itemRect.bottom > listRect.bottom) list.scrollTop += itemRect.bottom - listRect.bottom;
}

function findPinAt(point) {
  if (!state.layers.photos) return null;
  let nearest = null;
  let nearestDistance = 18;
  for (const record of state.filtered) {
    const position = getObjectPosition(record);
    if (!position) continue;
    const p = toScreen(position);
    const distance = Math.hypot(point.x - p.x, point.y - p.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = { kind: "photo", record, distance };
    }
  }
  return nearest;
}

function findCatalogTargetAt(point) {
  if (!state.layers.catalog) return null;
  let nearest = null;
  let nearestDistance = 14;
  for (const item of [...state.catalog.rendered].reverse()) {
    const distance = Math.hypot(point.x - item.point.x, point.y - item.point.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = { kind: "catalog", target: item.target, distance };
    }
  }
  return nearest;
}

function findSolarBodyAt(point) {
  if (!state.layers.solar) return null;
  let nearest = null;
  let nearestDistance = 18;
  for (const item of [...state.solar.rendered].reverse()) {
    const distance = Math.hypot(point.x - item.point.x, point.y - item.point.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = { kind: "solar", body: item.body, distance };
    }
  }
  return nearest;
}

function findMapTargetAt(point) {
  return catalogMapApi.resolveMapHit([findPinAt(point), findSolarBodyAt(point), findCatalogTargetAt(point)]);
}

function selectMapTargetAt(point) {
  const target = findMapTargetAt(point);
  if (target) {
    const id = target.record?.id || target.target?.targetId || target.body?.id;
    state.selectionSummary = { tappedKey: `${target.kind}:${id}`, dismissedKey: null };
  }
  if (target?.kind === "photo") selectRecord(target.record.id);
  if (target?.kind === "catalog") {
    const targetId = target.target.targetId;
    if (state.sidebarMode === "recommendations" && state.recommendations.byTargetId.has(targetId)) {
      selectRecommendationTarget(targetId);
    } else {
      selectCatalogTarget(targetId);
    }
  }
  if (target?.kind === "solar") selectSolarBody(target.body.id);
}

function mapPointerDistance(points) {
  return mapGesturesApi.pointerDistance(points);
}

function mapPointerMidpoint(points) {
  return mapGesturesApi.pointerMidpoint(points);
}

function mapClientPointToCanvas(point) {
  const rect = elements.canvas.getBoundingClientRect();
  return { x: point.x - rect.left, y: point.y - rect.top };
}

function beginMapPointer(event) {
  try {
    elements.canvas.setPointerCapture(event.pointerId);
  } catch {
    // Pointer capture is an enhancement; touch-action still keeps the gesture on the canvas.
  }
  state.mapGesture.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const points = [...state.mapGesture.pointers.values()].slice(0, 2);
  updateMapPositionReadout(mapClientPointToCanvas({ x: event.clientX, y: event.clientY }));

  if (points.length >= 2) {
    state.mapGesture.hadMultiplePointers = true;
    state.mapGesture.pinchDistance = mapPointerDistance(points);
    state.mapGesture.pinchMidpoint = mapPointerMidpoint(points);
    state.dragging = false;
    state.dragMoved = true;
    elements.canvas.style.cursor = "grabbing";
    return;
  }

  state.dragging = true;
  state.dragMoved = false;
  state.dragStart = { x: event.clientX, y: event.clientY };
  elements.canvas.style.cursor = "grabbing";
}

function moveMapPointer(event) {
  const previousPointer = state.mapGesture.pointers.get(event.pointerId);
  if (!previousPointer) return;
  state.mapGesture.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const points = [...state.mapGesture.pointers.values()].slice(0, 2);
  const canvasPoint = mapClientPointToCanvas({ x: event.clientX, y: event.clientY });
  updateMapPositionReadout(canvasPoint);

  if (points.length >= 2) {
    const distance = mapPointerDistance(points);
    const midpoint = mapPointerMidpoint(points);
    const previousDistance = state.mapGesture.pinchDistance;
    const previousMidpoint = state.mapGesture.pinchMidpoint || midpoint;
    if (previousDistance > 0 && distance > 0) {
      const previousCanvasMidpoint = mapClientPointToCanvas(previousMidpoint);
      const currentCanvasMidpoint = mapClientPointToCanvas(midpoint);
      const transform = mapGesturesApi.pinchTransform({
        view: state.view,
        previousAnchor: previousCanvasMidpoint,
        currentAnchor: currentCanvasMidpoint,
        scaleFactor: distance / previousDistance,
        minScale: MIN_ZOOM,
        maxScale: MAX_ZOOM,
      });
      if (transform) Object.assign(state.view, transform);
      keepSkyInView();
    }
    state.mapGesture.pinchDistance = distance;
    state.mapGesture.pinchMidpoint = midpoint;
    state.mapGesture.hadMultiplePointers = true;
    state.dragMoved = true;
    event.preventDefault();
    drawSky();
    return;
  }

  if (state.dragging && points.length === 1) {
    const currentPointer = { x: event.clientX, y: event.clientY };
    const dx = currentPointer.x - state.dragStart.x;
    const dy = currentPointer.y - state.dragStart.y;
    // Prst se při ťuknutí vždy trochu pohne, proto má větší toleranci než myš.
    if (Math.hypot(dx, dy) > (event.pointerType === "touch" ? 10 : 3)) state.dragMoved = true;
    if (!state.dragMoved) {
      event.preventDefault();
      return;
    }
    const transform = mapGesturesApi.panTransform({
      view: state.view,
      previousPointer,
      currentPointer,
    });
    if (transform) Object.assign(state.view, transform);
    keepSkyInView();
    event.preventDefault();
    drawSky();
  }
}

function endMapPointer(event, cancelled = false) {
  if (!state.mapGesture.pointers.has(event.pointerId)) return;
  state.mapGesture.pointers.delete(event.pointerId);
  const points = [...state.mapGesture.pointers.values()].slice(0, 2);

  if (points.length >= 2) {
    state.mapGesture.pinchDistance = mapPointerDistance(points);
    state.mapGesture.pinchMidpoint = mapPointerMidpoint(points);
    return;
  }

  if (points.length === 1) {
    const remaining = points[0];
    state.dragging = true;
    state.dragMoved = true;
    state.dragStart = { ...remaining };
    state.mapGesture.pinchDistance = 0;
    state.mapGesture.pinchMidpoint = null;
    return;
  }

  const shouldSelect = !cancelled && !state.dragMoved && !state.mapGesture.hadMultiplePointers;
  state.dragging = false;
  elements.canvas.style.cursor = "grab";
  state.mapGesture.pinchDistance = 0;
  state.mapGesture.pinchMidpoint = null;
  state.mapGesture.hadMultiplePointers = false;
  if (shouldSelect) {
    selectMapTargetAt(mapClientPointToCanvas(state.dragStart));
  }
}

function cancelMapPointers() {
  state.mapGesture.pointers.clear();
  state.mapGesture.pinchDistance = 0;
  state.mapGesture.pinchMidpoint = null;
  state.mapGesture.hadMultiplePointers = false;
  state.dragging = false;
  state.dragMoved = false;
  elements.canvas.style.cursor = "grab";
}

function resizeCanvas(preserveView = false) {
  const rect = elements.canvas.getBoundingClientRect();
  // Skrytá mapa má nulový rozměr, přepočet by zahodil její polohu.
  if (!rect.width || !rect.height) return;
  const previousCenter = preserveView && state.size.width > 1 && state.size.height > 1
    ? toWorld({ x: state.size.width / 2, y: state.size.height / 2 })
    : null;
  const previousZoomRatio = previousCenter && state.view.fitScale > 0
    ? state.view.scale / state.view.fitScale
    : 1;
  state.size.width = Math.max(1, rect.width);
  state.size.height = Math.max(1, rect.height);
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  elements.canvas.width = Math.floor(state.size.width * state.dpr);
  elements.canvas.height = Math.floor(state.size.height * state.dpr);
  if (!previousCenter) {
    fitView();
    return;
  }
  const nextFitScale = Math.max(
    MIN_ZOOM,
    Math.min(state.size.width / BASE_WIDTH, state.size.height / BASE_HEIGHT) * 0.94,
  );
  state.view.fitScale = nextFitScale;
  state.view.scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextFitScale * previousZoomRatio));
  state.view.x = state.size.width / 2 - previousCenter.x * state.view.scale;
  state.view.y = state.size.height / 2 - previousCenter.y * state.view.scale;
  drawSky();
}

// fromList: výběr ze seznamu nebo z detailu, tedy odjinud než z mapy.
function selectRecord(id, fromList = false) {
  state.selectedId = id;
  state.selectedCatalogId = null;
  state.selectedSolarId = null;
  state.sidebarMode = "photos";
  const record = state.objects.find((item) => item.id === id);
  renderAll();
  revealInList(elements.objectList, "data-id", id);
  if (!fromList || !record) return;
  revealOnMap(getObjectPosition(record));
  showDetail();
}

function selectCatalogTarget(targetId, fromList = false) {
  const target = state.catalog.byId.get(targetId);
  if (!target) return;
  state.selectedCatalogId = targetId;
  state.selectedSolarId = null;
  state.sidebarMode = "catalog";
  renderAll();
  revealInList(elements.catalogResultsList, "data-target-id", targetId);
  if (!fromList) return;
  revealOnMap(catalogTargetPosition(target));
  showDetail();
}

function selectRecommendationTarget(targetId, fromList = false) {
  if (!state.recommendations.byTargetId.has(targetId)) return;
  state.selectedCatalogId = targetId;
  state.selectedSolarId = null;
  state.sidebarMode = "recommendations";
  renderAll();
  revealInList(elements.recommendationResultsList, "data-recommendation-target-id", targetId);
  if (!fromList) return;
  revealOnMap(catalogTargetPosition(state.catalog.byId.get(targetId)));
  showDetail();
}

function selectSolarBody(bodyId, fromList = false) {
  const body = state.solar.byId.get(bodyId);
  if (!body) return;
  state.selectedSolarId = bodyId;
  state.selectedCatalogId = null;
  state.sidebarMode = "solar";
  renderAll();
  revealInList(elements.solarResultsList, "data-solar-id", bodyId);
  if (!fromList) return;
  revealOnMap(project(body.raDeg, body.decDeg));
  showDetail();
}

function clearPhotoToolbarFilters() {
  elements.searchInput.value = "";
  elements.constellationFilter.value = "";
  elements.typeFilter.value = "";
  elements.yearFilter.value = "";
  elements.equipmentFilter.value = "";
}

function openSelectedCatalogPhotos() {
  const targetId = state.selectedCatalogId;
  const photos = state.catalog.photoLinks.byTargetId.get(targetId) || [];
  if (!targetId || !photos.length) return;
  clearPhotoToolbarFilters();
  state.photoTargetFilterId = targetId;
  state.selectedId = photos[0].id;
  state.selectedCatalogId = null;
  state.sidebarMode = "photos";
  applyFilters();
  revealOnMap(getObjectPosition(photos[0]));
  showDetail();
}

function clearPhotoFilters() {
  resetKeepingFocus(() => {
    clearPhotoToolbarFilters();
    state.photoTargetFilterId = null;
    applyFilters();
  });
}

function bindEvents() {
  for (const element of [
    elements.searchInput,
    elements.constellationFilter,
    elements.typeFilter,
    elements.yearFilter,
    elements.equipmentFilter,
  ]) {
    element.addEventListener("input", applyFilters);
  }

  for (const element of [
    elements.photoLayerToggle,
    elements.catalogLayerToggle,
    elements.solarLayerToggle,
    elements.milkyWayLayerToggle,
    elements.constellationLabelsToggle,
    elements.constellationFiguresToggle,
    elements.constellationBoundariesToggle,
    elements.catalogShowAllToggle,
    ...elements.catalogPhotoStatusInputs,
  ]) {
    element.addEventListener("change", updateLayerSettings);
  }

  elements.catalogOpenPhotosButton.addEventListener("click", openSelectedCatalogPhotos);
  elements.catalogClearSelectionButton.addEventListener("click", dismissSelectionSummary);
  elements.photoFiltersToggleButton.addEventListener("click", togglePhotoFilters);
  elements.clearPhotoTargetFilterButton.addEventListener("click", clearPhotoFilters);

  for (const tab of elements.sidebarTabs) {
    tab.addEventListener("click", () => setSidebarMode(tab.dataset.sidebarMode));
  }

  for (const button of [
    elements.filtersDockButton,
    elements.catalogFiltersButton,
    elements.catalogResultsFilterButton,
    elements.recommendationFilterButton,
  ]) {
    button.addEventListener("click", openCatalogFiltersDialog);
  }
  for (const button of [elements.catalogQuickResetButton, elements.catalogResultsResetButton, elements.recommendationResetButton]) {
    button.addEventListener("click", resetCatalogFilters);
  }
  elements.catalogFiltersCloseButton.addEventListener("click", () => elements.catalogFiltersDialog.close());
  elements.catalogFiltersCancelButton.addEventListener("click", () => elements.catalogFiltersDialog.close());
  elements.catalogFiltersDialog.addEventListener("close", syncFiltersDockButton);
  elements.catalogFiltersResetButton.addEventListener("click", () => {
    resetCatalogFilters();
    elements.catalogFiltersDialog.close();
  });
  elements.catalogFiltersForm.addEventListener("submit", (event) => {
    event.preventDefault();
    state.catalog.filters = readCatalogDialogFilters();
    applyCatalogFilters();
    elements.catalogFiltersDialog.close();
  });
  for (const input of [
    elements.catalogDifficultyFilter,
    elements.catalogSuitabilityFilter,
    elements.catalogIntegrationFilter,
    elements.catalogMinimumAltitude,
    elements.catalogWindowHours,
    elements.catalogMinimumDuration,
  ]) {
    input.addEventListener("input", updateCatalogFilterOutputs);
  }
  for (const input of [
    elements.catalogVisibilityMode,
    elements.catalogDirectionMode,
    elements.catalogHorizonEnabled,
  ]) {
    input.addEventListener("change", updateCatalogFilterOutputs);
  }
  elements.catalogGroupFilter.addEventListener("change", () => populateCatalogTypeOptions());
  elements.catalogSearchInput.addEventListener("input", () => {
    state.catalog.filters = catalogMapApi.normalizeCatalogFilters({
      ...state.catalog.filters,
      query: elements.catalogSearchInput.value,
    });
    applyCatalogFilters({ selectFirst: Boolean(state.catalog.filters.query) });
  });
  elements.catalogResultsList.addEventListener("click", (event) => {
    if (event.target.closest("[data-reset-catalog-filters]")) resetCatalogFilters();
    const result = event.target.closest(".catalog-result");
    if (result) selectCatalogTarget(result.dataset.targetId, true);
  });
  for (const input of elements.recommendationPhotoStatusInputs) {
    input.addEventListener("change", updateRecommendationPhotoStatus);
  }
  elements.recommendationLimit.addEventListener("input", () => {
    state.recommendations.limit = Number(elements.recommendationLimit.value);
    elements.recommendationLimitOutput.textContent = elements.recommendationLimit.value;
    writeLocationStorage(RECOMMENDATION_LIMIT_STORAGE_KEY, String(state.recommendations.limit));
    state.recommendations.calculationKey = "";
    renderAll();
  });
  elements.recommendationResultsList.addEventListener("click", (event) => {
    if (event.target.closest("[data-reset-catalog-filters]")) resetCatalogFilters();
    const result = event.target.closest("[data-recommendation-target-id]");
    if (result) selectRecommendationTarget(result.dataset.recommendationTargetId, true);
  });
  elements.solarResultsList.addEventListener("click", (event) => {
    const result = event.target.closest("[data-solar-id]");
    if (result) selectSolarBody(result.dataset.solarId, true);
  });

  elements.resetViewButton.addEventListener("click", fitView);
  elements.visibilityToggle.addEventListener("change", updateVisibilityState);
  elements.placeSelect.addEventListener("change", handleAtlasPlaceSelection);
  elements.atlasApplyCoordinatesButton.addEventListener("click", applyAtlasCoordinates);
  elements.atlasDeletePlaceButton.addEventListener("click", deleteAtlasPlace);
  for (const input of [elements.atlasPlaceNameInput, elements.atlasLatitudeInput, elements.atlasLongitudeInput]) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") applyAtlasCoordinates();
    });
  }
  for (const input of [elements.visibilityDate, elements.visibilityTime]) {
    input.addEventListener("input", () => {
      state.time.instant = null;
      state.time.followsNow = false;
      stopTimePlayback();
      updateVisibilityState();
    });
  }
  elements.nowVisibilityButton.addEventListener("click", () => setVisibilityToNow(true));
  for (const button of elements.timeStepButtons) {
    button.addEventListener("click", () => shiftAtlasTime({
      minutes: Number(button.dataset.timeStepMinutes || 0),
      days: Number(button.dataset.timeStepDays || 0),
    }));
  }
  elements.timePlaybackButton.addEventListener("click", toggleTimePlayback);
  elements.timePlaybackStep.addEventListener("change", () => {
    state.time.playbackStepMinutes = timeControlsApi.normalizePlaybackStep(elements.timePlaybackStep.value);
    writeLocationStorage(TIME_PLAYBACK_STEP_STORAGE_KEY, String(state.time.playbackStepMinutes));
    syncTimeControls();
  });
  elements.timeTimeline.addEventListener("input", handleTimelineInput);
  elements.timeTimeline.addEventListener("change", handleTimelineChange);
  elements.zoomInButton.addEventListener("click", () => zoomAt({ x: state.size.width / 2, y: state.size.height / 2 }, 1.25));
  elements.zoomOutButton.addEventListener("click", () => zoomAt({ x: state.size.width / 2, y: state.size.height / 2 }, 0.8));
  elements.mapFullscreenButton.addEventListener("click", toggleMapFullscreen);

  elements.photoViewerZoomOut.addEventListener("click", () => stepPhotoViewerZoom(0.8));
  elements.photoViewerZoomIn.addEventListener("click", () => stepPhotoViewerZoom(1.25));
  elements.photoViewerReset.addEventListener("click", resetPhotoViewer);
  elements.photoViewerClose.addEventListener("click", closePhotoViewer);
  elements.photoViewerImage.addEventListener("load", () => {
    elements.photoViewerDimensions.textContent =
      `${elements.photoViewerImage.naturalWidth} × ${elements.photoViewerImage.naturalHeight} px`;
    requestAnimationFrame(resetPhotoViewer);
  });
  elements.photoViewerViewport.addEventListener("wheel", (event) => {
    event.preventDefault();
    stepPhotoViewerZoom(event.deltaY < 0 ? 1.18 : 0.84, { x: event.clientX, y: event.clientY });
  }, { passive: false });
  elements.photoViewerViewport.addEventListener("dblclick", (event) => {
    setPhotoViewerScale(
      state.photoViewer.scale > 1.001 ? 1 : 2,
      { x: event.clientX, y: event.clientY },
    );
  });
  elements.photoViewerViewport.addEventListener("pointerdown", beginPhotoViewerPointer);
  elements.photoViewerViewport.addEventListener("pointermove", movePhotoViewerPointer);
  elements.photoViewerViewport.addEventListener("pointerup", endPhotoViewerPointer);
  elements.photoViewerViewport.addEventListener("pointercancel", endPhotoViewerPointer);
  elements.photoViewerDialog.addEventListener("keydown", (event) => {
    const keyActions = {
      Escape: closePhotoViewer,
      "+": () => stepPhotoViewerZoom(1.25),
      "=": () => stepPhotoViewerZoom(1.25),
      "-": () => stepPhotoViewerZoom(0.8),
      "_": () => stepPhotoViewerZoom(0.8),
      "0": resetPhotoViewer,
      ArrowLeft: () => panPhotoViewer(48, 0),
      ArrowRight: () => panPhotoViewer(-48, 0),
      ArrowUp: () => panPhotoViewer(0, 48),
      ArrowDown: () => panPhotoViewer(0, -48),
    };
    const action = keyActions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });
  elements.photoViewerDialog.addEventListener("click", (event) => {
    if (event.target === elements.photoViewerDialog) closePhotoViewer();
  });
  elements.photoViewerDialog.addEventListener("close", resetPhotoViewer);

  elements.objectList.addEventListener("click", (event) => {
    const card = event.target.closest(".object-card");
    if (!card) return;
    selectRecord(card.dataset.id, true);
  });

  elements.detailPanel.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-detail-toggle]");
    if (toggle) {
      toggleDetail(toggle);
      return;
    }
    const recommendationAction = event.target.closest("[data-recommendation-action]")?.dataset.recommendationAction;
    if (recommendationAction) {
      const target = state.catalog.byId.get(state.selectedCatalogId);
      if (!target) return;
      if (recommendationAction === "center") centerOnCatalogTarget(target);
      if (recommendationAction === "catalog") selectCatalogTarget(target.targetId, true);
      if (recommendationAction === "photos") openSelectedCatalogPhotos();
      return;
    }
    const relatedTargetButton = event.target.closest("[data-catalog-target-id]");
    if (relatedTargetButton) {
      selectCatalogTarget(relatedTargetButton.dataset.catalogTargetId, true);
      return;
    }
    const catalogAction = event.target.closest("[data-catalog-action]")?.dataset.catalogAction;
    if (catalogAction) {
      const target = state.catalog.byId.get(state.selectedCatalogId);
      if (!target) return;
      if (catalogAction === "center") centerOnCatalogTarget(target);
      if (catalogAction === "photos") openSelectedCatalogPhotos();
      return;
    }
    const solarAction = event.target.closest("[data-solar-action]")?.dataset.solarAction;
    if (solarAction) {
      const body = state.solar.byId.get(state.selectedSolarId);
      if (solarAction === "center" && body) centerOnSolarBody(body);
      return;
    }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    const record = state.objects.find((item) => item.id === state.selectedId);
    if (!record) return;
    if (action === "view-photo") openPhotoViewer(record);
    if (action === "center") centerOnRecord(record);
  });

  elements.canvas.addEventListener("pointerdown", beginMapPointer);
  elements.canvas.addEventListener("pointermove", (event) => {
    if (state.mapGesture.pointers.has(event.pointerId)) {
      moveMapPointer(event);
      return;
    }
    const rect = elements.canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    updateMapPositionReadout(point);
    const hovered = findMapTargetAt(point);
    const nextPhotoId = hovered?.kind === "photo" ? hovered.record.id : null;
    const nextCatalogId = hovered?.kind === "catalog" ? hovered.target.targetId : null;
    const nextSolarId = hovered?.kind === "solar" ? hovered.body.id : null;
    if (
      nextPhotoId !== state.hoveredId ||
      nextCatalogId !== state.hoveredCatalogId ||
      nextSolarId !== state.hoveredSolarId
    ) {
      state.hoveredId = nextPhotoId;
      state.hoveredCatalogId = nextCatalogId;
      state.hoveredSolarId = nextSolarId;
      elements.canvas.style.cursor = hovered ? "pointer" : "grab";
      drawSky();
    }
  }, { passive: false });

  elements.canvas.addEventListener("pointerup", (event) => endMapPointer(event));
  elements.canvas.addEventListener("pointercancel", (event) => endMapPointer(event, true));

  elements.canvas.addEventListener("pointerleave", () => {
    if (state.mapGesture.pointers.size > 0) return;
    updateMapPositionReadout();
    if (state.hoveredId !== null || state.hoveredCatalogId !== null || state.hoveredSolarId !== null) {
      state.hoveredId = null;
      state.hoveredCatalogId = null;
      state.hoveredSolarId = null;
      drawSky();
    }
  });

  elements.canvas.addEventListener("dblclick", (event) => {
    const point = mapClientPointToCanvas({ x: event.clientX, y: event.clientY });
    zoomAt(point, 1.6);
  });

  elements.canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = elements.canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    zoomAt(point, mapGesturesApi.wheelZoomFactor(event));
  }, { passive: false });

  window.addEventListener("resize", () => resizeCanvas(true));
  window.addEventListener("resize", () => {
    if (elements.photoViewerDialog.open) {
      fitPhotoViewerImage();
      updatePhotoViewerTransform();
    }
  });
  window.addEventListener("blur", cancelMapPointers);
  window.addEventListener(LOCATION_CHANGE_EVENT, handleSharedAtlasLocation);
  document.addEventListener("fullscreenchange", handleNativeFullscreenChange);
  document.addEventListener("fullscreenerror", () => {
    state.mapFullscreen.native = false;
  });
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape"
      && state.mapFullscreen.active
      && !document.fullscreenElement
      && !document.querySelector("dialog[open]")
    ) {
      exitMapFullscreen();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTimePlayback();
    else catchUpWithNow();
  });
  window.addEventListener("focus", catchUpWithNow);
  window.addEventListener("astroatlas:viewchange", (event) => {
    if (event.detail?.view !== "forecast") return;
    stopTimePlayback();
    if (state.mapFullscreen.active) exitMapFullscreen();
  });
  window.addEventListener("beforeunload", () => {
    stopTimePlayback();
    clearTimelineRender();
  });
}

async function boot() {
  updateMapFullscreenInterface();
  setupCollapsibleMapPanels();
  bindEvents();
  setupVisibilityControls();
  updateLayerPanel();
  resizeCanvas();
  try {
    await Promise.all([loadCatalog(), loadObjects(), loadConstellations()]);
    renderAll();
  } catch (error) {
    elements.detailPanel.innerHTML = `
      <div class="empty-detail">
        <strong>${L("Data nenaběhla", "Data did not load")}</strong>
        <span>${escapeHtml(error.message)}</span>
      </div>
    `;
  }
}

boot();
