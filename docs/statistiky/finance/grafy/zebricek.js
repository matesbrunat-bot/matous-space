'use strict';

// Žebříček států (typ „poradi“): vodorovné pruhy v SVG s volbami v adrese.
//   zeb-razeni   (jako tabulka) | sestupne | vzestupne | abeceda | oblasti
//   zeb-rozsah   (vše) | 10 | 20 | posl10      – vybrané státy zůstávají vždy
//   zeb-oblast   evropa | asie | afrika | amerika | oceanie | eu – zvýraznění
//   zeb-cary     seznam z eu,svet,prumer (výchozí eu); „zadne“ = bez čar
//   zeb-rok      rok srovnání → činka (nebo šipka) mezi starým a letošním údajem
//   zeb-zmena    (cinka) | sipka
//   zeb-popisky  ne = bez popisků hodnot
//   zeb-hustota  husta | volna (výška řádku)
(() => {
  const G = StatGrafy;
  const {L, locale, jednotkaCs} = StatJazyk;
  const radky = {husta:15, volna:32};
  const oblasti = [...Object.entries(G.oblastiNazvy), ['jine', L('Ostatní', 'Other')]];
  const nazevOblasti = Object.fromEntries(oblasti);
  // Modrá je základ; když jsou v grafu i záporné hodnoty, kladné jsou červeně a záporné modře.
  const barvaZakladni = G.slovnik.poklesTlumena, barvaKladna = G.slovnik.rustTlumena;
  const cesky = new Intl.Collator(locale);
  let sledovani = null;
  // Posun seznamu si pamatujeme sami: překreslení stránky ho jinak ztratí.
  const pamet = {klic:null, top:0};

  const medianZ = (hodnoty) => G.souhrn(hodnoty)?.median ?? null;
  const procentni = (item) => !item.unit || item.unit.startsWith('%');
  const zkrat = (text, znaku) => text.length > znaku ? text.slice(0, Math.max(1, znaku - 1)).trimEnd() + '…' : text;

  // Pořadí ve světě (shodné hodnoty sdílejí místo), jako v tabulce.
  function poradiMapa(dostupne) {
    const serazene = [...dostupne].sort((a, b) => b.value - a.value), mapa = new Map();
    let misto = 0;
    serazene.forEach((r, i) => { if (i === 0 || r.value !== serazene[i - 1].value) misto = i + 1; mapa.set(r.country.code, misto); });
    return mapa;
  }

  function kresli(panel, ctx) {
    const {params, item, primary, peer, deps} = ctx;
    const {href, chartValue, chartPercent, number} = deps;
    const razeni = ['sestupne', 'vzestupne', 'abeceda', 'oblasti'].includes(params.get('zeb-razeni')) ? params.get('zeb-razeni') : null;
    const rozsah = ['10', '20', 'posl10'].includes(params.get('zeb-rozsah')) ? params.get('zeb-rozsah') : null;
    const zvyraznit = [...Object.keys(G.oblastiNazvy), 'eu'].includes(params.get('zeb-oblast')) ? params.get('zeb-oblast') : null;
    const caryText = params.get('zeb-cary') ?? 'eu';
    const cary = new Set(caryText.split(',').filter((c) => ['eu', 'svet', 'prumer'].includes(c)));
    const roky = (ctx.years || []).map(String).filter((r) => r !== String(ctx.year));
    const rokSrovnani = roky.includes(params.get('zeb-rok')) ? params.get('zeb-rok') : null;
    const sipka = params.get('zeb-zmena') === 'sipka';
    const popisky = params.get('zeb-popisky') !== 'ne';
    const hustota = ['husta', 'volna'].includes(params.get('zeb-hustota')) ? params.get('zeb-hustota') : null;
    const vRade = (o) => o === 'eu' ? 'EU27' : G.oblastiNazvy[o];
    const patri = (entry, o) => o === 'eu' ? entry.country.eu !== false : G.oblast(entry.country.code) === o;

    // ---------- Ovládání ----------
    const caryHref = (c) => {
      const nove = new Set(cary);
      if (nove.has(c)) nove.delete(c); else nove.add(c);
      const text = ['eu', 'svet', 'prumer'].filter((x) => nove.has(x)).join(',');
      return href({'zeb-cary':text === 'eu' ? null : text || 'zadne'});
    };
    const caryNav = G.html('div', 'graf-prepinac');
    caryNav.setAttribute('role', 'group');
    caryNav.setAttribute('aria-label', L('Referenční čáry', 'Reference lines'));
    caryNav.append(G.html('span', 'graf-prepinac-nazev', L('Čáry', 'Lines')));
    for (const [c, popisek] of [['eu', L('Medián EU27', 'EU27 median')], ['svet', L('Medián světa', 'World median')], ['prumer', L('Průměr', 'Average')]]) {
      const a = deps.link(caryHref(c), popisek);
      if (cary.has(c)) a.setAttribute('aria-current', 'true');
      a.setAttribute('role', 'button');
      a.setAttribute('aria-pressed', String(cary.has(c)));
      a.setAttribute('aria-label', L('Čára · ', 'Line · ') + popisek);
      caryNav.append(a);
    }
    // Referenční hranice a cíle (hranice.js), výchozí zapnuté; zeb-hranice=ne je skryje.
    const hranice = typeof StatHranice === 'object' ? StatHranice.pro(item.code) : [];
    const hraniceZap = hranice.length > 0 && params.get('zeb-hranice') !== 'ne';
    if (hranice.length) {
      const a = deps.link(href({'zeb-hranice':hraniceZap ? 'ne' : null}), L('Hranice', 'Thresholds'));
      if (hraniceZap) a.setAttribute('aria-current', 'true');
      a.setAttribute('aria-label', (hraniceZap ? L('Skrýt čáru · ', 'Hide line · ') : L('Zobrazit čáru · ', 'Show line · ')) + hranice.map((h) => h.kratce).join(', '));
      caryNav.append(a);
    }
    ctx.heading(L('Pořadí států', 'Country ranking'), L('Státy s údajem ve výběru · ', 'Countries with data in the selection · ') + ctx.entries.length);
    const hlavni = G.lista(
      G.vyber(L('Řazení', 'Sort order'), 'zeb-razeni', [[null, L('Jako tabulka', 'Same as table')], ['sestupne', L('Od nejvyšší', 'Highest first')], ['vzestupne', L('Od nejnižší', 'Lowest first')],
        ['abeceda', L('Abecedně', 'Alphabetical')], ['oblasti', L('Podle oblastí světa', 'By world region')]], razeni, href),
      G.vyber(L('Rozsah', 'Range'), 'zeb-rozsah', [[null, L('Všechny státy', 'All countries')], ['10', L('Prvních 10', 'Top 10')], ['20', L('Prvních 20', 'Top 20')], ['posl10', L('Posledních 10', 'Bottom 10')]], rozsah, href),
      G.vyber(L('Zvýraznit', 'Highlight'), 'zeb-oblast', [[null, L('Nic', 'None')], ['eu', 'EU27'], ...Object.entries(G.oblastiNazvy)], zvyraznit, href),
      G.vyber(L('Srovnat s rokem', 'Compare with year'), 'zeb-rok', [[null, L('Bez srovnání', 'No comparison')], ...[...roky].reverse().map((r) => [r, r])], rokSrovnani, href));
    const dalsi = G.lista(
      caryNav,
      rokSrovnani && G.prepinac(L('Změna', 'Change'), 'zeb-zmena', [[null, L('Činka', 'Dumbbell')], ['sipka', L('Šipka', 'Arrow')]], sipka ? 'sipka' : null, href),
      G.prepinac(L('Hodnoty', 'Values'), 'zeb-popisky', [[null, L('Ano', 'Yes')], ['ne', L('Ne', 'No')]], popisky ? null : 'ne', href),
      G.prepinac(L('Řádky', 'Rows'), 'zeb-hustota', [['husta', L('Hustě', 'Compact')], [null, L('Běžně', 'Normal')], ['volna', L('Volně', 'Spacious')]], hustota, href));
    hlavni.classList.add('zeb-lista'); dalsi.classList.add('zeb-lista');
    panel.append(hlavni, dalsi);
    if (!ctx.entries.length) return;

    // ---------- Data ----------
    const poradi = poradiMapa(ctx.available);
    const stara = rokSrovnani && ctx.series?.get(rokSrovnani) || (rokSrovnani && ctx.series?.get(Number(rokSrovnani)));
    const stareHodnoty = new Map((stara?.available || []).map((r) => [r.country.code, r.value]));
    const starePoradi = stara ? poradiMapa(stara.available) : new Map();
    const kody = new Set([primary.country.code, peer?.code].filter(Boolean));
    let zobrazene = ctx.entries;
    if (rozsah) {
      const podleHodnoty = [...zobrazene].sort((a, b) => b.value - a.value);
      const vyber = rozsah === 'posl10' ? podleHodnoty.slice(-10) : podleHodnoty.slice(0, Number(rozsah));
      const mnozina = new Set(vyber);
      zobrazene = zobrazene.filter((e) => mnozina.has(e) || kody.has(e.country.code));
    }
    const podleHodnot = (a, b) => b.value - a.value;
    if (razeni === 'sestupne' || razeni === 'oblasti') zobrazene = [...zobrazene].sort(podleHodnot);
    else if (razeni === 'vzestupne') zobrazene = [...zobrazene].sort((a, b) => a.value - b.value);
    else if (razeni === 'abeceda') zobrazene = [...zobrazene].sort((a, b) => cesky.compare(a.country.name, b.country.name));
    // Na telefonu prvních 20 států a tlačítko pro zbytek (bez vnitřního posuvu).
    const M = G.mobilVypis, klicVypisu = ['poradi', ctx.section.id, item.code, ctx.year, razeni, rozsah].join('.');
    const celkemStatu = zobrazene.length;
    const vypis = M ? M.zkrat(zobrazene, klicVypisu, (e) => kody.has(e.country.code)) : {polozky:zobrazene, zkraceno:false};
    const dalsiGeo = vypis.zkraceno ? zobrazene.find((e) => !vypis.polozky.includes(e))?.country.code : null;
    zobrazene = vypis.polozky;

    // Řádky: státy, u řazení podle oblastí i mezititulky skupin.
    const polozky = [];
    if (razeni === 'oblasti') {
      const skupiny = oblasti.map(([o, nazev]) => {
        const staty = zobrazene.filter((e) => G.oblast(e.country.code) === o);
        const median = medianZ(ctx.entries.filter((e) => G.oblast(e.country.code) === o).map((e) => e.value));
        return {o, nazev, staty, median};
      }).filter((s) => s.staty.length).sort((a, b) => b.median - a.median);
      for (const s of skupiny) {
        polozky.push({titulek:s});
        s.staty.forEach((e) => polozky.push({entry:e, skupina:s}));
      }
    } else zobrazene.forEach((e) => polozky.push({entry:e}));

    const vsechny = ctx.available.map((r) => r.value);
    const clenove = ctx.available.filter((r) => r.country.eu !== false).map((r) => r.value);
    const reference = [
      ['eu', L('Medián EU27', 'EU27 median'), 'EU', medianZ(clenove)],
      ['svet', L('Medián světa', 'World median'), L('svět', 'world'), medianZ(vsechny)],
      ['prumer', L('Průměr států', 'Country average'), 'Ø', G.souhrn(vsechny)?.prumer ?? null]
    ].filter(([k, , , v]) => cary.has(k) && v != null);
    if (hraniceZap) hranice.forEach((h) => reference.push(['hranice', h.popis, h.kratce, h.hodnota]));

    // ---------- Rozměry ----------
    const seznam = G.html('div', 'visual-list zeb-seznam');
    seznam.tabIndex = -1;
    seznam.setAttribute('role', 'region');
    seznam.setAttribute('aria-label', L('Státy a hodnoty', 'Countries and values'));
    panel.append(seznam);
    const vyskaRadku = radky[hustota] || 24, vyskaTitulku = vyskaRadku + 10;
    const vyskaHlavy = 26, vyskaOsy = reference.length ? 40 : 24;
    const telo = polozky.reduce((s, p) => s + (p.titulek ? vyskaTitulku : vyskaRadku), 0);
    // Legenda (v SVG kvůli exportu) – připraví se před výpočtem výšky.
    const mez = rokSrovnani ? null : G.mezOsy((rozsah ? zobrazene : ctx.entries).map((e) => e.value));
    // Barva pruhu nesmí záviset na tom, které řádky jsou právě vidět: rozhodují všechny státy v roce.
    const smisene = ctx.available.some((r) => r.value < 0) && ctx.available.some((r) => r.value > 0);
    const legenda = [];
    legenda.push(['text', L('Jednotka · ', 'Unit · ') + (item.unit || '%')]);
    if (smisene) legenda.push(['kladna', L('Kladná hodnota', 'Positive value')], ['zaporna', L('Záporná hodnota', 'Negative value')]);
    if (rokSrovnani) legenda.push(['dutý', rokSrovnani], ['plný', String(ctx.year)]);
    if (ctx.entries.some((e) => e.country.code === primary.country.code)) legenda.push(['pruh0', primary.country.name]);
    if (peer && ctx.entries.some((e) => e.country.code === peer.code)) legenda.push(['pruh1', peer.name]);
    if (zvyraznit) legenda.push(['oblast', L('Zvýrazněno · ', 'Highlighted · ') + vRade(zvyraznit)]);
    for (const [klic, nazev, zkratka, v] of reference) legenda.push(['cara-' + klic, klic === 'hranice' ? zkratka : zkratka + ' = ' + nazev + ' ' + chartValue(v, item)]);
    if (mez != null && zobrazene.some((e) => Math.abs(e.value) > mez)) legenda.push(['zkraceny', L('Zkrácený pruh, hodnota je za koncem osy', 'Shortened bar, the value is beyond the end of the axis')]);
    const maxVyska = G.vyska(440, panel);
    const odhadSirky = seznam.clientWidth || panel.clientWidth || 600;
    const radkuLegendy = Math.max(1, Math.ceil(legenda.reduce((s, [, t]) => s + t.length * 7.2 + 30, 0) / Math.max(200, odhadSirky - 60)));
    const vyskaPaticky = legenda.length ? 10 + radkuLegendy * 18 : 0;
    const vyskaObrazku = telo + vyskaOsy + vyskaPaticky + 6;
    const posun = vyskaObrazku + vyskaHlavy > maxVyska && !M?.bezPosuvu();
    // S vlastním posuvem stojí legenda pod oknem, aby byla vidět pořád; v uloženém obrázku zůstává pod grafem.
    const vyska = posun ? telo + vyskaOsy : vyskaObrazku, vyskaOkna = maxVyska - (posun ? vyskaPaticky : 0);
    seznam.style.maxHeight = posun ? vyskaOkna + 'px' : 'none';
    seznam.style.overflowY = posun ? 'auto' : 'visible';
    if (posun) seznam.style.scrollbarGutter = 'stable';
    const sirka = Math.max(260, seznam.clientWidth || odhadSirky);
    const uzky = sirka < 520;
    const sirkaJmena = Math.round(Math.max(76, Math.min(170, sirka * .28)));
    // Procenta se v celém grafu zaokrouhlují na stejný počet desetinných míst (sloupec nezubatí).
    const mista = Math.max(...zobrazene.map((e) => Math.abs(e.value))) < 1 ? 2 : 1;
    const formatProcent = new Intl.NumberFormat(locale, {minimumFractionDigits:mista, maximumFractionDigits:mista});
    const formatBilionu = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:1});
    const popisHodnoty = (v) => {
      if (v == null) return '—';
      if (G.biliony(v, jednotkaCs(item))) return formatBilionu.format(v / 1000).replace('-', '−') + L(' bil.', ' tn');
      if (uzky && Math.abs(v) >= 10000) return G.popisOsy(v);
      if (Number.isInteger(item.decimals) && typeof countryIndicators !== 'undefined') return countryIndicators.format(item, v);
      return item.unit && !item.unit.startsWith('%') ? number(v) : formatProcent.format(v).replace('-', '−');
    };
    const nejdelsi = popisky ? Math.max(...zobrazene.map((e) => popisHodnoty(e.value).length)) : 0;
    const sirkaHodnoty = popisky ? Math.max(uzky ? 40 : 56, Math.round(nejdelsi * (uzky ? 6.8 : 7.4)) + 10) : 10;
    const x0 = sirkaJmena + 10, x1 = sirka - sirkaHodnoty - 6;
    const hodnotyMeritka = [...zobrazene.map((e) => e.value), ...zobrazene.map((e) => stareHodnoty.get(e.country.code)).filter(Number.isFinite),
      ...reference.map((r) => r[3])];
    let lo = Math.min(...hodnotyMeritka), hi = Math.max(...hodnotyMeritka);
    // Pár extrémů by stlačilo ostatní pruhy k nule: osa skončí před nimi a jejich pruhy se viditelně přeruší.
    if (mez != null) {
      const kraj = Math.max(mez, ...reference.map((r) => Math.abs(r[3])));
      lo = Math.max(lo, -kraj); hi = Math.min(hi, kraj);
    }
    let x, sirkaZnacek = 0;
    for (let pocet = Math.max(2, Math.min(7, Math.floor((x1 - x0) / 70))); pocet >= 1; pocet--) {
      x = rokSrovnani ? G.linearni(lo >= 0 ? Math.max(0, lo - (hi - lo) * .03) : lo - (hi - lo) * .03, hi + (hi - lo) * .03, [x0, x1], {pocet})
        : G.linearni(lo, hi, [x0, x1], {nula:true, pocet});
      sirkaZnacek = Math.max(...x.znacky.map((v) => G.popisOsy(v, jednotkaCs(item)).length)) * 7.4;
      if (x.znacky.length < 2 || (x(x.znacky[1]) - x(x.znacky[0])) >= sirkaZnacek + 12) break;
    }
    const nula = x(0);

    const formatZmeny = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, signDisplay:'exceptZero'});
    const zmena = (nove, stare) => stare == null ? null :
      formatZmeny.format(nove - stare).replace('-', '−') + ' ' + (procentni(item) ? L('p. b.', 'pp') : item.unit);

    // ---------- Hlavička se stupnicí (zůstává nahoře při posunu) ----------
    const osaSvg = (y, horni) => {
      const g = G.svg('g', {class:'zeb-osa', 'aria-hidden':'true'});
      x.znacky.forEach((v) => {
        const text = G.popisOsy(v, jednotkaCs(item)), pul = text.length * 3.7;
        g.append(G.svg('text', {x:Math.max(pul + 2, Math.min(sirka - pul - 2, x(v))), y, 'text-anchor':'middle'}, text));
      });
      const jednotka = item.unit || '%';
      if (horni && popisky && jednotka.length * 6.8 + sirkaZnacek / 2 < sirkaHodnoty) g.append(G.svg('text', {x:sirka - 4, y, 'text-anchor':'end', class:'zeb-jednotka'}, jednotka));
      return g;
    };
    const hlava = G.svg('svg', {class:'zeb-hlava', viewBox:'0 0 ' + sirka + ' ' + vyskaHlavy, width:sirka, height:vyskaHlavy, 'aria-hidden':'true'});
    hlava.append(G.svg('text', {x:4, y:vyskaHlavy - 9, class:'zeb-jednotka'}, L('Stát', 'Country')), osaSvg(vyskaHlavy - 9, true));
    hlava.append(G.svg('line', {x1:0, x2:sirka, y1:vyskaHlavy - .5, y2:vyskaHlavy - .5, class:'zeb-hlava-cara'}));

    // ---------- Hlavní graf ----------
    const svg = G.svg('svg', {class:'graf-hlavni zeb-graf', viewBox:'0 0 ' + sirka + ' ' + vyska, width:sirka, height:vyska,
      role:'group', 'data-hustota':hustota || 'bezna', 'aria-label':item.name + ' · ' + ctx.year + L(' · pořadí států', ' · country ranking')});
    if (posun) { svg.dataset.vyskaObrazku = vyskaObrazku; svg.style.overflow = 'hidden'; }
    const mrizka = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'});
    for (const v of x.znacky) mrizka.append(G.svg('line', {x1:x(v), x2:x(v), y1:0, y2:telo, class:v === 0 ? 'nula' : null}));
    svg.append(mrizka);

    const bublina = G.bublina(panel);
    const obsahBubliny = (entry) => {
      const kod = entry.country.code, stare = stareHodnoty.get(kod);
      const casti = [G.html('strong', '', entry.country.name),
        G.html('span', 'mono', ctx.year + ' · ' + chartValue(entry.value, item)), document.createElement('br'),
        G.html('small', '', L('Pořadí ' + poradi.get(kod) + '. z ', 'Rank ' + poradi.get(kod) + ' of ') + ctx.available.length +
          (rokSrovnani && starePoradi.has(kod) ? ' · ' + rokSrovnani + ': ' + starePoradi.get(kod) + L('.', '') : ''))];
      if (rokSrovnani) {
        casti.push(document.createElement('br'), G.html('small', '', stare == null ? rokSrovnani + L(' · bez údaje', ' · no data') :
          rokSrovnani + ' · ' + chartValue(stare, item) + L(' · změna ', ' · change ') + zmena(entry.value, stare)));
      }
      if (entry.note) casti.push(document.createElement('br'), G.html('small', '', entry.note));
      return casti;
    };

    // Dvě šikmé čárky přes pruh, který pokračuje za konec osy.
    const preruseni = (px, py, h) => G.svg('path', {class:'zeb-preruseni',
      d:[0, 6].map((d) => 'M' + (px + d - 2) + ' ' + (py + h / 2 + 2) + 'l4 ' + (-h - 4)).join('')});
    const telogr = G.svg('g', {class:'zeb-radky'});
    let y = 0;
    const polohy = new Map(), popiskyRadku = [], prvkyRadku = new Map();
    const znaku = Math.floor((sirkaJmena - 4) / (uzky ? 6.3 : 7));
    for (const p of polozky) {
      if (p.titulek) {
        const s = p.titulek, g = G.svg('g', {class:'zeb-titulek'});
        g.append(G.svg('rect', {x:0, y:y + 2, width:sirka, height:vyskaTitulku - 4, class:'zeb-titulek-pozadi'}));
        const ty = y + vyskaTitulku / 2 + 4;
        g.append(G.svg('text', {x:4, y:ty, class:'zeb-titulek-text'}, s.nazev + ' · ' + s.staty.length));
        if (s.median != null) {
          const mx = x(s.median);
          g.append(G.svg('text', {x:Math.min(Math.max(mx, x0 + 40), x1), y:ty, 'text-anchor':'middle', class:'zeb-titulek-median'},
            L('medián ', 'median ') + popisHodnoty(s.median)));
        }
        telogr.append(g);
        y += vyskaTitulku;
        continue;
      }
      const entry = p.entry, kod = entry.country.code;
      const jePrvni = kod === primary.country.code, jePeer = peer && kod === peer.code;
      const tlumeny = zvyraznit && !patri(entry, zvyraznit) && !jePrvni && !jePeer;
      const odkaz = ctx.countryLink(entry);
      const a = G.svg('a', {href:odkaz.getAttribute('href'), 'data-geo':kod,
        class:'zeb-radek' + (jePrvni ? ' je-prvni' : jePeer ? ' je-peer' : '') + (tlumeny ? ' je-tlumeny' : '')});
      const stare = stareHodnoty.get(kod);
      a.setAttribute('aria-label', [entry.country.name, chartValue(entry.value, item), L('pořadí ' + poradi.get(kod) + '.', 'rank ' + poradi.get(kod)),
        rokSrovnani ? (stare == null ? rokSrovnani + L(' bez údaje', ' no data') : rokSrovnani + ' ' + chartValue(stare, item) + L(', změna ', ', change ') + zmena(entry.value, stare)) : '',
        entry.note, jePrvni ? (peer ? L('zrušit srovnání', 'cancel comparison') : '') : L('vybrat ke srovnání', 'select to compare')].filter(Boolean).join(' · '));
      const stred = y + vyskaRadku / 2;
      polohy.set(kod, stred);
      a.append(G.svg('rect', {x:0, y, width:sirka, height:vyskaRadku, class:'zeb-zasah'}));
      a.append(G.svg('text', {x:4, y:stred + 4, class:'zeb-jmeno'}, zkrat(entry.country.name, znaku)));
      if (p.skupina && p.skupina.median != null) {
        a.append(G.svg('line', {x1:x(p.skupina.median), x2:x(p.skupina.median), y1:y, y2:y + vyskaRadku, class:'zeb-median-oblasti'}));
      }
      const v = entry.value, konecOsy = Math.max(x.domena[0], Math.min(x.domena[1], v)), xv = x(konecOsy);
      const barva = jePrvni ? G.barvyRad[0] : jePeer ? G.barvyRad[1] : v > 0 && smisene ? barvaKladna : barvaZakladni;
      if (rokSrovnani) {
        const r = Math.max(3.5, Math.min(5, vyskaRadku * .22));
        if (stare != null) {
          const xs = x(stare);
          if (sipka && Math.abs(xv - xs) > r + 2) {
            const smer = Math.sign(xv - xs), hrot = Math.min(6, Math.abs(xv - xs) / 2);
            a.append(G.svg('line', {x1:xs, x2:xv - smer * hrot, y1:stred, y2:stred, class:'zeb-cinka', stroke:barva}));
            a.append(G.svg('path', {d:'M' + xv + ' ' + stred + 'l' + (-smer * hrot * 1.4) + ' ' + (-hrot * .8) + 'v' + (hrot * 1.6) + 'z',
              fill:barva, class:'zeb-hrot'}));
          } else {
            a.append(G.svg('line', {x1:xs, x2:xv, y1:stred, y2:stred, class:'zeb-cinka', stroke:barva}));
            a.append(G.svg('circle', {cx:xs, cy:stred, r, class:'zeb-bod-stary', stroke:barva}));
          }
        }
        if (!(sipka && stare != null && Math.abs(xv - x(stare)) > r + 2)) a.append(G.svg('circle', {cx:xv, cy:stred, r, fill:barva, class:'zeb-bod'}));
      } else {
        const vyskaPruhu = Math.max(6, Math.round(vyskaRadku * .58));
        a.append(G.svg('rect', {x:Math.min(xv, nula), y:stred - vyskaPruhu / 2, width:Math.max(v === 0 ? 2 : 1, Math.abs(xv - nula)),
          height:vyskaPruhu, fill:v === 0 ? 'var(--ink)' : barva, class:'zeb-pruh'}));
        if (konecOsy !== v) a.append(preruseni(xv - Math.sign(v) * 16, stred, vyskaPruhu));
      }
      if (popisky) {
        // Hodnota stojí hned za koncem pruhu (u záporných vlevo od něj); kde se nevejde, je uvnitř pruhu světlým písmem.
        const text = popisHodnoty(v), w = text.length * (uzky ? 6.6 : 7.3);
        const xs = rokSrovnani && stare != null ? x(stare) : xv, r = rokSrovnani ? 7 : 4;
        const vpravo = Math.max(xv, xs) + r, vlevo = Math.min(xv, xs) - r;
        let tx = vpravo, kotva = 'start', uvnitr = false;
        if (v < 0 && !rokSrovnani) {
          tx = vlevo; kotva = 'end';
          if (tx - w < x0) { tx = vlevo + r * 2 + 2; kotva = 'start'; uvnitr = nula - xv > w + 8; if (!uvnitr) tx = nula + 4; }
        } else if (tx + w > sirka - 2) {
          if (rokSrovnani) { tx = vlevo; kotva = 'end'; }
          else { tx = xv - 4; kotva = 'end'; uvnitr = true; }
        }
        popiskyRadku.push({od:kotva === 'end' ? tx - w * .85 : tx, do:kotva === 'end' ? tx : tx + w * .85, y, y2:y + vyskaRadku});
        a.append(G.svg('text', {x:tx, y:stred + 4, 'text-anchor':kotva, class:'zeb-hodnota' + (uvnitr ? ' je-uvnitr' : '')}, text));
      }
      a.addEventListener('pointermove', (e) => bublina.ukazU(obsahBubliny(entry), e));
      a.addEventListener('pointerleave', () => bublina.skryj());
      a.addEventListener('focus', () => {
        // Po „Zobrazit všech N států“ dostane fokus další řádek, bublina by jen zakryla sousední.
        if (!a.matches(':focus-visible')) return;
        const k = panel.getBoundingClientRect(), b = a.getBoundingClientRect();
        bublina.ukaz(obsahBubliny(entry), Math.min(b.left + xv, b.right) - k.left, b.top - k.top);
      });
      a.addEventListener('blur', () => bublina.skryj());
      telogr.append(a);
      if (jePrvni || jePeer) prvkyRadku.set(kod, a);
      y += vyskaRadku;
    }
    svg.append(telogr);

    // Referenční čáry přes všechny řádky, s krátkým popisem v hlavičce a dole.
    const refg = G.svg('g', {class:'zeb-reference'});
    let konec = -Infinity;
    for (const [klic, nazev, zkratka, v] of [...reference].sort((a, b) => a[3] - b[3])) {
      const rx = x(v), w = zkratka.length * 7 + 6;
      // V řádku, kde by čára přeškrtla číslo, se vynechá.
      let d = 'M' + rx + ' 0';
      for (const p of popiskyRadku) if (rx > p.od - 3 && rx < p.do + 3) d += 'V' + p.y + 'M' + rx + ' ' + p.y2;
      const cara = G.svg('path', {d:d + 'V' + (telo + 4), class:'zeb-ref zeb-ref-' + klic});
      cara.append(G.svg('title', {}, nazev + ' · ' + chartValue(v, item)));
      refg.append(cara);
      const lx = Math.min(sirka - w / 2, Math.max(rx, konec + 4 + w / 2));
      konec = lx + w / 2;
      refg.append(G.svg('text', {x:lx, y:telo + 15, 'text-anchor':'middle', class:'zeb-ref-popis'}, zkratka));
    }
    svg.append(refg);
    // Stupnice dole (patří k exportu); popisky čar mají vlastní řádek nad ní.
    svg.append(osaSvg(telo + vyskaOsy - 6, false));

    // Legenda (v SVG kvůli exportu PNG/SVG).
    if (legenda.length) {
      const lg = G.svg('g', {class:'zeb-legenda'});
      let lx = 4, ly = telo + vyskaOsy + 16;
      for (const [druh, text] of legenda) {
        const w = text.length * 7.2 + (druh === 'text' ? 14 : 30);
        if (lx > 4 && lx + w > sirka) { lx = 4; ly += 18; }
        const cy = ly - 4;
        if (druh === 'dutý') lg.append(G.svg('circle', {cx:lx + 6, cy, r:4, class:'zeb-bod-stary', stroke:'var(--ink)'}));
        else if (druh === 'plný') lg.append(G.svg('circle', {cx:lx + 6, cy, r:4, fill:'var(--ink)'}));
        else if (druh.startsWith('cara')) lg.append(G.svg('line', {x1:lx + 6, x2:lx + 6, y1:cy - 7, y2:cy + 6, class:'zeb-ref zeb-' + druh.replace('cara', 'ref')}));
        else if (druh === 'kladna' || druh === 'zaporna') lg.append(G.svg('rect', {x:lx, y:cy - 5, width:12, height:10, fill:druh === 'kladna' ? barvaKladna : barvaZakladni}));
        else if (druh === 'oblast') {
          lg.append(G.svg('rect', {x:lx, y:cy - 5, width:12, height:10, fill:barvaZakladni}));
          if (smisene) lg.append(G.svg('rect', {x:lx, y:cy - 5, width:6, height:10, fill:barvaKladna}));
        }
        else if (druh.startsWith('pruh')) lg.append(G.svg('rect', {x:lx, y:cy - 5, width:12, height:10, fill:G.barvyRad[druh === 'pruh0' ? 0 : 1]}));
        else if (druh === 'zkraceny') lg.append(G.svg('rect', {x:lx, y:cy - 5, width:12, height:10, fill:smisene && zobrazene.some((e) => e.value > mez) ? barvaKladna : barvaZakladni}), preruseni(lx + 3, cy, 10));
        lg.append(G.svg('text', {x:druh === 'text' ? lx : lx + 18, y:ly, class:'zeb-legenda-text'}, text));
        lx += w;
      }
      svg.append(lg);
      if (posun) {
        const od = telo + vyskaOsy, pod = G.svg('svg', {class:'zeb-graf zeb-legenda-pod', viewBox:'0 ' + od + ' ' + sirka + ' ' + vyskaPaticky,
          width:sirka, height:vyskaPaticky, 'aria-hidden':'true'});
        pod.append(lg.cloneNode(true));
        seznam.after(pod);
      }
    }

    if (vypis.zkraceno) M.tlacitko(panel, klicVypisu, celkemStatu, dalsiGeo);
    M?.obnovFokus(panel);
    if (posun) {
      seznam.append(hlava, svg);
      // Vybraný a porovnávaný stát mimo okno: jeho řádek stojí u okraje, za kterým leží.
      const okraje = ['nahore', 'dole'].map((strana) => {
        const obal = G.html('div', 'zeb-pripnute je-' + strana);
        obal.setAttribute('aria-hidden', 'true');
        if (strana === 'nahore') hlava.after(obal); else seznam.append(obal);
        return obal;
      });
      const pripni = () => {
        const od = seznam.scrollTop, po = od + vyskaOkna - vyskaHlavy;
        const mimo = [[], []];
        for (const [kod, a] of prvkyRadku) {
          const stred = polohy.get(kod);
          if (stred < od) mimo[0].push([stred, a]); else if (stred > po) mimo[1].push([stred, a]);
        }
        mimo.forEach((radkyMimo, i) => {
          const klic = radkyMimo.map(([s]) => s).join();
          if (okraje[i].dataset.klic === klic) return;
          okraje[i].dataset.klic = klic;
          okraje[i].replaceChildren(...radkyMimo.sort((a, b) => a[0] - b[0]).map(([s, a]) => {
            const r = G.svg('svg', {class:'graf-hlavni zeb-graf', viewBox:'0 ' + (s - vyskaRadku / 2) + ' ' + sirka + ' ' + vyskaRadku, width:sirka, height:vyskaRadku});
            const g = G.svg('g', {class:a.getAttribute('class')});
            g.append(...[...a.childNodes].map((n) => n.cloneNode(true)));
            r.append(g);
            return r;
          }));
        });
      };
      seznam.addEventListener('scroll', pripni, {passive:true});
      requestAnimationFrame(pripni);
    }
    else { panel.insertBefore(hlava, seznam); seznam.append(svg); }
    if (posun) {
      hlava.classList.add('je-lepkava');
      const klic = [ctx.section.id, item.code, ctx.year, razeni, rozsah, primary.country.code, polozky.length].join('.');
      if (pamet.klic !== klic) {
        // Nový výpis: okno posunout tak, aby byl vybraný stát vidět uprostřed
        // (s porovnávaným státem, pokud se oba vejdou).
        const cile = [polohy.get(primary.country.code), peer && polohy.get(peer.code)].filter(Number.isFinite);
        const okno = vyskaOkna - vyskaHlavy;
        let stred = cile[0], podil = .35;
        if (cile.length === 2 && Math.abs(cile[1] - cile[0]) < okno - 3 * vyskaRadku) { stred = (cile[0] + cile[1]) / 2; podil = .5; }
        Object.assign(pamet, {klic, top:stred == null || stred < okno * .6 ? 0 : Math.max(0, Math.round(stred - okno * podil))});
      }
      const cil = pamet.top;
      const obnov = () => { if (cil && seznam.scrollTop !== cil) seznam.scrollTop = cil; };
      obnov(); requestAnimationFrame(obnov);
      seznam.addEventListener('scroll', () => { pamet.top = seznam.scrollTop; }, {passive:true});
    }
    if (rokSrovnani && !stara) panel.append(G.html('p', 'zeb-poznamka', L('Údaje za rok ' + rokSrovnani + ' se nepodařilo načíst.', 'The data for ' + rokSrovnani + ' could not be loaded.')));

    // ---------- CSV ----------
    // Bez srovnání s rokem dává stejné řádky tlačítko pod tabulkou pořadí.
    const jednotka = item.unit || '%';
    if (rokSrovnani) ctx.csvButton([
      [L('Rok', 'Year'), L('Pořadí', 'Rank'), L('Kód státu', 'Country code'), L('Stát', 'Country'), L('Oblast', 'Region'), L('Hodnota', 'Value'), L('Jednotka', 'Unit'),
        ...(rokSrovnani ? [L('Hodnota ', 'Value ') + rokSrovnani, L('Pořadí ', 'Rank ') + rokSrovnani, L('Změna', 'Change')] : []), L('Stav', 'Status')],
      ...polozky.filter((p) => p.entry).map(({entry}) => {
        const kod = entry.country.code, stare = stareHodnoty.get(kod);
        return [ctx.year, poradi.get(kod), kod, entry.country.name, nazevOblasti[G.oblast(kod)], entry.value, jednotka,
          ...(rokSrovnani ? [stare ?? null, starePoradi.get(kod) ?? null, stare == null ? null : entry.value - stare] : []), entry.note || ''];
      })], ['poradi', ctx.section.id, item.code, ctx.year, rokSrovnani].filter(Boolean).join('-'));

    // Při změně šířky panelu graf překreslíme (měřítko je v pixelech).
    sledovani?.disconnect();
    let sirkaPanelu = panel.clientWidth, cekani;
    sledovani = new ResizeObserver(() => {
      if (!panel.isConnected || panel.dataset.type !== 'poradi') { sledovani?.disconnect(); return; }
      if (Math.abs(panel.clientWidth - sirkaPanelu) < 24) return;
      sirkaPanelu = panel.clientWidth;
      clearTimeout(cekani);
      cekani = setTimeout(() => G.prekresli(), 200);
    });
    sledovani.observe(panel);
  }

  G.registruj({
    id:'poradi', nazev:L('Žebříček', 'Ranking'), ikona:'M3 4h15 M3 9h11 M3 14h6', poradi:10, filtr:true, kresli,
    metoda:L('Pruh začíná na nule, záporné hodnoty směřují doleva. Výběr států odpovídá filtru tabulky; řazení, rozsah a zvýraznění oblasti volíš nad grafem. ', 'Bars start at zero and negative values point left. The countries shown follow the table filter; choose the sort order, range and highlighted region above the chart. ') +
      L('Svislé čárkované čáry ukazují medián EU27, medián světa nebo průměr států. Při srovnání s jiným rokem spojuje činka dutý bod (druhý rok) s plným (zvolený rok), šipka míří ke zvolenému roku; stupnice pak nezačíná nutně nulou. ', 'Vertical dashed lines show the EU27 median, the world median or the country average. When you compare with another year, a dumbbell links a hollow dot (the other year) to a solid one (the selected year), and an arrow points towards the selected year; the axis then need not start at zero. ') +
      L('Při řazení podle oblastí ukazuje krátká čárka v řádcích medián oblasti. Najetím nebo fokusem zobrazíš hodnotu, pořadí a změnu; kliknutím stát vybereš ke srovnání.', 'When countries are sorted by region, a short line in the rows marks the regional median. Hover or focus to see the value, rank and change; click a country to select it for comparison.')
  });
  // Data všech let jsou potřeba jen při srovnání s jiným rokem (jinak by se zbytečně načítala).
  Object.defineProperty(G.typ('poradi'), 'vsechnyRoky', {
    get: () => new URLSearchParams(location.hash.slice(1)).has('zeb-rok'), configurable:true
  });
})();
