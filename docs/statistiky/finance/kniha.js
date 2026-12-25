'use strict';

// Doplňky Rozpočtové knihy: rovnice rozpočtu nahoře, nástroje (podoba, účel výdajů, roky, hledání,
// CSV, tisk), kapitoly pod knihou (saldo, kam jde 100 Kč, dluh a majetek, úrovně vlády, EU,
// srovnání s Evropou) a srovnání otevřené položky s ostatními státy.
// finance.js volá KnihaDoplnky.vykresli(kontext) po vykreslení knihy a poPolozce(...) u otevřené položky.
window.KnihaDoplnky = (() => {
  const {L, locale, sJednotkou} = StatJazyk;
  const el = (id) => document.getElementById(id);
  const cela = new Intl.NumberFormat(locale, {maximumFractionDigits:0});
  const desetiny = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:1});
  const minus = (text) => String(text).replace(/-/g, '−');
  const fmt1 = (value) => value == null || !Number.isFinite(value) ? '—' : minus(desetiny.format(value));
  const fmt0 = (value) => value == null || !Number.isFinite(value) ? '—' : minus(cela.format(value));
  // Číslo s jednotkou knihy; anglicky se procento píše bez mezery („44.2% of GDP“).
  const sUnit = (cislo, unit) => L(cislo + ' ' + unit, sJednotkou(cislo, unit));
  const PROC = L(' %', '%'), PROC_HDP = L(' % HDP', '% of GDP');
  const EVROPA = ['IS', 'NO', 'CH'];
  let prehravani = null;
  let poVykresleni = null; // Prvek, který dostane fokus po příštím vykreslení knihy.
  const grafy = [];

  function prvek(tag, trida, text) {
    const e = document.createElement(tag);
    if (trida) e.className = trida;
    if (text != null) e.append(text);
    return e;
  }
  function odkaz(href, text, trida) {
    const a = prvek('a', trida, text);
    a.href = href;
    return a;
  }
  function median(hodnoty) {
    const s = hodnoty.filter((v) => v != null && Number.isFinite(v)).sort((a, b) => a - b);
    if (!s.length) return null;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  // Odkaz zdola nebo z grafu mění stránky knihy: posunout na ně, aby byla změna vidět.
  function naKnihu(e, selektor) {
    const a = e.target.closest('a[href]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    StatNavigace.pustPosun();
    el('ledger').querySelector('.spread').scrollIntoView({block:'start'});
    if (a.getAttribute('href') !== location.hash) poVykresleni = selektor;
  }
  const hlavni = (k, rok, stat) => k.accounts(rok, stat, {id:'prijmy', source:'gov_10a_main'});
  const castka = (bunky, kod) => bunky?.[kod]?.[1];

  // ---------- Rovnice rozpočtu ----------
  function rovnice(k) {
    const {year, country, measure, bases, currency} = k;
    const unit = k.measureUnit(measure, currency);
    const sekceP = k.bookSection(country, 'prijmy'), sekceV = k.bookSection(country, 'vydaje');
    const prijmy = castka(k.accounts(year, country, sekceP), sekceP.root);
    const vydaje = castka(k.accounts(year, country, sekceV), sekceV.root);
    const saldoBunka = k.accounts(year, country, {id:'bilance'}).B9;
    const saldo = saldoBunka?.[1] ?? (prijmy != null && vydaje != null ? prijmy - vydaje : null);
    const dluhHdp = k.db.indicatorData[year]?.[country.code]?.['dluh-hdp']?.[0];
    const dluh = k.db.data[year]?.[country.code]?.gov_10dd_edpt1?.GD?.[1] ?? null;
    const pas = prvek('div', 'kniha-rovnice');
    pas.id = 'book-equation';
    pas.setAttribute('role', 'group');
    pas.setAttribute('aria-label', L('Rozpočet v jednom řádku', 'The budget in one line'));
    const clen = (popisek, hodnota, trida, href) => {
      const box = href ? odkaz(href, '', 'kniha-rovnice-clen ' + trida) : prvek('span', 'kniha-rovnice-clen ' + trida);
      box.append(prvek('small', null, popisek), prvek('strong', 'mono', hodnota));
      return box;
    };
    const znak = (t) => { const s = prvek('span', 'kniha-rovnice-znak', t); s.setAttribute('aria-hidden', 'true'); return s; };
    pas.append(
      clen(L('Příjmy', 'Revenue'), k.measured(prijmy, measure, bases), 'prijmy', k.href({strana:null})),
      znak('−'),
      clen(L('Výdaje', 'Expenditure'), k.measured(vydaje, measure, bases), 'vydaje', k.href({strana:'TE'})),
      znak('='),
      clen(saldo > 0 ? L('Přebytek', 'Surplus') : saldo < 0 ? L('Schodek', 'Deficit') : L('Saldo', 'Balance'), (saldo > 0 ? '+' : '') + k.measured(saldo, measure, bases), saldo < 0 ? 'schodek' : 'prebytek'),
      prvek('span', 'kniha-rovnice-jednotka mono', unit));
    if (dluhHdp != null || dluh != null) {
      const text = measure === 'hdp' || dluh == null ? fmt1(dluhHdp) + PROC_HDP : sUnit(k.measured(dluh, measure, bases), unit) + (dluhHdp != null ? ' · ' + fmt1(dluhHdp) + PROC_HDP : '');
      pas.append(clen(L('Dluh na konci roku', 'Debt at year end'), text, 'dluh', '#kniha-dluh'));
    }
    return pas;
  }

  // ---------- Nástroje ----------
  function nastroje(k) {
    const {params, year, country, db} = k;
    const lista = prvek('div', 'kniha-nastroje');
    lista.id = 'book-tools';
    const podoba = ['dlazdice', 'tok'].includes(params.get('podoba')) ? params.get('podoba') : null;
    const maGrafy = Boolean(window.KnihaGrafy) && country.profile !== 'weo';
    if (maGrafy) lista.append(StatGrafy.prepinac(L('Podoba', 'Layout'), 'podoba', [[null, L('Seznam', 'List')], ['dlazdice', L('Dlaždice', 'Tiles')], ['tok', L('Tok peněz', 'Money flow')]], podoba, k.href));
    const ucel = db.sections.find((s) => s.id === 'ucel');
    if (ucel && k.accounts(year, country, ucel).TOTAL?.[1] != null && !country.bookExpense) {
      lista.append(StatGrafy.prepinac(L('Výdaje', 'Expenditure'), 'vydaje-podle', [[null, L('Podle druhu', 'By type')], ['ucel', L('Podle účelu', 'By function')]],
        params.get('vydaje-podle') === 'ucel' ? 'ucel' : null, (zmena) => k.href({...zmena, ucel:null, vydaje:null})));
    }
    // Posuvník roku s přehráváním.
    const roky = db.years.filter((y) => castka(hlavni(k, y, country), 'TR') != null || castka(k.accounts(y, country, k.bookSection(country, 'prijmy')), 'TR') != null);
    if (roky.length > 1) {
      const box = prvek('div', 'kniha-roky');
      const popisek = prvek('label', 'kniha-roky-popis');
      const vstup = document.createElement('input');
      vstup.type = 'range';
      vstup.min = 0; vstup.max = roky.length - 1; vstup.step = 1;
      vstup.value = Math.max(0, roky.indexOf(year));
      vstup.id = 'book-year-range';
      vstup.setAttribute('aria-valuetext', year);
      const vybrany = prvek('output', 'mono', year);
      popisek.append(L('Rok ', 'Year '), vstup, vybrany);
      vstup.addEventListener('input', () => { vybrany.textContent = roky[vstup.value]; vstup.setAttribute('aria-valuetext', roky[vstup.value]); });
      vstup.addEventListener('change', () => { zastav(); location.hash = k.href({rok:roky[vstup.value]}); });
      const hraj = prvek('button', 'kniha-tlacitko', prehravani ? L('Zastavit', 'Stop') : L('Přehrát roky', 'Play years'));
      hraj.type = 'button';
      hraj.id = 'book-year-play';
      hraj.setAttribute('aria-pressed', String(Boolean(prehravani)));
      hraj.addEventListener('click', () => {
        if (prehravani) { zastav(); hraj.textContent = L('Přehrát roky', 'Play years'); hraj.setAttribute('aria-pressed', 'false'); return; }
        let i = roky.indexOf(year);
        if (i < 0 || i >= roky.length - 1) i = -1;
        prehravani = setInterval(() => {
          i += 1;
          if (i >= roky.length) { zastav(); return; }
          history.replaceState(null, '', k.href({rok:roky[i]}));
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }, 1600);
        hraj.textContent = L('Zastavit', 'Stop');
        hraj.setAttribute('aria-pressed', 'true');
      });
      box.append(popisek, hraj, prvek('span', 'mono kniha-roky-meze', roky[0] + '–' + roky.at(-1)));
      lista.append(box);
    }
    // Hledání položky v obou stranách knihy; stát jen se součty nemá co hledat.
    const hledani = prvek('div', 'kniha-hledani');
    const pole = document.createElement('input');
    pole.type = 'search';
    pole.id = 'book-search';
    pole.placeholder = L('Najít položku, např. úroky, DPH, důchody', 'Find an item, e.g. interest, VAT, pensions');
    pole.setAttribute('aria-label', L('Najít položku v knize', 'Find an item in the book'));
    pole.setAttribute('aria-controls', 'book-search-results');
    pole.autocomplete = 'off';
    const vysledky = prvek('ul', 'kniha-hledani-vysledky');
    vysledky.id = 'book-search-results';
    vysledky.hidden = true;
    pole.addEventListener('input', () => hledej(k, pole.value, vysledky));
    pole.addEventListener('focus', () => hledej(k, pole.value, vysledky));
    pole.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { pole.value = ''; vysledky.hidden = true; }
      if (e.key === 'Enter') vysledky.querySelector('a')?.click();
    });
    hledani.append(pole, vysledky);
    if (country.profile !== 'weo') lista.append(hledani);
    const akce = prvek('div', 'kniha-akce');
    const csv = prvek('button', 'kniha-tlacitko', L('Stáhnout CSV', 'Download CSV'));
    csv.type = 'button';
    csv.addEventListener('click', () => stahniCsv(k));
    const tisk = prvek('button', 'kniha-tlacitko', L('Vytisknout', 'Print'));
    tisk.type = 'button';
    tisk.addEventListener('click', () => window.print());
    akce.append(csv, tisk);
    lista.append(akce);
    // Na telefonu se další možnosti schovají pod jeden řádek, aby kniha začínala výš.
    if (!window.matchMedia('(max-width: 40rem)').matches) return lista;
    const dalsi = prvek('details', 'kniha-vice');
    dalsi.id = 'book-more';
    akce.append(StatNavigace.odkazTlacitko(), prvek('span', 'kniha-zdroj mono', el('edition').textContent));
    const souhrn = prvek('summary', null, L('Další možnosti: ', 'More options: ') + (country.profile === 'weo' ? L('roky, CSV, odkaz', 'years, CSV, link') : L('podoba, roky, hledání, CSV, odkaz', 'layout, years, search, CSV, link')));
    dalsi.append(souhrn, ...lista.childNodes);
    // Otevřené zůstanou, jen když je čtenář otevřel: jinak by odsunuly knihu dolů.
    dalsi.open = sessionStorage.getItem('kniha-vice') === '1';
    dalsi.addEventListener('toggle', () => sessionStorage.setItem('kniha-vice', dalsi.open ? '1' : '0'));
    lista.append(dalsi);
    return lista;
  }

  function zastav() {
    if (prehravani) clearInterval(prehravani);
    prehravani = null;
  }

  const bezDiakritiky = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const synonyma = L({duchod:['D62PAY_GF1002', 'GF1002', 'D621', 'GF1003'], urok:['D41PAY', 'D41REC'], investic:['P51G', 'P5'], dph:['D211'], plat:['D1PAY', 'D11'], mzd:['D1PAY', 'D11'],
    zdravot:['GF07', 'D632'], skol:['GF09'], vzdelav:['GF09'], obran:['GF02'], dan:['D2REC', 'D5REC'], pojist:['D61'], eu:['D9REC', 'D74'],
    ucitel:['GF09'], univerzit:['GF0904'], 'vysok':['GF0904'], nemocnic:['GF0703'], lekar:['GF0702', 'GF07'], armad:['GF02'], vojsk:['GF02'], polici:['GF0301'],
    hasic:['GF0302'], soud:['GF0303'], vezni:['GF0304'], silnic:['GF0405'], dalnic:['GF0405'], zeleznic:['GF0405']},
  {pension:['D62PAY_GF1002', 'GF1002', 'D621', 'GF1003'], interest:['D41PAY', 'D41REC'], debt:['D41PAY', 'GF0107'], invest:['P51G', 'P5'], vat:['D211'], salar:['D1PAY', 'D11'], wage:['D1PAY', 'D11'],
    health:['GF07', 'D632'], school:['GF09'], educat:['GF09'], defen:['GF02'], tax:['D2REC', 'D5REC'], insur:['D61'], european:['D9REC', 'D74'], 'eu fund':['D9REC', 'D74'], 'eu budget':['D9REC', 'D74'],
    teacher:['GF09'], universit:['GF0904'], hospital:['GF0703'], doctor:['GF0702', 'GF07'], army:['GF02'], militar:['GF02'], police:['GF0301'],
    fire:['GF0302'], court:['GF0303'], prison:['GF0304'], road:['GF0405'], motorway:['GF0405'], rail:['GF0405']});
  function hledej(k, dotaz, seznam) {
    const q = bezDiakritiky(dotaz.trim());
    seznam.replaceChildren();
    if (q.length < 2) { seznam.hidden = true; return; }
    const kody = Object.entries(synonyma).filter(([klic]) => q.includes(klic) || klic.startsWith(q)).flatMap(([, v]) => v);
    const nalezy = [];
    const sekce = [[k.sideSections.TR, k.year], [k.sideSections.TE, k.year]];
    const ucel = k.db.sections.find((s) => s.id === 'ucel');
    // Účel výdajů vychází později: hledat v posledním roce, který ho má.
    const rokUcelu = ucel && k.sideSections.TE !== ucel &&
      [...k.db.years].reverse().find((y) => y <= k.year && k.accounts(y, k.country, ucel).TOTAL?.[1] != null);
    if (rokUcelu) sekce.push([ucel, rokUcelu]);
    const projdi = (kody, nahradni) => {
      for (const [s, rok] of sekce) {
        const bunky = k.accounts(rok, k.country, s);
        for (const r of s.rows) {
          if (!r.parent || bunky[r.code]?.[1] == null) continue;
          const jmeno = k.bookName(r);
          const text = bezDiakritiky(jmeno + ' ' + r.name + ' ' + r.code);
          const urceny = kody.findIndex((kod) => r.code.startsWith(kod));
          if ((!nahradni && text.includes(q)) || urceny >= 0) nalezy.push([s, r, jmeno, bunky[r.code][1], rok, urceny < 0 ? kody.length : urceny]);
        }
      }
    };
    projdi(kody);
    // Stát bez podrobného členění podle účelu: místo policie aspoň nadřazený Veřejný pořádek a bezpečnost.
    if (!nalezy.some(([, r]) => r.code.startsWith('GF'))) projdi(kody.filter((kod) => /^GF\d{4}$/.test(kod)).map((kod) => kod.slice(0, 4)), true);
    // Ručně určené položky před shodou v textu.
    nalezy.sort((a, b) => a[5] - b[5]);
    for (const [s, r, jmeno, hodnota, rok] of nalezy.slice(0, 8)) {
      const zmeny = {[s.id]:r.code, strana:s.root === 'TR' ? null : 'TE'};
      if (s.id === 'ucel') zmeny['vydaje-podle'] = 'ucel';
      if (rok !== k.year) zmeny.rok = rok;
      const li = prvek('li');
      const a = odkaz(k.href(zmeny), '', 'kniha-hledani-odkaz');
      a.dataset.focus = 'back-' + (s.root === 'TR' ? 'TR' : 'TE');
      a.append(prvek('span', null, jmeno), prvek('small', 'mono', (s.root === 'TR' ? L('příjmy', 'revenue') : L('výdaje', 'expenditure')) + (rok !== k.year ? ' ' + rok : '') + ' · ' +
        sUnit(k.measured(hodnota, k.measure, rok !== k.year ? k.basesFor(rok) : k.bases), k.measureUnit(k.measure, k.currency))));
      li.append(a);
      seznam.append(li);
    }
    if (!nalezy.length) seznam.append(prvek('li', 'kniha-hledani-nic', L('Nic nenalezeno.', 'Nothing found.')));
    seznam.hidden = false;
  }

  function stahniCsv(k) {
    const radky = [L(['Strana', 'Kód položky', 'Položka', 'Nadřazená položka', k.country.currency + ' (mil.)', 'EUR (mil.)', 'Podíl na celku (%)', 'Procento HDP'],
      ['Side', 'Item code', 'Item', 'Parent item', k.country.currency + ' (million)', 'EUR (million)', 'Share of total (%)', '% of GDP'])];
    for (const [strana, s] of [[L('příjmy', 'revenue'), k.sideSections.TR], [L('výdaje', 'expenditure'), k.sideSections.TE]]) {
      const bunky = k.accounts(k.year, k.country, s);
      const celek = castka(bunky, s.root);
      for (const r of s.rows) {
        const b = bunky[r.code];
        if (b?.[1] == null) continue;
        radky.push([strana, r.code, r.name, r.parent || '', b[1], b[0], celek ? Number((b[1] / celek * 100).toFixed(2)) : null,
          k.bases.gdp ? Number((b[1] / k.bases.gdp * 100).toFixed(3)) : null]);
      }
    }
    k.downloadRows(radky, L('rozpoctova-kniha-', 'budget-book-') + k.country.code + '-' + k.year);
  }

  // ---------- Podoba knihy: dlaždice a tok peněz ----------
  function model(k, s, kod) {
    const bunky = k.accounts(k.year, k.country, s);
    const deti = k.sortedChildren(s, kod, bunky).filter((r) => !(s.groups || []).some((g) => g.id === r.group));
    return deti.map((r) => {
      const hodnota = castka(bunky, r.code);
      const ma = k.sortedChildren(s, r.code, bunky).some((d) => castka(bunky, d.code) != null);
      return {code:r.code, name:k.bookName(r), amount:hodnota == null ? null : prepocet(k, hodnota),
        label:k.measured(hodnota, k.measure, k.bases), href:ma ? k.href({[s.id]:r.code, strana:s === k.sideSections.TE ? 'TE' : null}) : undefined};
    });
  }
  function prepocet(k, hodnota) {
    const {measure, bases} = k;
    if (measure === 'hdp') return bases.gdp ? hodnota / bases.gdp * 100 : null;
    if (measure === 'obyvatel') return bases.people ? hodnota / bases.people : null;
    if (measure === 'eur') return bases.eur ? hodnota * bases.eur / 1000 : null;
    return hodnota / 1000;
  }
  function podoba(k) {
    while (grafy.length) grafy.pop().destroy?.();
    el('book-flow')?.remove();
    for (const root of ['TR', 'TE']) {
      const strana = el(root);
      strana.querySelector('.kniha-dlazdice')?.remove();
      const radky = strana.querySelector('.book-rows');
      if (radky) radky.hidden = false;
    }
    const volba = k.params.get('podoba');
    // Tok peněz nahradí seznam položek; seznam se vrátí, když je některá položka otevřená.
    el('ledger').classList.toggle('jen-tok', volba === 'tok' && Boolean(window.KnihaGrafy) && k.country.profile !== 'weo' &&
      !Object.values(k.sideSections).some((s) => k.params.get(s.id) && k.params.get(s.id) !== s.root));
    if (!window.KnihaGrafy || k.country.profile === 'weo') return;
    const unit = k.measureUnit(k.measure, k.currency);
    if (volba === 'dlazdice') {
      const pary = Object.entries(k.sideSections);
      const celky = pary.map(([, s]) => prepocet(k, castka(k.accounts(k.year, k.country, s), k.params.get(s.id) || s.root)) || 0);
      for (const [root, s] of pary) {
        const strana = el(root), radky = strana.querySelector('.book-rows');
        if (!radky) continue;
        const kod = k.params.get(s.id) || s.root;
        const items = model(k, s, kod);
        if (items.filter((i) => i.amount > 0).length < 2) continue;
        const box = prvek('div', 'kniha-dlazdice');
        radky.before(box);
        radky.hidden = true;
        const celek = prepocet(k, castka(k.accounts(k.year, k.country, s), kod));
        const naVrcholu = !k.params.get(s.id);
        grafy.push(KnihaGrafy.dlazdice(box, {title:root === 'TR' ? L('Příjmy jako dlaždice', 'Revenue as tiles') : L('Výdaje jako dlaždice', 'Expenditure as tiles'), unit, currency:null, total:celek, items,
          side:root === 'TR' ? 'prijmy' : 'vydaje', scaleTotal:naVrcholu ? Math.max(...celky) : undefined,
          gapLabel:naVrcholu ? (root === 'TR' ? L('Chybí do výdajů (schodek)', 'Gap (deficit)') : L('Přebytek', 'Surplus')) : undefined}));
      }
    } else if (volba === 'tok') {
      const sp = k.sideSections.TR, sv = k.sideSections.TE;
      const box = prvek('section', 'kniha-tok');
      box.id = 'book-flow';
      box.setAttribute('aria-label', L('Tok peněz rozpočtem', 'Money flow through the budget'));
      el('ledger').querySelector('.spread').before(box);
      box.addEventListener('click', (e) => naKnihu(e, '#ledger .leaf:not([hidden]) .book-path a:last-of-type'));
      const saldo = k.accounts(k.year, k.country, {id:'bilance'}).B9?.[1];
      grafy.push(KnihaGrafy.tok(box, {currency:null, unit, title:L('Odkud peníze přicházejí a kam odcházejí', 'Where the money comes from and where it goes'),
        revenue:model(k, sp, sp.root), expense:model(k, sv, sv.root), balance:saldo == null ? undefined : prepocet(k, saldo)}));
    }
  }

  // ---------- Kapitoly pod knihou ----------
  function kapitola(id, nadpis, uvod) {
    const s = prvek('section', 'kniha-kapitola');
    s.id = id;
    s.setAttribute('aria-labelledby', id + '-nadpis');
    const h = prvek('h2', null, nadpis);
    h.id = id + '-nadpis';
    s.append(h);
    if (uvod) s.append(prvek('p', 'kniha-kapitola-uvod', uvod));
    return s;
  }
  // slovni: pořadí sloupce se slovním popisem místo čísla.
  function tabulka(radky, hlavicka, slovni) {
    const t = prvek('table', 'kniha-tabulka');
    if (hlavicka) {
      const tr = prvek('tr');
      hlavicka.forEach((h, i) => { const th = prvek('th', i && i !== slovni ? 'cislo' : null, h); th.scope = 'col'; tr.append(th); });
      const thead = prvek('thead'); thead.append(tr); t.append(thead);
    }
    const tbody = prvek('tbody');
    for (const r of radky) {
      const tr = prvek('tr', r.trida);
      r.bunky.forEach((b, i) => {
        const td = prvek(i ? 'td' : 'th', i && i !== slovni ? 'cislo mono' : null);
        if (!i) td.scope = 'row';
        td.append(b ?? '—');
        tr.append(td);
      });
      tbody.append(tr);
    }
    t.append(tbody);
    return t;
  }
  function pruhy(polozky, jednotka) {
    // Jednoduchý vodorovný pruhový graf z hodnot (záporné hodnoty doleva).
    const max = Math.max(...polozky.map((p) => Math.abs(p.hodnota || 0)), 1e-9);
    const zaporne = polozky.some((p) => p.hodnota < 0);
    const box = prvek('div', 'kniha-pruhy' + (zaporne ? ' se-znamenkem' : ''));
    for (const p of polozky) {
      const r = prvek('div', 'kniha-pruh');
      const stopa = prvek('span', 'kniha-pruh-stopa');
      stopa.setAttribute('aria-hidden', 'true');
      const i = prvek('i', p.hodnota < 0 ? 'zaporny' : null);
      i.style.width = Math.abs(p.hodnota || 0) / max * (zaporne ? 50 : 100) + '%';
      stopa.append(i);
      r.append(prvek('span', 'kniha-pruh-nazev', p.nazev), stopa, prvek('span', 'kniha-pruh-hodnota mono', p.text ?? (jednotka ? sUnit(fmt1(p.hodnota), jednotka) : fmt1(p.hodnota))));
      box.append(r);
    }
    return box;
  }

  function kapitolaSaldo(k) {
    const {year, country, measure, bases, currency} = k;
    const b = k.accounts(year, country, k.bookSection(country, 'prijmy'));
    const v = k.accounts(year, country, k.bookSection(country, 'vydaje'));
    const tr = castka(b, 'TR'), te = castka(v, 'TE'), d9r = castka(b, 'D9REC'), p5 = castka(v, 'P5'), np = castka(v, 'NP') ?? 0, d9p = castka(v, 'D9PAY'), uroky = castka(v, 'D41PAY');
    const saldo = k.accounts(year, country, {id:'bilance'}).B9?.[1] ?? (tr != null && te != null ? tr - te : null);
    if (saldo == null) return null;
    const unit = k.measureUnit(measure, currency);
    const s = kapitola('kniha-saldo', L('Saldo podrobněji', 'The balance in detail'), L('Schodek nebo přebytek jde rozdělit na běžný provoz a investice. Primární saldo nepočítá úroky z dluhu, ukazuje tedy, jestli by stát vyšel bez starých dluhů.', 'The deficit or surplus can be split into day-to-day running and investment. The primary balance leaves out interest on debt, so it shows whether the budget would add up without past borrowing.'));
    const radky = [];
    const radek = (nazev, hodnota, popis) => radky.push({bunky:[nazev, hodnota == null ? '—' : (hodnota > 0 ? '+' : '') + k.measured(hodnota, measure, bases), popis]});
    radek(L('Saldo celkem', 'Total balance'), saldo, L('příjmy − výdaje', 'revenue − expenditure'));
    if ([tr, te, d9r, p5, d9p].every((x) => x != null)) {
      radek(L('Běžné saldo', 'Current balance'), (tr - d9r) - (te - p5 - np - d9p), L('běžné příjmy − běžné výdaje (bez investic)', 'current revenue − current expenditure (without investment)'));
      radek(L('Kapitálové saldo', 'Capital balance'), d9r - (p5 + np + d9p), L('přijaté kapitálové transfery − investice a kapitálové transfery', 'capital transfers received − investment and capital transfers paid'));
    }
    if (uroky != null) radek(L('Primární saldo', 'Primary balance'), saldo + uroky, L('saldo bez placených úroků (', 'balance without interest paid (') + sUnit(k.measured(uroky, measure, bases), unit) + ')');
    s.append(tabulka(radky, [L('Saldo', 'Balance'), unit, L('Jak se počítá', 'How it is calculated')], 2));
    return s;
  }

  function kapitolaSto(k) {
    const {db, year, country} = k;
    const ucel = db.sections.find((s) => s.id === 'ucel' || s.id === country.bookExpense);
    const sekce = country.bookExpense ? db.sections.find((s) => s.id === country.bookExpense) : db.sections.find((s) => s.id === 'ucel');
    if (!sekce || !window.KnihaGrafy) return null;
    const rok = [...db.years].reverse().find((y) => y <= year && k.accounts(y, country, sekce).TOTAL?.[1] != null);
    if (!rok) return null;
    const bunky = k.accounts(rok, country, sekce);
    const items = sekce.rows.filter((r) => r.parent === 'TOTAL' && castka(bunky, r.code) > 0).map((r) => ({code:r.code, name:k.bookName(r), amount:castka(bunky, r.code)}));
    if (items.length < 3) return null;
    const s = kapitola('kniha-sto', L('Kam jde 100 ' + k.currency, 'Where 100 ' + k.currency + ' goes'),
      L('Veřejné výdaje podle účelu (klasifikace COFOG) za rok ' + rok, 'Public expenditure by function (COFOG classification) in ' + rok) +
      (rok !== year ? L(', novější rozpad zatím nevyšel.', '. A newer breakdown has not been published yet.') : '.'));
    s.classList.add('siroka');
    const graf = prvek('div', 'kniha-sto-graf');
    const kalk = prvek('div', 'kniha-kalkulacka');
    const dvojice = prvek('div', 'kniha-dvojice');
    dvojice.append(graf, kalk);
    s.append(dvojice);
    requestAnimationFrame(() => {
      grafy.push(KnihaGrafy.sto(graf, {currency:k.currency, year:rok, items, strucne:true}));
      grafy.push(KnihaGrafy.kalkulacka(kalk, {currency:k.currency, year:rok, items, title:L('Kam jdou moje daně', 'Where my taxes go')}));
    });
    // Kniha, která výdaje podle účelu už ukazuje (Čína), odkaz nepotřebuje.
    if (!country.bookExpense) {
      const jinyRok = rok !== year;
      const dalsi = odkaz(k.href({'vydaje-podle':'ucel', ucel:null, strana:'TE', ...(jinyRok ? {rok} : {})}),
        L('Otevřít výdaje podle účelu ' + (jinyRok ? 'za rok ' + rok + ' ' : '') + 'v knize →', 'Open expenditure by function ' + (jinyRok ? 'for ' + rok + ' ' : '') + 'in the book →'), 'kniha-dalsi');
      dalsi.addEventListener('click', (e) => naKnihu(e, '#TE h2 button'));
      s.append(dalsi);
    }
    return s;
  }

  function kapitolaKolik(k) {
    const {year, country, bases, currency} = k;
    const te = castka(k.accounts(year, country, k.sideSections.TE), k.sideSections.TE.root);
    const tr = castka(k.accounts(year, country, k.sideSections.TR), k.sideSections.TR.root);
    if (te == null) return null;
    const uroky = castka(k.accounts(year, country, k.bookSection(country, 'vydaje')), 'D41PAY');
    const dni = (Number(year) % 4 === 0) ? 366 : 365;
    const s = kapitola('kniha-kolik', L('Kolik to dělá', 'What it adds up to'), L('Roční částky přepočtené na den a na jednoho obyvatele, aby se daly představit.', 'Annual amounts converted to a single day and a single person to make them easier to picture.'));
    const radky = [];
    const mil = (x) => x >= 1000 ? fmt1(x / 1000) + L(' mld. ', ' bn ') + currency : fmt0(x) + L(' mil. ', ' m ') + currency;
    radky.push({bunky:[L('Výdaje za jeden den', 'Expenditure per day'), mil(te / dni)]});
    if (tr != null) radky.push({bunky:[L('Příjmy za jeden den', 'Revenue per day'), mil(tr / dni)]});
    if (uroky != null) radky.push({bunky:[L('Úroky z dluhu za jeden den', 'Interest on debt per day'), mil(uroky / dni)]});
    if (bases.people) {
      radky.push({bunky:[L('Výdaje na obyvatele za rok', 'Expenditure per person per year'), fmt0(te / bases.people) + ' ' + currency]});
      radky.push({bunky:[L('Výdaje na obyvatele za den', 'Expenditure per person per day'), fmt0(te / bases.people / dni) + ' ' + currency]});
      if (uroky != null) radky.push({bunky:[L('Úroky na obyvatele za rok', 'Interest per person per year'), fmt0(uroky / bases.people) + ' ' + currency]});
      const mzda = k.db.indicatorData[year]?.[country.code]?.['mzda-cista']?.[0] ?? k.db.indicatorData[String(Number(year) - 1)]?.[country.code]?.['mzda-cista']?.[0];
      if (mzda && bases.eur) {
        // Čistá mzda je roční v EUR; výdaje na obyvatele v národní měně se převedou kurzem knihy.
        const pomer = (te / bases.people * bases.eur) / mzda;
        if (Number.isFinite(pomer) && pomer > 0.05 && pomer < 5) radky.push({bunky:[L('Výdaje na obyvatele ve srovnání s průměrnou roční čistou mzdou', 'Expenditure per person as a share of average annual net earnings'), fmt0(pomer * 100) + PROC]});
      }
    }
    s.append(tabulka(radky));
    if (bases.peopleYear && bases.peopleYear !== year) s.append(prvek('p', 'kniha-poznamka', L('Počet obyvatel je za rok ' + bases.peopleYear + ', novější zatím není.', 'The population figure is for ' + bases.peopleYear + ', a newer one is not available yet.')));
    return s;
  }

  function kapitolaDluh(k) {
    const {db, year, country, measure, bases, currency} = k;
    const d = db.data[year]?.[country.code] || {};
    const edp = d.gov_10dd_edpt1 || {}, drz = d.gov_10dd_ggd || {}, fa = d.gov_10a_ggfa || {}, zar = d.gov_cl_guar || {};
    const dluhHdp = db.indicatorData[year]?.[country.code]?.['dluh-hdp']?.[0];
    if (edp.GD?.[1] == null && dluhHdp == null) return null;
    const unit = k.measureUnit(measure, currency);
    // Úvod slibuje rozpis, proto je jen tam, kde nějaký je.
    const maRozpis = ['GD_F3', 'GD_F4', 'GD_F2'].some((kod) => edp[kod]?.[1] != null) || fa.BF90?.[1] != null;
    const s = kapitola('kniha-dluh', L('Dluh a majetek', 'Debt and assets'), maRozpis ? L('Kolik vládní instituce dluží na konci roku, v jaké podobě, kdo jim půjčil a jaký finanční majetek mají proti tomu.', 'How much general government owes at the end of the year, in what form, who lent the money and what financial assets it holds against the debt.') : null);
    const radky = [];
    if (edp.GD?.[1] != null) radky.push({bunky:[L('Dluh celkem (maastrichtský)', 'Total debt (Maastricht definition)'), sUnit(k.measured(edp.GD[1], measure, bases), unit)], trida:'souhrn'});
    if (dluhHdp != null) radky.push({bunky:[L('Dluh v % HDP', 'Debt as % of GDP'), fmt1(dluhHdp) + PROC]});
    if (radky.length) s.append(tabulka(radky));
    // Vývoj dluhu v % HDP.
    const body = db.years.filter((y) => y <= year).map((y) => [y, db.indicatorData[y]?.[country.code]?.['dluh-hdp']?.[0] ?? null]);
    const spark = k.sparkline(body, L('Dluh v % HDP po letech: ', 'Debt as % of GDP by year: ') + body.filter(([, v]) => v != null).map(([y, v]) => y + ' ' + fmt1(v)).join(', '));
    if (spark) { const w = prvek('p', 'kniha-spark'); w.append(spark, prvek('small', 'mono', L('dluh v % HDP, ', 'debt as % of GDP, ') + body.find(([, v]) => v != null)[0] + '–' + year)); s.append(w); }
    const nastroje = [['GD_F3', L('Dluhopisy', 'Debt securities')], ['GD_F4', L('Úvěry', 'Loans')], ['GD_F2', L('Oběživo a vklady', 'Currency and deposits')]].filter(([kod]) => edp[kod]?.[1] != null);
    if (nastroje.length) {
      s.append(prvek('h3', null, L('Podle podoby', 'By instrument')));
      s.append(pruhy(nastroje.map(([kod, n]) => ({nazev:n, hodnota:prepocet(k, edp[kod][1]), text:sUnit(k.measured(edp[kod][1], measure, bases), unit)}))));
      if (edp.GD_F31?.[1] != null) s.append(prvek('p', 'kniha-poznamka', L('Z dluhopisů je krátkodobých (splatných do roka) ', 'Of the debt securities, short-term ones (due within a year) make up ') + sUnit(k.measured(edp.GD_F31[1], measure, bases), unit) + '.'));
    }
    const drzitele = [['S12', L('Banky a finanční instituce', 'Banks and financial institutions')], ['S11', L('Podniky', 'Non-financial companies')],
      ['S14_S15', L('Domácnosti', 'Households')], ['S2', L('Zahraničí', 'Holders abroad')]].filter(([kod]) => drz[kod]?.[1] != null);
    const rokDrzitelu = drzitele.length ? year : null;
    if (drzitele.length) {
      s.append(prvek('h3', null, L('Kdo státu půjčil', 'Who lent the money')));
      const celek = drz.S1_S2?.[1] || drzitele.reduce((a, [kod]) => a + drz[kod][1], 0);
      s.append(pruhy(drzitele.map(([kod, n]) => ({nazev:n, hodnota:drz[kod][1] / celek * 100, text:fmt0(drz[kod][1] / celek * 100) + PROC}))));
      if (drz.S121?.[1] > 0) s.append(prvek('p', 'kniha-poznamka', L('Centrální banka drží ', 'The central bank holds ') + sUnit(k.measured(drz.S121[1], measure, bases), unit) + '.'));
    }
    if (fa.BF90?.[1] != null) {
      s.append(prvek('h3', null, L('Finanční majetek', 'Financial assets')));
      const r = [];
      for (const [kod, n] of [['ASS.F', L('Finanční aktiva (vklady, půjčky, akcie)', 'Financial assets (deposits, loans, shares)')],
        ['LIAB.F', L('Finanční závazky', 'Financial liabilities')], ['BF90', L('Čisté finanční jmění', 'Net financial worth')]]) {
        if (fa[kod]?.[1] != null) r.push({bunky:[n, sUnit(k.measured(fa[kod][1], measure, bases), unit)], trida:kod === 'BF90' ? 'souhrn' : null});
      }
      s.append(tabulka(r));
    }
    if (zar.FGT?.[1] != null) {
      s.append(prvek('p', 'kniha-poznamka', L('Záruky, které stát poskytl za cizí dluhy (podmíněné závazky): ', 'Guarantees given by the state for the debts of others (contingent liabilities): ') +
        sUnit(k.measured(zar.FGT[1], measure, bases), unit) + '.'));
    }
    if (!country.eu && !nastroje.length) s.append(prvek('p', 'kniha-poznamka', L('Podrobné členění dluhu a finanční rozvahu zveřejňuje Eurostat jen pro státy EU a Norsko.', 'Eurostat publishes the detailed breakdown of debt and the financial balance sheet only for EU countries and Norway.')));
    s.append(odkaz(k.href({zobrazeni:'vyvoj', ukazatel:'dluh.dluh-hdp', stat:country.code}), L('Vývoj dluhu v časové řadě →', 'Debt over time →'), 'kniha-dalsi'));
    void rokDrzitelu;
    return s;
  }

  function kapitolaUrovne(k) {
    const {db, year, country, measure, bases, currency} = k;
    const sub = db.data[year]?.[country.code]?.gov_10a_main_sub;
    if (!sub) return null;
    const urovne = [['S1311', L('Ústřední vláda (stát)', 'Central government')], ['S1312', L('Spolkové země a regiony', 'State government (federal states and regions)')],
      ['S1313', L('Kraje a obce', 'Local government')], ['S1314', L('Fondy sociálního zabezpečení', 'Social security funds')]]
      .filter(([kod]) => sub[kod + '.TR']?.[1] != null || sub[kod + '.TE']?.[1] != null);
    if (!urovne.length) return null;
    const unit = k.measureUnit(measure, currency);
    const s = kapitola('kniha-urovne', L('Kdo hospodaří', 'Who manages the money'), L('Vládní instituce tvoří stát, samosprávy a fondy sociálního zabezpečení (u Česka hlavně zdravotní pojišťovny). Součet úrovní je vyšší než celek, protože převody mezi nimi (například dotace státu obcím) se v celku započítávají jen jednou.', 'General government consists of the state, regional and local authorities, and social security funds (in Czechia mainly the health insurance companies). The levels add up to more than the total, because transfers between them, such as state grants to municipalities, count only once in the total.'));
    s.append(tabulka(urovne.map(([kod, n]) => {
      const saldo = sub[kod + '.B9']?.[1];
      return {bunky:[n, k.measured(sub[kod + '.TR']?.[1], measure, bases), k.measured(sub[kod + '.TE']?.[1], measure, bases), saldo == null ? '—' : (saldo > 0 ? '+' : '') + k.measured(saldo, measure, bases)]};
    }), L(['Úroveň', 'Příjmy (' + unit + ')', 'Výdaje (' + unit + ')', 'Saldo'], ['Level', 'Revenue (' + unit + ')', 'Expenditure (' + unit + ')', 'Balance'])));
    s.append(pruhy(urovne.filter(([kod]) => sub[kod + '.B9']?.[1] != null).map(([kod, n]) => ({nazev:n, hodnota:prepocet(k, sub[kod + '.B9'][1]),
      text:(sub[kod + '.B9'][1] > 0 ? '+' : '') + sUnit(k.measured(sub[kod + '.B9'][1], measure, bases), unit)}))));
    return s;
  }

  function kapitolaEu(k) {
    const {db, year, country, measure, bases, currency} = k;
    if (!country.eu) return null;
    const m = db.data[year]?.[country.code]?.gov_10a_main || {};
    const z = [['D9REC_S212', L('Kapitálové transfery od EU (hlavně fondy na investice)', 'Capital transfers from the EU (mainly investment funds)')],
      ['D7REC_S212', L('Běžné transfery od EU', 'Current transfers from the EU')], ['D3REC_S212', L('Dotace od EU', 'Subsidies from the EU')]].filter(([kod]) => m[kod]?.[1] != null);
    const do_ = [['D74PAY_S212', L('Odvody do rozpočtu EU (běžná mezinárodní spolupráce)', 'Payments to the EU budget (current international cooperation)')],
      ['D9PAY_S212', L('Kapitálové transfery placené EU', 'Capital transfers paid to the EU')]].filter(([kod]) => m[kod]?.[1] != null);
    if (!z.length && !do_.length) return null;
    const unit = k.measureUnit(measure, currency);
    const prijato = z.reduce((a, [kod]) => a + m[kod][1], 0), odvedeno = do_.reduce((a, [kod]) => a + m[kod][1], 0);
    const s = kapitola('kniha-eu', L('Peníze z a do rozpočtu EU', 'Money from and to the EU budget'), L('Toky mezi vládními institucemi a institucemi EU podle národních účtů. Nezahrnují peníze, které z fondů EU dostávají přímo firmy nebo zemědělci, ani clo vybrané pro EU, proto se liší od čisté pozice, kterou zveřejňuje ministerstvo financí.', 'Flows between general government and EU institutions according to national accounts. They leave out money that companies or farmers receive directly from EU funds, as well as customs duties collected for the EU, so they differ from the net position published by the finance ministry.'));
    const radky = [...z.map(([kod, n]) => ({bunky:[n, '+' + k.measured(m[kod][1], measure, bases)]})),
      ...do_.map(([kod, n]) => ({bunky:[n, '−' + k.measured(m[kod][1], measure, bases)]})),
      {bunky:[L('Rozdíl pro vládní instituce', 'Net flow for general government'), (prijato - odvedeno > 0 ? '+' : '') + k.measured(prijato - odvedeno, measure, bases)], trida:'souhrn'}];
    s.append(tabulka(radky, [L('Tok', 'Flow'), unit]));
    return s;
  }

  // Srovnání hlavních ukazatelů s ostatními státy EU (v % HDP, stejný postup HDP jako kniha).
  function hodnotyEvropy(k, sekce, kod, pomer) {
    const vysledek = [];
    for (const stat of k.db.countries.filter((c) => c.eu || EVROPA.includes(c.code))) {
      const bunky = k.accounts(k.year, stat, sekce.profile ? k.bookSection(stat, sekce.bookSide) : sekce);
      const hodnota = castka(bunky, kod);
      if (hodnota == null) continue;
      if (pomer === 'celek') {
        const celek = castka(bunky, sekce.root);
        if (celek > 0) vysledek.push([stat, hodnota / celek * 100]);
      } else {
        const fakta = k.db.indicatorData[k.year]?.[stat.code] || {};
        const tr = castka(k.accounts(k.year, stat, {id:'prijmy', source:'gov_10a_main'}), 'TR');
        const podil = fakta['prijmy-hdp']?.[0];
        const hdp = tr && podil ? tr * 100 / podil : null;
        if (hdp) vysledek.push([stat, hodnota / hdp * 100]);
      }
    }
    return vysledek;
  }
  function kapitolaEvropa(k) {
    const {country, year} = k;
    if (!(country.eu || EVROPA.includes(country.code))) return null;
    const p = k.bookSection(country, 'prijmy'), v = k.bookSection(country, 'vydaje');
    const ukazatele = [[p, 'TR', L('Příjmy', 'Revenue')], [v, 'TE', L('Výdaje', 'Expenditure')], [p, 'D2REC', L('Daně ze spotřeby a výroby', 'Taxes on consumption and production')],
      [p, 'D5REC', L('Daně z příjmů a majetku', 'Taxes on income and wealth')], [p, 'D61REC', L('Sociální pojistné', 'Social contributions')], [v, 'D1PAY', L('Platy zaměstnanců státu', 'Pay of government employees')],
      [v, 'D62_D632PAY', L('Sociální dávky', 'Social benefits')], [v, 'P51G', L('Investice', 'Investment')], [v, 'D41PAY', L('Úroky z dluhu', 'Interest on debt')]];
    const radky = [];
    for (const [sekce, kod, nazev] of ukazatele) {
      const vsechny = hodnotyEvropy(k, sekce, kod, 'hdp');
      const moje = vsechny.find(([s]) => s.code === country.code)?.[1];
      if (moje == null || vsechny.length < 5) continue;
      const poradi = [...vsechny].sort((a, b) => b[1] - a[1]).findIndex(([s]) => s.code === country.code) + 1;
      const m = median(vsechny.map(([, h]) => h));
      radky.push({bunky:[nazev, fmt1(moje), fmt1(m), (moje - m > 0 ? '+' : '') + fmt1(moje - m), poradi + L('. z ', '/') + vsechny.length]});
    }
    if (radky.length < 3) return null;
    const s = kapitola('kniha-evropa', L('Srovnání s Evropou', 'Comparison with Europe'), L('Hlavní položky v % HDP proti mediánu států EU, Islandu, Norska a Švýcarska za rok ' + year + '. Pořadí 1 znamená nejvyšší hodnotu.',
      'Main items as % of GDP against the median of EU countries, Iceland, Norway and Switzerland in ' + year + '. Rank 1 is the highest value.'));
    s.append(tabulka(radky, L(['Položka', country.name + ' (% HDP)', 'Medián', 'Rozdíl', 'Pořadí'], ['Item', country.name + ' (% of GDP)', 'Median', 'Gap', 'Rank'])));
    s.append(odkaz(k.href({zobrazeni:'srovnani', ukazatel:'kryti.TR', stat:country.code}), L('Další srovnání ve Srovnání států →', 'More in Compare countries →'), 'kniha-dalsi'));
    return s;
  }

  // ---------- Srovnání otevřené položky ----------
  function poPolozce(k, sekce, polozka, castkaPolozky) {
    if (castkaPolozky == null || k.country.profile === 'weo' || !polozka.parent) return [];
    const box = prvek('div', 'kniha-polozka-kontext');
    const evropske = k.country.eu || EVROPA.includes(k.country.code);
    if (evropske && sekce.id !== 'ucel') {
      const vsechny = hodnotyEvropy(k, sekce, polozka.code, 'hdp');
      const moje = vsechny.find(([s]) => s.code === k.country.code)?.[1];
      if (moje != null && vsechny.length >= 5) {
        const poradi = [...vsechny].sort((a, b) => b[1] - a[1]).findIndex(([s]) => s.code === k.country.code) + 1;
        box.append(prvek('p', 'mono', fmt1(moje) + PROC_HDP + L(' · medián Evropy ', ' · European median ') + fmt1(median(vsechny.map(([, h]) => h))) + PROC + ' · ' +
          L(poradi + '. místo z ', 'rank ' + poradi + ' of ') + vsechny.length));
      }
    }
    const odkazy = prvek('p', 'kniha-polozka-odkazy');
    const klic = k.chartKey(sekce, polozka.code);
    odkazy.append(odkaz(k.href({zobrazeni:'srovnani', ukazatel:klic, stat:k.country.code}), L('Srovnat se státy →', 'Compare countries →')), ' ',
      odkaz(k.href({zobrazeni:'mapa', ukazatel:klic, stat:k.country.code}), L('Na mapě →', 'On the map →')));
    box.append(odkazy);
    return [box];
  }

  function vykresli(k) {
    const ledger = el('ledger');
    el('book-equation')?.remove();
    // Přepínač měřítka z finance.js mohl skončit uvnitř starých nástrojů: vrátit ho před ně, pak nástroje zahodit.
    const stare = el('book-tools');
    // Překreslené nástroje: fokus vrátit na stejný prvek (posuvník roku, Přehrát roky).
    const aktivni = document.activeElement;
    const fokus = poVykresleni || (stare?.contains(aktivni) && aktivni.id ? '#' + aktivni.id : null);
    poVykresleni = null;
    if (stare) { stare.before(el('book-measure')); stare.remove(); }
    el('book-chapters')?.remove();
    const measureSwitch = el('book-measure');
    const pas = rovnice(k);
    ledger.querySelector('.mobile-sides').before(pas);
    const lista = nastroje(k);
    measureSwitch.after(lista);
    lista.prepend(measureSwitch);
    podoba(k);
    if (k.country.profile !== 'weo') {
      const kapitoly = prvek('div', 'kniha-kapitoly');
      kapitoly.id = 'book-chapters';
      for (const f of [kapitolaSaldo, kapitolaKolik, kapitolaSto, kapitolaDluh, kapitolaUrovne, kapitolaEu, kapitolaEvropa]) {
        try {
          const c = f(k);
          if (c) kapitoly.append(c);
        } catch (chyba) {
          console.error('Kapitola knihy', f.name, chyba);
        }
      }
      if (kapitoly.children.length) {
        const obsah = prvek('nav', 'kniha-obsah');
        obsah.setAttribute('aria-label', L('Kapitoly pod knihou', 'Chapters below the book'));
        obsah.append(prvek('span', 'mono', L('Pod knihou:', 'Below the book:')));
        for (const c of kapitoly.children) obsah.append(odkaz('#' + c.id, c.querySelector('h2').textContent));
        kapitoly.prepend(obsah);
        el('book-chart').before(kapitoly);
      }
    } else {
      const dluh = kapitolaDluh(k);
      if (dluh) { const kapitoly = prvek('div', 'kniha-kapitoly'); kapitoly.id = 'book-chapters'; kapitoly.append(dluh); el('book-chart').before(kapitoly); }
    }
    if (fokus) [...ledger.querySelectorAll(fokus)].find((e) => e.offsetParent)?.focus({preventScroll:true});
  }

  // Odkazy na kapitoly (#kniha-dluh) nesmí přepsat adresu knihy: posunout na kapitolu a adresu nechat.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#kniha-"]');
    if (!a || e.ctrlKey || e.metaKey) return;
    const cil = el(a.getAttribute('href').slice(1));
    if (!cil) return;
    e.preventDefault();
    cil.scrollIntoView({block:'start'});
    cil.querySelector('h2')?.setAttribute('tabindex', '-1');
    cil.querySelector('h2')?.focus({preventScroll:true});
  });
  document.addEventListener('pointerdown', (e) => {
    const vysledky = el('book-search-results');
    if (vysledky && !e.target.closest('.kniha-hledani')) vysledky.hidden = true;
  });
  window.addEventListener('hashchange', (e) => { if (e.isTrusted) zastav(); });

  return {vykresli, poPolozce, _pomoc:{median}};
})();
