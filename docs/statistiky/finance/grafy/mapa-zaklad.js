'use strict';

// Společné jádro map ve Statistikách (StatGrafy.mapa): podklad Natural Earth,
// výřezy, barevná stupnice, přibližovací plátno a registr rozšíření mapy.
// Používá ho grafy/mapa.js (mapa hodnot) i grafy/bivariat.js (mapa dvou ukazatelů).
//
// Rozšíření mapy hodnot
// ---------------------
// StatGrafy.mapa.rozsir({id, poradi, init(api)}) přihlásí rozšíření. Mapa ho
// spustí po každém prvním vykreslení (i po překreslení) v pořadí podle `poradi`
// (nižší dřív, výchozí 50). Když init vrátí funkci, zavolá se při zničení mapy.
// api:
//   ctx, item, params, href, deps   kontext grafu (jako v kresli)
//   panel, plocha, obal, svg        prvky DOM (obal = rám plátna, nese klávesnici)
//   platno                          ovladač plátna (viz platno() níže)
//   prvky                           Map kód → {f, tvar, odkaz, trida, vybrany}
//   stav()                          {rok, radky, podleKodu, poradi, pocet, viditelne, skala, median, maxAbs}
//   roky, rok(), obarvi(rok)        dostupné roky, zobrazený rok, přebarvení na jiný rok
//   legenda, casova, ovladani       prvek legendy, časová osa (nebo null), lišta přiblížení
//   vyrez, vychoziVyrez             zobrazený výřez a výřez bez volby v adrese
//   W, H, rezim                     rozměry mapy, 'graf' nebo 'pohled' (samostatné zobrazení)
//   on(udalost, fn) → odhlášení     'obarveno' (rok), 'umisteni' (t), 'klik' ({kod, event}),
//                                   'hover' ({kod} nebo {kod:null}), 'zniceni' ()
//                                   Klik jinak otevře odkaz státu; event.preventDefault() ho zruší.
//   pridejDoListy(el)               prvek do horní řady ovládání
//   pridejNaMapu(el, roh)           prvek přes mapu; roh: 'vlevo-nahore', 'vpravo-nahore',
//                                   'vlevo-dole', 'vpravo-dole'
//   V pohledu #mapa (rezim 'pohled') vše uspořádá grafy/mapa-rozvrzeni.js (poradi 95, po ostatních):
//   lišta vlevo nahoře je jeden řádek, akce (tabulka, odkaz, nápověda) jdou do řádku nástrojů
//   panelu, překryvy prvků přes mapu řeší jeho rozmisti(). Nové prvky přes mapu tam zařaď do pořadí.
//
// Barvy: S.mapa.stupnice(hodnoty, {typ, tridy, stred, obracene}) vrací barevnou stupnici
// (popis u funkce níže), S.mapa.paleta barvy dat, S.mapa.mixOklab/svetlost míchání a světlost
// v OKLab, S.mapa.zvolStred/referencni střed stupnice. Barvy podkladu: --mapa-* v grafy/mapa.css.
//
// Příklad (vlastní soubor načtený po grafy/mapa-zaklad.js):
//   StatGrafy.mapa.rozsir({id:'pocitadlo', poradi:10, init(api) {
//     const stitek = StatGrafy.html('span', 'mapa-pocitadlo');
//     const prepis = () => { stitek.textContent = api.stav().pocet + ' států · ' + api.rok(); };
//     api.pridejNaMapu(stitek, 'vlevo-dole');
//     api.on('obarveno', prepis);
//     api.on('klik', ({kod, event}) => { if (event.altKey) { event.preventDefault(); console.log(kod); } });
//     prepis();
//   }});
(() => {
  const S = StatGrafy;
  const {english, L, locale} = StatJazyk;

  // ---------- Podklad ----------
  // Jeden sdílený příslib: vložený #map-snapshot, jinak mapa.json. Po chybě se zkusí znovu.
  let podklad = null;
  function nactiPodklad() {
    if (!podklad) {
      const vlozeny = document.getElementById('map-snapshot');
      podklad = (vlozeny ? Promise.resolve().then(() => JSON.parse(vlozeny.textContent)) :
        fetch(new URL('finance/mapa.json?v=2', StatJazyk.koren)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }))
        .catch((e) => { podklad = null; throw e; });
    }
    return podklad;
  }

  // Rozmezí nebo změna s jednotkou: „10 – 20 % HDP“, anglicky bez mezery před procentem.
  const sJednotkou = (text, jednotka) => english ? StatJazyk.sJednotkou(text, jednotka) : text + ' ' + jednotka;

  // ---------- Výřezy ----------
  // V souřadnicích podkladu mapa.json (svět 0 −12 1000 444); svět a Evropu doplní doplnVyrezy(data).
  const vyrezy = {
    svet:{nazev:L('Svět', 'World'), box:null},
    evropa:{nazev:L('Evropa', 'Europe'), box:null},
    asie:{nazev:L('Asie', 'Asia'), box:[555, 0, 345, 255]},
    'blizky-vychod':{nazev:L('Blízký východ', 'Middle East'), box:[540, 72, 135, 105]},
    afrika:{nazev:L('Afrika', 'Africa'), box:[425, 95, 230, 305]},
    amerika:{nazev:L('Amerika', 'Americas'), box:[60, -10, 360, 432]},
    oceanie:{nazev:L('Oceánie', 'Oceania'), box:[750, 200, 245, 225]}
  };
  function doplnVyrezy(data) {
    vyrezy.svet.box = data.world; vyrezy.evropa.box = data.europe;
    return vyrezy;
  }
  // Výřez bez volby v adrese: Evropa, když v ní leží většina států s údajem (za kterýkoli rok), jinak Svět.
  // Odkaz s pohledem (mapa-pohled) a bez výřezu se vztahuje ke Světu.
  function vychoziVyrez({params, rows = [], series}) {
    if (params.has('mapa-pohled')) return 'svet';
    const kody = new Set([rows, ...[...(series?.values() || [])].map((x) => x?.rows || [])].flat()
      .filter((e) => Number.isFinite(e.value)).map((e) => e.country.code));
    return kody.size && [...kody].filter((k) => S.oblast(k) === 'evropa').length / kody.size > .5 ? 'evropa' : 'svet';
  }

  // ---------- Tečky malých států ----------
  // tecka(data, f, max)(k) → {r, klik} pro přiblížení k. Tečka je velká jen tak, aby nezakryla souseda
  // (nejméně 1,5 px, od většího přiblížení plná), a dokud ho zakrývá, nebere mu kliknutí ani najetí.
  const odstupy = new WeakMap();
  function odstup(data, f) {
    if (!odstupy.has(f)) {
      const [px, py] = f.point;
      let nej = Infinity;
      for (const jiny of data.features) {
        if (jiny === f || !jiny.path || Math.hypot(jiny.point[0] - px, jiny.point[1] - py) > 250) continue;
        const c = jiny.cisla ||= (jiny.path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        for (let i = 0; i + 1 < c.length; i += 2) nej = Math.min(nej, (c[i] - px) ** 2 + (c[i + 1] - py) ** 2);
      }
      odstupy.set(f, Math.sqrt(nej));
    }
    return odstupy.get(f);
  }
  function tecka(data, f, max = 4.5) {
    const d = odstup(data, f);
    return (k) => {
      const r = Math.min(max, Math.max(1.5, 1.2 * k, d * k));
      return {r, klik:r <= d * k + .5 || r >= 3};
    };
  }

  // ---------- Barevná stupnice ----------
  // Barvy dat mapy. Barvy podkladu (moře, „mimo výběr“, „nesledováno“, šrafa) jsou
  // v grafy/mapa.css jako vlastnosti --mapa-*. Barvy se míchají v OKLab, ne lineárně v RGB.
  //
  // Ověření palety (dataviz validate_palette.js, OKLab ΔE×100; L* = CIELAB):
  //   moře --mapa-more #f4f8fd            L* 97,4
  //   nesledováno #edebe6                 L* 93,1  ΔE k moři 4,0 (odliší ji i obrys)
  //   mimo výběr #e3ded5 (teplá šedá)     L* 88,6  ΔE k moři 7,8, k nesledovanému 3,9
  //   sekvenční světlý konec #bcd0ee      L* 82,9  kontrast k moři 1,47:1 (dřív 1,14:1), ΔE 13,1;
  //                                       ΔE k „mimo výběr“ 8,6
  //   sekvenční tmavý konec #123e97       L* 28,9  kontrast k moři 9,1:1
  //   divergentní střed #cbcdd1 (neutrál) L* 82,4  ΔE k moři 13,0, k „mimo výběr“ 6,6
  //   divergentní póly #123e97 (méně) / #9b2a2a (více): modrá–červená, stejně jako v grafech (barvy.css)
  //   validate_palette.js --ordinal --surface #f4f8fd (rampy po smíchání v OKLab):
  //     sekvenční 5 tříd #bcd0ee,#8fabd9,#6587c4,#3b63ae,#123e97: monotónní L PASS, kroky ΔL ≥ 0,06 PASS,
  //       jeden odstín (rozptyl 4°) PASS; modré rameno divergentní stupnice obdobně (2°).
  //     světlý konec 1,47:1 vůči moři: FAIL proti prahu 2:1 validátoru – vědomá volba (L* 82–85):
  //       nízké hodnoty mají zůstat světlé; od moře je odděluje ΔE 13 a obrys --mapa-hranice-svetla.
  const paleta = {
    sekvencni:['#bcd0ee', '#123e97'],
    divergentni:{zaporne:'#123e97', stred:'#cbcdd1', kladne:'#9b2a2a'}
  };

  // OKLab (B. Ottosson). barvaNaRgb přijme '#rrggbb' i 'rgb(r,g,b)'.
  const barvaNaRgb = (b) => Array.isArray(b) ? b : b[0] === '#' ? [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16)) :
    (b.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const doLin = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  const zLin = (c) => 255 * (c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055);
  function oklab(barva) {
    const [r, g, b] = barvaNaRgb(barva).map(doLin);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
      .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function zOklab([sv, a, b]) {
    const l = (sv + .3963377774 * a + .2158037573 * b) ** 3, m = (sv - .1055613458 * a - .0638541728 * b) ** 3,
      s = (sv - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
      -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map((c) => Math.round(Math.max(0, Math.min(255, zLin(c)))));
  }
  // Smíchá dvě barvy v OKLab; t ∈ [0, 1]. Vrátí 'rgb(r,g,b)'.
  function mixOklab(a, b, t) {
    const p = oklab(a), q = oklab(b), u = Math.max(0, Math.min(1, t));
    return 'rgb(' + zOklab(p.map((v, i) => v + (q[i] - v) * u)).join(',') + ')';
  }
  // Světlost barvy v OKLab (0–1): pod ~0,6 patří na výplň bílé písmo.
  const svetlost = (barva) => oklab(barva)[0];

  // Přirozené referenční hodnoty ukazatelů pro střed divergentní stupnice (mapa-stred=reference).
  // Hodnoty jsou společné s časovými řadami a grafem Vzdálenost od cíle (hranice.js).
  const referencni = typeof StatHranice === 'object' ? StatHranice.stredyMapy() : {};
  // Střed stupnice podle režimu 'auto' | 'nula' | 'median' | 'reference' | 'ne' → {stred, popis}.
  // 'auto': nula, když data mění znaménko, jinak referenční hodnota ukazatele (pokud je).
  function zvolStred(rezim, {hodnoty = [], median = null, kod = null} = {}) {
    const ref = referencni[kod];
    if (rezim === 'nula') return {stred:0, popis:null};
    if (rezim === 'median') return {stred:median, popis:L('medián EU', 'EU median')};
    if (rezim === 'reference') return ref ? {stred:ref.hodnota, popis:ref.popis} : {stred:null, popis:null};
    if (rezim === 'ne') return {stred:null, popis:null};
    const f = hodnoty.filter(Number.isFinite);
    if (f.some((v) => v < 0) && f.some((v) => v > 0)) return {stred:0, popis:null};
    return ref ? {stred:ref.hodnota, popis:ref.popis} : {stred:null, popis:null};
  }

  // „Hezká čísla“: kroky 1–2–2,5–5 × 10^k.
  const presne = (v) => Number(v.toPrecision(12));
  const hezkeKroky = (od, do_) => {
    const kroky = [];
    for (let e = Math.floor(Math.log10(do_)) + 1; e >= Math.floor(Math.log10(od)) - 1; e--) {
      for (const k of [5, 2.5, 2, 1]) { const x = presne(k * 10 ** e); if (x <= do_ * 1.0001 && x >= od * .9999) kroky.push(x); }
    }
    return kroky; // sestupně
  };
  // Stejně široké třídy s hezkým krokem; při středu c je c vždy hranicí. Vrátí meze včetně krajů.
  function hezkeIntervaly(min, max, tridy, c) {
    const rozsah = max - min, kotva = c ?? 0;
    let nejlepsi = null;
    for (const krok of hezkeKroky(rozsah / (tridy * 3), rozsah)) {
      const od = kotva + Math.floor(presne((min - kotva) / krok)) * krok, do_ = kotva + Math.ceil(presne((max - kotva) / krok)) * krok;
      const n = Math.round((do_ - od) / krok);
      if (n < 2 && rozsah > 0) continue;
      const skore = Math.abs(n - tridy) + (n > tridy ? .1 : 0);
      if (!nejlepsi || skore < nejlepsi.skore) nejlepsi = {skore, od, n, krok};
    }
    if (!nejlepsi) return null;
    return Array.from({length:nejlepsi.n + 1}, (_, i) => presne(nejlepsi.od + i * nejlepsi.krok));
  }
  // Zaokrouhlí hranici v na nejhrubší hezkou mřížku, která ji neposune o víc než tolerance.
  function hezkaHranice(v, tolerance, min, max) {
    if (!(tolerance > 0)) return v;
    for (const krok of hezkeKroky(tolerance / 50, Math.max(Math.abs(v), max - min))) {
      const r = presne(Math.round(v / krok) * krok);
      if (Math.abs(r - v) <= tolerance && r > min && r < max) return r;
    }
    return v;
  }
  // Značky logaritmické stupnice: 1–2–5 v každém řádu (při mnoha řádech jen mocniny deseti).
  function logZnacky(min, max) {
    const e0 = Math.floor(Math.log10(min)), e1 = Math.ceil(Math.log10(max));
    const v = (nasobky) => { const z = []; for (let e = e0; e <= e1; e++) for (const k of nasobky) { const x = presne(k * 10 ** e); if (x >= min && x <= max) z.push(x); } return z; };
    let z = v([1, 2, 5]);
    if (z.length > 7) z = v([1]);
    if (z.length > 7) z = z.filter((_, i) => i % 2 === 0);
    if (z.length < 2) z = [...new Set([min, ...z, max])];
    return z;
  }

  // typ: 'spojita' | 'kvantily' | 'intervaly' | 'log' (jen kladná data, jinak se vrátí 'spojita').
  // orez: spojitá stupnice skončí na 2. a 98. (u velmi vychýlených dat 5. a 95.) percentilu (od 30 hodnot), aby ji neroztáhl jeden extrém;
  //   hodnoty za krajem mají krajní barvu. Kraj se neořízne, kdyby za ním zůstal střed stupnice.
  // Vrací {min, max, stred, divergentni, typ, barva(v), trida(v), tridy, podil(v), zPodilu(p), znacky, dole, nahore, krajni, vzorky}.
  //   dole/nahore: true, když jsou pod min / nad max další hodnoty (v legendě ≤ a ≥), krajni = [nejnižší, nejvyšší] hodnota,
  //   podil/zPodilu převádí hodnotu na polohu 0–1 v pruhu legendy a zpět (u 'log' logaritmicky),
  //   znacky jsou hezké hodnoty pro popis pruhu (u lineární stupnice null).
  function stupnice(hodnoty, {typ, tridy, stred, obracene, orez = false}) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    let min = s[0], max = s.at(-1);
    if (typ === 'log' && !(min > 0)) typ = 'spojita';
    const log = typ === 'log';
    if (orez && typ === 'spojita' && s.length >= 30) {
      // když i ta 2 % nechají konec víc než dvakrát delší než 5 % (inflace 2021), ořízne se 5 %
      const kraj = (p) => {
        const uzsi = S.kvantil(s, p < .5 ? .05 : .95), sirsi = S.kvantil(s, p), med = S.kvantil(s, .5);
        return Math.abs(sirsi - med) > 2 * Math.abs(uzsi - med) ? uzsi : sirsi;
      };
      const lo = kraj(.02), hi = kraj(.98), uvnitr = stred != null && stred > min && stred < max;
      if (lo < hi) {
        if (!uvnitr || lo < stred) min = lo;
        if (!uvnitr || hi > stred) max = hi;
      }
    }
    const f = log ? Math.log10 : (v) => v, zf = log ? (v) => 10 ** v : (v) => v;
    const c = stred != null && stred > min && stred < max ? stred : null;
    const fmin = f(min), fmax = f(max), fc = c == null ? null : f(c);
    const {zaporne, stred:sedy, kladne} = paleta.divergentni;
    const [svetla, tmava] = paleta.sekvencni;
    const otoc = (t) => obracene ? (c != null ? -t : 1 - t) : t;
    // t v [0,1] (sekvenční) nebo [−1,1] (divergentní), počítáno v (případně logaritmickém) prostoru f
    const poloha = (v) => {
      const x = f(v);
      if (c != null) return x < fc ? -(fc - x) / (fc - fmin) : (x - fc) / ((fmax - fc) || 1);
      return fmax === fmin ? .65 : (x - fmin) / (fmax - fmin);
    };
    const barvaT = (t) => c != null ? (t < 0 ? mixOklab(sedy, zaporne, -t) : mixOklab(sedy, kladne, t)) : mixOklab(svetla, tmava, t);
    const spojita = (v) => barvaT(otoc(poloha(v)));
    const podil = (v) => fmax === fmin ? .5 : Math.max(0, Math.min(1, (f(v) - fmin) / (fmax - fmin)));
    const zPodilu = (p) => zf(fmin + p * (fmax - fmin));
    // značky pruhu: kraje a prostředek, pokud by se u kraje nepřekryl s jeho popiskem
    const prostredek = c ?? (min + max) / 2, uKraje = Math.abs((prostredek - min) / ((max - min) || 1) - .5) > .35;
    const vysledek = {min, max, stred:c, divergentni:c != null, typ, podil, zPodilu, znacky:log ? logZnacky(min, max) : null,
      dole:min > s[0], nahore:max < s.at(-1), krajni:[s[0], s.at(-1)],
      vzorky:uKraje ? [min, max] : [min, prostredek, max]};
    if (typ !== 'kvantily' && typ !== 'intervaly') return {...vysledek, barva:spojita, trida:() => null, tridy:null};

    let meze;
    if (typ === 'kvantily') {
      const surove = Array.from({length:tridy - 1}, (_, i) => S.kvantil(s, (i + 1) / tridy));
      const hranice = surove.map((q, i) => {
        const pred = i ? surove[i - 1] : min, po = i < surove.length - 1 ? surove[i + 1] : max;
        return hezkaHranice(q, Math.min(q - pred, po - q) / 4, min, max);
      });
      meze = [min, ...[...new Set(hranice.map(presne))].filter((v) => v > min && v < max).sort((a, b) => a - b), max];
    } else {
      meze = hezkeIntervaly(min, max, tridy, c) || [min, max];
      // Mřížka ukotvená ve středu přesahuje data (dluh: „−15 – 10“ při minimu 3): krajní meze oříznout na min a max.
      if (meze.length > 2) {
        if (meze[0] < min && meze[1] > min) meze[0] = min;
        if (meze.at(-1) > max && meze.at(-2) < max) meze[meze.length - 1] = max;
      }
    }
    const seznam = meze.slice(0, -1).map((od, i) => ({od, do:meze[i + 1], posledni:i === meze.length - 2}));
    const pod = seznam.filter((t) => c != null && t.do <= c), nad = seznam.filter((t) => c != null && t.od >= c);
    // Stejné intervaly: stejně široká třída má na obou stranách stejně sytou barvu (kratší rameno nedojde do krajní barvy).
    const ramenoPod = typ === 'intervaly' ? Math.max(pod.length, nad.length) : pod.length;
    const ramenoNad = typ === 'intervaly' ? Math.max(pod.length, nad.length) : nad.length;
    seznam.forEach((t, i) => {
      let tt;
      if (c == null) tt = seznam.length === 1 ? .65 : i / (seznam.length - 1);
      else if (pod.includes(t)) tt = -(pod.length - pod.indexOf(t)) / ramenoPod;
      else if (nad.includes(t)) tt = (nad.indexOf(t) + 1) / ramenoNad;
      else tt = 0;
      t.barva = barvaT(otoc(tt));
    });
    const trida = (v) => {
      if (!Number.isFinite(v)) return null;
      const i = seznam.findIndex((t) => v < t.do || t.posledni);
      return i < 0 ? seznam.length - 1 : i;
    };
    return {...vysledek, barva:(v) => seznam[trida(v)].barva, trida, tridy:seznam};
  }

  // ---------- Výška mapy ----------
  // rezim 'pohled': mapa vyplní okno pod horní hranou plochy; jinak poměr výřezu se stropem.
  function vyskaMapy({W, box, plocha, panel, rezim = 'graf', strop = 560}) {
    if (rezim === 'pohled') return Math.max(320, Math.round(innerHeight - plocha.getBoundingClientRect().top - 16));
    return S.vyska(Math.round(Math.min(strop, Math.max(W < 520 ? 200 : 260, W * box[3] / box[2]))), panel);
  }

  // ---------- Drobný vysílač událostí ----------
  function udalosti() {
    const posluchaci = new Map();
    return {
      on(nazev, fn) {
        if (!posluchaci.has(nazev)) posluchaci.set(nazev, new Set());
        posluchaci.get(nazev).add(fn);
        return () => posluchaci.get(nazev)?.delete(fn);
      },
      emit(nazev, arg) {
        for (const fn of [...(posluchaci.get(nazev) || [])]) {
          try { fn(arg); } catch (e) { console.error('Mapa: posluchač „' + nazev + '“ selhal', e); }
        }
      },
      zrus() { posluchaci.clear(); }
    };
  }

  // ---------- Plátno mapy ----------
  // Zapamatované přiblížení podle skupiny (např. 'mapa'): {klic, k, tx, ty}.
  // Obnoví se jen při stejném klíči (výřez, rozměry), jako dřív.
  const pohledy = new Map();
  let pocitadloId = 0;

  // opts:
  //   W, H          rozměry mapové plochy v px
  //   box           výchozí výřez [x, y, w, h] v souřadnicích podkladu
  //   svet          celý svět (data.world) – meze posunu a nejmenší přiblížení
  //   odsazeni      px shora, které výchozí pohled nechá volné pro lištu přes mapu
  //   predpona      předpona tříd ('mapa' → mapa-svg, mapa-more, mapa-zeme, mapa-body, mapa-popisky, mapa-obal)
  //   popis         aria-label svg
  //   vyskaSvg      celková výška svg (> H, když je pod mapou ještě legenda; mapa se pak ořízne)
  //   srafa         {pozadi, cara, tloustka} šrafy „bez údaje“
  //   priblizeni    false = statická mapa bez lišty, kolečka, tažení a klávesnice
  //   pamet         {skupina, klic} – zachová přiblížení napříč překreslením
  //   popisObalu    aria-label rámu s klávesovým ovládáním
  function platno(opts) {
    const {W, H, box, predpona = 'mapa', popis = '', priblizeni = true, pamet = null,
      srafa:barvySrafy = {}, odsazeni = 0} = opts;
    const svet = opts.svet || box;
    const vyskaSvg = opts.vyskaSvg || H;
    const el = S.html;
    const cislo = ++pocitadloId;
    const id = (nazev) => predpona + '-' + nazev + '-' + cislo;

    const prilozeni = (b) => {
      const k = Math.min(W / b[2], (H - odsazeni) / b[3]);
      return {k, tx:(W - b[2] * k) / 2 - b[0] * k, ty:odsazeni + (H - odsazeni - b[3] * k) / 2 - b[1] * k};
    };
    const vychozi = prilozeni(box), celySvet = prilozeni(svet);
    const kMin = Math.min(vychozi.k, celySvet.k), kMax = vychozi.k * 24;
    const ulozeny = pamet && pohledy.get(pamet.skupina);
    let t = ulozeny && ulozeny.klic === pamet.klic ? {k:ulozeny.k, tx:ulozeny.tx, ty:ulozeny.ty} : {...vychozi};
    const priblizena = () => t.k > vychozi.k * 1.05;
    const omez = () => {
      t.k = Math.max(kMin, Math.min(kMax, t.k));
      const [wx, wy, ww, wh] = svet, okraj = 60;
      if (!priblizena()) {
        // nepřiblížená mapa nejde odtáhnout z rámu
        const drz = (v, a, b, v0) => Math.max(Math.min(a, b, v0), Math.min(Math.max(a, b, v0), v));
        t.tx = drz(t.tx, -wx * t.k, W - (wx + ww) * t.k, vychozi.tx);
        t.ty = drz(t.ty, odsazeni - wy * t.k, H - (wy + wh) * t.k, vychozi.ty);
        return;
      }
      t.tx = Math.min(W - okraj - wx * t.k, Math.max(okraj - (wx + ww) * t.k, t.tx));
      t.ty = Math.min(H - okraj - wy * t.k, Math.max(okraj - (wy + wh) * t.k, t.ty));
    };
    if (priblizeni) omez();

    // --- SVG ---
    const svg = S.svg('svg', {class:'graf-hlavni ' + predpona + '-svg', viewBox:'0 0 ' + W + ' ' + vyskaSvg, width:W, height:vyskaSvg,
      role:'group', 'aria-label':popis});
    const defs = S.svg('defs');
    const idSrafy = id('bez-udaje');
    const srafa = S.svg('pattern', {id:idSrafy, width:4, height:4, patternUnits:'userSpaceOnUse', patternTransform:'rotate(40)'});
    const srafaPozadi = S.svg('rect', {class:predpona + '-srafa-pozadi', width:4, height:4, fill:barvySrafy.pozadi || '#f4f6fb'});
    const srafaCara = S.svg('path', {class:predpona + '-srafa-cara', d:'M0 0V4', stroke:barvySrafy.cara || '#71839c', 'stroke-width':2});
    const tloustkaSrafy = barvySrafy.tloustka ?? .45;
    srafa.append(srafaPozadi, srafaCara);
    defs.append(srafa);
    const more = S.svg('rect', {class:predpona + '-more', x:0, y:0, width:W, height:H});
    const zeme = S.svg('g', {class:predpona + '-zeme'});
    const body = S.svg('g', {class:predpona + '-body'});
    const popisky = S.svg('g', {class:predpona + '-popisky', 'aria-hidden':'true'});
    svg.append(defs);
    let mapa = svg;
    if (vyskaSvg > H) {
      // Pod mapou je další obsah: mapovou část ořízni na W × H.
      const orez = S.svg('clipPath', {id:id('orez')});
      orez.append(S.svg('rect', {x:0, y:0, width:W, height:H}));
      defs.append(orez);
      mapa = S.svg('g', {'clip-path':'url(#' + orez.id + ')'});
      svg.append(mapa);
    }
    mapa.append(more, zeme, body, popisky);

    // --- Rám, rohy a lišta přiblížení ---
    const obal = el('div', predpona + '-obal mapa-platno');
    obal.append(svg);
    const rohy = {};
    for (const roh of ['vlevo-nahore', 'vpravo-nahore', 'vlevo-dole', 'vpravo-dole']) {
      rohy[roh] = el('div', 'mapa-roh mapa-roh-' + roh);
      obal.append(rohy[roh]);
    }
    let ovladani = null, tlacitkoVychozi = null, tlacitkoOddalit = null;

    const priUmisteni = [], priTahu = [];
    const geoNaObraz = ([x, y]) => [x * t.k + t.tx, y * t.k + t.ty];
    const obrazNaGeo = ([x, y]) => [(x - t.tx) / t.k, (y - t.ty) / t.k];
    function umisti() {
      zeme.setAttribute('transform', 'matrix(' + [t.k, 0, 0, t.k, t.tx, t.ty].join(',') + ')');
      const s = 5 / t.k;
      for (const e of [srafa, srafaPozadi]) { e.setAttribute('width', s); e.setAttribute('height', s); }
      srafaCara.setAttribute('d', 'M0 0V' + s); srafaCara.setAttribute('stroke-width', s * tloustkaSrafy);
      if (tlacitkoVychozi) tlacitkoVychozi.disabled = jeVychozi();
      if (tlacitkoOddalit) tlacitkoOddalit.disabled = t.k <= kMin + 1e-9;
      svg.classList.toggle('je-priblizena', priblizena());
      if (pamet) pohledy.set(pamet.skupina, {klic:pamet.klic, ...t});
      for (const fn of priUmisteni) fn(t);
    }
    const jeVychozi = () => Math.abs(t.k - vychozi.k) < 1e-6 && Math.abs(t.tx - vychozi.tx) < .5 && Math.abs(t.ty - vychozi.ty) < .5;
    const priblizNa = (k, cx = W / 2, cy = H / 2) => {
      const nk = Math.max(kMin, Math.min(kMax, k));
      t.tx = cx - (cx - t.tx) * nk / t.k; t.ty = cy - (cy - t.ty) * nk / t.k; t.k = nk;
      omez(); umisti();
    };
    const nastavPohled = (novy) => { t = {k:novy.k ?? t.k, tx:novy.tx ?? t.tx, ty:novy.ty ?? t.ty}; omez(); umisti(); };
    const vychoziPohled = () => nastavPohled(vychozi);

    const ovladac = {svg, defs, more, zeme, body, popis:popisky, obal, rohy, W, H, vyskaSvg, vychozi, kMin, kMax,
      bezUdaje:'url(#' + idSrafy + ')', id,
      get t() { return {...t}; },
      get ovladani() { return ovladani; },
      geoNaObraz, obrazNaGeo, umisti, priblizNa, nastavPohled, vychoziPohled, jeVychozi,
      prilozNa:(b) => nastavPohled(prilozeni(b)),
      onUmisteni(fn) { priUmisteni.push(fn); return () => priUmisteni.splice(priUmisteni.indexOf(fn) >>> 0, 1); },
      onTah(fn) { priTahu.push(fn); },
      tazeno:() => false, tahne:() => false};

    if (!priblizeni) { umisti(); return ovladac; }

    ovladani = el('div', 'mapa-zoom');
    ovladani.setAttribute('role', 'toolbar');
    ovladani.setAttribute('aria-label', L('Přiblížení mapy', 'Map zoom'));
    const tlacitko = (text, popisek, akce) => {
      const b = el('button', '', text); b.type = 'button'; b.title = popisek; b.setAttribute('aria-label', popisek);
      b.onclick = akce; ovladani.append(b); return b;
    };
    tlacitko('+', L('Přiblížit', 'Zoom in'), () => priblizNa(t.k * 1.6));
    tlacitkoOddalit = tlacitko('−', L('Oddálit', 'Zoom out'), () => priblizNa(t.k / 1.6));
    tlacitkoVychozi = tlacitko('⟲', L('Výchozí výřez', 'Reset view'), vychoziPohled);
    rohy['vpravo-nahore'].append(ovladani);

    obal.tabIndex = 0;
    obal.setAttribute('aria-label', opts.popisObalu || L('Mapa · šipky posouvají, + a − přibližují, 0 vrátí výřez', 'Map · arrow keys move, + and − zoom, 0 resets the view'));
    obal.addEventListener('keydown', (ev) => {
      if (ev.target !== obal) return;
      const posun = {ArrowLeft:[60, 0], ArrowRight:[-60, 0], ArrowUp:[0, 60], ArrowDown:[0, -60]}[ev.key];
      if (posun) { t.tx += posun[0]; t.ty += posun[1]; omez(); umisti(); }
      else if (ev.key === '+' || ev.key === '=') priblizNa(t.k * 1.4);
      else if (ev.key === '-') priblizNa(t.k / 1.4);
      else if (ev.key === '0') vychoziPohled();
      else return;
      ev.preventDefault();
    });

    // kolečko a dotyk podle režimu: v 'pohled' (mapa na celé okno) přibližuje volné kolečko a táhne
    // jeden prst, jakmile je mapa přiblížená (jinak prst a kolečko dolů, na odrolované stránce i nahoru, posouvají stránku); v 'graf' (mapa mezi dalším obsahem) přibližuje jen Ctrl/⌘ + kolečko (i sevření
    // na touchpadu, které přichází jako kolečko s ctrlKey) a mapou hýbou dva prsty, aby šla
    // stránka dál posouvat. Volba opts.rezim má přednost; jinak rozhoduje hlavní pohled Mapa.
    const rezimGest = () => opts.rezim || (obal.closest('[data-page="mapa"]') ? 'pohled' : 'graf');
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    let napoveda = null, casNapovedy = 0;
    const ukazNapovedu = (text) => {
      if (!napoveda) {
        napoveda = el('div', 'mapa-napoveda');
        napoveda.setAttribute('aria-hidden', 'true');
        obal.append(napoveda);
      }
      napoveda.textContent = text;
      napoveda.classList.add('je-videt');
      clearTimeout(casNapovedy);
      casNapovedy = setTimeout(() => napoveda.classList.remove('je-videt'), 1400);
    };
    svg.addEventListener('wheel', (ev) => {
      const volne = rezimGest() === 'pohled';
      if (!volne && !ev.ctrlKey && !ev.metaKey) {
        ukazNapovedu(L('Přibližuj s ' + (mac ? '⌘' : 'Ctrl') + ' + kolečko', 'Zoom with ' + (mac ? '⌘' : 'Ctrl') + ' + scroll'));
        return;
      }
      // nad nepřiblíženou mapou se odrolovaná stránka kolečkem nahoru vrací na začátek
      if (ev.deltaY < 0 && !ev.ctrlKey && !ev.metaKey && t.k <= vychozi.k + 1e-9 && scrollY > 0 && !document.fullscreenElement) return;
      // s Ctrl by jinak prohlížeč zvětšil celou stránku
      if (!volne || ev.ctrlKey) ev.preventDefault();
      napoveda?.classList.remove('je-videt');
      // sevření na touchpadu posílá malé kroky, kolečko myši velké
      const d = ev.deltaMode ? ev.deltaY * 33 : ev.deltaY;
      let nk = t.k * Math.exp(-d * (ev.ctrlKey && Math.abs(d) < 50 ? 0.01 : 0.0018));
      // volné kolečko oddaluje jen k výchozímu pohledu, dál posouvá stránku
      if (nk < t.k && !ev.ctrlKey && !ev.metaKey) {
        if (t.k <= vychozi.k + 1e-9) return;
        nk = Math.max(nk, vychozi.k);
      }
      if ((nk < t.k && t.k <= kMin + 1e-9) || (nk > t.k && t.k >= kMax - 1e-9)) return;
      ev.preventDefault();
      const bx = svg.getBoundingClientRect(), m = W / bx.width;
      priblizNa(nk, (ev.clientX - bx.left) * m, (ev.clientY - bx.top) * m);
    }, {passive:false});

    // tažení a gesta
    const ukazatele = new Map();
    let tah = null, posunuto = false;
    const typyUkazatelu = new Map();
    const dotyky = () => [...ukazatele.keys()].filter((id) => typyUkazatelu.get(id) === 'touch').length;
    const bodSvg = (ev) => { const bx = svg.getBoundingClientRect(), m = W / bx.width; return [(ev.clientX - bx.left) * m, (ev.clientY - bx.top) * m]; };
    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ukazatele.set(ev.pointerId, bodSvg(ev));
      typyUkazatelu.set(ev.pointerId, ev.pointerType);
      posunuto = false;
      tah = {t:{...t}, body:new Map(ukazatele)};
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!ukazatele.has(ev.pointerId) || !tah) return;
      ukazatele.set(ev.pointerId, bodSvg(ev));
      // v režimu 'graf' jeden prst posouvá stránku, mapou hýbou až dva
      if (ev.pointerType === 'touch' && rezimGest() === 'graf' && dotyky() < 2) return;
      const pp = [...ukazatele.values()], pz = [...tah.body.values()];
      if (pp.length >= 2 && pz.length >= 2) {
        const d0 = Math.hypot(pz[0][0] - pz[1][0], pz[0][1] - pz[1][1]) || 1, d1 = Math.hypot(pp[0][0] - pp[1][0], pp[0][1] - pp[1][1]);
        const c0 = [(pz[0][0] + pz[1][0]) / 2, (pz[0][1] + pz[1][1]) / 2], c1 = [(pp[0][0] + pp[1][0]) / 2, (pp[0][1] + pp[1][1]) / 2];
        const nk = Math.max(kMin, Math.min(kMax, tah.t.k * d1 / d0));
        t = {k:nk, tx:c1[0] - (c0[0] - tah.t.tx) * nk / tah.t.k, ty:c1[1] - (c0[1] - tah.t.ty) * nk / tah.t.k};
        posunuto = true;
      } else {
        const id = ev.pointerId, a = tah.body.get(id), b = ukazatele.get(id);
        if (!a) return;
        // svislý tah prstem po nepřiblížené mapě posouvá stránku (touch-action), mapu jen vodorovný
        const dx = b[0] - a[0], dy = ev.pointerType === 'touch' && !priblizena() ? 0 : b[1] - a[1];
        if (!posunuto && Math.hypot(dx, dy) < 5) return;
        if (!posunuto) { try { svg.setPointerCapture(id); } catch {} }
        posunuto = true;
        t = {k:tah.t.k, tx:tah.t.tx + dx, ty:tah.t.ty + dy};
        for (const fn of priTahu) fn();
      }
      svg.classList.add('je-tazena');
      omez(); umisti();
    });
    const konecTahu = (ev) => {
      ukazatele.delete(ev.pointerId);
      typyUkazatelu.delete(ev.pointerId);
      tah = ukazatele.size ? {t:{...t}, body:new Map(ukazatele)} : null;
      svg.classList.remove('je-tazena');
    };
    // Dotyk: dva prsty nesmí posouvat stránku; táhne-li v režimu 'graf' jeden, napoví se gesto.
    let dotykStart = null;
    svg.addEventListener('touchstart', (ev) => {
      dotykStart = ev.touches.length === 1 ? [ev.touches[0].clientX, ev.touches[0].clientY] : null;
    }, {passive:true});
    svg.addEventListener('touchmove', (ev) => {
      if (ev.touches.length >= 2) { if (ev.cancelable) ev.preventDefault(); dotykStart = null; napoveda?.classList.remove('je-videt'); return; }
      if (rezimGest() !== 'graf') return;
      const d = ev.touches[0];
      if (dotykStart && Math.hypot(d.clientX - dotykStart[0], d.clientY - dotykStart[1]) > 12) {
        dotykStart = null;
        ukazNapovedu(L('Mapou pohneš dvěma prsty', 'Use two fingers to move the map'));
      }
    }, {passive:false});
    svg.addEventListener('dragstart', (ev) => ev.preventDefault());
    svg.addEventListener('pointerup', konecTahu);
    svg.addEventListener('pointercancel', konecTahu);
    // klik po tažení neotevře odkaz státu
    svg.addEventListener('click', (ev) => { if (posunuto) { ev.preventDefault(); ev.stopPropagation(); posunuto = false; } }, true);
    ovladac.tazeno = () => posunuto;
    ovladac.tahne = () => Boolean(tah);
    umisti();
    return ovladac;
  }

  // ---------- Putovní tabindex pro státy ----------
  // putovniFokus(obal, koren, {vychozi}) – v pořadí Tabu je ze států jen jeden („aktuální“, tabindex 0),
  // ostatní mají -1. Na státu: ← → (↑ ↓, J K) předchozí / další stát abecedně podle aria-label,
  // Home/End první / poslední, PageUp/PageDown o deset, Enter aktivuje (odkaz nativně, jinak klik),
  // Esc vrátí fokus na rám `obal`. Na rámu Enter vstoupí na aktuální stát. Státy jsou prvky
  // [data-kod] s tabindexem v `koren` (stát s víc prvky – obrys a tečka – bere první z nich).
  // Překreslení států uvnitř `koren` hlídá MutationObserver. Hlavní mapa hodnot má bohatší
  // variantu v grafy/mapa-pristupnost.js. Vrací {obnov, zrus}.
  const kolatorStatu = new Intl.Collator(locale);
  function putovniFokus(obal, koren, {vychozi = null, selektor = 'a[data-kod]'} = {}) {
    let aktualni = null, cekam = false;
    const prvni = () => {
      const m = new Map();
      for (const e of koren.querySelectorAll(selektor)) if (!m.has(e.dataset.kod) && !e.closest('[hidden]')) m.set(e.dataset.kod, e);
      return m;
    };
    const jmeno = (e) => e.getAttribute('aria-label') || e.querySelector('title')?.textContent || e.dataset.kod;
    const seznam = () => [...prvni().values()].sort((a, b) => kolatorStatu.compare(jmeno(a), jmeno(b)));
    function obnov() {
      const m = prvni();
      if (!m.has(aktualni)) {
        const v = typeof vychozi === 'function' ? vychozi() : vychozi;
        aktualni = m.has(v) ? v : seznam()[0]?.dataset.kod ?? null;
      }
      for (const e of koren.querySelectorAll(selektor)) {
        const tab = e === m.get(aktualni) ? '0' : '-1';
        if (e.getAttribute('tabindex') !== tab) e.setAttribute('tabindex', tab);
      }
    }
    const zamer = (e) => { if (!e) return; aktualni = e.dataset.kod; obnov(); e.focus({preventScroll:true}); };
    const naStatu = (ev) => ev.target.closest?.(selektor);
    const klavesy = (ev) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.target === obal) {
        if (ev.key !== 'Enter') return;
        obnov();
        zamer(prvni().get(aktualni));
        ev.preventDefault();
        return;
      }
      const e = naStatu(ev);
      if (!e || !koren.contains(e)) return;
      const s = seznam(), k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      const i = Math.max(0, s.findIndex((x) => x.dataset.kod === e.dataset.kod));
      const cil = {ArrowRight:i + 1, ArrowDown:i + 1, j:i + 1, ArrowLeft:i - 1, ArrowUp:i - 1, k:i - 1,
        PageDown:i + 10, PageUp:i - 10, Home:0, End:s.length - 1}[k];
      if (cil !== undefined) zamer(s[Math.max(0, Math.min(s.length - 1, cil))]);
      else if (k === 'Escape') {
        if (!obal.hasAttribute('tabindex')) obal.setAttribute('tabindex', '-1'); // rám bez přiblížení: jen programový fokus
        obal.focus({preventScroll:true});
      }
      else if ((k === 'Enter' || k === ' ') && !(e instanceof SVGAElement || e instanceof HTMLAnchorElement)) e.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true}));
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    const fokus = (ev) => { const e = naStatu(ev); if (e && e.dataset.kod !== aktualni) { aktualni = e.dataset.kod; obnov(); } };
    obal.addEventListener('keydown', klavesy);
    koren.addEventListener('focusin', fokus);
    const hlidac = new MutationObserver(() => {
      if (cekam) return;
      cekam = true;
      queueMicrotask(() => { cekam = false; obnov(); });
    });
    hlidac.observe(koren, {childList:true, subtree:true});
    obnov();
    return {obnov, zrus() { hlidac.disconnect(); obal.removeEventListener('keydown', klavesy); koren.removeEventListener('focusin', fokus); }};
  }

  // ---------- Registr rozšíření ----------
  const rozsireni = new Map();
  function rozsir(def) {
    if (!def?.id || typeof def.init !== 'function') throw new Error('Rozšíření mapy potřebuje id a init()');
    rozsireni.set(def.id, {poradi:50, ...def});
  }
  // Spustí všechna rozšíření; vrátí seznam úklidových funkcí, které init vrátil.
  function spustRozsireni(api) {
    const uklid = [];
    for (const def of [...rozsireni.values()].sort((a, b) => a.poradi - b.poradi)) {
      try {
        const u = def.init(api);
        if (typeof u === 'function') uklid.push(u);
      } catch (e) { console.error('Rozšíření mapy „' + def.id + '“ selhalo', e); }
    }
    return uklid;
  }

  S.mapa = {sJednotkou, nactiPodklad, vyrezy, doplnVyrezy, vychoziVyrez, tecka, stupnice, paleta, mixOklab, oklab, svetlost, referencni, zvolStred, vyskaMapy, platno, putovniFokus, udalosti, rozsir, spustRozsireni, rozsireni};
})();
