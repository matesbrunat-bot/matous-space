(function attachCatalogMap(globalScope) {
  "use strict";

  const { L, locale } = globalScope.AtlasLanguage || require("./jazyk.js");

  const visibilityApi = globalScope.CatalogVisibility || (
    typeof require === "function" ? require("./catalog-visibility.js") : null
  );
  if (!visibilityApi) throw new Error("Chybí modul dynamické viditelnosti katalogu.");

  const PRIORITY_ORDER = Object.freeze({ C: 0, B: 1, A: 2 });
  const PHOTO_STATUS_FILTERS = Object.freeze(["all", "photographed", "unphotographed"]);
  const CATALOG_PRIORITIES = Object.freeze(["A", "B", "C"]);
  const CATALOG_MEMBERSHIPS = Object.freeze(["Messier", "Caldwell", "Herschel 400", "Fotografický doplněk"]);
  const CATALOG_FRAMINGS = Object.freeze([
    "Tele – jeden záběr",
    "Tele – ořez",
    "Tele – výrazný ořez",
    "Tele – 2×2 mozaika",
    "Širokoúhlý / více mozaik",
  ]);
  const CAPTURE_MODES = Object.freeze(["all", "astro", "dual-band"]);

  const DENSITY_LEVELS = Object.freeze([
    Object.freeze({
      id: "priority-a",
      maxScaleRatio: 1.65,
      priorities: Object.freeze(["A"]),
      shortLabel: "A",
      label: L("priorita A", "priority A"),
    }),
    Object.freeze({
      id: "priority-ab",
      maxScaleRatio: 3,
      priorities: Object.freeze(["A", "B"]),
      shortLabel: "A+B",
      label: "priority A+B",
    }),
    Object.freeze({
      id: "priority-abc",
      maxScaleRatio: Number.POSITIVE_INFINITY,
      priorities: Object.freeze(["A", "B", "C"]),
      shortLabel: "A-C",
      label: "priority A-C",
    }),
  ]);

  const SHOW_ALL_LEVEL = Object.freeze({
    id: "all",
    maxScaleRatio: Number.POSITIVE_INFINITY,
    priorities: Object.freeze(["A", "B", "C"]),
    shortLabel: "650",
    label: L("vsech 650", "all 650"),
  });

  const GROUP_STYLES = Object.freeze({
    galaxies: Object.freeze({ color: "#8fc7d9", symbol: "galaxy" }),
    "open-clusters": Object.freeze({ color: "#e5c780", symbol: "open-cluster" }),
    "globular-clusters": Object.freeze({ color: "#8fd5a6", symbol: "globular-cluster" }),
    "planetary-nebulae": Object.freeze({ color: "#c4a3d8", symbol: "planetary-nebula" }),
    nebulae: Object.freeze({ color: "#d7a195", symbol: "nebula" }),
    "cluster-nebulae": Object.freeze({ color: "#79c9bb", symbol: "cluster-nebula" }),
    other: Object.freeze({ color: "#b9c0b5", symbol: "other" }),
  });

  function priorityOf(target) {
    return String(target?.dwarf3?.priority?.level || "C").toUpperCase();
  }

  // Filtry porovnávají hodnoty z catalog.json, i když catalog-names.js zobrazovaný text přeložil.
  function sourceLabel(target, key) {
    return target?.sourceLabels?.[key] ?? target?.dwarf3?.[key];
  }

  function densityForScale(scale, fitScale, showAll = false) {
    const safeFitScale = Number.isFinite(fitScale) && fitScale > 0 ? fitScale : 1;
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : safeFitScale;
    const ratio = safeScale / safeFitScale;
    const level = showAll
      ? SHOW_ALL_LEVEL
      : DENSITY_LEVELS.find((candidate) => ratio < candidate.maxScaleRatio) || DENSITY_LEVELS.at(-1);
    return { ...level, ratio };
  }

  function targetsForDensity(targets, density, selectedTargetId = null) {
    const allowed = new Set(density?.priorities || []);
    return [...(Array.isArray(targets) ? targets : [])]
      .filter((target) => target?.targetId === selectedTargetId || allowed.has(priorityOf(target)))
      .sort((left, right) => {
        if (left?.targetId === selectedTargetId) return 1;
        if (right?.targetId === selectedTargetId) return -1;
        const priorityDifference = (PRIORITY_ORDER[priorityOf(left)] || 0) - (PRIORITY_ORDER[priorityOf(right)] || 0);
        if (priorityDifference !== 0) return priorityDifference;
        const scoreDifference = Number(left?.dwarf3?.score || 0) - Number(right?.dwarf3?.score || 0);
        if (scoreDifference !== 0) return scoreDifference;
        return String(left?.targetId || "").localeCompare(String(right?.targetId || ""));
      });
  }

  function normalizePhotoStatus(value) {
    return PHOTO_STATUS_FILTERS.includes(value) ? value : "all";
  }

  function photoTargetIds(record) {
    const additional = Array.isArray(record?.additionalCatalogTargetIds) ? record.additionalCatalogTargetIds : [];
    return [...new Set([record?.catalogTargetId, ...additional].filter((id) => typeof id === "string")
      .map((id) => id.trim()).filter(Boolean))];
  }

  function buildPhotoLinkIndex(records, validTargetIds = null) {
    const validIds = validTargetIds instanceof Set ? validTargetIds : null;
    const byTargetId = new Map();
    const unlinked = [];
    const invalidLinks = [];
    let photoCount = 0;
    let linkedPhotoCount = 0;

    for (const record of Array.isArray(records) ? records : []) {
      if (!String(record?.image || "").trim()) continue;
      photoCount += 1;
      const ids = photoTargetIds(record);
      if (!ids.length) unlinked.push(record);
      const valid = validIds ? ids.filter((id) => validIds.has(id)) : ids;
      if (valid.length < ids.length) invalidLinks.push(record);
      if (valid.length) linkedPhotoCount += 1;
      for (const id of valid) {
        if (!byTargetId.has(id)) byTargetId.set(id, []);
        byTargetId.get(id).push(record);
      }
    }

    return {
      byTargetId,
      invalidLinks,
      linkedPhotoCount,
      photoCount,
      photographedTargetCount: byTargetId.size,
      unlinked,
    };
  }

  function filterTargetsByPhotoStatus(targets, status, photoLinkIndex) {
    const normalizedStatus = normalizePhotoStatus(status);
    const byTargetId = photoLinkIndex?.byTargetId instanceof Map ? photoLinkIndex.byTargetId : new Map();
    if (normalizedStatus === "all") return [...(Array.isArray(targets) ? targets : [])];
    const shouldBePhotographed = normalizedStatus === "photographed";
    return [...(Array.isArray(targets) ? targets : [])].filter(
      (target) => byTargetId.has(String(target?.targetId || "")) === shouldBePhotographed,
    );
  }

  function defaultCatalogFilters() {
    return {
      angularSizeMax: null,
      angularSizeMin: null,
      captureMode: "all",
      difficultyMax: 5,
      framings: [...CATALOG_FRAMINGS],
      groupId: "",
      integrationMax: 150,
      memberships: [],
      photoStatus: "all",
      priorities: [...CATALOG_PRIORITIES],
      query: "",
      suitabilityMin: 2,
      typeCode: "",
      visibility: visibilityApi.defaultSettings(),
    };
  }

  function finiteInRange(value, fallback, minimum, maximum) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
  }

  function nullablePositiveNumber(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function allowedValues(values, allowed, fallback) {
    if (!Array.isArray(values)) return [...fallback];
    return [...new Set(values.map(String).filter((value) => allowed.includes(value)))];
  }

  function normalizeCatalogFilters(filters = {}) {
    const defaults = defaultCatalogFilters();
    return {
      angularSizeMax: nullablePositiveNumber(filters.angularSizeMax),
      angularSizeMin: nullablePositiveNumber(filters.angularSizeMin),
      captureMode: CAPTURE_MODES.includes(filters.captureMode) ? filters.captureMode : defaults.captureMode,
      difficultyMax: finiteInRange(filters.difficultyMax, defaults.difficultyMax, 1, 5),
      framings: allowedValues(filters.framings, CATALOG_FRAMINGS, defaults.framings),
      groupId: String(filters.groupId || ""),
      integrationMax: finiteInRange(filters.integrationMax, defaults.integrationMax, 15, 150),
      memberships: allowedValues(filters.memberships, CATALOG_MEMBERSHIPS, defaults.memberships),
      photoStatus: normalizePhotoStatus(filters.photoStatus),
      priorities: allowedValues(filters.priorities, CATALOG_PRIORITIES, defaults.priorities),
      query: String(filters.query || "").trim(),
      suitabilityMin: finiteInRange(filters.suitabilityMin, defaults.suitabilityMin, 2, 5),
      typeCode: String(filters.typeCode || ""),
      visibility: visibilityApi.normalizeSettings(filters.visibility),
    };
  }

  function normalizeSearchText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("cs")
      .replace(/[^a-z0-9]+/g, "");
  }

  function catalogValues(catalogs) {
    const values = [];
    for (const value of Object.values(catalogs || {})) {
      if (Array.isArray(value)) values.push(...value);
      else if (value) values.push(value);
    }
    return values;
  }

  // Označení bez mezer a úvodních nul: "NGC 0224" i "ngc224" je "ngc224".
  function normalizeDesignation(value) {
    return normalizeSearchText(value).replace(/^([a-z]+)0+(?=\d|$)/, "$1");
  }

  // Hledá se při každém znaku, připravené texty se proto drží, dokud se nezmění názvy nebo fotky.
  const searchFieldsCache = new WeakMap();
  function catalogSearchFields(target, photos) {
    const cached = searchFieldsCache.get(target);
    if (cached && cached.photos === photos && cached.name === target.displayName && cached.constellation === target.constellation) return cached.fields;
    const fields = buildSearchFields(target, photos);
    searchFieldsCache.set(target, { photos, name: target.displayName, constellation: target.constellation, fields });
    return fields;
  }

  function buildSearchFields(target, photos = []) {
    // Z celého názvu jen část za označením, čísla se hledají zvlášť.
    const names = [
      ...[target?.displayName, target?.sourceName].map((name) => String(name || "").split(" – ").slice(1).join(" – ")),
      ...(target?.searchNames || []),
      target?.names?.curated,
      ...(target?.names?.common || []),
    ];
    return {
      designations: [...new Set([target?.targetId, ...catalogValues(target?.catalogs)].filter(Boolean).map(normalizeDesignation))],
      names: [...new Set(names.filter(Boolean).map(normalizeSearchText))],
      other: [
        ...(target?.memberships || []),
        target?.constellation,
        ...(target?.searchConstellations || []),
        target?.objectType?.label,
        target?.mapGroup?.label,
        target?.sameFrameGroup,
        ...["type", "group", "sameFrameGroup"].map((key) => target?.sourceLabels?.[key]),
        ...photos.flatMap((photo) => [photo?.title, photo?.commonName]),
      ].filter(Boolean).map(normalizeSearchText),
    };
  }

  function parseSearchQuery(value) {
    const text = String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\b(?:messier|caldwell)\s*(?=\d)/g, (prefix) => prefix[0])
      .replace(/\b(m|c|b|ngc|ic|eso|ugc|pgc|mel|cl|mwsc)\s+(?=\d)/g, "$1");
    return { words: text.split(/\s+/).map(normalizeDesignation).filter(Boolean), whole: normalizeDesignation(text) };
  }

  // 0 = přesná shoda s označením nebo názvem, 1 = jiná shoda, null = nenalezeno.
  function catalogSearchRank(target, query, photos) {
    if (!query.words.length) return 1;
    const fields = catalogSearchFields(target, photos);
    if (fields.designations.includes(query.whole) || fields.names.includes(query.whole)) return 0;
    const matches = query.words.every((word) => {
      // "M1" smí najít M13, ale ne číslo uprostřed cizího označení.
      if (/^[a-z]+\d/.test(word) && fields.designations.some((value) => value.startsWith(word))) return true;
      if (/^(?:m|c|b|ngc|ic|eso|ugc|pgc|mel|cl|mwsc)\d/.test(word)) return false;
      return [...fields.designations, ...fields.names, ...fields.other].some((value) => value.includes(word));
    });
    return matches ? 1 : null;
  }

  function targetVisibility(visibilityIndex, targetId) {
    if (visibilityIndex instanceof Map) return visibilityIndex.get(String(targetId || "")) || null;
    if (visibilityIndex && typeof visibilityIndex === "object") return visibilityIndex[String(targetId || "")] || null;
    return null;
  }

  function targetMatchesCatalogFilters(target, filters, photoLinkIndex, visibilityIndex = null) {
    const normalized = normalizeCatalogFilters(filters);
    const photos = photoLinkIndex?.byTargetId?.get?.(String(target?.targetId || ""));
    return catalogSearchRank(target, parseSearchQuery(normalized.query), photos) !== null
      && targetMatchesNormalizedFilters(target, normalized, photoLinkIndex, visibilityIndex);
  }

  // Všechno kromě hledání, nastavení už musí být normalizované.
  function targetMatchesNormalizedFilters(target, normalized, photoLinkIndex, visibilityIndex) {
    if (normalized.groupId && target?.mapGroup?.id !== normalized.groupId) return false;
    if (normalized.typeCode && target?.objectType?.code !== normalized.typeCode) return false;
    if (!normalized.priorities.includes(priorityOf(target))) return false;
    if (
      normalized.memberships.length &&
      !normalized.memberships.some((membership) => (target?.memberships || []).includes(membership))
    ) return false;
    if (!normalized.framings.includes(String(sourceLabel(target, "framing") || ""))) return false;
    if (normalized.captureMode === "astro" && !String(target?.dwarf3?.filter || "").includes("Astro")) return false;
    if (normalized.captureMode === "dual-band" && String(sourceLabel(target, "dualBandUse") || "Ne") === "Ne") return false;
    if (Number(target?.dwarf3?.difficulty || 5) > normalized.difficultyMax) return false;
    if (Number(target?.dwarf3?.suitability || 0) < normalized.suitabilityMin) return false;
    if (Number(target?.dwarf3?.minimumIntegrationMinutes || 0) > normalized.integrationMax) return false;

    const angularSize = Number(target?.angularSizeArcmin?.major);
    if (normalized.angularSizeMin !== null && (!Number.isFinite(angularSize) || angularSize < normalized.angularSizeMin)) {
      return false;
    }
    if (normalized.angularSizeMax !== null && (!Number.isFinite(angularSize) || angularSize > normalized.angularSizeMax)) {
      return false;
    }

    const hasPhoto = photoLinkIndex?.byTargetId instanceof Map
      ? photoLinkIndex.byTargetId.has(String(target?.targetId || ""))
      : false;
    if (normalized.photoStatus === "photographed" && !hasPhoto) return false;
    if (normalized.photoStatus === "unphotographed" && hasPhoto) return false;
    if (!visibilityApi.targetMatches(targetVisibility(visibilityIndex, target?.targetId), normalized.visibility)) return false;
    return true;
  }

  function filterCatalogTargets(targets, filters, photoLinkIndex, visibilityIndex = null) {
    const normalized = normalizeCatalogFilters(filters);
    const query = parseSearchQuery(normalized.query);
    const searchRanks = new Map();
    const matching = (Array.isArray(targets) ? targets : []).filter((target) => {
      const rank = catalogSearchRank(target, query, photoLinkIndex?.byTargetId?.get?.(String(target?.targetId || "")));
      if (rank === null || !targetMatchesNormalizedFilters(target, normalized, photoLinkIndex, visibilityIndex)) return false;
      searchRanks.set(target, rank);
      return true;
    });
    return matching
      .sort((left, right) => {
        const searchDifference = searchRanks.get(left) - searchRanks.get(right);
        if (searchDifference !== 0) return searchDifference;
        const priorityDifference = (PRIORITY_ORDER[priorityOf(right)] || 0) - (PRIORITY_ORDER[priorityOf(left)] || 0);
        if (priorityDifference !== 0) return priorityDifference;
        const scoreDifference = Number(right?.dwarf3?.score || 0) - Number(left?.dwarf3?.score || 0);
        if (scoreDifference !== 0) return scoreDifference;
        return String(left?.displayName || left?.targetId || "").localeCompare(
          String(right?.displayName || right?.targetId || ""),
          locale,
        );
      });
  }

  function activeCatalogFilterCount(filters) {
    const normalized = normalizeCatalogFilters(filters);
    let count = 0;
    if (normalized.query) count += 1;
    if (normalized.groupId) count += 1;
    if (normalized.typeCode) count += 1;
    if (normalized.priorities.length !== CATALOG_PRIORITIES.length) count += 1;
    if (normalized.memberships.length) count += 1;
    if (normalized.framings.length !== CATALOG_FRAMINGS.length) count += 1;
    if (normalized.captureMode !== "all") count += 1;
    if (normalized.difficultyMax < 5) count += 1;
    if (normalized.suitabilityMin > 2) count += 1;
    if (normalized.integrationMax < 150) count += 1;
    if (normalized.angularSizeMin !== null || normalized.angularSizeMax !== null) count += 1;
    if (normalized.photoStatus !== "all") count += 1;
    count += visibilityApi.activeFilterCount(normalized.visibility);
    return count;
  }

  // Vyhrává nejbližší objekt. Fotka a potom těleso mají přednost jen při téměř stejné vzdálenosti.
  function resolveMapHit(hits, tolerancePx = 3) {
    const found = hits.filter(Boolean);
    const nearest = Math.min(...found.map((hit) => hit.distance));
    return ["photo", "solar", "catalog"]
      .map((kind) => found.find((hit) => hit.kind === kind && hit.distance <= nearest + tolerancePx))
      .find(Boolean) || null;
  }

  const api = Object.freeze({
    CAPTURE_MODES,
    CATALOG_FRAMINGS,
    CATALOG_MEMBERSHIPS,
    CATALOG_PRIORITIES,
    DENSITY_LEVELS,
    GROUP_STYLES,
    PHOTO_STATUS_FILTERS,
    PRIORITY_ORDER,
    activeCatalogFilterCount,
    buildPhotoLinkIndex,
    photoTargetIds,
    defaultCatalogFilters,
    densityForScale,
    filterCatalogTargets,
    filterTargetsByPhotoStatus,
    normalizeCatalogFilters,
    normalizePhotoStatus,
    normalizeSearchText,
    priorityOf,
    resolveMapHit,
    targetMatchesCatalogFilters,
    targetsForDensity,
  });

  globalScope.CatalogMap = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
