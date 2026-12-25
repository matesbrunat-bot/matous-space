'use strict';

// Paralelní souřadnice: každý ukazatel je svislá osa, každý stát lomená čára přes všechny osy.
// První osa je vybraný ukazatel, další volí čtenář. Adresa (předpona par-):
//   par-osy=kod,kod,…   další osy v pořadí (bez vybraného ukazatele), celkem 3 až 8 os
//   par-obr=kod,…       obrácené osy (vyšší hodnota dole)
//   par-log=kod,…|-     logaritmické osy („-“ = žádná; bez parametru výchozí u HDP, obyvatel a hustoty)
//   par-oblast=evropa|asie|afrika|amerika|oceanie|eu   zvýrazněná oblast
// Výběr rozsahů tažením na osách (brushing) se drží jen v paměti.
(() => {
  const G = StatGrafy;
  const {L, mnozne} = StatJazyk;
  const MIN_OS = 3, MAX_OS = 8;
  const SIKME = ['hdp', 'obyvatele', 'hustota', 'hdp-obyvatele', 'hdp-obyvatele-usd'];
  const VYCHOZI = {
    dluh:['hdp-obyvatele', 'saldo-hdp', 'rust-hdp', 'inflace', 'dluh-hdp'],
    ekonomika:['hdp-obyvatele', 'rust-hdp', 'inflace', 'nezamestnanost', 'doziti'],
    demografie:['hdp-obyvatele', 'plodnost', 'median-vek', 'mesta', 'doziti'],
    zdravi:['hdp-obyvatele', 'vydaje-zdravi', 'kojenecka-umrtnost', 'doziti', 'plodnost'],
    podminky:['hdp-obyvatele', 'internet', 'elektrina', 'pitna-voda', 'doziti'],
    prace:['hdp-obyvatele', 'nezamestnanost', 'aktivita-zen', 'hodiny', 'doziti'],
    vzdelavani:['hdp-obyvatele', 'prumerne-vzdelani', 'ocekavane-vzdelavani', 'internet', 'doziti'],
    prostredi:['hdp-obyvatele', 'co2', 'obnovitelne', 'pm25', 'lesy'],
    spolecnost:['hdp-obyvatele', 'hdi', 'gender-nerovnost', 'zeny-parlament', 'vojenske-vydaje']
  };
  const OBECNE = ['hdp-obyvatele', 'doziti', 'plodnost', 'co2', 'internet'];
  const VZOREK = G.barvyRad[2];                            // zvýrazněná oblast
  const sirkaTextu = (t, px) => String(t).length * px * .56;
  const seznam = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

  // Výběr rozsahů na osách: kód osy → [od, do] (hodnoty). Platí jen pro aktuální ukazatel.
  const vyberRozsahu = new Map();
  let vyberPro = null;

  function katalog(db) { return new Map((db.indicators?.items || []).map((i) => [i.code, i])); }

  // Kódy os: první je vybraný ukazatel, za ním volba z adresy nebo výchozí sada tématu.
  function kodyOs(params, row, kat) {
    const lze = (k) => k !== row.code && (!kat || kat.has(k)) && !/^vek-(muzi|zeny)-/.test(k);
    let dalsi = [...new Set(seznam(params.get('par-osy')))].filter(lze);
    if (dalsi.length < MIN_OS - 1) {
      const vychozi = (VYCHOZI[row.topic] || OBECNE).concat(OBECNE).filter(lze);
      dalsi = [...new Set(dalsi.concat(vychozi))].slice(0, 4);
    }
    return [row.code, ...dalsi.slice(0, MAX_OS - 1)];
  }

  // Šířka obsahu panelu; když se změní (otočení telefonu, skrytý panel), graf se překreslí.
  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(w));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'paralelni') { sledovac.disconnect(); return; }
        const nove = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  const hodnota = (db, rok, geo, kod) => {
    const v = db.indicatorData?.[rok]?.[geo]?.[kod]?.[0];
    return Number.isFinite(v) ? v : null;
  };

  // Rok osy: nejnovější rok ≤ zvolenému, kdy má údaj aspoň 80 % států nejlepšího roku.
  // Stát bez údaje v tom roce dostane svůj nejbližší starší údaj (nejvýš o 3 roky).
  function datOsy(db, info, rok, staty) {
    const roky = (info.years || []).map(String).filter((y) => y <= rok).sort();
    const pocet = new Map(roky.map((y) => [y, staty.filter((c) => hodnota(db, y, c.code, info.code) != null).length]));
    const nejvic = Math.max(0, ...pocet.values());
    const zaklad = [...roky].reverse().find((y) => pocet.get(y) >= nejvic * .8 && nejvic > 0) || null;
    const hodnoty = new Map();
    if (zaklad) {
      const starsi = roky.filter((y) => y <= zaklad && Number(zaklad) - Number(y) <= 3).reverse();
      for (const c of staty) for (const y of starsi) {
        const v = hodnota(db, y, c.code, info.code);
        if (v != null) { hodnoty.set(c.code, {v, rok:y}); break; }
      }
    }
    return {rok:zaklad, hodnoty};
  }

  // Zalomí text do řádků o nejvýš n znacích; přebytek zkrátí trojtečkou.
  function zalom(text, n, radku) {
    const slova = String(text).split(/\s+/), radky = [];
    let r = '';
    for (const s of slova) {
      if (!r) r = s;
      else if ((r + ' ' + s).length <= n) r += ' ' + s;
      else { radky.push(r); r = s; }
    }
    if (r) radky.push(r);
    const vysledek = radky.slice(0, radku).map((t) => t.length > n ? t.slice(0, n - 1) + '…' : t);
    if (radky.length > radku) {
      const p = vysledek[radku - 1];
      vysledek[radku - 1] = (p.length >= n ? p.slice(0, n - 1) : p) + '…';
    }
    return vysledek;
  }

  function kresli(panel, ctx) {
    const {db, params, item, deps} = ctx;
    const href = deps.href, rok = String(ctx.year);
    const kat = katalog(db);
    const kody = kodyOs(params, item, kat);
    const dalsi = kody.slice(1);
    if (vyberPro !== item.code) { vyberRozsahu.clear(); vyberPro = item.code; }
    for (const k of [...vyberRozsahu.keys()]) if (!kody.includes(k)) vyberRozsahu.delete(k);

    const obracene = new Set(seznam(params.get('par-obr')).filter((k) => kody.includes(k)));
    const logParam = params.get('par-log');
    const logVolba = logParam == null ? null : new Set(seznam(logParam).filter((k) => kody.includes(k)));
    const oblastVolba = [...Object.keys(G.oblastiNazvy), 'eu'].includes(params.get('par-oblast')) ? params.get('par-oblast') : null;
    const primaryCode = ctx.country?.code, peerCode = ctx.peer?.code;

    // Státy: filtr výběru států platí, první a porovnávaný stát zůstanou vždy.
    const vsechny = db.countries.filter((c) => ctx.visible.has(c.code) || c.code === primaryCode || c.code === peerCode);
    const osy = kody.map((kod) => {
      const info = kod === item.code ? {...kat.get(kod), ...item} : kat.get(kod);
      return {kod, info, ...datOsy(db, info, rok, vsechny), obracena:obracene.has(kod)};
    });
    const uplne = vsechny.filter((c) => osy.every((o) => o.hodnoty.has(c.code)));
    const chybi = vsechny.length - uplne.length;
    for (const o of osy) {
      const h = uplne.map((c) => o.hodnoty.get(c.code).v);
      o.min = Math.min(...h); o.max = Math.max(...h);
      o.lzeLog = h.length > 1 && o.min > 0 && o.max / o.min >= 20;
      o.log = o.lzeLog && (logVolba ? logVolba.has(o.kod) : SIKME.includes(o.kod));
    }

    const rokyText = [...new Set(osy.map((o) => o.rok).filter(Boolean))];
    ctx.heading(L('Paralelní souřadnice', 'Parallel coordinates'), [osy.length + L(' ukazatelů', ' indicators'), L('Rok ', 'Year ') + rok + (rokyText.some((y) => y !== rok) ? L(' (u některých os starší)', ' (some axes earlier)') : ''),
      L('Státy · ', 'Countries · ') + uplne.length].join(' · '));

    // ---------- Ovládání ----------
    const osyHref = (seznamKodu) => href({'par-osy':seznamKodu.join(',')});
    const prepni = (mnozina, kod) => { const s = new Set(mnozina); if (s.has(kod)) s.delete(kod); else s.add(kod); return [...s]; };
    const pridat = G.html('label', 'graf-vyber par-pridat');
    const pick = G.html('span', 'pick'), select = document.createElement('select');
    select.append(new Option(kody.length >= MAX_OS ? L('Nejvýš ' + MAX_OS + ' os', 'Up to ' + MAX_OS + ' axes') : L('Vyber ukazatel…', 'Choose an indicator…'), ''));
    select.disabled = kody.length >= MAX_OS;
    const temata = db.indicators?.topics || {};
    for (const [tema, nazev] of Object.entries(temata)) {
      const polozky = [...kat.values()].filter((i) => i.topic === tema && !kody.includes(i.code) && !/^vek-(muzi|zeny)-/.test(i.code));
      if (!polozky.length) continue;
      const skupina = document.createElement('optgroup');
      skupina.label = nazev;
      for (const i of polozky) skupina.append(new Option(i.name, i.code));
      select.append(skupina);
    }
    select.onchange = () => { if (select.value) location.hash = osyHref([...dalsi, select.value]); };
    pick.append(select);
    pridat.append(L('Přidat osu ', 'Add an axis '), pick);
    const zrusit = G.html('button', 'par-zrusit', L('Zrušit výběr rozsahů', 'Clear selected ranges'));
    zrusit.type = 'button';
    panel.append(G.lista(
      G.prepinac(L('Zvýraznit', 'Highlight'), 'par-oblast', [[null, L('Nic', 'None')], ...Object.entries(G.oblastiNazvy), ['eu', 'EU27']], oblastVolba, href),
      pridat, zrusit));

    // Seznam os: číslo, název, rok a tlačítka (posun, obrácení, log, odebrání).
    const seznamOs = G.html('ol', 'par-osy');
    seznamOs.setAttribute('aria-label', L('Osy grafu', 'Chart axes'));
    osy.forEach((o, i) => {
      const li = G.html('li', i === 0 ? 'hlavni' : '');
      li.append(G.html('span', 'par-cislo', String(i + 1)));
      const text = G.html('span', 'par-nazev');
      text.append(G.html('strong', '', o.info.name), ' ',
        G.html('small', '', [o.info.unit, o.rok ? (o.rok === rok ? o.rok : L('rok ', 'year ') + o.rok) : L('bez údajů', 'no data')].filter(Boolean).join(' · ')));
      li.append(text);
      const nastroje = G.html('span', 'par-tlacitka');
      const odkaz = (znak, popis, zmena, aktivni) => {
        const a = document.createElement('a');
        a.href = href(zmena);
        a.textContent = znak; a.title = popis; a.setAttribute('aria-label', popis + ': ' + o.info.name);
        if (aktivni) a.setAttribute('aria-pressed', 'true');
        nastroje.append(a);
      };
      if (i > 1) { const s = [...dalsi]; [s[i - 2], s[i - 1]] = [s[i - 1], s[i - 2]]; odkaz('←', L('Posunout doleva', 'Move left'), {'par-osy':s.join(',')}); }
      if (i > 0 && i < osy.length - 1) { const s = [...dalsi]; [s[i - 1], s[i]] = [s[i], s[i - 1]]; odkaz('→', L('Posunout doprava', 'Move right'), {'par-osy':s.join(',')}); }
      odkaz('⇅', o.obracena ? L('Vrátit směr osy', 'Restore axis direction') : L('Obrátit osu', 'Reverse axis'), {'par-obr':prepni(obracene, o.kod).join(',') || null}, o.obracena);
      if (o.lzeLog) {
        const aktualni = osy.filter((x) => x.log).map((x) => x.kod);
        const nove = prepni(aktualni, o.kod);
        const vychozi = osy.filter((x) => x.lzeLog && SIKME.includes(x.kod)).map((x) => x.kod);
        const shoda = nove.length === vychozi.length && nove.every((k) => vychozi.includes(k));
        odkaz('log', o.log ? L('Lineární měřítko', 'Linear scale') : L('Logaritmické měřítko', 'Logarithmic scale'), {'par-log':shoda ? null : nove.join(',') || '-'}, o.log);
      }
      if (i > 0 && osy.length > MIN_OS) odkaz('×', L('Odebrat osu', 'Remove axis'), {'par-osy':dalsi.filter((k) => k !== o.kod).join(',')});
      li.append(nastroje);
      seznamOs.append(li);
    });
    panel.append(seznamOs);

    if (uplne.length < 2) {
      panel.append(G.html('p', '', L('Pro rok ' + rok + ' nemají dost států údaje u všech zvolených ukazatelů. Odeber některou osu nebo zvol jiný rok.',
        'Too few countries have data for all the chosen indicators in ' + rok + '. Remove an axis or choose another year.')));
      return;
    }

    // ---------- Rozměry ----------
    const W = sirkaPanelu(panel);
    const n = osy.length, sloupec = W / n, uzky = sloupec < 105;
    const pismo = 11.5, znaku = Math.max(6, Math.floor((sloupec - 18) / (pismo * .62)));
    const popisky = osy.map((o) => uzky ? [] : zalom(o.info.name, znaku, 3));
    const radkuNazvu = Math.max(0, ...popisky.map((p) => p.length));
    const top = uzky ? 46 : 14 + radkuNazvu * 14 + 14 + 22;
    const H = G.vyska(uzky ? 420 : 470, panel);
    const bottom = H - (uzky ? 34 : 26);
    const xOsy = (i) => sloupec * (i + .5);
    for (const o of osy) {
      const rozsah = o.obracena ? [top, bottom] : [bottom, top];
      o.y = G.meritko(o.log, o.min, o.max, rozsah, {pocet:H > 420 ? 5 : 4});
    }
    const yBodu = (o, c) => o.y(o.hodnoty.get(c.code).v);

    // Role čar.
    const vOblasti = (c) => oblastVolba === 'eu' ? Boolean(c.eu) : oblastVolba ? G.oblast(c.code) === oblastVolba : false;
    const role = (c) => c.code === primaryCode ? 'prvni' : c.code === peerCode ? 'druhy' : vOblasti(c) ? 'oblast' : 'ostatni';
    const barva = {prvni:G.barvyRad[0], druhy:G.barvyRad[1], oblast:VZOREK, ostatni:G.kontext};
    const vahy = {ostatni:0, oblast:1, druhy:2, prvni:3};
    const cary = uplne.map((c) => ({c, role:role(c), body:osy.map((o, i) => [xOsy(i), yBodu(o, c)])}))
      .sort((a, b) => vahy[a.role] - vahy[b.role]);
    const cesta = (body) => 'M' + body.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L');

    const plocha = G.html('div', 'par-plocha');
    panel.append(plocha);
    const svg = G.svg('svg', {class:'graf-hlavni par-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Paralelní souřadnice · ', 'Parallel coordinates · ') + osy.map((o) => o.info.name).join(', ') + ' · ' + uplne.length + L(' států', ' countries')});
    plocha.append(svg);
    const bub = G.bublina(plocha);

    // Osy, značky a popisky.
    const vrstvaOs = G.svg('g', {class:'graf-osa par-osa-vrstva'});
    const vrstvaZnacek = G.svg('g', {class:'par-znacky', 'aria-hidden':'true'});   // popisky značek nad čarami
    osy.forEach((o, i) => {
      const x = xOsy(i), g = G.svg('g', {class:'par-osa'});
      g.append(G.svg('line', {x1:x, x2:x, y1:top, y2:bottom}));
      if (uzky) {
        g.append(G.svg('circle', {cx:x, cy:13, r:9, class:'par-odznak' + (i === 0 ? ' hlavni' : '')}));
        g.append(G.svg('text', {x, y:17, 'text-anchor':'middle', class:'par-odznak-text'}, String(i + 1)));
        const [lo, hi] = o.y.domena;
        const horni = o.obracena ? lo : hi, dolni = o.obracena ? hi : lo;
        const sirka = Math.max(20, sloupec - 4);
        g.append(G.svg('text', {x, y:top - 6, 'text-anchor':'middle', class:'par-mez', textLength:sirkaTextu(G.popisOsy(horni), 10) > sirka ? sirka : null,
          lengthAdjust:'spacingAndGlyphs'}, G.popisOsy(horni)));
        g.append(G.svg('text', {x, y:bottom + 13, 'text-anchor':'middle', class:'par-mez', textLength:sirkaTextu(G.popisOsy(dolni), 10) > sirka ? sirka : null,
          lengthAdjust:'spacingAndGlyphs'}, G.popisOsy(dolni)));
        g.append(G.svg('text', {x, y:bottom + 26, 'text-anchor':'middle', class:'par-rok' + (o.rok !== rok ? ' starsi' : '')}, o.rok || ''));
      } else {
        popisky[i].forEach((t, r) => g.append(G.svg('text', {x, y:14 + r * 14, 'text-anchor':'middle', class:'par-popisek' + (i === 0 ? ' hlavni' : '')}, t)));
        const doplnek = [o.log ? 'log' : '', o.obracena ? L('obráceně', 'reversed') : ''].filter(Boolean).join(', ');
        const jednotka = zalom((o.info.unit || '') + (doplnek ? ' · ' + doplnek : ''), Math.floor((sloupec - 18) / 6.2), 1)[0] || '';
        g.append(G.svg('text', {x, y:14 + radkuNazvu * 14 + 2, 'text-anchor':'middle', class:'par-jednotka'}, jednotka));
        for (const t of o.y.znacky) {
          const yy = o.y(t);
          g.append(G.svg('line', {x1:x - 3, x2:x, y1:yy, y2:yy, class:'par-carka'}));
          vrstvaZnacek.append(G.svg('text', {x:x - 6, y:yy + 3.5, 'text-anchor':'end', class:'par-znacka'}, G.popisOsy(t)));
        }
        g.append(G.svg('text', {x, y:bottom + 18, 'text-anchor':'middle', class:'par-rok' + (o.rok !== rok ? ' starsi' : '')},
          o.rok ? (o.rok !== rok ? L('údaj ', 'data ') + o.rok : o.rok) : ''));
      }
      vrstvaOs.append(g);
    });

    // Čáry států.
    const vrstvaCar = G.svg('g', {class:'par-cary'});
    for (const d of cary) {
      const kod = d.c.code;
      const a = G.svg('a', {href:href({porovnat:kod === primaryCode ? peerCode || null : kod}), class:'par-stat ' + d.role,
        'aria-label':d.c.name + ': ' + osy.map((o) => o.info.name + ' ' + deps.chartValue(o.hodnoty.get(kod).v, o.info)).join(', ')});
      a.dataset.geo = kod;
      a.append(G.svg('path', {d:cesta(d.body), class:'par-cara', stroke:barva[d.role]}));
      if (d.role === 'prvni' || d.role === 'druhy') for (const [cx, cy] of d.body) a.append(G.svg('circle', {cx, cy, r:3.2, fill:barva[d.role], class:'par-bod'}));
      a.addEventListener('focus', () => aktivuj(d));
      a.addEventListener('blur', zrus);
      d.prvek = a;
      vrstvaCar.append(a);
    }
    const hover = G.svg('g', {class:'par-hover', 'aria-hidden':'true'});
    const vrstvaVyberu = G.svg('g', {class:'par-vybery'});
    svg.append(vrstvaOs, vrstvaCar, vrstvaZnacek, hover, vrstvaVyberu);

    // Tooltip: hodnoty všech os.
    const obsah = (d) => {
      const r = [G.html('strong', '', d.c.name)];
      osy.forEach((o, i) => {
        const z = o.hodnoty.get(d.c.code);
        const radek = G.html('div', 'par-radek');
        radek.append(G.html('span', 'mono', (i + 1) + ' · ' + deps.chartValue(z.v, o.info)), ' ',
          G.html('small', '', o.info.name + (z.rok !== rok ? ' (' + z.rok + ')' : '')));
        r.push(radek);
      });
      if (d.role !== 'prvni') r.push(G.html('small', '', L('Klikni pro srovnání', 'Click to compare')));
      return r;
    };
    let aktivni = null;
    function aktivuj(d, udalost) {
      aktivni = d;
      hover.replaceChildren(G.svg('path', {d:cesta(d.body), stroke:d.role === 'ostatni' ? '#33507a' : barva[d.role], class:'par-hover-cara'}),
        ...d.body.map(([cx, cy]) => G.svg('circle', {cx, cy, r:3.6, fill:d.role === 'ostatni' ? '#33507a' : barva[d.role]})));
      if (udalost) bub.ukazU(obsah(d), udalost);
      else bub.ukaz(obsah(d), d.body[0][0] + 20, Math.min(...d.body.map((b) => b[1])));
    }
    function zrus() { aktivni = null; hover.replaceChildren(); bub.skryj(); }

    // Nejbližší čára pod ukazatelem (interpolace mezi sousedními osami).
    function nejblizsi(px, py) {
      const i = Math.max(0, Math.min(n - 2, Math.floor(px / sloupec - .5)));
      const x0 = xOsy(i), x1 = xOsy(i + 1), t = Math.max(0, Math.min(1, (px - x0) / (x1 - x0)));
      let nej = null, vzd = 14;
      for (let k = cary.length - 1; k >= 0; k--) {
        const d = cary[k];
        if (!d.vybrana) continue;
        const y = d.body[i][1] + (d.body[i + 1][1] - d.body[i][1]) * t;
        const v = Math.abs(y - py) - (d.role === 'ostatni' ? 0 : 2);
        if (v < vzd) { vzd = v; nej = d; }
      }
      return nej;
    }
    const bodSvg = (e) => {
      const r = svg.getBoundingClientRect();
      return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
    };
    let tazeni = null, klepnuta = null;
    svg.addEventListener('pointermove', (e) => {
      if (tazeni) return;
      if (e.target.closest?.('.par-pas')) { if (aktivni) zrus(); return; }
      const [px, py] = bodSvg(e);
      const d = py >= top - 6 && py <= bottom + 6 ? nejblizsi(px, py) : null;
      if (d) aktivuj(d, e); else if (aktivni) zrus();
    });
    svg.addEventListener('pointerleave', () => { if (!tazeni) zrus(); });
    svg.addEventListener('click', (e) => {
      if (e.target.closest?.('.par-pas')) return;
      const [px, py] = bodSvg(e);
      const d = nejblizsi(px, py);
      if (!d) return;
      e.preventDefault();
      if (e.pointerType === 'touch' && klepnuta !== d) { klepnuta = d; aktivuj(d, e); return; }
      location.hash = d.prvek.getAttribute('href');
    });

    // ---------- Výběr rozsahů (brushing) ----------
    const souhrnVyberu = G.html('p', 'visual-unit par-stav');
    function pouzijVyber() {
      let pocet = 0;
      for (const d of cary) {
        d.vybrana = osy.every((o) => {
          const r = vyberRozsahu.get(o.kod);
          if (!r) return true;
          const v = o.hodnoty.get(d.c.code).v;
          return v >= r[0] && v <= r[1];
        });
        d.prvek.classList.toggle('mimo', !d.vybrana);
        if (d.vybrana) pocet += 1;
      }
      vrstvaVyberu.querySelectorAll('.par-rozsah').forEach((r) => r.remove());
      osy.forEach((o, i) => {
        const r = vyberRozsahu.get(o.kod);
        if (!r) return;
        const y0 = o.y(r[0]), y1 = o.y(r[1]);
        vrstvaVyberu.append(G.svg('rect', {x:xOsy(i) - 7, width:14, y:Math.min(y0, y1), height:Math.max(2, Math.abs(y1 - y0)), class:'par-rozsah'}));
      });
      zrusit.hidden = !vyberRozsahu.size;
      souhrnVyberu.textContent = vyberRozsahu.size
        ? L('Ve výběru rozsahů ' + pocet + ' z ' + uplne.length + ' států · ', pocet + ' of ' + uplne.length + ' countries in the selected ranges · ') +
          [...vyberRozsahu.keys()].map((k) => L((kody.indexOf(k) + 1) + '. osa', 'axis ' + (kody.indexOf(k) + 1))).join(', ')
        : L('Tažením nahoru či dolů po ose vybereš rozsah hodnot · klepnutím na osu výběr zrušíš', 'Drag up or down along an axis to select a range of values · click an axis to clear its range');
    }
    zrusit.onclick = () => { vyberRozsahu.clear(); pouzijVyber(); };
    osy.forEach((o, i) => {
      const sirka = Math.min(26, sloupec * .45);
      const pas = G.svg('rect', {x:xOsy(i) - sirka / 2, y:top - 4, width:sirka, height:bottom - top + 8, class:'par-pas'});
      pas.append(G.svg('title', {}, L('Tažením vyber rozsah: ', 'Drag to select a range: ') + o.info.name));
      pas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pas.setPointerCapture?.(e.pointerId);
        zrus();
        tazeni = {o, start:bodSvg(e)[1], konec:bodSvg(e)[1]};
      });
      pas.addEventListener('pointermove', (e) => {
        if (!tazeni || tazeni.o !== o) return;
        tazeni.konec = Math.max(top, Math.min(bottom, bodSvg(e)[1]));
        const a = Math.max(top, Math.min(bottom, tazeni.start)), b = tazeni.konec;
        if (Math.abs(b - a) < 3) return;
        const v = [o.y.inverze(a), o.y.inverze(b)].sort((p, q) => p - q);
        vyberRozsahu.set(o.kod, v);
        pouzijVyber();
      });
      const konec = () => {
        if (!tazeni || tazeni.o !== o) return;
        if (Math.abs(tazeni.konec - tazeni.start) < 3) vyberRozsahu.delete(o.kod);
        tazeni = null;
        pouzijVyber();
      };
      pas.addEventListener('pointerup', konec);
      pas.addEventListener('pointercancel', konec);
      vrstvaVyberu.append(pas);
    });
    pouzijVyber();

    // ---------- Legenda a poznámky ----------
    const legenda = G.html('ul', 'par-legenda');
    const polozka = (b, text, trida = '') => {
      const li = G.html('li', trida);
      const s = G.html('span', 'par-vzorek');
      s.style.background = b;
      li.append(s, text);
      legenda.append(li);
    };
    const prvni = uplne.find((c) => c.code === primaryCode), druhy = uplne.find((c) => c.code === peerCode);
    if (prvni) polozka(barva.prvni, prvni.name, 'prvni');
    if (druhy) polozka(barva.druhy, druhy.name, 'druhy');
    if (oblastVolba) polozka(VZOREK, oblastVolba === 'eu' ? 'EU27' : G.oblastiNazvy[oblastVolba]);
    polozka(G.kontext, L('Ostatní státy', 'Other countries'));
    panel.append(legenda);
    const chybiVybrane = [ctx.country, ctx.peer].filter((c) => c && !uplne.some((u) => u.code === c.code));
    const pozn = [
      chybi ? L('Bez údajů u všech os: ', 'Missing data on at least one axis: ') + chybi + ' ' + mnozne(chybi, ['stát', 'státy', 'států'], ['country', 'countries']) + L(' (vynechány)', ' (left out)') : '',
      chybiVybrane.length ? chybiVybrane.map((c) => c.name).join(L(' a ', ' and ')) + L(' nemá údaje u všech os', mnozne(chybiVybrane.length, [], [' has', ' have']) + ' no data on some axes') : '',
      osy.some((o) => o.rok && o.rok !== rok) ? L('U os bez údajů za ' + rok + ' je použit nejbližší starší rok (uveden u osy)', 'Axes without data for ' + rok + ' use the nearest earlier year (shown at the axis)') : ''
    ].filter(Boolean);
    if (pozn.length) panel.append(G.html('p', 'visual-unit', pozn.join(' · ')));
    panel.append(souhrnVyberu);

    ctx.csvButton([[L('Stát', 'Country'), L('Kód', 'Code'), ...osy.flatMap((o) => [o.info.name + ' (' + (o.info.unit || '%') + ')', L('Rok · ', 'Year · ') + o.info.name])],
      ...uplne.map((c) => [c.name, c.code, ...osy.flatMap((o) => { const z = o.hodnoty.get(c.code); return [z.v, z.rok]; })])],
    ['paralelni', ...kody, rok].join('-'));

    if (ctx.focusedGeo) svg.querySelector('[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
  }

  G.registruj({
    id:'paralelni', nazev:L('Paralelní souřadnice', 'Parallel coordinates'), poradi:72, filtr:true,
    ikona:'M3 2v15 M11 2v15 M19 2v15 M3 5l8 7 8-8 M3 13l8-6 8 9',
    kdy:({section, row, time}) => !time && Boolean(section.indicatorTopic) && Boolean(row?.unit) && section.id !== 'vek',
    // Bez katalogu nelze ověřit kódy z adresy, proto se načte i výchozí sada (pro doplnění os).
    klice:(params, row) => [...new Set([...kodyOs(params, row, null), ...(VYCHOZI[row.topic] || []), ...OBECNE])],
    kresli,
    metoda:L('Každá svislá osa je jeden ukazatel a každá lomená čára jeden stát: protíná osy ve výšce svých hodnot. Barevně je vybraný a porovnávaný stát, ostatní jsou šedé. ', 'Each vertical axis is one indicator and each broken line one country, crossing the axes at the height of its values. The selected and comparison countries are in colour, the others are grey. ') +
      L('Tažením po ose vybereš rozsah hodnot (lze na více osách) a zůstanou jen státy, které jím projdou. Osy lze přidávat, posouvat i obrátit; graf ukazuje jen státy s údaji u všech os.', 'Drag along an axis to select a range of values (on several axes if you like) and only the countries that pass through it remain. Axes can be added, moved and reversed; the chart shows only countries with data on all axes.')
  });
})();
