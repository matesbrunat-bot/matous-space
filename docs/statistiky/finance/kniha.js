'use strict';

// Doplňky Rozpočtové knihy: rovnice rozpočtu nahoře, nástroje (podoba, účel výdajů, roky, hledání,
// CSV, tisk, prohlídka), kapitoly pod knihou (saldo, kam jde 100 Kč, dluh a majetek, úrovně vlády, EU,
// srovnání s Evropou) a srovnání otevřené položky s ostatními státy.
// finance.js volá KnihaDoplnky.vykresli(kontext) po vykreslení knihy a poPolozce(...) u otevřené položky.
window.KnihaDoplnky = (() => {
  const el = (id) => document.getElementById(id);
  const cela = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:0});
  const desetiny = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:1, maximumFractionDigits:1});
  const minus = (text) => String(text).replace(/-/g, '−');
  const fmt1 = (value) => value == null || !Number.isFinite(value) ? '—' : minus(desetiny.format(value));
  const fmt0 = (value) => value == null || !Number.isFinite(value) ? '—' : minus(cela.format(value));
  const EVROPA = ['IS', 'NO', 'CH'];
  let prehravani = null;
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
    pas.setAttribute('aria-label', 'Rozpočet v jednom řádku');
    const clen = (popisek, hodnota, trida, href) => {
      const box = href ? odkaz(href, '', 'kniha-rovnice-clen ' + trida) : prvek('span', 'kniha-rovnice-clen ' + trida);
      box.append(prvek('small', null, popisek), prvek('strong', 'mono', hodnota));
      return box;
    };
    const znak = (t) => { const s = prvek('span', 'kniha-rovnice-znak', t); s.setAttribute('aria-hidden', 'true'); return s; };
    pas.append(
      clen('Příjmy', k.measured(prijmy, measure, bases), 'prijmy', k.href({strana:null})),
      znak('−'),
      clen('Výdaje', k.measured(vydaje, measure, bases), 'vydaje', k.href({strana:'TE'})),
      znak('='),
      clen(saldo > 0 ? 'Přebytek' : saldo < 0 ? 'Schodek' : 'Saldo', (saldo > 0 ? '+' : '') + k.measured(saldo, measure, bases), saldo < 0 ? 'schodek' : 'prebytek'),
      prvek('span', 'kniha-rovnice-jednotka mono', unit));
    if (dluhHdp != null || dluh != null) {
      const text = measure === 'hdp' || dluh == null ? fmt1(dluhHdp) + ' % HDP' : k.measured(dluh, measure, bases) + ' ' + unit + (dluhHdp != null ? ' · ' + fmt1(dluhHdp) + ' % HDP' : '');
      pas.append(clen('Dluh na konci roku', text, 'dluh', '#kniha-dluh'));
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
    if (maGrafy) lista.append(StatGrafy.prepinac('Podoba', 'podoba', [[null, 'Seznam'], ['dlazdice', 'Dlaždice'], ['tok', 'Tok peněz']], podoba, k.href));
    const ucel = db.sections.find((s) => s.id === 'ucel');
    if (ucel && k.accounts(year, country, ucel).TOTAL?.[1] != null && !country.bookExpense) {
      lista.append(StatGrafy.prepinac('Výdaje', 'vydaje-podle', [[null, 'Podle druhu'], ['ucel', 'Podle účelu']],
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
      popisek.append('Rok ', vstup, vybrany);
      vstup.addEventListener('input', () => { vybrany.textContent = roky[vstup.value]; vstup.setAttribute('aria-valuetext', roky[vstup.value]); });
      vstup.addEventListener('change', () => { zastav(); location.hash = k.href({rok:roky[vstup.value]}); });
      const hraj = prvek('button', 'kniha-tlacitko', prehravani ? 'Zastavit' : 'Přehrát roky');
      hraj.type = 'button';
      hraj.setAttribute('aria-pressed', String(Boolean(prehravani)));
      hraj.addEventListener('click', () => {
        if (prehravani) { zastav(); hraj.textContent = 'Přehrát roky'; hraj.setAttribute('aria-pressed', 'false'); return; }
        let i = roky.indexOf(year);
        if (i < 0 || i >= roky.length - 1) i = -1;
        prehravani = setInterval(() => {
          i += 1;
          if (i >= roky.length) { zastav(); return; }
          history.replaceState(null, '', k.href({rok:roky[i]}));
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }, 1600);
        hraj.textContent = 'Zastavit';
        hraj.setAttribute('aria-pressed', 'true');
      });
      box.append(popisek, hraj, prvek('span', 'mono kniha-roky-meze', roky[0] + '–' + roky.at(-1)));
      lista.append(box);
    }
    // Hledání položky v obou stranách knihy.
    const hledani = prvek('div', 'kniha-hledani');
    const pole = document.createElement('input');
    pole.type = 'search';
    pole.id = 'book-search';
    pole.placeholder = 'Najít položku, např. úroky, DPH, důchody';
    pole.setAttribute('aria-label', 'Najít položku v knize');
    pole.setAttribute('aria-controls', 'book-search-results');
    pole.autocomplete = 'off';
    const vysledky = prvek('ul', 'kniha-hledani-vysledky');
    vysledky.id = 'book-search-results';
    vysledky.hidden = true;
    pole.addEventListener('input', () => hledej(k, pole.value, vysledky));
    pole.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pole.value = ''; vysledky.hidden = true; } });
    hledani.append(pole, vysledky);
    lista.append(hledani);
    const akce = prvek('div', 'kniha-akce');
    const csv = prvek('button', 'kniha-tlacitko', 'Stáhnout CSV');
    csv.type = 'button';
    csv.addEventListener('click', () => stahniCsv(k));
    const tisk = prvek('button', 'kniha-tlacitko', 'Vytisknout');
    tisk.type = 'button';
    tisk.addEventListener('click', () => window.print());
    akce.append(csv, tisk);
    if (country.profile !== 'weo') akce.prepend(odkaz(k.href({pribeh:'1', podoba:null}), params.has('pribeh') ? 'Prohlídka běží' : 'Prohlídka knihy', 'kniha-tlacitko kniha-pribeh-start'));
    lista.append(akce);
    // Na telefonu se další možnosti schovají pod jeden řádek, aby kniha začínala výš.
    if (!window.matchMedia('(max-width: 40rem)').matches) return lista;
    const dalsi = prvek('details', 'kniha-vice');
    dalsi.id = 'book-more';
    const souhrn = prvek('summary', null, 'Další možnosti: podoba, roky, hledání, CSV');
    dalsi.append(souhrn, ...lista.childNodes);
    dalsi.open = !window.matchMedia('(max-width: 40rem)').matches || Boolean(k.params.get('podoba') || k.params.get('vydaje-podle') || k.params.has('pribeh'));
    const otevreno = sessionStorage.getItem('kniha-vice');
    if (otevreno !== null && window.matchMedia('(max-width: 40rem)').matches) dalsi.open = otevreno === '1' || dalsi.open;
    dalsi.addEventListener('toggle', () => sessionStorage.setItem('kniha-vice', dalsi.open ? '1' : '0'));
    lista.append(dalsi);
    return lista;
  }

  function zastav() {
    if (prehravani) clearInterval(prehravani);
    prehravani = null;
  }

  const bezDiakritiky = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const synonyma = {duchod:['D621', 'GF1002', 'D62'], urok:['D41'], investic:['P51G', 'P5'], dph:['D211'], plat:['D1PAY', 'D11'], mzd:['D1PAY', 'D11'],
    zdravot:['GF07', 'D632'], skol:['GF09'], vzdelav:['GF09'], obran:['GF02'], dan:['D2REC', 'D5REC'], pojist:['D61'], eu:['D9REC', 'D74']};
  function hledej(k, dotaz, seznam) {
    const q = bezDiakritiky(dotaz.trim());
    seznam.replaceChildren();
    if (q.length < 2) { seznam.hidden = true; return; }
    const kody = Object.entries(synonyma).filter(([klic]) => q.includes(klic) || klic.startsWith(q)).flatMap(([, v]) => v);
    const nalezy = [];
    const sekce = [k.sideSections.TR, k.sideSections.TE];
    const ucel = k.db.sections.find((s) => s.id === 'ucel');
    if (ucel && !sekce.includes(ucel) && k.accounts(k.year, k.country, ucel).TOTAL?.[1] != null) sekce.push(ucel);
    for (const s of sekce) {
      const bunky = k.accounts(k.year, k.country, s);
      for (const r of s.rows) {
        if (!r.parent || bunky[r.code]?.[1] == null) continue;
        const jmeno = k.bookName(r);
        const text = bezDiakritiky(jmeno + ' ' + r.name + ' ' + r.code);
        if (text.includes(q) || kody.some((kod) => r.code.startsWith(kod))) nalezy.push([s, r, jmeno, bunky[r.code][1]]);
      }
    }
    for (const [s, r, jmeno, hodnota] of nalezy.slice(0, 8)) {
      const zmeny = {[s.id]:r.code, strana:s.root === 'TR' ? null : 'TE'};
      if (s.id === 'ucel') zmeny['vydaje-podle'] = 'ucel';
      const li = prvek('li');
      const a = odkaz(k.href(zmeny), '', 'kniha-hledani-odkaz');
      a.dataset.focus = 'back-' + (s.root === 'TR' ? 'TR' : 'TE');
      a.append(prvek('span', null, jmeno), prvek('small', 'mono', (s.root === 'TR' ? 'příjmy' : 'výdaje') + ' · ' + k.measured(hodnota, k.measure, k.bases) + ' ' + k.measureUnit(k.measure, k.currency)));
      li.append(a);
      seznam.append(li);
    }
    if (!nalezy.length) seznam.append(prvek('li', 'kniha-hledani-nic', 'Nic nenalezeno.'));
    seznam.hidden = false;
  }

  function stahniCsv(k) {
    const radky = [['strana', 'kod', 'polozka', 'nadrazena', 'mil_' + k.country.currency, 'mil_EUR', 'podil_na_celku_pct', 'pct_HDP']];
    for (const [strana, s] of [['příjmy', k.sideSections.TR], ['výdaje', k.sideSections.TE]]) {
      const bunky = k.accounts(k.year, k.country, s);
      const celek = castka(bunky, s.root);
      for (const r of s.rows) {
        const b = bunky[r.code];
        if (b?.[1] == null) continue;
        radky.push([strana, r.code, r.name, r.parent || '', b[1], b[0] ?? '', celek ? (b[1] / celek * 100).toFixed(2) : '',
          k.bases.gdp ? (b[1] / k.bases.gdp * 100).toFixed(3) : '']);
      }
    }
    const text = '﻿' + radky.map((r) => r.map((v) => /[";,\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], {type:'text/csv;charset=utf-8'}));
    a.download = 'rozpoctova-kniha-' + k.country.code + '-' + k.year + '.csv';
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // ---------- Podoba knihy: dlaždice a tok peněz ----------
  function model(k, s, kod) {
    const bunky = k.accounts(k.year, k.country, s);
    const deti = k.sortedChildren(s, kod, bunky).filter((r) => !(s.groups || []).some((g) => g.id === r.group));
    return deti.map((r) => {
      const hodnota = castka(bunky, r.code);
      const ma = k.sortedChildren(s, r.code, bunky).some((d) => castka(bunky, d.code) != null);
      return {code:r.code, name:k.bookName(r), amount:hodnota == null ? null : prepocet(k, hodnota),
        label:k.measured(hodnota, k.measure, k.bases), href:ma ? k.href({[s.id]:r.code}) : undefined};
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
        grafy.push(KnihaGrafy.dlazdice(box, {title:(root === 'TR' ? 'Příjmy' : 'Výdaje') + ' jako dlaždice', unit, currency:null, total:celek, items,
          side:root === 'TR' ? 'prijmy' : 'vydaje', scaleTotal:naVrcholu ? Math.max(...celky) : undefined,
          gapLabel:naVrcholu ? (root === 'TR' ? 'Chybí do výdajů (schodek)' : 'Přebytek') : undefined}));
      }
    } else if (volba === 'tok') {
      const sp = k.sideSections.TR, sv = k.sideSections.TE;
      const box = prvek('section', 'kniha-tok');
      box.id = 'book-flow';
      box.setAttribute('aria-label', 'Tok peněz rozpočtem');
      el('ledger').querySelector('.spread').before(box);
      const saldo = k.accounts(k.year, k.country, {id:'bilance'}).B9?.[1];
      grafy.push(KnihaGrafy.tok(box, {currency:null, unit, title:'Odkud peníze přicházejí a kam odcházejí',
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
  function tabulka(radky, hlavicka) {
    const t = prvek('table', 'kniha-tabulka');
    if (hlavicka) {
      const tr = prvek('tr');
      hlavicka.forEach((h, i) => { const th = prvek('th', i ? 'cislo' : null, h); th.scope = 'col'; tr.append(th); });
      const thead = prvek('thead'); thead.append(tr); t.append(thead);
    }
    const tbody = prvek('tbody');
    for (const r of radky) {
      const tr = prvek('tr', r.trida);
      r.bunky.forEach((b, i) => {
        const td = prvek(i ? 'td' : 'th', i ? 'cislo mono' : null);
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
      r.append(prvek('span', 'kniha-pruh-nazev', p.nazev), stopa, prvek('span', 'kniha-pruh-hodnota mono', p.text ?? fmt1(p.hodnota) + (jednotka ? ' ' + jednotka : '')));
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
    const s = kapitola('kniha-saldo', 'Saldo podrobněji', 'Schodek nebo přebytek jde rozdělit na běžný provoz a investice. Primární saldo nepočítá úroky z dluhu, ukazuje tedy, jestli by stát vyšel bez starých dluhů.');
    const radky = [];
    const radek = (nazev, hodnota, popis) => radky.push({bunky:[nazev, hodnota == null ? '—' : (hodnota > 0 ? '+' : '') + k.measured(hodnota, measure, bases), popis]});
    radek('Saldo celkem', saldo, 'příjmy − výdaje');
    if ([tr, te, d9r, p5, d9p].every((x) => x != null)) {
      radek('Běžné saldo', (tr - d9r) - (te - p5 - np - d9p), 'běžné příjmy − běžné výdaje (bez investic)');
      radek('Kapitálové saldo', d9r - (p5 + np + d9p), 'přijaté kapitálové transfery − investice a kapitálové transfery');
    }
    if (uroky != null) radek('Primární saldo', saldo + uroky, 'saldo bez placených úroků (' + k.measured(uroky, measure, bases) + ' ' + unit + ')');
    s.append(tabulka(radky, ['Saldo', unit, 'Jak se počítá']));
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
    const s = kapitola('kniha-sto', 'Kam jde 100 ' + k.currency, 'Veřejné výdaje podle účelu (klasifikace COFOG)' + (rok !== year ? ' za rok ' + rok + ', novější rozpad zatím nevyšel.' : ' za rok ' + rok + '.'));
    const graf = prvek('div', 'kniha-sto-graf');
    const kalk = prvek('div', 'kniha-kalkulacka');
    s.append(graf, kalk);
    requestAnimationFrame(() => {
      grafy.push(KnihaGrafy.sto(graf, {currency:k.currency, year:rok, items}));
      grafy.push(KnihaGrafy.kalkulacka(kalk, {currency:k.currency, year:rok, items, title:'Kam jdou moje daně'}));
    });
    s.append(odkaz(k.href({'vydaje-podle':'ucel', strana:'TE'}), 'Otevřít výdaje podle účelu v knize →', 'kniha-dalsi'));
    return s;
  }

  function kapitolaKolik(k) {
    const {year, country, bases, currency} = k;
    const te = castka(k.accounts(year, country, k.sideSections.TE), k.sideSections.TE.root);
    const tr = castka(k.accounts(year, country, k.sideSections.TR), k.sideSections.TR.root);
    if (te == null) return null;
    const uroky = castka(k.accounts(year, country, k.bookSection(country, 'vydaje')), 'D41PAY');
    const dni = (Number(year) % 4 === 0) ? 366 : 365;
    const s = kapitola('kniha-kolik', 'Kolik to dělá', 'Roční částky přepočtené na den a na jednoho obyvatele, aby se daly představit.');
    const radky = [];
    const mil = (x) => x >= 1000 ? fmt1(x / 1000) + ' mld. ' + currency : fmt0(x) + ' mil. ' + currency;
    radky.push({bunky:['Výdaje za jeden den', mil(te / dni)]});
    if (tr != null) radky.push({bunky:['Příjmy za jeden den', mil(tr / dni)]});
    if (uroky != null) radky.push({bunky:['Úroky z dluhu za jeden den', mil(uroky / dni)]});
    if (bases.people) {
      radky.push({bunky:['Výdaje na obyvatele za rok', fmt0(te / bases.people) + ' ' + currency]});
      radky.push({bunky:['Výdaje na obyvatele za den', fmt0(te / bases.people / dni) + ' ' + currency]});
      if (uroky != null) radky.push({bunky:['Úroky na obyvatele za rok', fmt0(uroky / bases.people) + ' ' + currency]});
      const mzda = k.db.indicatorData[year]?.[country.code]?.['mzda-cista']?.[0] ?? k.db.indicatorData[String(Number(year) - 1)]?.[country.code]?.['mzda-cista']?.[0];
      if (mzda && bases.eur) {
        // Čistá mzda je roční v EUR; výdaje na obyvatele v národní měně se převedou kurzem knihy.
        const pomer = (te / bases.people * bases.eur) / mzda;
        if (Number.isFinite(pomer) && pomer > 0.05 && pomer < 5) radky.push({bunky:['Výdaje na obyvatele ve srovnání s průměrnou roční čistou mzdou', fmt0(pomer * 100) + ' %']});
      }
    }
    s.append(tabulka(radky));
    if (bases.peopleYear && bases.peopleYear !== year) s.append(prvek('p', 'kniha-poznamka', 'Počet obyvatel je za rok ' + bases.peopleYear + ', novější zatím není.'));
    return s;
  }

  function kapitolaDluh(k) {
    const {db, year, country, measure, bases, currency} = k;
    const d = db.data[year]?.[country.code] || {};
    const edp = d.gov_10dd_edpt1 || {}, drz = d.gov_10dd_ggd || {}, fa = d.gov_10a_ggfa || {}, zar = d.gov_cl_guar || {};
    const dluhHdp = db.indicatorData[year]?.[country.code]?.['dluh-hdp']?.[0];
    if (edp.GD?.[1] == null && dluhHdp == null) return null;
    const unit = k.measureUnit(measure, currency);
    const s = kapitola('kniha-dluh', 'Dluh a majetek', 'Kolik vládní instituce dluží na konci roku, v jaké podobě, kdo jim půjčil a jaký finanční majetek mají proti tomu.');
    const radky = [];
    if (edp.GD?.[1] != null) radky.push({bunky:['Dluh celkem (maastrichtský)', k.measured(edp.GD[1], measure, bases) + ' ' + unit], trida:'souhrn'});
    if (dluhHdp != null) radky.push({bunky:['Dluh v % HDP', fmt1(dluhHdp) + ' %']});
    if (radky.length) s.append(tabulka(radky));
    // Vývoj dluhu v % HDP.
    const body = db.years.filter((y) => y <= year).map((y) => [y, db.indicatorData[y]?.[country.code]?.['dluh-hdp']?.[0] ?? null]);
    const spark = k.sparkline(body, 'Dluh v % HDP po letech: ' + body.filter(([, v]) => v != null).map(([y, v]) => y + ' ' + fmt1(v)).join(', '));
    if (spark) { const w = prvek('p', 'kniha-spark'); w.append(spark, prvek('small', 'mono', 'dluh v % HDP, ' + body.find(([, v]) => v != null)[0] + '–' + year)); s.append(w); }
    const nastroje = [['GD_F3', 'Dluhopisy'], ['GD_F4', 'Úvěry'], ['GD_F2', 'Oběživo a vklady']].filter(([kod]) => edp[kod]?.[1] != null);
    if (nastroje.length) {
      s.append(prvek('h3', null, 'Podle podoby'));
      s.append(pruhy(nastroje.map(([kod, n]) => ({nazev:n, hodnota:prepocet(k, edp[kod][1]), text:k.measured(edp[kod][1], measure, bases) + ' ' + unit}))));
      if (edp.GD_F31?.[1] != null) s.append(prvek('p', 'kniha-poznamka', 'Z dluhopisů je krátkodobých (splatných do roka) ' + k.measured(edp.GD_F31[1], measure, bases) + ' ' + unit + '.'));
    }
    const drzitele = [['S12', 'Banky a finanční instituce'], ['S11', 'Podniky'], ['S14_S15', 'Domácnosti'], ['S2', 'Zahraničí']].filter(([kod]) => drz[kod]?.[1] != null);
    const rokDrzitelu = drzitele.length ? year : null;
    if (drzitele.length) {
      s.append(prvek('h3', null, 'Kdo státu půjčil'));
      const celek = drz.S1_S2?.[1] || drzitele.reduce((a, [kod]) => a + drz[kod][1], 0);
      s.append(pruhy(drzitele.map(([kod, n]) => ({nazev:n, hodnota:drz[kod][1] / celek * 100, text:fmt0(drz[kod][1] / celek * 100) + ' %'}))));
      if (drz.S121?.[1] > 0) s.append(prvek('p', 'kniha-poznamka', 'Centrální banka drží ' + k.measured(drz.S121[1], measure, bases) + ' ' + unit + '.'));
    }
    if (fa.BF90?.[1] != null) {
      s.append(prvek('h3', null, 'Finanční majetek'));
      const r = [];
      for (const [kod, n] of [['ASS.F', 'Finanční aktiva (vklady, půjčky, akcie)'], ['LIAB.F', 'Finanční závazky'], ['BF90', 'Čisté finanční jmění']]) {
        if (fa[kod]?.[1] != null) r.push({bunky:[n, k.measured(fa[kod][1], measure, bases) + ' ' + unit], trida:kod === 'BF90' ? 'souhrn' : null});
      }
      s.append(tabulka(r));
    }
    if (zar.FGT?.[1] != null) {
      s.append(prvek('p', 'kniha-poznamka', 'Záruky, které stát poskytl za cizí dluhy (podmíněné závazky): ' + k.measured(zar.FGT[1], measure, bases) + ' ' + unit + '.'));
    }
    if (!country.eu && !nastroje.length) s.append(prvek('p', 'kniha-poznamka', 'Podrobné členění dluhu a finanční rozvahu zveřejňuje Eurostat jen pro státy EU a Norsko.'));
    s.append(odkaz(k.href({zobrazeni:'vyvoj', ukazatel:'dluh.dluh-hdp', stat:country.code}), 'Vývoj dluhu v časové řadě →', 'kniha-dalsi'));
    void rokDrzitelu;
    return s;
  }

  function kapitolaUrovne(k) {
    const {db, year, country, measure, bases, currency} = k;
    const sub = db.data[year]?.[country.code]?.gov_10a_main_sub;
    if (!sub) return null;
    const urovne = [['S1311', 'Ústřední vláda (stát)'], ['S1312', 'Spolkové země a regiony'], ['S1313', 'Kraje a obce'], ['S1314', 'Fondy sociálního zabezpečení']]
      .filter(([kod]) => sub[kod + '.TR']?.[1] != null || sub[kod + '.TE']?.[1] != null);
    if (!urovne.length) return null;
    const unit = k.measureUnit(measure, currency);
    const s = kapitola('kniha-urovne', 'Kdo hospodaří', 'Vládní instituce tvoří stát, samosprávy a fondy sociálního zabezpečení (u Česka hlavně zdravotní pojišťovny). Součet úrovní je vyšší než celek, protože převody mezi nimi (například dotace státu obcím) se v celku započítávají jen jednou.');
    s.append(tabulka(urovne.map(([kod, n]) => {
      const saldo = sub[kod + '.B9']?.[1];
      return {bunky:[n, k.measured(sub[kod + '.TR']?.[1], measure, bases), k.measured(sub[kod + '.TE']?.[1], measure, bases), saldo == null ? '—' : (saldo > 0 ? '+' : '') + k.measured(saldo, measure, bases)]};
    }), ['Úroveň', 'Příjmy (' + unit + ')', 'Výdaje (' + unit + ')', 'Saldo']));
    s.append(pruhy(urovne.filter(([kod]) => sub[kod + '.B9']?.[1] != null).map(([kod, n]) => ({nazev:n, hodnota:prepocet(k, sub[kod + '.B9'][1]),
      text:(sub[kod + '.B9'][1] > 0 ? '+' : '') + k.measured(sub[kod + '.B9'][1], measure, bases) + ' ' + unit}))));
    return s;
  }

  function kapitolaEu(k) {
    const {db, year, country, measure, bases, currency} = k;
    if (!country.eu) return null;
    const m = db.data[year]?.[country.code]?.gov_10a_main || {};
    const z = [['D9REC_S212', 'Kapitálové transfery od EU (hlavně fondy na investice)'], ['D7REC_S212', 'Běžné transfery od EU'], ['D3REC_S212', 'Dotace od EU']].filter(([kod]) => m[kod]?.[1] != null);
    const do_ = [['D74PAY_S212', 'Odvody do rozpočtu EU (běžná mezinárodní spolupráce)'], ['D9PAY_S212', 'Kapitálové transfery placené EU']].filter(([kod]) => m[kod]?.[1] != null);
    if (!z.length && !do_.length) return null;
    const unit = k.measureUnit(measure, currency);
    const prijato = z.reduce((a, [kod]) => a + m[kod][1], 0), odvedeno = do_.reduce((a, [kod]) => a + m[kod][1], 0);
    const s = kapitola('kniha-eu', 'Peníze z a do rozpočtu EU', 'Toky mezi vládními institucemi a institucemi EU podle národních účtů. Nezahrnují peníze, které z fondů EU dostávají přímo firmy nebo zemědělci, ani clo vybrané pro EU, proto se liší od čisté pozice, kterou zveřejňuje ministerstvo financí.');
    const radky = [...z.map(([kod, n]) => ({bunky:[n, '+' + k.measured(m[kod][1], measure, bases)]})),
      ...do_.map(([kod, n]) => ({bunky:[n, '−' + k.measured(m[kod][1], measure, bases)]})),
      {bunky:['Rozdíl pro vládní instituce', (prijato - odvedeno > 0 ? '+' : '') + k.measured(prijato - odvedeno, measure, bases)], trida:'souhrn'}];
    s.append(tabulka(radky, ['Tok', unit]));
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
    const ukazatele = [[p, 'TR', 'Příjmy'], [v, 'TE', 'Výdaje'], [p, 'D2REC', 'Daně ze spotřeby a výroby'], [p, 'D5REC', 'Daně z příjmů a majetku'],
      [p, 'D61REC', 'Sociální pojistné'], [v, 'D1PAY', 'Platy zaměstnanců státu'], [v, 'D62_D632PAY', 'Sociální dávky'], [v, 'P51G', 'Investice'], [v, 'D41PAY', 'Úroky z dluhu']];
    const radky = [];
    for (const [sekce, kod, nazev] of ukazatele) {
      const vsechny = hodnotyEvropy(k, sekce, kod, 'hdp');
      const moje = vsechny.find(([s]) => s.code === country.code)?.[1];
      if (moje == null || vsechny.length < 5) continue;
      const poradi = [...vsechny].sort((a, b) => b[1] - a[1]).findIndex(([s]) => s.code === country.code) + 1;
      const m = median(vsechny.map(([, h]) => h));
      radky.push({bunky:[nazev, fmt1(moje), fmt1(m), (moje - m > 0 ? '+' : '') + fmt1(moje - m), poradi + '. z ' + vsechny.length]});
    }
    if (radky.length < 3) return null;
    const s = kapitola('kniha-evropa', 'Srovnání s Evropou', 'Hlavní položky v % HDP proti mediánu států EU, Islandu, Norska a Švýcarska za rok ' + year + '. Pořadí 1 znamená nejvyšší hodnotu.');
    s.append(tabulka(radky, ['Položka', country.name + ' (% HDP)', 'Medián', 'Rozdíl', 'Pořadí']));
    s.append(odkaz(k.href({zobrazeni:'srovnani', ukazatel:'kryti.TR', stat:country.code}), 'Další srovnání ve Srovnání států →', 'kniha-dalsi'));
    return s;
  }

  // ---------- Prohlídka (příběh) ----------
  function zastavky(k) {
    const {country, year} = k;
    const sp = k.sideSections.TR, sv = k.sideSections.TE;
    const bp = k.accounts(year, country, sp), bv = k.accounts(year, country, sv);
    const nejP = k.sortedChildren(sp, sp.root, bp)[0], nejV = k.sortedChildren(sv, sv.root, bv)[0];
    const tr = castka(bp, sp.root), te = castka(bv, sv.root);
    const saldo = k.accounts(year, country, {id:'bilance'}).B9?.[1];
    const m = (x) => k.measured(x, k.measure, k.bases) + ' ' + k.measureUnit(k.measure, k.currency);
    const z = [{zmeny:{}, text:country.name + ' v roce ' + year + ' vybral ' + m(tr) + ' a utratil ' + m(te) + '. ' +
      (saldo < 0 ? 'Rozdíl ' + m(-saldo) + ' si musel půjčit.' : saldo > 0 ? 'Zbylo mu ' + m(saldo) + '.' : '')}];
    if (nejP) z.push({zmeny:{[sp.id]:nejP.code}, text:'Největší příjem: ' + k.bookName(nejP) + ', ' + m(castka(bp, nejP.code)) + ', tedy ' + fmt0(castka(bp, nejP.code) / tr * 100) + ' % všech příjmů. Vpravo vidíš, z čeho se skládá.'});
    if (nejV) z.push({zmeny:{[sv.id]:nejV.code, strana:'TE'}, text:'Největší výdaj: ' + k.bookName(nejV) + ', ' + m(castka(bv, nejV.code)) + ', tedy ' + fmt0(castka(bv, nejV.code) / te * 100) + ' % všech výdajů.'});
    const uroky = castka(bv, 'D41PAY');
    if (uroky != null) z.push({zmeny:{[sv.id]:'D4PAY', strana:'TE'}, text:'Úroky z dluhu stály ' + m(uroky) + '. To je ' + fmt1(uroky / te * 100) + ' % výdajů, peníze, které nejdou na žádnou službu.'});
    if (castka(bv, 'P51G') != null) z.push({zmeny:{[sv.id]:'P5', strana:'TE'}, text:'Investice do budov, silnic, strojů a vybavení: ' + m(castka(bv, 'P51G')) + '.'});
    z.push({zmeny:{}, kotva:'kniha-dluh', text:'Pod knihou najdeš kapitoly: saldo podrobněji, kam jde 100 ' + k.currency + ', dluh a jeho věřitele, úrovně vlády a srovnání s Evropou.'});
    return z;
  }
  function pribeh(k) {
    el('book-story')?.remove();
    const krok = Number(k.params.get('pribeh'));
    if (!krok) return;
    const z = zastavky(k);
    const i = Math.min(Math.max(1, krok), z.length) - 1;
    const karta = prvek('aside', 'kniha-pribeh');
    karta.id = 'book-story';
    karta.setAttribute('aria-label', 'Prohlídka knihy');
    karta.setAttribute('aria-live', 'polite');
    karta.append(prvek('p', 'kniha-pribeh-krok mono', 'Prohlídka · ' + (i + 1) + ' z ' + z.length), prvek('p', 'kniha-pribeh-text', z[i].text));
    const cist = {prijmy:null, vydaje:null, gfs_prijmy:null, gfs_vydaje:null, strana:null, ucel:null};
    const nav = prvek('div', 'kniha-pribeh-nav');
    if (i > 0) nav.append(odkaz(k.href({...cist, ...z[i - 1].zmeny, pribeh:String(i)}), '← Zpět', 'kniha-tlacitko'));
    if (i < z.length - 1) nav.append(odkaz(k.href({...cist, ...z[i + 1].zmeny, pribeh:String(i + 2)}), 'Další →', 'kniha-tlacitko hlavni'));
    nav.append(odkaz(k.href({pribeh:null}), 'Ukončit prohlídku', 'kniha-pribeh-konec'));
    karta.append(nav);
    el('book-tools').after(karta);
    for (const [klic, kod] of Object.entries(z[i].zmeny)) if (klic !== 'strana') el('item-' + kod)?.classList.add('zvyrazneno');
    if (z[i].kotva) requestAnimationFrame(() => el(z[i].kotva)?.scrollIntoView({block:'start'}));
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
        box.append(prvek('p', 'mono', fmt1(moje) + ' % HDP · medián Evropy ' + fmt1(median(vsechny.map(([, h]) => h))) + ' % · ' + poradi + '. místo z ' + vsechny.length));
      }
    }
    const odkazy = prvek('p', 'kniha-polozka-odkazy');
    const klic = k.chartKey(sekce, polozka.code);
    odkazy.append(odkaz(k.href({zobrazeni:'srovnani', ukazatel:klic, stat:k.country.code}), 'Srovnat se státy →'), ' ',
      odkaz(k.href({zobrazeni:'mapa', ukazatel:klic, stat:k.country.code}), 'Na mapě →'));
    box.append(odkazy);
    return [box];
  }

  function vykresli(k) {
    const ledger = el('ledger');
    el('book-equation')?.remove();
    // Přepínač měřítka z finance.js mohl skončit uvnitř starých nástrojů: vrátit ho před ně, pak nástroje zahodit.
    const stare = el('book-tools');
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
        obsah.setAttribute('aria-label', 'Kapitoly pod knihou');
        obsah.append(prvek('span', 'mono', 'Pod knihou:'));
        for (const c of kapitoly.children) obsah.append(odkaz('#' + c.id, c.querySelector('h2').textContent));
        kapitoly.prepend(obsah);
        el('book-chart').before(kapitoly);
      }
    } else {
      const dluh = kapitolaDluh(k);
      if (dluh) { const kapitoly = prvek('div', 'kniha-kapitoly'); kapitoly.id = 'book-chapters'; kapitoly.append(dluh); el('book-chart').before(kapitoly); }
    }
    pribeh(k);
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
  window.addEventListener('hashchange', (e) => { if (e.isTrusted) zastav(); });

  return {vykresli, poPolozce, _pomoc:{median}};
})();
