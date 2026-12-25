(function attachCatalogNames(globalScope) {
  "use strict";

  // České názvy podle targetId z data/catalog.json. První je hlavní název, další slouží jen k hledání.
  // null místo hlavního názvu: zavedený český název jistý není, cíl se zobrazí jen označením.
  const CZECH_NAMES = Object.freeze({
    B033: ["Koňská hlava", "Mlhovina Koňská hlava"],
    C009: [null, "Mlhovina Jeskyně"],
    C014: ["Dvojitá hvězdokupa", "Chí a h Persei"],
    C041: ["Hyády"],
    C099: ["Uhelný pytel"],
    Cl399: ["Ramínko", "Ramínko na šaty"],
    "ESO056-115": ["Velký Magellanův oblak", "Velké Magellanovo mračno"],
    "ESO097-013": ["Galaxie v Kružítku"],
    "ESO351-030": ["Trpasličí galaxie v Sochaři"],
    "ESO356-004": ["Trpasličí galaxie v Peci"],
    IC0349: [null, "Barnardova mlhovina u Merope"],
    IC0405: [null, "Plamenná hvězda", "Planoucí hvězda", "Hořící hvězda"],
    IC0410: [null, "Mlhovina Pulci"],
    IC0434: [null, "Koňská hlava"],
    IC0443: ["Mlhovina Medúza"],
    IC1396: ["Mlhovina Sloní chobot", "Sloní trubka"],
    IC1805: ["Mlhovina Srdce"],
    IC1848: ["Mlhovina Duše"],
    IC2177: ["Mlhovina Racek"],
    IC2602: ["Jižní Plejády"],
    IC2944: [null, "Mlhovina Běžící kuře"],
    IC4604: ["Rho Ophiuchi"],
    IC4628: [null, "Mlhovina Kreveta"],
    IC4703: ["Orlí mlhovina"],
    IC5070: ["Mlhovina Pelikán"],
    IC5146: ["Mlhovina Kokon", "Zámotek"],
    Mel022: ["Plejády", "Kuřátka"],
    NGC0104: ["47 Tucanae"],
    NGC0224: ["Galaxie v Andromedě", "Andromeda"],
    NGC0253: ["Galaxie v Sochaři"],
    NGC0281: ["Mlhovina Pacman"],
    NGC0292: ["Malý Magellanův oblak", "Malé Magellanovo mračno"],
    NGC0457: [null, "Sova", "E.T."],
    NGC0598: ["Galaxie v Trojúhelníku"],
    NGC0650: ["Malá činka"],
    NGC0869: ["h Persei", "Dvojitá hvězdokupa"],
    NGC0884: ["chí Persei", "Dvojitá hvězdokupa"],
    NGC1275: ["Perseus A"],
    NGC1316: ["Fornax A"],
    NGC1317: ["Fornax B"],
    NGC1432: ["Mlhovina Maia"],
    NGC1435: ["Mlhovina Merope"],
    NGC1499: ["Mlhovina Kalifornie"],
    NGC1555: ["Hindova proměnná mlhovina"],
    NGC1909: ["Hlava čarodějnice"],
    NGC1952: ["Krabí mlhovina"],
    NGC1976: ["Velká mlhovina v Orionu"],
    NGC1977: ["Mlhovina Běžící muž"],
    NGC1982: [null, "De Mairanova mlhovina"],
    NGC2070: ["Mlhovina Tarantule"],
    NGC2174: ["Mlhovina Opičí hlava"],
    NGC2237: ["Mlhovina Rosetta", "Rozeta", "Růžice"],
    NGC2238: ["Mlhovina Rosetta", "Rozeta", "Růžice"],
    NGC2246: ["Mlhovina Rosetta", "Rozeta", "Růžice"],
    NGC2261: ["Hubbleova proměnná mlhovina"],
    NGC2264: ["Vánoční stromek", "Vánoční stromeček", "Mlhovina Kužel"],
    NGC2359: ["Thorova helma", "Thorova přilba"],
    NGC2392: ["Mlhovina Eskymák"],
    NGC2632: ["Jesličky", "Včelí úl"],
    NGC2736: ["Mlhovina Tužka"],
    NGC3031: ["Bodeho galaxie"],
    NGC3034: ["Doutníková galaxie", "Doutník"],
    NGC3115: ["Galaxie Vřeteno"],
    NGC3132: ["Jižní prstencová mlhovina"],
    NGC3242: [null, "Jupiterův duch", "Duch Jupiteru"],
    NGC3372: ["Mlhovina Carina", "Mlhovina v Lodním kýlu", "Eta Carinae"],
    NGC3576: [null, "Socha Svobody"],
    NGC3587: ["Soví mlhovina", "Sova"],
    NGC4038: ["Galaxie Tykadla", "Antény"],
    NGC4039: ["Galaxie Tykadla", "Antény"],
    NGC4374: [null, "Markarianův řetěz"],
    NGC4406: [null, "Markarianův řetěz"],
    NGC4435: [null, "Oči", "Markarianův řetěz"],
    NGC4438: [null, "Oči", "Markarianův řetěz"],
    NGC4486: ["Virgo A"],
    NGC4565: ["Galaxie Jehla"],
    NGC4567: [null, "Siamská dvojčata", "Motýlí galaxie"],
    NGC4568: [null, "Siamská dvojčata", "Motýlí galaxie"],
    NGC4594: ["Galaxie Sombrero"],
    NGC4631: ["Galaxie Velryba"],
    NGC4651: [null, "Galaxie Deštník"],
    NGC4755: [null, "Klenotnice", "Šperkovnice"],
    NGC4826: ["Galaxie Černé oko"],
    NGC5055: ["Galaxie Slunečnice"],
    NGC5128: ["Centaurus A"],
    NGC5139: ["Omega Centauri"],
    NGC5194: ["Vírová galaxie"],
    NGC5236: ["Jižní Větrník"],
    NGC5457: ["Galaxie Větrník"],
    NGC6205: ["Kulová hvězdokupa v Herkulovi"],
    NGC6302: ["Motýlí mlhovina", "Mlhovina Brouk"],
    NGC6334: ["Mlhovina Kočičí tlapka"],
    NGC6357: [null, "Vojna a mír", "Válka a mír"],
    NGC6405: ["Motýlí hvězdokupa"],
    NGC6475: ["Ptolemaiova hvězdokupa"],
    NGC6514: ["Trifidní mlhovina", "Trojklaná mlhovina"],
    NGC6523: ["Mlhovina Laguna"],
    NGC6537: ["Mlhovina Červený pavouk", "Rudý pavouk"],
    NGC6543: ["Mlhovina Kočičí oko"],
    NGC6611: ["Orlí mlhovina", "Pilíře stvoření"],
    NGC6618: ["Mlhovina Omega", "Labuť", "Podkova"],
    NGC6705: ["Divoká kachna", "Divoké kachny"],
    NGC6720: ["Prstencová mlhovina"],
    NGC6822: ["Barnardova galaxie"],
    NGC6826: [null, "Blikající mlhovina"],
    NGC6853: ["Činka", "Mlhovina Činka"],
    NGC6888: ["Mlhovina Srpek"],
    NGC6946: ["Galaxie Ohňostroj"],
    NGC6960: ["Západní Řasová mlhovina", "Řasy", "Koště čarodějnice"],
    NGC6992: ["Východní Řasová mlhovina", "Řasy"],
    NGC6995: ["Východní Řasová mlhovina", "Řasy"],
    NGC7000: ["Severní Amerika", "Mlhovina Severní Amerika"],
    NGC7009: ["Mlhovina Saturn"],
    NGC7023: ["Mlhovina Iris", "Kosatec"],
    NGC7293: ["Mlhovina Helix", "Hlemýžď"],
    NGC7635: ["Mlhovina Bublina"],
    NGC7662: ["Modrá sněhová koule"],
    PGC000143: ["Wolf-Lundmark-Melotte"],
    PGC029653: ["Sextans A"],
    PGC088608: ["Trpasličí galaxie v Sextantu"],
    UGC05373: ["Sextans B"],
    UGC05470: ["Leo I"],
  });

  // Anglický název je v datech, tady jsou jen výjimky.
  // Data mají někde jen méně známé jméno, zkratku nebo opakované označení (null = zůstane jen označení).
  const ENGLISH_NAMES = Object.freeze({
    Cl399: "Coathanger",
    IC0348: "Omicron Persei Cloud",
    IC2391: "Omicron Velorum Cluster",
    IC2602: "Southern Pleiades",
    IC2944: "Running Chicken Nebula",
    IC4715: "Small Sagittarius Star Cloud",
    NGC0040: "Bow-Tie Nebula",
    NGC0104: "47 Tucanae",
    NGC0253: "Sculptor Galaxy",
    NGC0650: "Little Dumbbell Nebula",
    NGC1333: null,
    NGC1555: "Hind's Variable Nebula",
    NGC1982: "De Mairan's Nebula",
    NGC2070: "Tarantula Nebula",
    NGC2237: "Rosette Nebula",
    NGC2246: "Rosette Nebula",
    NGC2261: "Hubble's Variable Nebula",
    NGC3132: "Southern Ring Nebula",
    NGC4435: "The Eyes",
    NGC4438: "The Eyes",
    NGC4486: "Virgo A",
    NGC4755: "Jewel Box",
    NGC5457: "Pinwheel Galaxy",
    NGC6087: "S Normae Cluster",
    NGC6164: null,
    NGC6165: null,
    NGC6302: "Butterfly Nebula",
    NGC6559: null,
    NGC6618: "Omega Nebula",
    NGC6705: "Wild Duck Cluster",
    NGC6960: "Western Veil Nebula",
    NGC6992: "Eastern Veil Nebula",
    NGC7662: "Blue Snowball Nebula",
  });

  // Popisy z catalog.json (skupiny, typy, záběr, filtr, priorita) anglicky.
  const ENGLISH_LABELS = Object.freeze({
    "Galaxie": "Galaxies",
    "Otevřené hvězdokupy": "Open clusters",
    "Kulové hvězdokupy": "Globular clusters",
    "Planetární mlhoviny": "Planetary nebulae",
    "Mlhoviny": "Nebulae",
    "Hvězdokupy s mlhovinou": "Clusters with nebulae",
    "Ostatní": "Other",
    "otevřená hvězdokupa": "open cluster",
    "kulová hvězdokupa": "globular cluster",
    "emisní mlhovina / H II oblast": "emission nebula / H II region",
    "pozůstatek supernovy": "supernova remnant",
    "galaxie": "galaxy",
    "hvězdokupa s mlhovinou": "cluster with nebula",
    "planetární mlhovina": "planetary nebula",
    "mlhovina": "nebula",
    "hvězdná asociace / hvězdné pole": "stellar association / star field",
    "reflexní mlhovina": "reflection nebula",
    "temná mlhovina": "dark nebula",
    "asterismus / jiné hvězdné seskupení": "asterism / other star group",
    "dvojhvězda": "double star",
    "dvojice galaxií": "galaxy pair",
    "Tele – jeden záběr": "Tele – single frame",
    "Tele – ořez": "Tele – crop",
    "Tele – výrazný ořez": "Tele – tight crop",
    "Tele – 2×2 mozaika": "Tele – 2×2 mosaic",
    "Širokoúhlý / více mozaik": "Wide-angle / several mosaics",
    "Dual-band nebo Astro": "Dual-band or Astro",
    "Astro; dual-band ověřit": "Astro; dual-band to be checked",
    "Ano": "Yes",
    "Ne": "No",
    "Často": "Often",
    "Někdy": "Sometimes",
    "A – výborný": "A – excellent",
    "B – dobrý": "B – good",
    "C – doplňkový": "C – supplementary",
    "Řasová mlhovina": "Veil Nebula",
    "Koňská hlava a Plamen": "Horsehead and Flame",
    "Komplex Orionova meče": "Orion’s Sword complex",
    "Pole M81 a M82": "M81 and M82 field",
    "Roseta": "Rosette",
    "M51 a NGC 5195": "M51 and NGC 5195",
    "Dvojitá hvězdokupa h+χ Persei": "Double Cluster h+χ Persei",
    "Komplex Corona Australis": "Corona Australis complex",
    "Oči v Kupě v Panně": "The Eyes in the Virgo Cluster",
    "Tykadla": "Antennae",
    "Siamská dvojčata": "Siamese Twins",
    "Pulci v IC 410": "Tadpoles in IC 410",
  });

  const NAME_SEPARATOR = " – ";

  // Katalog píše NGC0224, NGC2301 i NGC 281. Na stránce je všude jeden tvar: NGC 224.
  function formatDesignation(value) {
    return String(value || "").replace(/^(NGC|IC|UGC|PGC|ESO|Mel|Cl|B)\s*0*(?=\d)/, "$1 ").replace(/^C0+(?=\d)/, "C");
  }

  function isCzech(language) {
    return !language || String(language).toLowerCase().startsWith("cs");
  }

  // Přeloží popisy cíle, původní zůstanou v sourceLabels pro filtry a hledání.
  function applyLabels(target, czech) {
    const source = target.sourceLabels ??= {
      type: target.objectType?.label,
      group: target.mapGroup?.label,
      framing: target.dwarf3?.framing,
      filter: target.dwarf3?.filter,
      dualBandUse: target.dwarf3?.dualBandUse,
      priority: target.dwarf3?.priority?.label,
      sameFrameGroup: target.sameFrameGroup,
    };
    const label = (key) => (czech ? source[key] : ENGLISH_LABELS[source[key]] || source[key]);
    if (target.objectType) target.objectType.label = label("type");
    if (target.mapGroup) target.mapGroup.label = label("group");
    if (target.dwarf3) {
      for (const key of ["framing", "filter", "dualBandUse"]) target.dwarf3[key] = label(key);
      if (target.dwarf3.priority) target.dwarf3.priority.label = label("priority");
    }
    target.sameFrameGroup = label("sameFrameGroup");
  }

  // Doplní cílům název, souhvězdí a popisy v jazyce stránky. Dá se volat opakovaně, vychází vždy z původních dat.
  function applyNames(targets, language, constellations = []) {
    const czech = isCzech(language);
    const byAbbreviation = new Map(constellations.map((item) => [item.abbreviation, item]));
    for (const target of targets) {
      target.sourceName ??= target.displayName;
      target.constellationCode ??= target.constellation;
      const [sourceDesignation, ...rest] = target.sourceName.split(NAME_SEPARATOR);
      const designation = formatDesignation(sourceDesignation);
      const [czechName, ...aliases] = CZECH_NAMES[target.targetId] || [];
      const englishName = target.targetId in ENGLISH_NAMES ? ENGLISH_NAMES[target.targetId] : rest.join(NAME_SEPARATOR);
      const name = czech ? czechName : englishName;
      target.displayName = [designation, name].filter(Boolean).join(NAME_SEPARATOR);
      target.searchNames = [czechName, ...aliases].filter(Boolean);
      applyLabels(target, czech);
      // Katalog dělí Hada na dvě části Se1 a Se2, na mapě je jen jeden.
      const constellation = byAbbreviation.get(target.constellationCode.replace(/^Se[12]$/, "Ser"));
      if (constellation) {
        target.constellation = czech ? constellation.czechName : constellation.latinName;
        target.searchConstellations = [target.constellationCode, constellation.czechName, constellation.latinName];
      }
    }
    return targets;
  }

  const api = Object.freeze({ CZECH_NAMES, applyNames, formatDesignation, isCzech });
  globalScope.CatalogNames = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
