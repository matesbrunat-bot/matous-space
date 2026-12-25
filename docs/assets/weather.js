(() => {
  "use strict";

  const { english, locale, L, plural } = window.AtlasLanguage;
  const DEFAULT_TIME_ZONE = "Europe/Prague";
  const FORECAST_DAYS = 6;
  const CACHE_TTL = 20 * 60 * 1000;
  const CZECH_WEATHER_BOUNDS = {
    minLatitude: 48.5,
    maxLatitude: 51.1,
    minLongitude: 12.0,
    maxLongitude: 18.9,
  };
  const OUTSIDE_CZECH_MESSAGE = L("Souřadnice jsou mimo podporovanou oblast předpovědi pro Česko.", "These coordinates are outside the area covered by the forecast (Czechia only).");
  const MODEL_LIST = [
    { key: "chmi_aladin_cz_1km", label: "ALADIN CZ", detail: L("1 km · 3 dny", "1 km · 3 days") },
    { key: "dwd_icon_seamless", label: "ICON", detail: L("2–11 km · 7 dní", "2–11 km · 7 days") },
    { key: "dmi_harmonie_arome_europe", label: "HARMONIE", detail: L("2 km · 2,5 dne", "2 km · 2.5 days") },
    { key: "ecmwf_ifs", label: "ECMWF IFS", detail: L("9 km · 15 dní", "9 km · 15 days") },
    { key: "ncep_gfs_seamless", label: "GFS", detail: L("13 km · 16 dní", "13 km · 16 days") },
  ];
  const MODEL_GROUPS = [
    MODEL_LIST.map((model) => model.key),
    ["dwd_icon_seamless", "dmi_harmonie_arome_europe", "ecmwf_ifs", "ncep_gfs_seamless"],
    ["dwd_icon_seamless", "ecmwf_ifs", "ncep_gfs_seamless"],
  ];
  const HOURLY_VARIABLES = [
    "cloud_cover",
    "cloud_cover_low",
    "cloud_cover_mid",
    "cloud_cover_high",
    "cloud_cover_2m",
    "precipitation",
    "visibility",
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "dew_point_2m",
    "weather_code",
    "wind_speed_10m",
    "wind_gusts_10m",
  ];
  const MODEL_METRICS = {
    condition: { label: L("Stav počasí", "Weather") },
    cloud: { label: L("Oblačnost celkem", "Total cloud cover") },
    cloudLow: { label: L("Nízká oblačnost", "Low cloud") },
    cloudMid: { label: L("Střední oblačnost", "Mid-level cloud") },
    cloudHigh: { label: L("Vysoká oblačnost", "High cloud") },
    precipitation: { label: L("Srážky", "Precipitation") },
    fogRisk: { label: L("Mlha", "Fog") },
    visibility: { label: L("Dohlednost", "Visibility") },
    temperature: { label: L("Teplota", "Temperature") },
    apparentTemperature: { label: L("Pocitová teplota", "Feels-like temperature") },
    humidity: { label: L("Vlhkost", "Humidity") },
    dewPoint: { label: L("Rosný bod", "Dew point") },
    dewGap: { label: L("Odstup od rosného bodu", "Gap above dew point") },
    wind: { label: L("Rychlost větru", "Wind speed") },
    gust: { label: L("Nárazy větru", "Wind gusts") },
  };
  const MODEL_METRIC_ORDER = {
    astronomy: [
      "cloud", "cloudLow", "cloudMid", "cloudHigh", "precipitation", "fogRisk", "visibility",
      "dewGap", "wind", "gust", "temperature", "dewPoint", "humidity", "apparentTemperature", "condition",
    ],
    general: [
      "condition", "temperature", "apparentTemperature", "precipitation", "cloud", "cloudLow", "cloudMid",
      "cloudHigh", "humidity", "dewPoint", "dewGap", "visibility", "wind", "gust", "fogRisk",
    ],
  };
  const MODEL_METRIC_GUIDES = {
    condition: {
      term: L("Stav počasí", "Weather"),
      description: L("Kategorie jako jasno, polojasno, zataženo, mlha nebo déšť vychází z WMO kódu a hodnot konkrétního modelu.", "Categories such as clear, partly cloudy, overcast, fog or rain come from the WMO weather code and the values of each model."),
    },
    cloud: {
      term: L("Oblačnost celkem (%)", "Total cloud cover (%)"),
      description: L("Podíl oblohy zakrytý mraky: 0 % znamená jasno, 100 % úplně zataženo. Trojice menších čísel je nízká / střední / vysoká vrstva v %; vrstvy se mohou překrývat a nesčítají se.", "Share of the sky covered by cloud: 0% is clear, 100% fully overcast. The three smaller numbers are the low / mid / high layers in %; layers can overlap and do not add up."),
    },
    cloudLow: {
      term: L("Nízká oblačnost (%)", "Low cloud (%)"),
      description: L("Podíl oblohy zakrytý nízkými mraky. Jde o pokrytí oblohy, nikoli pravděpodobnost výskytu mraků.", "Share of the sky covered by low cloud. This is sky coverage, not the chance of cloud."),
    },
    cloudMid: {
      term: L("Střední oblačnost (%)", "Mid-level cloud (%)"),
      description: L("Podíl oblohy zakrytý mraky ve střední výškové vrstvě. Vrstvy oblačnosti se mohou překrývat.", "Share of the sky covered by cloud at middle heights. Cloud layers can overlap."),
    },
    cloudHigh: {
      term: L("Vysoká oblačnost (%)", "High cloud (%)"),
      description: L("Podíl oblohy zakrytý vysokými mraky. I tenká vysoká oblačnost může výrazně zhoršit astronomické snímání.", "Share of the sky covered by high cloud. Even thin high cloud can badly affect astrophotography."),
    },
    precipitation: {
      term: L("Srážky (mm)", "Precipitation (mm)"),
      description: L("Úhrn vody za danou hodinu. 1 mm odpovídá jednomu litru vody na metr čtvereční; nejde o procentní pravděpodobnost deště.", "Amount of water in the given hour. 1 mm equals one litre per square metre; it is not a percentage chance of rain."),
    },
    fogRisk: {
      term: L("Mlha", "Fog"),
      description: L("Slovní riziko odvozené z oblačnosti u země a meteorologické dohlednosti. Není to procentní pravděpodobnost.", "Risk in words, derived from cloud at ground level and visibility. It is not a percentage chance."),
    },
    visibility: {
      term: L("Dohlednost (m / km)", "Visibility (m / km)"),
      description: L("Odhad vodorovné meteorologické dohlednosti. Vyšší hodnota je lepší; nízká může znamenat mlhu, opar nebo srážky.", "Estimated horizontal visibility. Higher is better; a low value can mean fog, mist or precipitation."),
    },
    temperature: {
      term: L("Teplota (°C)", "Temperature (°C)"),
      description: L("Předpovězená teplota vzduchu ve výšce 2 m pro danou hodinu a konkrétní model.", "Air temperature 2 m above ground forecast by each model for the given hour."),
    },
    apparentTemperature: {
      term: L("Pocitová teplota (°C)", "Feels-like temperature (°C)"),
      description: L("Vnímaná teplota kombinující skutečnou teplotu, vítr, vlhkost a sluneční záření.", "How warm it feels, combining actual temperature, wind, humidity and sunshine."),
    },
    humidity: {
      term: L("Relativní vlhkost (%)", "Relative humidity (%)"),
      description: L("Nasycení vzduchu vodní párou při aktuální teplotě. 100 % znamená nasycený vzduch a vysoké riziko kondenzace.", "How close the air is to holding all the water vapour it can at its current temperature. 100% means saturated air and a high risk of condensation."),
    },
    dewPoint: {
      term: L("Rosný bod (°C)", "Dew point (°C)"),
      description: L("Teplota, při které začne vodní pára kondenzovat. Čím blíže je skutečné teplotě, tím větší je riziko rosy nebo mlhy.", "Temperature at which water vapour starts to condense. The closer it is to the actual temperature, the higher the risk of dew or fog."),
    },
    dewGap: {
      term: L("Odstup od rosného bodu (+°C)", "Gap above dew point (+°C)"),
      description: L("Rozdíl teploty vzduchu a rosného bodu. 0–2 °C znamená vysoké riziko rosy, 2–4 °C opatrnost a nad 4 °C obvykle nižší riziko.", "Difference between air temperature and dew point. 0–2 °C means a high risk of dew, 2–4 °C calls for caution, and above 4 °C the risk is usually lower."),
    },
    wind: {
      term: L("Vítr (km/h)", "Wind (km/h)"),
      description: L("Průměrná rychlost větru ve výšce 10 m. Nižší hodnota znamená klidnější podmínky pro teleskop a stativ.", "Average wind speed 10 m above ground. Lower values mean calmer conditions for a telescope and tripod."),
    },
    gust: {
      term: L("Nárazy (km/h)", "Gusts (km/h)"),
      description: L("Krátkodobé maximum větru ve výšce 10 m. Silný náraz může rozhýbat sestavu, i když je průměrný vítr slabý.", "Short peaks of wind 10 m above ground. A strong gust can shake your setup even when the average wind is light."),
    },
  };
  const COLORS = {
    excellent: "#8fe3aa",
    good: "#72c8c1",
    fair: "#e2bd68",
    poor: "#d46a5f",
    dark: "#789bd1",
    cold: "#72a8d8",
    warm: "#d7a85f",
    muted: "#647168",
  };

  const locationManager = window.AstroLocation;
  const places = locationManager?.presets || [{ id: "praha", name: L("Praha", "Prague"), lat: 50.0755, lon: 14.4378 }];

  const forecastState = {
    placeId: locationManager?.getSelectedId() || "praha",
    nightIndex: 0,
    kind: "astronomy",
    mode: "summary",
    modelMetricByKind: {
      astronomy: "cloud",
      general: "temperature",
    },
    forecast: null,
    loading: false,
    error: null,
    fetchedAt: null,
    nightKeys: [],
    timeZone: DEFAULT_TIME_ZONE,
    requestId: 0,
    controller: null,
    outsideCoverage: false,
    matrixPositionKey: null,
  };

  const forecastElements = {};

  document.addEventListener("DOMContentLoaded", initializeForecast);

  function initializeForecast() {
    cacheForecastElements();
    setupViewTabs();
    setupForecastControls();
    setupStaleForecastRefresh();
    forecastState.outsideCoverage = !isWithinCzechWeatherArea(getSelectedPlace());
    rebuildNightKeys();
    applyViewFromAddress();
    window.addEventListener("popstate", applyViewFromAddress);
    renderForecast();
    loadForecast();
  }

  function cacheForecastElements() {
    forecastElements.atlasView = document.querySelector("#atlasView");
    forecastElements.forecastView = document.querySelector("#forecastView");
    forecastElements.kicker = document.querySelector("#forecastKicker");
    forecastElements.title = document.querySelector("#forecastTitle");
    forecastElements.placeSelect = document.querySelector("#forecastPlaceSelect");
    forecastElements.editPlaceButton = document.querySelector("#forecastEditPlaceButton");
    forecastElements.refreshNote = document.querySelector("#forecastRefreshNote");
    forecastElements.coordinateEditor = document.querySelector("#forecastCoordinateEditor");
    forecastElements.placeNameInput = document.querySelector("#forecastPlaceNameInput");
    forecastElements.latitudeInput = document.querySelector("#forecastLatitudeInput");
    forecastElements.longitudeInput = document.querySelector("#forecastLongitudeInput");
    forecastElements.applyCoordinatesButton = document.querySelector("#forecastApplyCoordinatesButton");
    forecastElements.deletePlaceButton = document.querySelector("#forecastDeletePlaceButton");
    forecastElements.placeCount = document.querySelector("#forecastPlaceCount");
    forecastElements.coordinateError = document.querySelector("#forecastCoordinateError");
    forecastElements.refreshButton = document.querySelector("#forecastRefreshButton");
    forecastElements.nightTabs = document.querySelector("#forecastNightTabs");
    forecastElements.summaryDate = document.querySelector("#forecastSummaryDate");
    forecastElements.verdict = document.querySelector("#forecastVerdict");
    forecastElements.summaryLine = document.querySelector("#forecastSummaryLine");
    forecastElements.bestWindow = document.querySelector("#forecastBestWindow");
    forecastElements.bestWindowLabel = document.querySelector("#forecastBestWindowLabel");
    forecastElements.agreement = document.querySelector("#forecastAgreement");
    forecastElements.agreementLabel = document.querySelector("#forecastAgreementLabel");
    forecastElements.darkness = document.querySelector("#forecastDarkness");
    forecastElements.darknessLabel = document.querySelector("#forecastDarknessLabel");
    forecastElements.moon = document.querySelector("#forecastMoon");
    forecastElements.moonLabel = document.querySelector("#forecastMoonLabel");
    forecastElements.status = document.querySelector("#forecastStatus");
    forecastElements.matrix = document.querySelector("#forecastMatrix");
    forecastElements.matrixScroll = document.querySelector(".forecast-matrix-scroll");
    forecastElements.updated = document.querySelector("#forecastUpdated");
    forecastElements.modelMetricControl = document.querySelector("#forecastModelMetricControl");
    forecastElements.modelMetric = document.querySelector("#forecastModelMetric");
    forecastElements.modelMetricNote = document.querySelector("#forecastModelMetricNote");
    forecastElements.readingGuide = document.querySelector("#forecastReadingGuide");
    forecastElements.guideSummary = document.querySelector("#forecastGuideSummary");
    forecastElements.guideContent = document.querySelector("#forecastGuideContent");
  }

  function setupViewTabs() {
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => {
        const view = button.dataset.viewTarget;
        if (view === currentView()) return;
        window.history.pushState(null, "", viewAddress(view));
        activateView(view);
      });
    });
  }

  function currentView() {
    return forecastElements.forecastView.hidden ? "atlas" : "forecast";
  }

  // Stránka má <base href="../">, samotný „#podminky“ by proto vedl na rozcestník.
  function viewAddress(view) {
    const hash = view !== "forecast" ? "" : forecastState.kind === "general" ? "#podminky-obecna" : "#podminky";
    return window.location.pathname + window.location.search + hash;
  }

  function applyViewFromAddress() {
    const hash = window.location.hash;
    const view = hash === "#podminky" || hash === "#podminky-obecna" ? "forecast" : "atlas";
    if (view === "forecast") setForecastKind(hash === "#podminky-obecna" ? "general" : "astronomy");
    if (view !== currentView()) activateView(view);
    else if (view === "forecast") renderForecast();
  }

  function activateView(view) {
    const showForecast = view === "forecast";
    forecastElements.atlasView.hidden = showForecast;
    forecastElements.forecastView.hidden = !showForecast;
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      const active = button.dataset.viewTarget === view;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    window.dispatchEvent(new CustomEvent("astroatlas:viewchange", { detail: { view } }));
    if (showForecast) {
      forecastState.matrixPositionKey = null;
      rebuildNightKeys();
      renderForecast();
      refreshStaleForecast();
    } else {
      window.dispatchEvent(new Event("resize"));
    }
  }

  function setupStaleForecastRefresh() {
    const handleReturn = () => {
      if (!document.hidden && currentView() === "forecast") refreshStaleForecast();
    };
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
  }

  function refreshStaleForecast() {
    if (forecastState.loading) return;
    const age = forecastState.fetchedAt ? Date.now() - forecastState.fetchedAt.getTime() : null;
    const outdated = forecastState.forecast ? age > CACHE_TTL : Boolean(forecastState.error);
    if (!outdated) return;
    forecastState.matrixPositionKey = null;
    rebuildNightKeys();
    renderForecast();
    loadForecast();
  }

  function setForecastKind(kind) {
    if (kind === forecastState.kind) return;
    forecastState.kind = kind;
    rebuildNightKeys();
    document.querySelectorAll("[data-forecast-kind]").forEach((item) => {
      const active = item.dataset.forecastKind === kind;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
    });
    syncForecastModelMetricControl();
  }

  function setupForecastControls() {
    populateForecastPlaceSelect();
    syncForecastLocationControls();
    forecastElements.placeSelect.addEventListener("change", handleForecastPlaceSelection);
    forecastElements.applyCoordinatesButton.addEventListener("click", applyForecastCoordinates);
    forecastElements.deletePlaceButton.addEventListener("click", deleteForecastPlace);
    forecastElements.editPlaceButton.addEventListener("click", toggleForecastPlaceEditor);
    for (const input of [forecastElements.placeNameInput, forecastElements.latitudeInput, forecastElements.longitudeInput]) {
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") applyForecastCoordinates();
      });
    }
    forecastElements.refreshButton.addEventListener("click", () => loadForecast(true));
    if (locationManager) {
      window.addEventListener(locationManager.eventName, handleSharedForecastLocation);
    }

    document.querySelectorAll("[data-forecast-kind]").forEach((button) => {
      button.addEventListener("click", () => {
        setForecastKind(button.dataset.forecastKind);
        window.history.replaceState(null, "", viewAddress("forecast"));
        renderForecast();
      });
    });

    document.querySelectorAll("[data-forecast-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        forecastState.mode = button.dataset.forecastMode;
        document.querySelectorAll("[data-forecast-mode]").forEach((item) => {
          const active = item.dataset.forecastMode === forecastState.mode;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-selected", String(active));
        });
        syncForecastModelMetricControl();
        renderForecastMatrix(getSelectedNight());
      });
    });
    forecastElements.modelMetric.addEventListener("change", () => {
      forecastState.modelMetricByKind[forecastState.kind] = forecastElements.modelMetric.value;
      syncForecastModelMetricNote();
      renderForecastReadingGuide();
      renderForecastMatrix(getSelectedNight());
    });
    syncForecastModelMetricControl();
  }

  function syncForecastModelMetricNote() {
    forecastElements.modelMetricNote.hidden = forecastState.modelMetricByKind[forecastState.kind] !== "cloud";
  }

  function syncForecastModelMetricControl() {
    const metricKeys = MODEL_METRIC_ORDER[forecastState.kind] || MODEL_METRIC_ORDER.astronomy;
    const selectedMetric = forecastState.modelMetricByKind[forecastState.kind] || metricKeys[0];
    forecastElements.modelMetricControl.hidden = forecastState.mode !== "models";
    forecastElements.modelMetric.replaceChildren();
    for (const metricKey of metricKeys) {
      const option = document.createElement("option");
      option.value = metricKey;
      option.textContent = MODEL_METRICS[metricKey].label;
      forecastElements.modelMetric.append(option);
    }
    forecastElements.modelMetric.value = selectedMetric;
    syncForecastModelMetricNote();
    renderForecastReadingGuide();
  }

  function renderForecastReadingGuide() {
    const modelView = forecastState.mode === "models";
    const metricKey = forecastState.modelMetricByKind[forecastState.kind];
    const guideItems = modelView
      ? modelForecastGuideItems(metricKey)
      : summaryForecastGuideItems();
    forecastElements.guideSummary.textContent = modelView
      ? L(`${MODEL_METRICS[metricKey].label} · samostatné hodnoty pěti modelů`, `${MODEL_METRICS[metricKey].label} · separate values from five models`)
      : forecastState.kind === "general"
        ? L("Souhrn pěti modelů pro běžné počasí", "Summary of five models for everyday weather")
        : L("Souhrn pěti modelů a astronomických výpočtů", "Summary of five models and astronomical calculations");

    const intro = document.createElement("p");
    intro.className = "forecast-guide-intro";
    intro.textContent = modelView
      ? L("Každý řádek je jeden předpovědní model a každý sloupec jedna hodina. Hodnoty v této tabulce se mezi modely neprůměrují.", "Each row is one forecast model and each column is one hour. Values in this table are not averaged across models.")
      : L("Každý sloupec představuje jednu hodinu. Souhrn kombinuje dostupné modely tak, aby ukázal typickou hodnotu i rizikovější odchylky.", "Each column is one hour. The summary combines the available models to show both the typical value and the riskier outliers.");

    const terms = document.createElement("dl");
    terms.className = "forecast-guide-grid";
    for (const item of guideItems) {
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = item.term;
      description.textContent = item.description;
      wrapper.append(term, description);
      terms.append(wrapper);
    }

    const colors = document.createElement("div");
    colors.className = "forecast-guide-colors";
    colors.setAttribute("aria-label", L("Význam barev", "Colour key"));
    for (const [className, label] of forecastColorGuide(metricKey, modelView)) {
      const item = document.createElement("span");
      const swatch = document.createElement("i");
      swatch.className = className;
      swatch.setAttribute("aria-hidden", "true");
      item.append(swatch, document.createTextNode(label));
      colors.append(item);
    }

    forecastElements.guideContent.replaceChildren(intro, terms, colors);
  }

  function summaryForecastGuideItems() {
    const common = [
      {
        term: L("x/5 modelů", "x/5 models"),
        description: L("Počet modelů, které daný jev předpovídají. Například 3/5 znamená shodu tří modelů, nikoli 60% pravděpodobnost.", "How many models forecast it. For example, 3/5 means three models agree, not a 60% chance."),
      },
      {
        term: L("± rozptyl", "± spread"),
        description: L("Polovina rozdílu mezi nejnižší a nejvyšší předpovědí modelů. Není to statistická chyba ani interval spolehlivosti.", "Half the difference between the lowest and highest model forecast. It is not a statistical error or a confidence interval."),
      },
    ];
    if (forecastState.kind === "general") {
      return [
        { term: L("Počasí", "Weather"), description: L("Nejčastější stav mezi dostupnými modely; údaj x/5 ukazuje, kolik modelů se na něm shoduje.", "The most common weather among the available models; x/5 shows how many of them agree.") },
        { term: L("Teplota / Pocitová", "Temperature / Feels like"), description: L("Medián dostupných modelů v °C. Pocitová teplota navíc zohledňuje vítr, vlhkost a sluneční záření.", "Median of the available models in °C. Feels-like temperature also takes wind, humidity and sunshine into account.") },
        { term: L("Srážky", "Precipitation"), description: L("Nejvyšší hodinový úhrn z dostupných modelů v mm a počet modelů, které srážky očekávají.", "Highest hourly amount from the available models in mm, and how many models expect precipitation.") },
        { term: L("Mraky (%)", "Cloud (%)"), description: L("Medián pokrytí oblohy. Trojice menších čísel je nízká / střední / vysoká oblačnost v %; vrstvy se nesčítají.", "Median sky coverage. The three smaller numbers are low / mid / high cloud in %; the layers do not add up.") },
        { term: L("Vítr / náraz", "Wind / gusts"), description: L("Typická rychlost větru v km/h a nejsilnější náraz, který ukazuje některý z modelů.", "Typical wind speed in km/h and the strongest gust shown by any of the models.") },
        { term: L("Vlhkost (%)", "Humidity (%)"), description: L("Medián relativní vlhkosti. Hodnoty blízko 100 % znamenají téměř nasycený vzduch.", "Median relative humidity. Values close to 100% mean the air is almost saturated.") },
        ...common,
      ];
    }
    return [
      { term: L("Mraky (%)", "Cloud (%)"), description: L("Medián pokrytí oblohy. 0 % je jasno a 100 % zataženo; trojice menších čísel je nízká / střední / vysoká vrstva v %.", "Median sky coverage. 0% is clear and 100% overcast; the three smaller numbers are the low / mid / high layers in %.") },
      { term: L("Déšť (mm)", "Rain (mm)"), description: L("Nejvyšší hodinový úhrn z dostupných modelů a počet modelů, které srážky očekávají.", "Highest hourly amount from the available models, and how many models expect precipitation.") },
      { term: L("Mlha", "Fog"), description: L("Nejvyšší odvozené riziko a nejhorší dohlednost z dostupných modelů; nejde o procentní pravděpodobnost.", "Highest derived risk and worst visibility among the available models; it is not a percentage chance.") },
      { term: L("Rosa (+°C)", "Dew (+°C)"), description: L("Medián odstupu teploty od rosného bodu. Čím menší číslo, tím vyšší riziko kondenzace na optice.", "Median gap between temperature and dew point. The smaller the number, the higher the risk of condensation on your optics.") },
      { term: L("Vítr / náraz", "Wind / gusts"), description: L("Typická rychlost větru v km/h a nejsilnější náraz, který ukazuje některý z modelů.", "Typical wind speed in km/h and the strongest gust shown by any of the models.") },
      { term: L("Tma", "Darkness"), description: L("Vypočtená poloha Slunce: civilní pod −6°, nautická pod −12° a astronomická tma pod −18°. Nejde o předpovědní model.", "Calculated position of the Sun: civil twilight below −6°, nautical below −12° and astronomical darkness below −18°. It is not a forecast model.") },
      { term: L("Měsíc (%) / výška", "Moon (%) / altitude"), description: L("Procento osvětlené části měsíčního kotouče a výška ve stupních nad obzorem. Jde o astronomický výpočet.", "Lit share of the Moon’s disc in % and its altitude in degrees above the horizon. This is an astronomical calculation.") },
      { term: L("Hodnocení hodiny", "Hour rating"), description: L("Nevhodné, slabé, proměnlivé, dobré nebo výborné spojuje mraky, déšť, mlhu, rosu, vítr, tmu a Měsíc.", "Unsuitable, poor, mixed, good or excellent, combining cloud, rain, fog, dew, wind, darkness and the Moon.") },
      ...common,
    ];
  }

  function modelForecastGuideItems(metricKey) {
    return [
      MODEL_METRIC_GUIDES[metricKey],
      {
        term: L("Pět modelů", "Five models"),
        description: L("ALADIN CZ (ČHMÚ), ICON (DWD), HARMONIE (DMI), IFS (ECMWF) a GFS (NOAA). Rozlišení a délka výhledu jsou uvedeny pod názvem modelu.", "ALADIN CZ (CHMI), ICON (DWD), HARMONIE (DMI), IFS (ECMWF) and GFS (NOAA). Resolution and forecast length are shown below each model name."),
      },
      {
        term: L("mimo výhled", "out of range"),
        description: L("Model pro danou hodinu neposkytl hodnotu, obvykle kvůli kratší délce své předpovědi. Nula by zde byla zavádějící.", "The model gave no value for that hour, usually because its forecast is shorter. A zero here would be misleading."),
      },
    ];
  }

  function forecastColorGuide(metricKey, modelView) {
    const temperatureMetrics = ["temperature", "apparentTemperature", "dewPoint"];
    if (modelView && temperatureMetrics.includes(metricKey)) {
      return [
        ["is-cold", L("chladno", "cold")],
        ["is-good", L("mírná teplota", "mild")],
        ["is-fair", L("teplo", "warm")],
        ["is-poor", L("horko", "hot")],
      ];
    }
    if (modelView && metricKey === "dewGap") {
      return [
        ["is-excellent", L("nízké riziko rosy", "low dew risk")],
        ["is-fair", L("pozor na rosu", "watch for dew")],
        ["is-poor", L("vysoké riziko rosy", "high dew risk")],
      ];
    }
    if (modelView && metricKey === "humidity") {
      return [
        ["is-good", L("běžná vlhkost", "normal humidity")],
        ["is-fair", L("vlhko", "humid")],
        ["is-poor", L("velmi vlhko", "very humid")],
      ];
    }
    if (modelView) {
      return [
        ["is-excellent", L("příznivé / jasno", "favourable / clear")],
        ["is-good", L("dobré / mírné", "good / moderate")],
        ["is-fair", L("pozor", "caution")],
        ["is-poor", L("nepříznivé", "unfavourable")],
      ];
    }
    return [
      ["is-excellent", L("příznivé / jasno", "favourable / clear")],
      ["is-good", L("dobré / mírné", "good / moderate")],
      ["is-fair", L("pozor", "caution")],
      ["is-poor", L("nepříznivé", "unfavourable")],
      ["is-dark", L("astronomická tma nebo chlad", "astronomical darkness or cold")],
    ];
  }

  let forecastPlaceEditorId = null;

  function populateForecastPlaceSelect() {
    const selectedValue = forecastElements.placeSelect.value || forecastState.placeId;
    forecastElements.placeSelect.replaceChildren();
    for (const place of places) {
      const option = document.createElement("option");
      option.value = place.id;
      option.textContent = place.name;
      forecastElements.placeSelect.append(option);
    }
    if (locationManager) {
      const savedPlaces = locationManager.getSavedPlaces();
      if (savedPlaces.length) {
        const group = document.createElement("optgroup");
        group.label = L("Moje místa", "My places");
        for (const place of savedPlaces) {
          const option = document.createElement("option");
          const supported = isWithinCzechWeatherArea(place);
          option.value = place.id;
          option.textContent = supported ? place.name : L(`${place.name} · mimo Česko`, `${place.name} · outside Czechia`);
          option.disabled = !supported;
          group.append(option);
        }
        forecastElements.placeSelect.append(group);
      }
      const customOption = document.createElement("option");
      customOption.value = locationManager.customId;
      customOption.textContent = locationManager.customOptionLabel();
      forecastElements.placeSelect.append(customOption);
    }
    forecastElements.placeSelect.value = [...forecastElements.placeSelect.options].some((option) => option.value === selectedValue)
      ? selectedValue
      : forecastState.placeId;
  }

  function fillForecastCoordinateInputs(place) {
    forecastElements.placeNameInput.value = locationManager?.isSavedId(place.id) ? place.name : "";
    forecastElements.latitudeInput.value = Number(place.lat).toFixed(4);
    forecastElements.longitudeInput.value = Number(place.lon).toFixed(4);
  }

  function showForecastPlaceEditor(place, id) {
    forecastPlaceEditorId = id;
    forecastElements.coordinateEditor.hidden = false;
    forecastElements.editPlaceButton.setAttribute("aria-expanded", "true");
    fillForecastCoordinateInputs(place);
    if (id === locationManager.customId) forecastElements.placeNameInput.value = "";
    forecastElements.deletePlaceButton.hidden = id === locationManager.customId;
    forecastElements.placeCount.textContent = `${locationManager.getSavedPlaces().length}/${locationManager.limit}`;
    forecastElements.coordinateError.textContent = "";
  }

  function syncForecastLocationControls() {
    populateForecastPlaceSelect();
    forecastElements.placeSelect.value = forecastState.placeId;
    const saved = locationManager?.getSavedPlaces().find((place) => place.id === forecastState.placeId);
    forecastPlaceEditorId = saved?.id || null;
    forecastElements.coordinateEditor.hidden = true;
    forecastElements.coordinateError.textContent = "";
    forecastElements.editPlaceButton.hidden = !saved;
    forecastElements.editPlaceButton.setAttribute("aria-expanded", "false");
    forecastElements.deletePlaceButton.hidden = !saved;
    forecastElements.placeCount.textContent = `${locationManager?.getSavedPlaces().length || 0}/${locationManager?.limit || 50}`;
    if (saved) fillForecastCoordinateInputs(saved);
  }

  function toggleForecastPlaceEditor() {
    if (forecastElements.coordinateEditor.hidden) {
      showForecastPlaceEditor(getSelectedPlace(), forecastState.placeId);
    } else {
      syncForecastLocationControls();
    }
  }

  function handleForecastPlaceSelection() {
    forecastElements.coordinateError.textContent = "";
    if (forecastElements.placeSelect.value === locationManager?.customId) {
      forecastElements.editPlaceButton.hidden = true;
      showForecastPlaceEditor(getSelectedPlace(), locationManager.customId);
      return;
    }
    if (locationManager) {
      locationManager.select(forecastElements.placeSelect.value, "forecast");
    }
  }

  function applyForecastCoordinates() {
    if (!locationManager) return;
    const coordinates = locationManager.validate(
      forecastElements.latitudeInput.value,
      forecastElements.longitudeInput.value,
    );
    if (coordinates.error) {
      forecastElements.coordinateError.textContent = coordinates.error;
      return;
    }
    if (!isWithinCzechWeatherArea(coordinates)) {
      forecastElements.coordinateError.textContent = OUTSIDE_CZECH_MESSAGE;
      return;
    }
    const result = locationManager.savePlace(
      forecastElements.placeNameInput.value,
      coordinates.lat,
      coordinates.lon,
      locationManager.isSavedId(forecastPlaceEditorId) ? forecastPlaceEditorId : null,
      "forecast",
    );
    forecastElements.coordinateError.textContent = result.error || "";
    if (result.place) forecastElements.editPlaceButton.focus({ preventScroll: true });
  }

  function deleteForecastPlace() {
    if (!locationManager?.isSavedId(forecastPlaceEditorId)) return;
    const place = locationManager.getPlace(forecastPlaceEditorId);
    if (!window.confirm(L(`Smazat uložené místo „${place.name}“?`, `Delete the saved place “${place.name}”?`))) return;
    const result = locationManager.deletePlace(forecastPlaceEditorId, "forecast");
    forecastElements.coordinateError.textContent = result.error || "";
  }

  function handleSharedForecastLocation(event) {
    forecastState.placeId = event.detail?.id || locationManager.getSelectedId();
    forecastState.timeZone = getSelectedPlace().timeZone || DEFAULT_TIME_ZONE;
    forecastState.forecast = null;
    forecastState.error = null;
    forecastState.fetchedAt = null;
    forecastState.nightIndex = 0;
    forecastState.outsideCoverage = !isWithinCzechWeatherArea(getSelectedPlace());
    syncForecastLocationControls();
    rebuildNightKeys();
    renderForecast();
    loadForecast(false, true);
  }

  function getSelectedPlace() {
    return locationManager?.getPlace(forecastState.placeId) || places.find((place) => place.id === forecastState.placeId) || places[0];
  }

  function isWithinCzechWeatherArea(place) {
    return (
      place.lat >= CZECH_WEATHER_BOUNDS.minLatitude &&
      place.lat <= CZECH_WEATHER_BOUNDS.maxLatitude &&
      place.lon >= CZECH_WEATHER_BOUNDS.minLongitude &&
      place.lon <= CZECH_WEATHER_BOUNDS.maxLongitude
    );
  }

  function rebuildNightKeys(now = new Date()) {
    const today = dateKeyAtLocation(now);
    const first = forecastState.kind === "astronomy" && sunAltitudeAt(now, getSelectedPlace()) < -0.833
      ? nightKeyForDate(now) : today;
    const chosenKey = forecastState.nightIndex > 0 ? forecastState.nightKeys[forecastState.nightIndex] : null;
    forecastState.nightKeys = Array.from({ length: 5 }, (_, index) => addDaysToKey(first, index));
    forecastState.nightIndex = Math.max(0, forecastState.nightKeys.indexOf(chosenKey));
  }

  async function loadForecast(force = false, replaceActive = false) {
    if (forecastState.loading && !replaceActive) return;
    const requestId = ++forecastState.requestId;
    forecastState.controller?.abort();
    forecastState.controller = null;
    forecastState.loading = false;
    const place = getSelectedPlace();
    if (!isWithinCzechWeatherArea(place)) {
      forecastState.forecast = null;
      forecastState.error = null;
      forecastState.fetchedAt = null;
      forecastState.outsideCoverage = true;
      updateForecastLoading();
      renderForecast();
      return;
    }
    forecastState.outsideCoverage = false;
    const cached = force ? null : readForecastCache(place);
    if (cached) {
      forecastState.forecast = normalizeForecast(cached.data, place);
      forecastState.timeZone = forecastState.forecast.timeZone;
      forecastState.fetchedAt = new Date(cached.fetchedAt);
      forecastState.error = null;
      updateForecastLoading();
      rebuildNightKeys();
      renderForecast();
      return;
    }

    forecastState.loading = true;
    forecastState.error = null;
    updateForecastLoading();
    if (forecastState.forecast) renderForecastRefreshNote();
    else renderForecast();

    const params = new URLSearchParams({
      latitude: String(place.lat),
      longitude: String(place.lon),
      timezone: "auto",
      timeformat: "unixtime",
      past_days: "1",
      forecast_days: String(FORECAST_DAYS),
      wind_speed_unit: "kmh",
      hourly: HOURLY_VARIABLES.join(","),
      models: MODEL_GROUPS[0].join(","),
    });
    const controller = new AbortController();
    forecastState.controller = controller;
    const timeout = window.setTimeout(() => controller.abort(), 25000);

    try {
      const data = await fetchForecastData(params, controller.signal);
      if (requestId !== forecastState.requestId) return;
      forecastState.forecast = normalizeForecast(data, place);
      forecastState.timeZone = forecastState.forecast.timeZone;
      forecastState.fetchedAt = new Date();
      writeForecastCache(place, data, forecastState.fetchedAt);
      rebuildNightKeys();
    } catch (error) {
      if (requestId !== forecastState.requestId) return;
      // Dosavadní předpověď je pro stejné místo, proto zůstává. renderForecast k ní připíše upozornění.
      forecastState.error = error;
    } finally {
      window.clearTimeout(timeout);
      if (requestId === forecastState.requestId) {
        forecastState.loading = false;
        forecastState.controller = null;
        updateForecastLoading();
        renderForecast();
      }
    }
  }

  async function fetchForecastData(params, signal) {
    let lastStatus = null;
    for (const modelKeys of MODEL_GROUPS) {
      params.set("models", modelKeys.join(","));
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });
      if (response.ok) {
        const data = await response.json();
        // Prázdná odpověď nesmí nahradit dosavadní předpověď ani se uložit.
        if (!data.hourly?.time?.length) throw new Error("Open-Meteo bez dat");
        return data;
      }
      lastStatus = response.status;
      if (![400, 422].includes(response.status)) break;
    }
    throw new Error(`Open-Meteo ${lastStatus || "nedostupné"}`);
  }

  function normalizeForecast(data, place) {
    const hourly = data.hourly || {};
    const rows = (hourly.time || []).map((time, index) => {
      const date = new Date(Number(time) * 1000);
      const models = MODEL_LIST.map((model) => ({
        ...model,
        cloud: modelValue(hourly, "cloud_cover", model.key, index),
        cloudLow: modelValue(hourly, "cloud_cover_low", model.key, index),
        cloudMid: modelValue(hourly, "cloud_cover_mid", model.key, index),
        cloudHigh: modelValue(hourly, "cloud_cover_high", model.key, index),
        fogCover: modelValue(hourly, "cloud_cover_2m", model.key, index),
        precipitation: modelValue(hourly, "precipitation", model.key, index),
        visibility: modelValue(hourly, "visibility", model.key, index),
        temperature: modelValue(hourly, "temperature_2m", model.key, index),
        apparentTemperature: modelValue(hourly, "apparent_temperature", model.key, index),
        humidity: modelValue(hourly, "relative_humidity_2m", model.key, index),
        dewPoint: modelValue(hourly, "dew_point_2m", model.key, index),
        weatherCode: modelValue(hourly, "weather_code", model.key, index),
        wind: modelValue(hourly, "wind_speed_10m", model.key, index),
        gust: modelValue(hourly, "wind_gusts_10m", model.key, index),
      }));
      return summarizeHour(date, place, models);
    });
    return { rows, place, timeZone: data.timezone || place.timeZone || DEFAULT_TIME_ZONE };
  }

  function modelValue(hourly, variable, modelKey, index) {
    const values = hourly[`${variable}_${modelKey}`];
    if (!Array.isArray(values) || values[index] === null || values[index] === undefined) return null;
    const value = Number(values[index]);
    return Number.isFinite(value) ? value : null;
  }

  function summarizeHour(date, place, models) {
    const cloudModels = models.filter((model) => Number.isFinite(model.cloud));
    const cloudValues = cloudModels.map((model) => model.cloud);
    const cloud = median(cloudValues);
    const cloudMin = cloudValues.length ? Math.min(...cloudValues) : null;
    const cloudMax = cloudValues.length ? Math.max(...cloudValues) : null;
    const cloudSpread = Number.isFinite(cloudMin) && Number.isFinite(cloudMax) ? cloudMax - cloudMin : null;
    const cloudLow = median(models.map((model) => model.cloudLow));
    const cloudMid = median(models.map((model) => model.cloudMid));
    const cloudHigh = median(models.map((model) => model.cloudHigh));
    const clearCount = cloudModels.filter((model) => model.cloud <= 25).length;

    const rainModels = models.filter((model) => Number.isFinite(model.precipitation));
    const rainCount = rainModels.filter((model) => model.precipitation >= 0.05).length;
    const precipitationMax = maximum(rainModels.map((model) => model.precipitation));

    const fogModels = models
      .map((model) => ({ ...model, fogRisk: modelFogRisk(model) }))
      .filter((model) => model.fogRisk !== null);
    const fogCount = fogModels.filter((model) => model.fogRisk >= 2).length;
    const fogRisk = maximum(fogModels.map((model) => model.fogRisk));
    const visibilityMin = minimum(models.map((model) => model.visibility));

    const dewGaps = models
      .filter((model) => Number.isFinite(model.temperature) && Number.isFinite(model.dewPoint))
      .map((model) => model.temperature - model.dewPoint);
    const dewGap = median(dewGaps);
    const temperatures = models.map((model) => model.temperature).filter(Number.isFinite);
    const apparentTemperatures = models.map((model) => model.apparentTemperature).filter(Number.isFinite);
    const humidities = models.map((model) => model.humidity).filter(Number.isFinite);
    const temperature = median(temperatures);
    const apparentTemperature = median(apparentTemperatures);
    const humidity = median(humidities);
    const temperatureSpread = temperatures.length ? Math.max(...temperatures) - Math.min(...temperatures) : null;
    const apparentTemperatureSpread = apparentTemperatures.length
      ? Math.max(...apparentTemperatures) - Math.min(...apparentTemperatures)
      : null;
    const wind = median(models.map((model) => model.wind));
    const gust = maximum(models.map((model) => model.gust));
    const sunAltitude = sunAltitudeAt(date, place);
    const moon = moonAt(date, place);

    const cloudRisk = clamp(cloud + (cloudSpread || 0) * 0.22, 0, 100);
    const rainPenalty = rainModels.length
      ? (rainCount / rainModels.length) * 34 + clamp((precipitationMax || 0) * 24, 0, 26)
      : 8;
    const fogPenalty = Number.isFinite(fogRisk) ? [0, 5, 18, 34][fogRisk] : 4;
    const dewPenalty = !Number.isFinite(dewGap) ? 5 : dewGap < 1 ? 24 : dewGap < 2 ? 17 : dewGap < 4 ? 8 : 0;
    const windPenalty = !Number.isFinite(wind) ? 3 : wind >= 30 ? 23 : wind >= 20 ? 14 : wind >= 12 ? 6 : 0;
    const darknessPenalty = sunAltitude <= -18 ? 0 : sunAltitude <= -12 ? 7 : sunAltitude <= -6 ? 18 : 34;
    const moonPenalty = moon.altitude > 0
      ? moon.illumination * clamp((moon.altitude + 5) / 55, 0, 1) * 18
      : 0;
    const score = Number.isFinite(cloud) ? clamp(
      100 - cloudRisk * 0.7 - rainPenalty - fogPenalty - dewPenalty - windPenalty - darknessPenalty - moonPenalty,
      0,
      100,
    ) : null;

    return {
      date,
      models,
      cloud,
      cloudLow,
      cloudMid,
      cloudHigh,
      cloudSpread,
      clearCount,
      cloudModelCount: cloudModels.length,
      rainCount,
      rainModelCount: rainModels.length,
      precipitationMax,
      fogCount,
      fogModelCount: fogModels.length,
      fogRisk,
      visibilityMin,
      dewGap,
      temperature,
      apparentTemperature,
      humidity,
      temperatureSpread,
      apparentTemperatureSpread,
      condition: combinedWeatherCondition(models),
      wind,
      gust,
      sunAltitude,
      moon,
      score,
    };
  }

  function modelFogRisk(model) {
    const hasFogCover = Number.isFinite(model.fogCover);
    const hasVisibility = Number.isFinite(model.visibility);
    if (!hasFogCover && !hasVisibility) return null;
    if ((hasFogCover && model.fogCover >= 65) || (hasVisibility && model.visibility <= 1000)) return 3;
    if ((hasFogCover && model.fogCover >= 30) || (hasVisibility && model.visibility <= 3000)) return 2;
    if ((hasFogCover && model.fogCover >= 10) || (hasVisibility && model.visibility <= 7000)) return 1;
    return 0;
  }

  function weatherCodeCondition(code) {
    if (!Number.isFinite(code)) return null;
    if (code === 0) return { id: "clear", label: L("jasno", "clear"), color: COLORS.excellent, severity: 0 };
    if (code <= 2) return { id: "partly-cloudy", label: L("polojasno", "partly cloudy"), color: COLORS.good, severity: 1 };
    if (code === 3) return { id: "cloudy", label: L("zataženo", "overcast"), color: COLORS.fair, severity: 2 };
    if (code === 45 || code === 48) return { id: "fog", label: L("mlha", "fog"), color: COLORS.fair, severity: 4 };
    if (code >= 51 && code <= 57) return { id: "drizzle", label: L("mrholení", "drizzle"), color: COLORS.fair, severity: 5 };
    if (code >= 61 && code <= 67) return { id: "rain", label: L("déšť", "rain"), color: COLORS.poor, severity: 7 };
    if (code >= 71 && code <= 77) return { id: "snow", label: L("sněžení", "snow"), color: COLORS.cold, severity: 7 };
    if (code >= 80 && code <= 82) return { id: "showers", label: L("přeháňky", "showers"), color: COLORS.poor, severity: 6 };
    if (code >= 85 && code <= 86) return { id: "snow-showers", label: L("sněhové přeháňky", "snow showers"), color: COLORS.cold, severity: 7 };
    if (code >= 95) return { id: "storm", label: L("bouřky", "storms"), color: COLORS.poor, severity: 9 };
    return null;
  }

  function modelWeatherCondition(model) {
    const coded = weatherCodeCondition(model.weatherCode);
    if (coded) return coded;
    if (Number.isFinite(model.precipitation) && model.precipitation >= 0.05) {
      return { id: "rain", label: L("déšť", "rain"), color: COLORS.poor, severity: 7 };
    }
    const fogRisk = modelFogRisk(model);
    if (Number.isFinite(fogRisk) && fogRisk >= 2) {
      return { id: "fog", label: L("mlha", "fog"), color: COLORS.fair, severity: 4 };
    }
    if (!Number.isFinite(model.cloud)) return null;
    if (model.cloud <= 20) return { id: "clear", label: L("jasno", "clear"), color: COLORS.excellent, severity: 0 };
    if (model.cloud <= 65) return { id: "partly-cloudy", label: L("polojasno", "partly cloudy"), color: COLORS.good, severity: 1 };
    return { id: "cloudy", label: L("zataženo", "overcast"), color: COLORS.fair, severity: 2 };
  }

  function mostCommonCondition(conditions) {
    const groups = new Map();
    conditions.filter(Boolean).forEach((condition) => {
      const group = groups.get(condition.id) || { ...condition, count: 0 };
      group.count += 1;
      groups.set(condition.id, group);
    });
    return [...groups.values()].sort((left, right) => right.count - left.count || right.severity - left.severity)[0] || null;
  }

  function combinedWeatherCondition(models) {
    return mostCommonCondition(models.map(modelWeatherCondition)) || {
      id: "unknown",
      label: L("bez dat", "no data"),
      color: COLORS.muted,
      severity: -1,
      count: 0,
    };
  }

  function hoursForNight(key) {
    const rows = forecastState.forecast?.rows || [];
    return forecastState.kind === "general"
      ? rows.filter((row) => dateKeyAtLocation(row.date) === key)
      : rows.filter((row) => row.sunAltitude < -0.833 && nightKeyForDate(row.date) === key);
  }

  function getSelectedNight() {
    const key = forecastState.nightKeys[forecastState.nightIndex];
    return { key, hours: hoursForNight(key) };
  }

  function renderForecastRefreshNote() {
    const failed = Boolean(forecastState.error && forecastState.forecast && forecastState.fetchedAt);
    if (!failed) {
      forecastElements.refreshNote.textContent = "";
      return;
    }
    const sameDay = dateKeyAtLocation(forecastState.fetchedAt) === dateKeyAtLocation(new Date());
    const time = sameDay ? formatTime(forecastState.fetchedAt) : formatDateTime(forecastState.fetchedAt);
    forecastElements.refreshNote.textContent = L(`Obnovení se nepovedlo, platí předpověď z ${time}.`, `Refresh failed, showing the forecast from ${time}.`);
  }

  function renderForecast() {
    const place = getSelectedPlace();
    forecastElements.kicker.textContent = forecastState.kind === "general" ? L("Obecná předpověď", "General forecast") : L("Pozorovací podmínky", "Observing conditions");
    forecastElements.title.textContent = locationManager?.formatPlace(place, true) || place.name;
    renderNightTabs();
    renderForecastRefreshNote();
    const night = getSelectedNight();

    if (forecastState.outsideCoverage) {
      forecastElements.matrix.dataset.error = "outside-czech-weather-area";
      renderForecastPlaceholder(OUTSIDE_CZECH_MESSAGE, true);
      forecastElements.verdict.textContent = L("Mimo oblast Česka", "Outside Czechia");
      forecastElements.status.textContent = L("Předpověď pouze pro Česko", "Forecast for Czechia only");
      return;
    }
    if (forecastState.loading && !forecastState.forecast) {
      renderForecastPlaceholder(L("Načítám pět předpovědních modelů…", "Loading five forecast models…"));
      return;
    }
    if (!forecastState.forecast) {
      forecastElements.matrix.dataset.error = forecastState.error?.message || "Bez dat předpovědi";
      renderForecastPlaceholder(L("Předpověď se nepodařilo načíst. Zkus ji obnovit.", "The forecast could not be loaded. Try refreshing it."), true);
      return;
    }
    delete forecastElements.matrix.dataset.error;
    if (!night.hours.length) {
      renderForecastPlaceholder(forecastState.kind === "general"
        ? L("Pro tento den zatím nejsou dostupná hodinová data.", "No hourly data for this day yet.")
        : L("Pro tuto noc zatím nejsou dostupná hodinová data.", "No hourly data for this night yet."), true);
      return;
    }

    const bestWindow = findBestWindow(night.hours);
    renderForecastSummary(night, bestWindow);
    renderForecastMatrix(night);
    const modelCount = maximum(night.hours.map((hour) => hour.cloudModelCount)) || 0;
    const modelWord = plural(modelCount, ["model", "modely", "modelů"], ["model", "models"]);
    forecastElements.status.textContent = `${modelCount} ${modelWord} · ${night.hours.length} ${L("hodin", plural(night.hours.length, [], ["hour", "hours"]))}`;
    forecastElements.updated.textContent = forecastState.fetchedAt
      ? L(`Aktualizováno ${formatDateTime(forecastState.fetchedAt)}`, `Updated ${formatDateTime(forecastState.fetchedAt)}`)
      : "--";
  }

  function renderNightTabs() {
    const hadFocus = forecastElements.nightTabs.contains(document.activeElement);
    forecastElements.nightTabs.replaceChildren();
    forecastElements.nightTabs.setAttribute(
      "aria-label",
      forecastState.kind === "general" ? L("Den předpovědi", "Forecast day") : L("Pozorovací noc", "Observing night"),
    );
    const today = dateKeyAtLocation(new Date());
    const yesterday = addDaysToKey(today, -1);
    const tomorrow = addDaysToKey(today, 1);
    forecastState.nightKeys.forEach((key, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `night-tab${index === forecastState.nightIndex ? " is-active" : ""}`;
      button.role = "tab";
      button.setAttribute("aria-selected", String(index === forecastState.nightIndex));
      const label = forecastState.kind === "general"
        ? index === 0 ? L("Dnes", "Today") : index === 1 ? L("Zítra", "Tomorrow") : weekdayForKey(key)
        : key === yesterday ? L("Probíhající noc", "Current night") : key === today ? L("Dnešní noc", "Tonight") : key === tomorrow ? L("Zítřejší noc", "Tomorrow night") : weekdayForKey(key);
      button.innerHTML = `<strong>${label}</strong><span>${shortDateForKey(key)}</span>`;
      const score = forecastState.kind === "astronomy" ? findBestWindow(hoursForNight(key))?.score : null;
      if (Number.isFinite(score)) {
        const rating = document.createElement("b");
        rating.textContent = shortScoreLabel(score);
        rating.style.color = colorForScore(score);
        button.lastElementChild.append(" · ", rating);
      }
      button.addEventListener("click", () => {
        forecastState.nightIndex = index;
        renderForecast();
      });
      forecastElements.nightTabs.append(button);
    });
    const active = forecastElements.nightTabs.children[forecastState.nightIndex];
    if (hadFocus) active?.focus({ preventScroll: true });
    revealNightTab(active);
  }

  // Posouvá jen pruh nocí; scrollIntoView by hýbalo celou stránkou.
  function revealNightTab(tab) {
    if (!tab) return;
    const strip = forecastElements.nightTabs.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    if (rect.left < strip.left) forecastElements.nightTabs.scrollLeft -= strip.left - rect.left;
    else if (rect.right > strip.right) forecastElements.nightTabs.scrollLeft += rect.right - strip.right;
  }

  function renderForecastPlaceholder(message, isError = false) {
    forecastElements.summaryDate.textContent = fullDateForKey(forecastState.nightKeys[forecastState.nightIndex]);
    forecastElements.verdict.textContent = isError
      ? L("Data nejsou dostupná", "No data available")
      : forecastState.kind === "general" ? L("Počítám počasí", "Working out the weather") : L("Počítám oblohu", "Working out the sky");
    forecastElements.verdict.style.color = "";
    forecastElements.summaryLine.textContent = message;
    setForecastSummaryLabels();
    forecastElements.bestWindow.textContent = "--";
    forecastElements.agreement.textContent = "--";
    forecastElements.darkness.textContent = "--";
    forecastElements.moon.textContent = "--";
    forecastElements.status.textContent = forecastState.loading ? L("Načítám", "Loading") : "Open-Meteo";
    forecastElements.updated.textContent = "--";
    forecastElements.matrix.style.setProperty("--forecast-hours", "1");
    forecastElements.matrix.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "forecast-error";
    empty.textContent = message;
    forecastElements.matrix.append(empty);
  }

  function riskSummary(hours, countKey, totalKey, label, clearLabel) {
    const available = hours.filter((hour) => hour[totalKey] > 0);
    if (!available.length) return L(`${label} – bez dat`, `${label}: no data`);
    const peak = available.reduce((best, hour) =>
      hour[countKey] / hour[totalKey] > best[countKey] / best[totalKey] ? hour : best);
    if (peak[countKey]) return L(`${label} podle ${peak[countKey]}/${peak[totalKey]} modelů`, `${label} in ${peak[countKey]}/${peak[totalKey]} models`);
    return available.length === hours.length ? clearLabel : L(`${clearLabel} v dostupných hodinách`, `${clearLabel} in the hours available`);
  }

  function renderForecastSummary(night, bestWindow) {
    if (forecastState.kind === "general") {
      renderGeneralForecastSummary(night);
      return;
    }
    setForecastSummaryLabels();
    const remainingHours = night.hours.filter((hour) => hour.date.getTime() + 3600000 > Date.now());
    const score = bestWindow?.score ?? null;
    // Ve slabé noci se žádné okno nenabízí a souhrn pak popisuje celou noc.
    const usableWindow = Number.isFinite(score) && score >= 35 ? bestWindow : null;
    const hours = usableWindow?.hours || (remainingHours.length ? remainingHours : night.hours);
    const windowText = usableWindow
      ? `${formatTime(usableWindow.start)}–${formatTime(usableWindow.end)}`
      : null;
    const periodText = windowText || (hours.length < night.hours.length ? L("Zbytek noci", "Rest of the night") : L("Celá noc", "Whole night"));
    const details = [
      riskSummary(hours, "rainCount", "rainModelCount", L("srážky", "precipitation"), L("bez srážek", "no precipitation")),
      riskSummary(hours, "fogCount", "fogModelCount", L("mlha", "fog"), L("bez mlhy", "no fog")),
      dewSummary(minimum(hours.map((hour) => hour.dewGap))),
    ];

    forecastElements.summaryDate.textContent = fullDateForKey(night.key);
    forecastElements.verdict.textContent = verdictForScore(score);
    forecastElements.verdict.style.color = colorForScore(score);
    forecastElements.summaryLine.textContent = `${periodText}: ${details.join(" · ")}`;
    forecastElements.bestWindow.textContent = windowText || (bestWindow ? L("žádné vhodné", "None suitable") : "--");
    forecastElements.agreement.textContent = modelAgreement(hours);
    forecastElements.darkness.textContent = darknessWindow(night.hours);
    forecastElements.moon.textContent = moonSummary(hours, Boolean(usableWindow));
  }

  function moonSummary(hours, inWindow) {
    const middleHour = hours[Math.floor(hours.length / 2)];
    if (!middleHour) return "--";
    const aboveCount = hours.filter((hour) => hour.moon.altitude > 0).length;
    const position = inWindow
      ? aboveCount === 0 ? L("v okně pod obzorem", "below the horizon during the window") : aboveCount === hours.length ? L("v okně nad obzorem", "above the horizon during the window") : L("část okna nad obzorem", "above the horizon for part of the window")
      : aboveCount === 0 ? L("celou dobu pod obzorem", "below the horizon throughout") : aboveCount === hours.length ? L("celou dobu nad obzorem", "above the horizon throughout") : L("část noci nad obzorem", "above the horizon for part of the night");
    return `${moonPhaseName(middleHour.moon.age)} · ${percent(middleHour.moon.illumination * 100)} · ${position}`;
  }

  function setForecastSummaryLabels(labels = null) {
    const defaults = forecastState.kind === "general"
      ? { bestWindow: L("Teplota", "Temperature"), agreement: L("Shoda modelů", "Model agreement"), darkness: L("Srážky", "Precipitation"), moon: L("Vítr", "Wind") }
      : { bestWindow: L("Nejlepší okno", "Best window"), agreement: L("Shoda modelů", "Model agreement"), darkness: L("Astronomická tma", "Astronomical darkness"), moon: L("Měsíc", "Moon") };
    const resolved = { ...defaults, ...(labels || {}) };
    forecastElements.bestWindowLabel.textContent = resolved.bestWindow;
    forecastElements.agreementLabel.textContent = resolved.agreement;
    forecastElements.darknessLabel.textContent = resolved.darkness;
    forecastElements.moonLabel.textContent = resolved.moon;
  }

  function relevantGeneralHours(hours) {
    const future = hours.filter((hour) => hour.date.getTime() + 3600000 > Date.now());
    return future.length ? future : hours;
  }

  function formatRange(minimumValue, maximumValue, unit) {
    if (!Number.isFinite(minimumValue) || !Number.isFinite(maximumValue)) return "--";
    const low = Math.round(minimumValue);
    const high = Math.round(maximumValue);
    const suffix = english && unit === "%" ? unit : ` ${unit}`;
    if (low === high) return `${low}${suffix}`;
    // U záporných hodnot by pomlčka splynula se znaménkem.
    return low < 0 ? L(`${low} až ${high}${suffix}`, `${low} to ${high}${suffix}`) : `${low}–${high}${suffix}`;
  }

  function renderGeneralForecastSummary(period) {
    const hours = relevantGeneralHours(period.hours);
    const temperatures = hours.map((hour) => hour.temperature);
    const apparentTemperatures = hours.map((hour) => hour.apparentTemperature);
    const humidities = hours.map((hour) => hour.humidity);
    const condition = mostCommonCondition(hours.map((hour) => hour.condition)) || {
      label: L("bez dat", "no data"),
      color: COLORS.muted,
    };
    const maxRain = maximum(hours.map((hour) => hour.precipitationMax));
    const maxRainModels = maximum(hours.map((hour) => hour.rainCount)) || 0;
    const rainModelCount = maximum(hours.map((hour) => hour.rainModelCount)) || 0;
    const maxWind = maximum(hours.map((hour) => hour.wind));
    const maxGust = maximum(hours.map((hour) => hour.gust));
    const spread = median(hours.map((hour) => hour.temperatureSpread));
    const cloud = average(hours.map((hour) => hour.cloud));

    setForecastSummaryLabels({
      bestWindow: L("Teplota", "Temperature"),
      agreement: L("Shoda modelů", "Model agreement"),
      darkness: L("Srážky", "Precipitation"),
      moon: L("Vítr", "Wind"),
    });
    forecastElements.summaryDate.textContent = fullDateForKey(period.key);
    forecastElements.verdict.textContent = condition.label.charAt(0).toUpperCase() + condition.label.slice(1);
    forecastElements.verdict.style.color = condition.color;
    const periodText = hours.length < period.hours.length ? L("Zbytek dne", "Rest of the day") : L("Celý den", "Whole day");
    forecastElements.summaryLine.textContent = `${periodText}: ${[
      L(`pocitově ${formatRange(minimum(apparentTemperatures), maximum(apparentTemperatures), "°C")}`, `feels like ${formatRange(minimum(apparentTemperatures), maximum(apparentTemperatures), "°C")}`),
      L(`vlhkost ${formatRange(minimum(humidities), maximum(humidities), "%")}`, `humidity ${formatRange(minimum(humidities), maximum(humidities), "%")}`),
      L(`oblačnost průměrně ${roundValue(cloud)} %`, `average cloud cover ${roundValue(cloud)}%`),
    ].join(" · ")}`;
    forecastElements.bestWindow.textContent = formatRange(minimum(temperatures), maximum(temperatures), "°C");
    forecastElements.agreement.textContent = Number.isFinite(spread) ? L(`rozptyl ±${formatDecimal(spread / 2)} °C`, `Spread ±${formatDecimal(spread / 2)} °C`) : "--";
    forecastElements.darkness.textContent = Number.isFinite(maxRain)
      ? L(`${maxRain < 0.05 ? "0" : formatDecimal(maxRain)} mm/h · ${maxRainModels}/${rainModelCount} modelů`, `${maxRain < 0.05 ? "0" : formatDecimal(maxRain)} mm/h · ${maxRainModels}/${rainModelCount} models`)
      : "--";
    forecastElements.moon.textContent = Number.isFinite(maxWind)
      ? L(`max ${Math.round(maxWind)} km/h · náraz ${roundValue(maxGust)} km/h`, `Max ${Math.round(maxWind)} km/h · gusts ${roundValue(maxGust)} km/h`)
      : "--";
  }

  function findBestWindow(hours) {
    const now = Date.now();
    const candidates = hours.filter((hour) => hour.date.getTime() + 3600000 > now && Number.isFinite(hour.score));
    for (let length = Math.min(3, candidates.length); length > 0; length -= 1) {
      let best = null;
      for (let index = 0; index <= candidates.length - length; index += 1) {
        const windowHours = candidates.slice(index, index + length);
        const first = windowHours[0].date.getTime();
        const last = windowHours[length - 1].date.getTime();
        if (last - first !== (length - 1) * 3600000) continue;
        const score = average(windowHours.map((hour) => hour.score));
        if (!best || score > best.score) {
          best = { score, hours: windowHours, start: new Date(Math.max(now, first)), end: new Date(last + 3600000) };
        }
      }
      if (best) return best;
    }
    return null;
  }

  function modelAgreement(hours) {
    const averages = MODEL_LIST.map((model) => {
      const values = hours
        .map((hour) => hour.models.find((item) => item.key === model.key)?.cloud)
        .filter(Number.isFinite);
      return values.length ? { model, cloud: average(values) } : null;
    }).filter(Boolean);
    if (!averages.length) return "--";
    const clear = averages.filter((item) => item.cloud <= 25).length;
    const cloudy = averages.filter((item) => item.cloud >= 70).length;
    if (clear === averages.length) return L(`${clear}/${averages.length} jasno`, `${clear}/${averages.length} clear`);
    if (cloudy === averages.length) return L(`${cloudy}/${averages.length} oblačno`, `${cloudy}/${averages.length} cloudy`);
    return L(`${clear}/${averages.length} jasno`, `${clear}/${averages.length} clear`);
  }

  function darknessWindow(hours) {
    const place = forecastState.forecast.place;
    const minute = 60000;
    const isDark = (time) => sunAltitudeAt(new Date(time), place) <= -18;
    let start = hours[0].date.getTime() - 60 * minute;
    let end = hours[hours.length - 1].date.getTime() + 60 * minute;
    while (start <= end && !isDark(start)) start += minute;
    if (start > end) return L("nenastane", "None");
    while (!isDark(end)) end -= minute;
    return `${formatTime(new Date(start))}–${formatTime(new Date(end))}`;
  }

  function renderForecastMatrix(night) {
    if (!night?.hours?.length) return;
    const hours = night.hours;
    forecastElements.matrix.replaceChildren();
    forecastElements.matrix.style.setProperty("--forecast-hours", String(hours.length));
    appendMatrixHeader(hours, night.key);
    appendMatrixBody(hours);
    positionForecastMatrix(night.key);
  }

  // Po otevření a změně noci, druhu nebo místa začne tabulka aktuální hodinou, jinak posun zůstává.
  function positionForecastMatrix(nightKey) {
    if (forecastElements.forecastView.hidden) return;
    const positionKey = [forecastState.kind, nightKey, forecastState.placeId].join("|");
    if (forecastState.matrixPositionKey === positionKey) return;
    forecastState.matrixPositionKey = positionKey;
    const [corner, ...hourCells] = forecastElements.matrix.querySelectorAll(".forecast-time-cell");
    const current = hourCells.find((cell) => !cell.classList.contains("is-past"));
    forecastElements.matrixScroll.scrollLeft = 0;
    if (current) {
      forecastElements.matrixScroll.scrollLeft = current.getBoundingClientRect().left - corner.getBoundingClientRect().right;
    }
  }

  function appendMatrixBody(hours) {
    if (forecastState.mode === "models") {
      const metricKey = forecastState.modelMetricByKind[forecastState.kind];
      MODEL_LIST.forEach((model, index) => {
        appendMatrixRow(
          model.label,
          model.detail,
          hours.map((hour) => modelMetricCell(hour, model.key, metricKey)),
          index === MODEL_LIST.length - 1,
        );
      });
      return;
    }

    const rows = forecastState.kind === "general"
      ? [
        [L("Počasí", "Weather"), L("společný výsledek modelů", "combined model result"), (hour) => generalConditionCell(hour)],
        [L("Teplota", "Temperature"), L("medián · rozptyl modelů", "median · model spread"), (hour) => temperatureCell(hour)],
        [L("Pocitová", "Feels like"), L("vítr · vlhkost · slunce", "wind · humidity · sun"), (hour) => apparentTemperatureCell(hour)],
        [L("Srážky", "Precipitation"), L("maximum · počet modelů", "maximum · number of models"), (hour) => rainCell(hour)],
        [L("Mraky", "Cloud"), L("celkem · nízká / střední / vysoká v %", "total · low / mid / high in %"), (hour) => cloudCell(hour)],
        [L("Vítr", "Wind"), L("rychlost · nejsilnější náraz v km/h", "speed · strongest gust in km/h"), (hour) => windCell(hour)],
        [L("Vlhkost", "Humidity"), L("relativní vlhkost ve 2 m", "relative humidity at 2 m"), (hour) => humidityCell(hour)],
      ]
      : [
        [L("Mraky", "Cloud"), L("celkem · nízká / střední / vysoká v %", "total · low / mid / high in %"), (hour) => cloudCell(hour)],
        [L("Déšť", "Rain"), L("maximum · počet modelů", "maximum · number of models"), (hour) => rainCell(hour)],
        [L("Mlha", "Fog"), L("riziko · nejhorší dohlednost", "risk · worst visibility"), (hour) => fogCell(hour)],
        [L("Rosa", "Dew"), L("teplota nad rosným bodem", "temperature above dew point"), (hour) => dewCell(hour)],
        [L("Vítr", "Wind"), L("rychlost · nejsilnější náraz v km/h", "speed · strongest gust in km/h"), (hour) => windCell(hour)],
        [L("Tma", "Darkness"), L("astronomický soumrak", "astronomical twilight"), (hour) => darknessCell(hour)],
        [L("Měsíc", "Moon"), L("osvětlení · výška", "illumination · altitude"), (hour) => moonCell(hour)],
      ];
    rows.forEach(([label, detail, factory], index) => {
      appendMatrixRow(label, detail, hours.map(factory), index === rows.length - 1);
    });
  }

  function appendMatrixHeader(hours, key) {
    const corner = createMatrixCell("forecast-corner forecast-time-cell");
    corner.innerHTML = `<strong>${L("Hodina", "Hour")}</strong><small>${shortDateForKey(key)}</small>`;
    forecastElements.matrix.append(corner);
    hours.forEach((hour, index) => {
      const cell = createMatrixCell("forecast-time-cell");
      if (hour.date.getTime() + 3600000 <= Date.now()) cell.classList.add("is-past");
      if (index === hours.length - 1) cell.classList.add("is-last-column");
      const context = forecastState.kind === "general" ? hour.condition.label : shortScoreLabel(hour.score);
      cell.innerHTML = `<strong>${formatTime(hour.date)}</strong><small>${context}</small>`;
      forecastElements.matrix.append(cell);
    });
  }

  function appendMatrixRow(label, detail, cellData, isLastRow) {
    const labelCell = createMatrixCell("forecast-row-label");
    if (isLastRow) labelCell.classList.add("is-last-row");
    labelCell.innerHTML = `<strong>${label}</strong><span>${detail}</span>`;
    forecastElements.matrix.append(labelCell);
    cellData.forEach((data, index) => {
      const cell = createMatrixCell(`forecast-value-cell${data.missing ? " is-missing" : ""}`);
      if (isLastRow) cell.classList.add("is-last-row");
      if (index === cellData.length - 1) cell.classList.add("is-last-column");
      if (data.past) cell.classList.add("is-past");
      cell.style.setProperty("--cell-color", data.color || COLORS.muted);
      cell.title = data.title || `${label}: ${data.primary}`;
      cell.innerHTML = `<strong>${data.primary}</strong><small>${data.secondary}</small>`;
      forecastElements.matrix.append(cell);
    });
  }

  function createMatrixCell(extraClass) {
    const cell = document.createElement("div");
    cell.className = `forecast-cell ${extraClass}`;
    return cell;
  }

  function baseCell(hour, primary, secondary, color, title, missing = false) {
    return {
      primary,
      secondary,
      color,
      title,
      missing,
      past: hour.date.getTime() + 3600000 <= Date.now(),
    };
  }

  function generalConditionCell(hour) {
    const condition = hour.condition;
    if (!condition || condition.id === "unknown") {
      return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Počasí: bez dat", "Weather: no data"), true);
    }
    const modelCount = hour.models.map(modelWeatherCondition).filter(Boolean).length;
    return baseCell(
      hour,
      condition.label,
      L(`${condition.count || 0}/${modelCount} modelů`, `${condition.count || 0}/${modelCount} models`),
      condition.color,
      L(`${condition.label}, shoduje se ${condition.count || 0} z ${modelCount} dostupných modelů`, `${condition.label}, ${condition.count || 0} of ${modelCount} available models agree`),
    );
  }

  function temperatureCell(hour) {
    if (!Number.isFinite(hour.temperature)) {
      return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Teplota: bez dat", "Temperature: no data"), true);
    }
    const spread = Number.isFinite(hour.temperatureSpread) ? `±${formatDecimal(hour.temperatureSpread / 2)} °C` : L("rozptyl --", "spread --");
    return baseCell(
      hour,
      `${Math.round(hour.temperature)} °C`,
      spread,
      colorForTemperature(hour.temperature),
      L(`Teplota ${formatDecimal(hour.temperature)} °C, rozptyl modelů ${spread}`, `Temperature ${formatDecimal(hour.temperature)} °C, model spread ${spread}`),
    );
  }

  function apparentTemperatureCell(hour) {
    if (!Number.isFinite(hour.apparentTemperature)) {
      return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Pocitová teplota: bez dat", "Feels-like temperature: no data"), true);
    }
    const difference = Number.isFinite(hour.temperature)
      ? `${hour.apparentTemperature - hour.temperature >= 0 ? "+" : ""}${formatDecimal(hour.apparentTemperature - hour.temperature)} °C`
      : L("oproti teplotě --", "vs temperature --");
    return baseCell(
      hour,
      `${Math.round(hour.apparentTemperature)} °C`,
      difference,
      colorForTemperature(hour.apparentTemperature),
      L(`Pocitová teplota ${formatDecimal(hour.apparentTemperature)} °C, ${difference} oproti teplotě vzduchu`, `Feels-like temperature ${formatDecimal(hour.apparentTemperature)} °C, ${difference} compared with air temperature`),
    );
  }

  function humidityCell(hour) {
    if (!Number.isFinite(hour.humidity)) {
      return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Vlhkost: bez dat", "Humidity: no data"), true);
    }
    const label = hour.humidity < 35 ? L("sucho", "dry") : hour.humidity <= 75 ? L("běžná", "normal") : hour.humidity <= 90 ? L("vlhko", "humid") : L("velmi vlhko", "very humid");
    const color = hour.humidity <= 75 ? COLORS.good : hour.humidity <= 90 ? COLORS.fair : COLORS.poor;
    return baseCell(hour, percent(hour.humidity), label, color, L(`Relativní vlhkost ${Math.round(hour.humidity)} %, ${label}`, `Relative humidity ${Math.round(hour.humidity)}%, ${label}`));
  }

  function cloudLayersText({ cloudLow, cloudMid, cloudHigh }) {
    return [cloudLow, cloudMid, cloudHigh].map(roundValue).join("/");
  }

  function cloudCell(hour) {
    if (!Number.isFinite(hour.cloud)) return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Mraky: bez dat", "Cloud: no data"), true);
    const layers = cloudLayersText(hour);
    return baseCell(
      hour,
      percent(hour.cloud),
      layers,
      colorForCloud(hour.cloud),
      L(`Mraky ${Math.round(hour.cloud)} %, nízké ${roundValue(hour.cloudLow)} %, střední ${roundValue(hour.cloudMid)} %, vysoké ${roundValue(hour.cloudHigh)} %`, `Cloud ${Math.round(hour.cloud)}%, low ${roundValue(hour.cloudLow)}%, mid ${roundValue(hour.cloudMid)}%, high ${roundValue(hour.cloudHigh)}%`),
    );
  }

  function rainCell(hour) {
    if (!Number.isFinite(hour.precipitationMax)) return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Déšť: bez dat", "Rain: no data"), true);
    const amount = hour.precipitationMax < 0.05 ? "0 mm" : `${formatDecimal(hour.precipitationMax)} mm`;
    return baseCell(
      hour,
      amount,
      L(`${hour.rainCount}/${hour.rainModelCount} modelů`, `${hour.rainCount}/${hour.rainModelCount} models`),
      hour.rainCount === 0 ? COLORS.excellent : hour.precipitationMax < 0.5 ? COLORS.fair : COLORS.poor,
      L(`Maximum srážek ${amount}, srážky ukazuje ${hour.rainCount} z ${hour.rainModelCount} modelů`, `Maximum precipitation ${amount}, shown by ${hour.rainCount} of ${hour.rainModelCount} models`),
    );
  }

  function fogCell(hour) {
    if (!Number.isFinite(hour.fogRisk)) return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Mlha: bez dat", "Fog: no data"), true);
    const labels = [L("bez mlhy", "no fog"), L("opar", "mist"), L("možná", "possible"), L("vysoké", "high risk")];
    const visibility = Number.isFinite(hour.visibilityMin) ? `min ${formatDistance(hour.visibilityMin)}` : `${hour.fogCount}/${hour.fogModelCount}`;
    return baseCell(
      hour,
      labels[hour.fogRisk],
      visibility,
      [COLORS.excellent, COLORS.good, COLORS.fair, COLORS.poor][hour.fogRisk],
      L(`Mlha: ${labels[hour.fogRisk]}, nejhorší dohlednost ${Number.isFinite(hour.visibilityMin) ? formatDistance(hour.visibilityMin) : "neznámá"}`, `Fog: ${labels[hour.fogRisk]}, worst visibility ${Number.isFinite(hour.visibilityMin) ? formatDistance(hour.visibilityMin) : "unknown"}`),
    );
  }

  function dewCell(hour) {
    if (!Number.isFinite(hour.dewGap)) return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Rosa: bez dat", "Dew: no data"), true);
    const label = dewRiskLabel(hour.dewGap);
    return baseCell(
      hour,
      `+${formatDecimal(Math.max(0, hour.dewGap))} °C`,
      label,
      hour.dewGap < 2 ? COLORS.poor : hour.dewGap < 4 ? COLORS.fair : COLORS.excellent,
      L(`Teplota je ${formatDecimal(Math.max(0, hour.dewGap))} °C nad rosným bodem, ${label.toLowerCase()}`, `Temperature is ${formatDecimal(Math.max(0, hour.dewGap))} °C above the dew point, ${label.toLowerCase()}`),
    );
  }

  function windCell(hour) {
    if (!Number.isFinite(hour.wind)) return baseCell(hour, "--", L("bez dat", "no data"), COLORS.muted, L("Vítr: bez dat", "Wind: no data"), true);
    const gust = Number.isFinite(hour.gust) ? L(`náraz ${Math.round(hour.gust)}`, `gusts ${Math.round(hour.gust)}`) : L("náraz --", "gusts --");
    return baseCell(
      hour,
      `${Math.round(hour.wind)} km/h`,
      gust,
      hour.wind < 12 ? COLORS.excellent : hour.wind < 20 ? COLORS.good : hour.wind < 30 ? COLORS.fair : COLORS.poor,
      L(`Vítr ${Math.round(hour.wind)} km/h, ${gust} km/h`, `Wind ${Math.round(hour.wind)} km/h, ${gust} km/h`),
    );
  }

  function darknessCell(hour) {
    const darkness = darknessLabel(hour.sunAltitude);
    return baseCell(
      hour,
      darkness.label,
      L(`Slunce ${Math.round(hour.sunAltitude)}°`, `Sun ${Math.round(hour.sunAltitude)}°`),
      darkness.color,
      L(`${darkness.longLabel}, Slunce ${Math.abs(Math.round(hour.sunAltitude))}° pod obzorem`, `${darkness.longLabel}, Sun ${Math.abs(Math.round(hour.sunAltitude))}° below the horizon`),
    );
  }

  function moonCell(hour) {
    const illumination = Math.round(hour.moon.illumination * 100);
    const above = hour.moon.altitude > 0;
    const secondary = above ? L(`výška ${Math.round(hour.moon.altitude)}°`, `altitude ${Math.round(hour.moon.altitude)}°`) : L("pod obzorem", "below horizon");
    const color = !above ? COLORS.excellent : illumination < 25 ? COLORS.good : illumination < 65 ? COLORS.fair : COLORS.poor;
    return baseCell(hour, percent(illumination), secondary, color, L(`Měsíc ${illumination} %, ${secondary}`, `Moon ${illumination}%, ${secondary}`));
  }

  function modelMetricCell(hour, modelKey, metricKey) {
    const model = hour.models.find((item) => item.key === modelKey);
    if (!model) {
      return baseCell(hour, "--", L("mimo výhled", "out of range"), COLORS.muted, L("Model nemá pro tuto hodinu data", "The model has no data for this hour"), true);
    }

    if (metricKey === "condition") {
      const condition = modelWeatherCondition(model);
      if (!condition) return missingModelMetricCell(hour, model);
      const precipitation = formatModelPrecipitation(model.precipitation);
      return baseCell(hour, condition.label, precipitation, condition.color, L(`${model.label}: ${condition.label}, srážky ${precipitation}`, `${model.label}: ${condition.label}, precipitation ${precipitation}`));
    }

    const cloudMetrics = {
      cloud: [L("celková", "total cloud cover"), model.cloud],
      cloudLow: [L("nízká vrstva", "low cloud"), model.cloudLow],
      cloudMid: [L("střední vrstva", "mid cloud"), model.cloudMid],
      cloudHigh: [L("vysoká vrstva", "high cloud"), model.cloudHigh],
    };
    if (cloudMetrics[metricKey]) {
      const [label, value] = cloudMetrics[metricKey];
      if (!Number.isFinite(value)) return missingModelMetricCell(hour, model);
      const secondary = metricKey === "cloud"
        ? cloudLayersText(model)
        : label;
      return baseCell(hour, percent(value), secondary, colorForCloud(value), L(`${model.label}: ${label} oblačnost ${Math.round(value)} %`, `${model.label}: ${label} ${Math.round(value)}%`));
    }

    if (metricKey === "precipitation") {
      if (!Number.isFinite(model.precipitation)) return missingModelMetricCell(hour, model);
      const amount = formatModelPrecipitation(model.precipitation);
      const color = model.precipitation < 0.05 ? COLORS.excellent : model.precipitation < 0.5 ? COLORS.fair : COLORS.poor;
      return baseCell(hour, amount, model.precipitation < 0.05 ? L("bez srážek", "none") : L("za hodinu", "per hour"), color, L(`${model.label}: srážky ${amount}`, `${model.label}: precipitation ${amount}`));
    }

    if (metricKey === "fogRisk") {
      const risk = modelFogRisk(model);
      if (!Number.isFinite(risk)) return missingModelMetricCell(hour, model);
      const labels = [L("bez mlhy", "no fog"), L("opar", "mist"), L("možná", "possible"), L("vysoké", "high risk")];
      const visibility = Number.isFinite(model.visibility) ? formatDistance(model.visibility) : L("dohlednost --", "visibility --");
      return baseCell(hour, labels[risk], visibility, [COLORS.excellent, COLORS.good, COLORS.fair, COLORS.poor][risk], L(`${model.label}: mlha ${labels[risk]}, dohlednost ${visibility}`, `${model.label}: fog: ${labels[risk]}, ${Number.isFinite(model.visibility) ? "visibility " : ""}${visibility}`));
    }

    if (metricKey === "visibility") {
      if (!Number.isFinite(model.visibility)) return missingModelMetricCell(hour, model);
      const color = model.visibility >= 10000 ? COLORS.excellent : model.visibility >= 5000 ? COLORS.good : model.visibility >= 2000 ? COLORS.fair : COLORS.poor;
      return baseCell(hour, formatDistance(model.visibility), L("dohlednost", "visibility"), color, L(`${model.label}: dohlednost ${formatDistance(model.visibility)}`, `${model.label}: visibility ${formatDistance(model.visibility)}`));
    }

    if (metricKey === "temperature" || metricKey === "apparentTemperature" || metricKey === "dewPoint") {
      const value = model[metricKey];
      if (!Number.isFinite(value)) return missingModelMetricCell(hour, model);
      const labels = { temperature: L("teplota", "temperature"), apparentTemperature: L("pocitová", "feels like"), dewPoint: L("rosný bod", "dew point") };
      let secondary = labels[metricKey];
      if (metricKey === "apparentTemperature" && Number.isFinite(model.temperature)) {
        secondary = L(`${formatSignedValue(value - model.temperature)} proti teplotě`, `${formatSignedValue(value - model.temperature)} vs air`);
      }
      return baseCell(hour, `${formatDecimal(value)} °C`, secondary, colorForTemperature(value), `${model.label}: ${labels[metricKey]} ${formatDecimal(value)} °C`);
    }

    if (metricKey === "humidity") {
      if (!Number.isFinite(model.humidity)) return missingModelMetricCell(hour, model);
      const label = model.humidity <= 75 ? L("běžná", "normal") : model.humidity <= 90 ? L("vlhko", "humid") : L("velmi vlhko", "very humid");
      const color = model.humidity <= 75 ? COLORS.good : model.humidity <= 90 ? COLORS.fair : COLORS.poor;
      return baseCell(hour, percent(model.humidity), label, color, L(`${model.label}: relativní vlhkost ${Math.round(model.humidity)} %`, `${model.label}: relative humidity ${Math.round(model.humidity)}%`));
    }

    if (metricKey === "dewGap") {
      if (!Number.isFinite(model.temperature) || !Number.isFinite(model.dewPoint)) return missingModelMetricCell(hour, model);
      const gap = model.temperature - model.dewPoint;
      const color = gap < 2 ? COLORS.poor : gap < 4 ? COLORS.fair : COLORS.excellent;
      return baseCell(hour, formatSignedValue(gap), dewRiskLabel(gap), color, L(`${model.label}: teplota je ${formatDecimal(gap)} °C nad rosným bodem`, `${model.label}: temperature is ${formatDecimal(gap)} °C above the dew point`));
    }

    if (metricKey === "wind" || metricKey === "gust") {
      const value = model[metricKey];
      if (!Number.isFinite(value)) return missingModelMetricCell(hour, model);
      const label = metricKey === "wind" ? L("rychlost větru", "wind speed") : L("nárazy", "gusts");
      const color = value < 12 ? COLORS.excellent : value < 20 ? COLORS.good : value < 30 ? COLORS.fair : COLORS.poor;
      return baseCell(hour, `${Math.round(value)} km/h`, label, color, `${model.label}: ${label} ${Math.round(value)} km/h`);
    }

    return missingModelMetricCell(hour, model);
  }

  function missingModelMetricCell(hour, model) {
    return baseCell(hour, "--", L("mimo výhled", "out of range"), COLORS.muted, L(`${model.label}: pro tuto hodinu nejsou dostupná data`, `${model.label}: no data for this hour`), true);
  }

  function formatModelPrecipitation(value) {
    if (!Number.isFinite(value) || value < 0.05) return "0 mm";
    return `${formatDecimal(value)} mm`;
  }

  function formatSignedValue(value) {
    return `${value >= 0 ? "+" : ""}${formatDecimal(value)} °C`;
  }

  function updateForecastLoading() {
    forecastElements.refreshButton.disabled = forecastState.loading || forecastState.outsideCoverage;
    forecastElements.refreshButton.classList.toggle("is-loading", forecastState.loading);
  }

  function forecastCacheKey(place) {
    return `astroAtlas.forecast.v3.${place.id}.${place.lat}.${place.lon}`;
  }

  function readForecastCache(place) {
    try {
      const raw = localStorage.getItem(forecastCacheKey(place));
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached.fetchedAt || Date.now() - cached.fetchedAt > CACHE_TTL) return null;
      return cached;
    } catch {
      return null;
    }
  }

  function writeForecastCache(place, data, fetchedAt) {
    try {
      localStorage.setItem(
        forecastCacheKey(place),
        JSON.stringify({ fetchedAt: fetchedAt.getTime(), data }),
      );
    } catch {
      // The live forecast still works when browser storage is unavailable.
    }
  }

  function getForecastTimeZone() {
    return forecastState.forecast?.timeZone || forecastState.timeZone || DEFAULT_TIME_ZONE;
  }

  const datePartFormatters = new Map();

  function datePartsAtLocation(date) {
    const timeZone = getForecastTimeZone();
    if (!datePartFormatters.has(timeZone)) datePartFormatters.set(timeZone, new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }));
    const parts = datePartFormatters.get(timeZone).formatToParts(date);
    return Object.fromEntries(parts.map((part) => [part.type, part.value]));
  }

  function dateKeyAtLocation(date) {
    const parts = datePartsAtLocation(date);
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function nightKeyForDate(date) {
    const parts = datePartsAtLocation(date);
    const key = `${parts.year}-${parts.month}-${parts.day}`;
    return Number(parts.hour) < 12 ? addDaysToKey(key, -1) : key;
  }

  function addDaysToKey(key, amount) {
    const [year, month, day] = key.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + amount, 12));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }

  function keyAsDate(key) {
    return new Date(`${key}T12:00:00Z`);
  }

  function shortDateForKey(key) {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: L("numeric", "short"), timeZone: "UTC" }).format(keyAsDate(key));
  }

  function fullDateForKey(key) {
    return new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(keyAsDate(key));
  }

  function weekdayForKey(key) {
    const value = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(keyAsDate(key));
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function formatTime(date) {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: getForecastTimeZone() }).format(date);
  }

  function formatDateTime(date) {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: L("numeric", "short"), hour: "2-digit", minute: "2-digit", timeZone: getForecastTimeZone() }).format(date);
  }

  function formatDecimal(value, digits = 1) {
    return L(value.toFixed(digits).replace(".", ","), value.toFixed(digits));
  }

  function percent(value) {
    return L(`${Math.round(value)} %`, `${Math.round(value)}%`);
  }

  function formatDistance(metres) {
    if (metres < 1000) return `${Math.round(metres / 100) * 100} m`;
    return `${formatDecimal(metres / 1000, metres < 10000 ? 1 : 0)} km`;
  }

  function roundValue(value) {
    return Number.isFinite(value) ? Math.round(value) : "--";
  }

  function dewRiskLabel(gap) {
    if (!Number.isFinite(gap)) return L("riziko neznámé", "risk unknown");
    if (gap < 2) return L("vysoké riziko", "high risk");
    if (gap < 4) return L("pozor na rosu", "some risk");
    return L("nízké riziko", "low risk");
  }

  function dewSummary(gap) {
    if (!Number.isFinite(gap)) return L("rosa neznámá", "dew unknown");
    if (gap < 2) return L("vysoké riziko rosy", "high dew risk");
    if (gap < 4) return L("možná rosa", "dew possible");
    return L("nízké riziko rosy", "low dew risk");
  }

  function darknessLabel(altitude) {
    if (altitude <= -18) return { label: "astro", longLabel: L("astronomická tma", "astronomical darkness"), color: COLORS.dark };
    if (altitude <= -12) return { label: L("nautická", "nautical"), longLabel: L("nautický soumrak", "nautical twilight"), color: COLORS.good };
    if (altitude <= -6) return { label: L("civilní", "civil"), longLabel: L("civilní soumrak", "civil twilight"), color: COLORS.fair };
    return { label: L("soumrak", "twilight"), longLabel: L("Slunce těsně pod obzorem", "Sun just below the horizon"), color: COLORS.poor };
  }

  function colorForCloud(cloud) {
    if (!Number.isFinite(cloud)) return COLORS.muted;
    if (cloud <= 20) return COLORS.excellent;
    if (cloud <= 45) return COLORS.good;
    if (cloud <= 70) return COLORS.fair;
    return COLORS.poor;
  }

  function colorForTemperature(temperature) {
    if (!Number.isFinite(temperature)) return COLORS.muted;
    if (temperature < 5) return COLORS.cold;
    if (temperature < 22) return COLORS.good;
    if (temperature < 29) return COLORS.warm;
    return COLORS.poor;
  }

  function colorForScore(score) {
    if (!Number.isFinite(score)) return COLORS.muted;
    if (score >= 75) return COLORS.excellent;
    if (score >= 55) return COLORS.good;
    if (score >= 35) return COLORS.fair;
    return COLORS.poor;
  }

  function verdictForScore(score) {
    if (!Number.isFinite(score)) return L("Nedostatek dat", "Not enough data");
    if (score >= 75) return L("Výborné podmínky", "Excellent conditions");
    if (score >= 55) return L("Dobré podmínky", "Good conditions");
    if (score >= 35) return L("Proměnlivé podmínky", "Mixed conditions");
    if (score >= 20) return L("Slabé podmínky", "Poor conditions");
    return L("Nevhodné podmínky", "Unsuitable conditions");
  }

  // Stejné stupně jako verdictForScore, jen jedním slovem.
  function shortScoreLabel(score) {
    if (!Number.isFinite(score)) return L("bez dat", "no data");
    if (score >= 75) return L("výborné", "excellent");
    if (score >= 55) return L("dobré", "good");
    if (score >= 35) return L("proměnlivé", "mixed");
    if (score >= 20) return L("slabé", "poor");
    return L("nevhodné", "unsuitable");
  }

  function median(values) {
    const usable = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!usable.length) return null;
    const middle = Math.floor(usable.length / 2);
    return usable.length % 2 ? usable[middle] : (usable[middle - 1] + usable[middle]) / 2;
  }

  function average(values) {
    const usable = values.filter(Number.isFinite);
    return usable.length ? usable.reduce((sum, value) => sum + value, 0) / usable.length : null;
  }

  function maximum(values) {
    const usable = values.filter(Number.isFinite);
    return usable.length ? Math.max(...usable) : null;
  }

  function minimum(values) {
    const usable = values.filter(Number.isFinite);
    return usable.length ? Math.min(...usable) : null;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Compact solar and lunar ephemerides reused from the original local astronomy widget.
  function sunEquatorial(date) {
    const days = julianDay(date) - 2451545.0;
    const anomaly = normalizeDegrees(357.529 + 0.98560028 * days);
    const meanLongitude = normalizeDegrees(280.459 + 0.98564736 * days);
    const longitude = normalizeDegrees(meanLongitude + 1.915 * sinDeg(anomaly) + 0.02 * sinDeg(2 * anomaly));
    const obliquity = 23.439 - 0.00000036 * days;
    return {
      raDeg: normalizeDegrees(radToDeg(Math.atan2(cosDeg(obliquity) * sinDeg(longitude), cosDeg(longitude)))),
      decDeg: radToDeg(Math.asin(sinDeg(obliquity) * sinDeg(longitude))),
    };
  }

  function moonEquatorial(date) {
    const days = julianDay(date) - 2451543.5;
    const node = normalizeDegrees(125.1228 - 0.0529538083 * days);
    const inclination = 5.1454;
    const periapsis = normalizeDegrees(318.0634 + 0.1643573223 * days);
    const axis = 60.2666;
    const eccentricity = 0.0549;
    const anomaly = normalizeDegrees(115.3654 + 13.0649929509 * days);
    const eccentricAnomaly = solveKepler(anomaly, eccentricity);
    const xv = axis * (Math.cos(eccentricAnomaly) - eccentricity);
    const yv = axis * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly);
    const trueAnomaly = Math.atan2(yv, xv);
    const radius = Math.sqrt(xv * xv + yv * yv);
    const nodeRad = degToRad(node);
    const inclinationRad = degToRad(inclination);
    const periapsisRad = degToRad(periapsis);
    const x = radius * (Math.cos(nodeRad) * Math.cos(trueAnomaly + periapsisRad) - Math.sin(nodeRad) * Math.sin(trueAnomaly + periapsisRad) * Math.cos(inclinationRad));
    const y = radius * (Math.sin(nodeRad) * Math.cos(trueAnomaly + periapsisRad) + Math.cos(nodeRad) * Math.sin(trueAnomaly + periapsisRad) * Math.cos(inclinationRad));
    const z = radius * Math.sin(trueAnomaly + periapsisRad) * Math.sin(inclinationRad);
    return eclipticToEquatorial(x, y, z, days);
  }

  function moonAt(date, place) {
    const moon = moonEquatorial(date);
    const sun = sunEquatorial(date);
    const elongation = angularDistance(moon.raDeg, moon.decDeg, sun.raDeg, sun.decDeg);
    return {
      illumination: (1 - cosDeg(elongation)) / 2,
      altitude: equatorialAltitude(moon.raDeg, moon.decDeg, date, place),
      age: positiveModulo((date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000, 29.530588853),
    };
  }

  function sunAltitudeAt(date, place) {
    const sun = sunEquatorial(date);
    return equatorialAltitude(sun.raDeg, sun.decDeg, date, place);
  }

  function equatorialAltitude(raDeg, decDeg, date, place) {
    const latitude = degToRad(place.lat);
    const declination = degToRad(decDeg);
    const hourAngle = degToRad(normalizeSignedDegrees(greenwichSiderealDegrees(date) + place.lon - raDeg));
    const sinAltitude = Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle);
    return radToDeg(Math.asin(clamp(sinAltitude, -1, 1)));
  }

  function eclipticToEquatorial(x, y, z, days) {
    const obliquity = degToRad(23.4393 - 3.563e-7 * days);
    const equatorialY = y * Math.cos(obliquity) - z * Math.sin(obliquity);
    const equatorialZ = y * Math.sin(obliquity) + z * Math.cos(obliquity);
    return {
      raDeg: normalizeDegrees(radToDeg(Math.atan2(equatorialY, x))),
      decDeg: radToDeg(Math.atan2(equatorialZ, Math.sqrt(x * x + equatorialY * equatorialY))),
    };
  }

  function solveKepler(meanAnomalyDeg, eccentricity) {
    const meanAnomaly = degToRad(meanAnomalyDeg);
    let eccentricAnomaly = meanAnomaly + eccentricity * Math.sin(meanAnomaly) * (1 + eccentricity * Math.cos(meanAnomaly));
    for (let index = 0; index < 8; index += 1) {
      eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly) / (1 - eccentricity * Math.cos(eccentricAnomaly));
    }
    return eccentricAnomaly;
  }

  function angularDistance(ra1, dec1, ra2, dec2) {
    const cosine = sinDeg(dec1) * sinDeg(dec2) + cosDeg(dec1) * cosDeg(dec2) * cosDeg(ra1 - ra2);
    return radToDeg(Math.acos(clamp(cosine, -1, 1)));
  }

  function moonPhaseName(age) {
    if (age < 1.84566) return L("nov", "New moon");
    if (age < 5.53699) return L("dorůstající srpek", "Waxing crescent");
    if (age < 9.22831) return L("první čtvrť", "First quarter");
    if (age < 12.91963) return L("dorůstající", "Waxing gibbous");
    if (age < 16.61096) return L("úplněk", "Full moon");
    if (age < 20.30228) return L("ubývající", "Waning gibbous");
    if (age < 23.99361) return L("poslední čtvrť", "Last quarter");
    if (age < 27.68493) return L("ubývající srpek", "Waning crescent");
    return L("nov", "New moon");
  }

  function julianDay(date) {
    return date.getTime() / 86400000 + 2440587.5;
  }

  function greenwichSiderealDegrees(date) {
    const julian = julianDay(date);
    const centuries = (julian - 2451545.0) / 36525;
    return normalizeDegrees(280.46061837 + 360.98564736629 * (julian - 2451545.0) + 0.000387933 * centuries * centuries - centuries * centuries * centuries / 38710000);
  }

  function normalizeDegrees(value) {
    return ((value % 360) + 360) % 360;
  }

  function normalizeSignedDegrees(value) {
    return ((value + 180) % 360 + 360) % 360 - 180;
  }

  function positiveModulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function degToRad(value) {
    return value * Math.PI / 180;
  }

  function radToDeg(value) {
    return value * 180 / Math.PI;
  }

  function sinDeg(value) {
    return Math.sin(degToRad(value));
  }

  function cosDeg(value) {
    return Math.cos(degToRad(value));
  }
})();
