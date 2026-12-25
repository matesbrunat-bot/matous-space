'use strict';

// Datové vrstvy mapy hodnot (grafy/mapa.js).
// Místo hodnoty ukazatele může mapa ukázat pořadí, odchylku od mediánu EU27 nebo
// světa, přepočet na obyvatele / celkem a změnu za N let. Chybějící údaje lze
// doplnit poslední dostupnou hodnotou z nejvýš N let starého roku.
//
// Volby v adrese:
//   mapa-vrstva   poradi | odchylka-eu | odchylka-svet | prepocet | zmena (bez volby = hodnota)
//   mapa-zmena    1 | 10 (bez volby = 5 let), jen pro vrstvu zmena
//   mapa-doplnit  1 | 3 | 5 (bez volby = nedoplňovat)
//
// Napojení:
//   StatGrafy.mapa.transformace  úprava kontextu před kreslením (řádky, řady let, jednotka, formát, CSV)
//   StatGrafy.mapa.dalsiKlice    počet obyvatel a HDP pro přepočty (načte finance.js přes klice mapy)
//   StatGrafy.mapa.rozsir        ovládání ve volbách mapy, tečkovaný obrys doplněných států, poznámky v legendě
//   StatGrafy.mapa.rokPokryti    výchozí rok pohledu Mapa (#mapa) bez roku v adrese: nejnovější rok,
//                                v němž má údaj aspoň 80 % států oproti nejlépe pokrytému roku ukazatele
//                                (volá finance.js u ukazatelů s jednotkou; rozpočtové položky drží db.defaultYear).
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {english, L, locale, mnozne, jednotkaCs} = StatJazyk;

  // ---------- Přepočty na obyvatele / celkem ----------
  // kód ukazatele → {popisek volby, nazev vrstvy, jednotka, klice (potřebné ukazatele), f(hodnota, u)};
  // u(kód) vrátí hodnotu jiného ukazatele téhož státu a roku (NaN, když chybí).
  // Jednotky zdrojů: obyvatele = mil. lidí, hdp = mld. USD v běžných cenách.
  const CELKEM = L('Celkem', 'Total');
  const j = (cs, en) => ({jednotka:L(cs, en), jednotkaCs:cs}); // jednotkaCs: podle ní se rozhoduje kód
  const zHdp = (nazev) => ({popisek:CELKEM, nazev, ...j('mld. USD', 'bn USD'), klice:['hdp'], f:(v, u) => v / 100 * u('hdp')});
  const zObyvatel = (nazev) => ({popisek:CELKEM, nazev, ...j('mil. lidí', 'million people'), klice:['obyvatele'], f:(v, u) => v / 100 * u('obyvatele')});
  const PREPOCTY = {
    co2:{popisek:CELKEM, nazev:L('Emise CO₂ celkem', 'Total CO₂ emissions'), ...j('mil. t CO₂', 'million t CO₂'), klice:['obyvatele'], f:(v, u) => v * u('obyvatele')},
    hdp:{popisek:L('Na obyvatele', 'Per person'), nazev:L('HDP na obyvatele (běžné USD)', 'GDP per capita (current USD)'), ...j('USD na obyvatele', 'USD per person'), klice:['obyvatele'],
      f:(v, u) => v * 1000 / u('obyvatele')},
    'vojenske-vydaje':zHdp(L('Vojenské výdaje v USD', 'Military expenditure in USD')),
    'vydaje-zdravi':zHdp(L('Výdaje na zdravotnictví v USD', 'Health expenditure in USD')),
    'vydaje-vzdelavani':zHdp(L('Veřejné výdaje na vzdělávání v USD', 'Government expenditure on education in USD')),
    vyzkum:zHdp(L('Výdaje na výzkum a vývoj v USD', 'Research and development expenditure in USD')),
    'dluh-hdp':zHdp(L('Hrubý veřejný dluh v USD', 'Gross public debt in USD')),
    'cisty-dluh-hdp':zHdp(L('Čistý veřejný dluh v USD', 'Net public debt in USD')),
    'saldo-hdp':zHdp(L('Saldo veřejných financí v USD', 'General government balance in USD')),
    'primarni-saldo-hdp':zHdp(L('Primární saldo v USD', 'Primary balance in USD')),
    'prijmy-hdp':zHdp(L('Veřejné příjmy v USD', 'Public revenue in USD')),
    'vydaje-hdp':zHdp(L('Veřejné výdaje v USD', 'Public expenditure in USD')),
    investice:zHdp(L('Investice celé ekonomiky v USD', 'Investment in the whole economy in USD')),
    vyvoz:zHdp(L('Vývoz zboží a služeb v USD', 'Exports of goods and services in USD')),
    dovoz:zHdp(L('Dovoz zboží a služeb v USD', 'Imports of goods and services in USD')),
    'bezny-ucet':zHdp(L('Saldo běžného účtu v USD', 'Current account balance in USD')),
    chudoba:zObyvatel(L('Lidé v extrémní chudobě', 'People in extreme poverty')),
    seniori:zObyvatel(L('Obyvatelé ve věku 65 a více let', 'Population aged 65 and over')),
    deti:zObyvatel(L('Obyvatelé ve věku 0–14 let', 'Population aged 0–14')),
    mesta:zObyvatel(L('Městské obyvatelstvo', 'Urban population')),
    internet:zObyvatel(L('Lidé používající internet', 'People using the internet')),
    elektrina:zObyvatel(L('Lidé s přístupem k elektřině', 'People with access to electricity')),
    vrazdy:{popisek:CELKEM, nazev:L('Počet úmyslných vražd', 'Number of intentional homicides'), ...j('vražd', 'homicides'), klice:['obyvatele'], f:(v, u) => v * u('obyvatele') * 10},
    porodnost:{popisek:CELKEM, nazev:L('Počet narozených', 'Number of births'), ...j('tis. narozených', 'thousand births'), klice:['obyvatele'], f:(v, u) => v * u('obyvatele')},
    umrtnost:{popisek:CELKEM, nazev:L('Počet zemřelých', 'Number of deaths'), ...j('tis. zemřelých', 'thousand deaths'), klice:['obyvatele'], f:(v, u) => v * u('obyvatele')}
  };
  // Rozpočtové položky (podíly nebo % HDP): částka v mil. EUR / obyvatelé v mil. = EUR na obyvatele.
  const ROZPOCET = {popisek:L('Na obyvatele', 'Per person'), ...j('EUR na obyvatele', 'EUR per person'), klice:['obyvatele']};

  const VRSTVY = {
    poradi:L('Pořadí', 'Rank'),
    'odchylka-eu':L('Odchylka od mediánu EU27', 'Deviation from the EU27 median'),
    'odchylka-svet':L('Odchylka od mediánu světa', 'Deviation from the world median'),
    prepocet:null, // popisek podle přepočtu
    zmena:L('Změna', 'Change')
  };
  const LETA_ZMENY = ['1', '5', '10'], DOPLNENI = ['1', '3', '5'];

  function volby(params) {
    const vrstva = Object.hasOwn(VRSTVY, params.get('mapa-vrstva')) ? params.get('mapa-vrstva') : null;
    const n = LETA_ZMENY.includes(params.get('mapa-zmena')) ? Number(params.get('mapa-zmena')) : 5;
    const doplnit = DOPLNENI.includes(params.get('mapa-doplnit')) ? Number(params.get('mapa-doplnit')) : 0;
    return {vrstva, n, doplnit};
  }

  const rozpoctova = (section, item) => section && !section.indicatorTopic && section.id !== 'kryti' && item?.code !== 'KRYTI';
  function prepocetPro(ctx) {
    if (ctx.section?.indicatorTopic) return PREPOCTY[ctx.item.code] || null;
    return rozpoctova(ctx.section, ctx.item) && ctx.accounts ? {...ROZPOCET, nazev:ctx.item.name + L(' na obyvatele', ' per person'), rozpocet:true} : null;
  }

  // ---------- Pomocné výpočty ----------
  const median = (hodnoty) => {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b), n = s.length;
    return n ? (s[Math.floor(n / 2)] + s[Math.floor((n - 1) / 2)]) / 2 : null;
  };
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const minus = (t) => t.replace('-', '−');
  function cislo(v) {
    const a = Math.abs(v);
    const mista = a >= 100 ? 0 : a >= 10 ? 1 : 2;
    return minus(new Intl.NumberFormat(locale, {maximumFractionDigits:mista}).format(v));
  }
  // Anglické pořadí: 1st, 2nd, 3rd, 11th; medián pořadí může být i půlka (12.5).
  const radova = (n) => Number.isInteger(n) ? n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th') : cislo(n);
  const malym = (t) => english ? t.charAt(0).toLowerCase() + t.slice(1) : t.toLowerCase();
  const seZnamenkem = (v) => (v > 0 ? '+' : '') + cislo(v);

  // Část rozpočtové tabulky srovnatelná napříč profily (jako comparableSection ve finance.js).
  function castkaEur(ctx, rok, country) {
    let section = ctx.section;
    if (section.bookSide && section.profile !== country.profile) {
      const standard = ctx.db.sections.find((s) => s.id === section.bookSide);
      if (standard?.rows.some((r) => r.code === ctx.item.code)) section = standard;
    }
    const v = ctx.accounts(rok, country, section)?.[ctx.item.code]?.[0];
    return Number.isFinite(v) ? v : NaN;
  }

  // ---------- Transformace kontextu ----------
  function transformuj(ctx) {
    if (ctx.vrstvaMapy) return null;
    const {vrstva:zvolena, n, doplnit} = volby(ctx.params);
    const prepocet = zvolena === 'prepocet' ? prepocetPro(ctx) : null;
    const vrstva = zvolena === 'prepocet' && !prepocet ? null : zvolena;
    if (!vrstva && !doplnit) return null;

    const item = ctx.item, deps = ctx.deps;
    const serie = new Map(ctx.series || []);
    if (!serie.has(ctx.year)) serie.set(ctx.year, {year:ctx.year, rows:ctx.rows});
    const roky = [...serie.keys()].sort((a, b) => Number(a) - Number(b));
    const puvodni = new Map(roky.map((r) => [r, new Map((serie.get(r).rows || []).map((e) => [e.country.code, e]))]));

    // 1. Doplnění poslední dostupnou hodnotou (nejvýš `doplnit` let starou)
    const doplnRadek = (e, r) => {
      if (!doplnit || Number.isFinite(e.value)) return e;
      for (let k = 1; k <= doplnit; k++) {
        const y = String(Number(r) - k), st = puvodni.get(y)?.get(e.country.code);
        if (st && Number.isFinite(st.value)) {
          return {...e, value:st.value, doplnenoZ:y, note:[L('údaj z roku ', 'data from ') + y, st.note].filter(Boolean).join(' · ')};
        }
      }
      return e;
    };
    const doplnene = new Map(roky.map((r) => [r, (serie.get(r).rows || []).map((e) => doplnRadek(e, r))]));
    const doplneneKod = new Map(roky.map((r) => [r, new Map(doplnene.get(r).map((e) => [e.country.code, e]))]));

    // 2. Hodnota vrstvy
    const fmtPuvodni = (v) => deps.chartValue(v, item);
    const [jednotkaRozdilu, jednotkaRozdiluCs] = procentni(item) ? [L('p. b.', 'pp'), 'p. b.'] : [item.unit, jednotkaCs(item)];
    let nazev = item.name, jednotka = item.unit, unitCs = jednotkaCs(item), format = null, popisVrstvy = L('Hodnota', 'Value');
    const info = new Map(); // rok → poznámka do legendy
    const hodnotyRoku = (r) => {
      const radky = doplnene.get(r);
      const konecne = radky.filter((e) => Number.isFinite(e.value));
      if (vrstva === 'poradi') {
        const s = [...konecne].sort((a, b) => b.value - a.value), poradi = new Map();
        s.forEach((e, i) => poradi.set(e.country.code, i && e.value === s[i - 1].value ? poradi.get(s[i - 1].country.code) : i + 1));
        info.set(r, L('1 = nejvyšší hodnota · ' + s.length + ' států s údajem', '1 = highest value · ' + s.length + ' countries with data'));
        return (e) => [poradi.get(e.country.code) ?? null, L('hodnota ', 'value ') + fmtPuvodni(e.value)];
      }
      if (vrstva === 'odchylka-eu' || vrstva === 'odchylka-svet') {
        const eu = vrstva === 'odchylka-eu';
        const zaklad = konecne.filter((e) => !eu || e.country.eu !== false);
        const med = median(zaklad.map((e) => e.value));
        info.set(r, med == null ? L('medián nelze spočítat', 'the median cannot be calculated') :
          (eu ? L('medián EU27 ', 'EU27 median ') : L('medián světa ', 'world median ')) + r + ': ' + fmtPuvodni(med) + ' (' + zaklad.length + L(' států)', ' countries)'));
        return (e) => [med == null || !Number.isFinite(e.value) ? null : e.value - med, L('hodnota ', 'value ') + fmtPuvodni(e.value)];
      }
      if (vrstva === 'zmena') {
        const r0 = String(Number(r) - n), drive = doplneneKod.get(r0);
        info.set(r, L('změna ', 'change ') + r0 + ' → ' + r);
        return (e) => {
          const st = drive?.get(e.country.code);
          if (!st || !Number.isFinite(st.value) || !Number.isFinite(e.value)) return [null, drive ? L('chybí údaj za ', 'no data for ') + r0 : L('rok ' + r0 + ' není v datech', r0 + ' is not in the data')];
          return [e.value - st.value, r0 + ': ' + fmtPuvodni(st.value) + ' → ' + r + ': ' + fmtPuvodni(e.value)];
        };
      }
      if (vrstva === 'prepocet') {
        info.set(r, prepocet.rozpocet ? L('částka v mil. EUR ÷ počet obyvatel', 'amount in EUR million ÷ population') :
          (item.unit || '%') + (prepocet.popisek === CELKEM ? ' × ' : ' ÷ ') + (prepocet.klice.includes('hdp') ? L('HDP v mld. USD', 'GDP in USD billion') : L('počet obyvatel', 'population')));
        return (e) => {
          if (!Number.isFinite(e.value)) return [null, ''];
          const rokZdroje = e.doplnenoZ || r;
          const u = (kod) => { const v = ctx.db.indicatorData?.[rokZdroje]?.[e.country.code]?.[kod]?.[0]; return Number.isFinite(v) ? v : NaN; };
          const v = prepocet.rozpocet ? castkaEur(ctx, rokZdroje, e.country) / u('obyvatele') : prepocet.f(e.value, u);
          return [Number.isFinite(v) ? v : null, prepocet.rozpocet ? '' : L('hodnota ', 'value ') + fmtPuvodni(e.value)];
        };
      }
      return (e) => [e.value, ''];
    };

    if (vrstva === 'poradi') {
      nazev = item.name + L(' · pořadí', ' · rank'); unitCs = 'pořadí'; jednotka = L(unitCs, 'rank'); popisVrstvy = L('Pořadí', 'Rank');
      format = (v) => english ? radova(v) : v + '. místo';
    } else if (vrstva === 'odchylka-eu' || vrstva === 'odchylka-svet') {
      popisVrstvy = VRSTVY[vrstva];
      nazev = item.name + ' · ' + malym(popisVrstvy); jednotka = jednotkaRozdilu; unitCs = jednotkaRozdiluCs;
      format = (v) => M.sJednotkou(seZnamenkem(v), jednotka);
    } else if (vrstva === 'zmena') {
      popisVrstvy = L('Změna za ' + n + (n === 1 ? ' rok' : ' let'), 'Change over ' + n + (n === 1 ? ' year' : ' years'));
      nazev = item.name + ' · ' + malym(popisVrstvy); jednotka = jednotkaRozdilu; unitCs = jednotkaRozdiluCs;
      format = (v) => M.sJednotkou(seZnamenkem(v), jednotka);
    } else if (vrstva === 'prepocet') {
      popisVrstvy = prepocet.popisek;
      nazev = prepocet.nazev; jednotka = prepocet.jednotka; unitCs = prepocet.jednotkaCs;
      format = (v) => M.sJednotkou(cislo(v), jednotka);
    }

    const novySeznam = new Map();
    for (const r of roky) {
      const hodnota = hodnotyRoku(r);
      const radky = doplnene.get(r).map((e) => {
        if (!vrstva) return e;
        if (!Number.isFinite(e.value)) return {...e, value:null, surova:null};
        const [v, poznamka] = hodnota(e);
        return {...e, value:v, surova:e.value, note:[poznamka, e.note].filter(Boolean).join(' · ')};
      }).sort((a, b) => a.value == null ? (b.value == null ? 0 : 1) : b.value == null ? -1 : b.value - a.value);
      const available = radky.filter((e) => Number.isFinite(e.value));
      const members = available.filter((e) => e.country.eu !== false);
      novySeznam.set(r, {...serie.get(r), year:r, rows:radky, available, members, median:median(members.map((e) => e.value)),
        memberCount:members.length});
    }

    const novyItem = vrstva ? {...item, name:nazev, unit:jednotka, unitCs} : item;
    const chartValue = (v, row) => row === novyItem && format ? (v == null || !Number.isFinite(v) ? '—' : format(v)) : deps.chartValue(v, row);
    const aktualni = novySeznam.get(ctx.year);
    const radek = (e) => [
      ...(vrstva ? [popisVrstvy, e.surova ?? '', item.unit || '%'] : []),
      ...(doplnit ? [e.doplnenoZ || ''] : [])];
    return {...ctx, item:novyItem, rows:aktualni.rows, available:aktualni.available,
      primary:aktualni.rows.find((e) => e.country.code === ctx.primary?.country.code) || ctx.primary,
      series:ctx.series ? novySeznam : null, deps:{...deps, chartValue},
      absolutni:vrstva === 'prepocet' ? prepocet.popisek === CELKEM : vrstva ? false : undefined,
      obratitBarvy:vrstva === 'poradi', poradiVzestupne:vrstva === 'poradi',
      csvNavic:{hlavicka:[...(vrstva ? L(['Vrstva', 'Původní hodnota', 'Jednotka původní hodnoty'], ['Layer', 'Original value', 'Unit of the original value']) : []), ...(doplnit ? [L('Doplněno z roku', 'Filled in from year')] : [])], radek},
      vrstvaMapy:{vrstva, popis:popisVrstvy, n, doplnit, info:(r) => info.get(r) || ''}};
  }
  (M.transformace ||= []).push(transformuj);

  // ---------- Další ukazatele ----------
  (M.dalsiKlice ||= []).push((params, row) => {
    if (volby(params).vrstva !== 'prepocet') return [];
    return row ? PREPOCTY[row.code]?.klice || [] : ROZPOCET.klice;
  });

  // ---------- Výchozí rok pohledu Mapa ----------
  M.rokPokryti = (db, row) => {
    const pocty = row.years.map((y) => [y, db.countries.filter((c) => Number.isFinite(db.indicatorData[y]?.[c.code]?.[row.code]?.[0])).length]);
    const nejvic = Math.max(0, ...pocty.map(([, p]) => p));
    if (!nejvic) return null;
    return pocty.filter(([, p]) => p >= .8 * nejvic).at(-1)[0];
  };

  // ---------- Ovládání, obrysy a legenda ----------
  M.rozsir({id:'vrstvy', poradi:20, init(api) {
    const {ctx, params, href} = api;
    const v = ctx.vrstvaMapy || {vrstva:null, doplnit:0, n:5};
    const prepocet = prepocetPro(ctx);
    const moznosti = [[null, L('Hodnota', 'Value')], ['poradi', L('Pořadí', 'Rank')], ['odchylka-eu', VRSTVY['odchylka-eu']], ['odchylka-svet', VRSTVY['odchylka-svet']],
      ...(prepocet ? [['prepocet', prepocet.popisek]] : []), ['zmena', L('Změna za N let', 'Change over N years')]];
    const reset = {'mapa-trida':null};
    const radaVrstvy = S.lista(S.prepinac(L('Vrstva', 'Layer'), 'mapa-vrstva', moznosti, v.vrstva, href, reset),
      v.vrstva === 'zmena' ? S.prepinac(L('Změna za', 'Change over'), 'mapa-zmena', [['1', L('1 rok', '1 year')], [null, L('5 let', '5 years')], ['10', L('10 let', '10 years')]],
        v.n === 5 ? null : String(v.n), href, reset) : null);
    const radaDoplneni = S.lista(S.prepinac(L('Doplnit poslední dostupnou hodnotu', 'Fill in the latest available value'), 'mapa-doplnit',
      [[null, L('Ne', 'No')], ['1', L('nejvýš 1 rok stará', 'at most 1 year old')], ['3', L('nejvýš 3 roky stará', 'at most 3 years old')], ['5', L('nejvýš 5 let stará', 'at most 5 years old')]],
      v.doplnit ? String(v.doplnit) : null, href, reset));
    radaVrstvy.classList.add('mapa-vrstvy-lista'); radaDoplneni.classList.add('mapa-vrstvy-lista');
    const volbyEl = api.panel.querySelector('.mapa-volby');
    const obsahVoleb = volbyEl?.querySelector('.mapa-volby-obsah');
    if (obsahVoleb) {
      // pohled #mapa: ⚙ Nastavení mapy (grafy/mapa-rozvrzeni.js), vrstva nahoře ve vyskakovacím panelu
      obsahVoleb.prepend(radaVrstvy, radaDoplneni);
    } else if (volbyEl) {
      volbyEl.querySelector('summary')?.after(radaVrstvy, radaDoplneni);
      const souhrn = volbyEl.querySelector('summary');
      if (souhrn && !/vrstva|layer/i.test(souhrn.textContent)) souhrn.textContent = L('Vrstva, ', 'Layer, ') + souhrn.textContent.charAt(0).toLowerCase() + souhrn.textContent.slice(1);
      if (['mapa-vrstva', 'mapa-zmena', 'mapa-doplnit'].some((k) => params.has(k))) volbyEl.open = true;
    } else {
      api.pridejDoListy(radaVrstvy);
    }

    const oznac = () => {
      const st = api.stav();
      if (!st) return;
      const jeDoplneny = (e) => Boolean(e?.doplnenoZ && Number.isFinite(e.value));
      for (const a of api.svg.querySelectorAll('a[data-kod]')) a.classList.toggle('mapa-doplneno', jeDoplneny(st.podleKodu.get(a.dataset.kod)));
      const doplneno = st.radky.filter((e) => jeDoplneny(e) && ctx.visible.has(e.country.code)).length;
      const pata = api.legenda.querySelector('.mapa-pata');
      if (!pata) return;
      const poznamky = [];
      if (v.vrstva) {
        const t = v.info(st.rok);
        poznamky.push(S.html('span', 'mapa-klic-vrstva', L('Vrstva · ', 'Layer · ') + v.popis + (t ? ' · ' + t : '')));
      }
      if (v.doplnit) {
        const s = S.html('span', 'mapa-klic-doplneno', L('Doplněno z dřívějších let (nejvýš ', 'Filled in from earlier years (at most ') + v.doplnit + ' ' +
          mnozne(v.doplnit, ['rok', 'roky', 'let'], ['year', 'years']) + '): ' + doplneno + ' ' + mnozne(doplneno, ['stát', 'státy', 'států'], ['country', 'countries']));
        poznamky.push(s);
      }
      pata.prepend(...poznamky);
    };
    api.on('obarveno', oznac);
    oznac();
  }});
})();
