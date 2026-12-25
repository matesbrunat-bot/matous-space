'use strict';

// Pořadí v čase (bump chart): pořadí států ve skupině v každém roce.
// Volby v adrese: bump-pocet, bump-skupina, bump-smer, bump-staty.
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;

  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (w > 0) return w;
    const ro = new ResizeObserver(() => { if (panel.clientWidth > 0) { ro.disconnect(); if (panel.isConnected) G.prekresli(); } });
    ro.observe(panel);
    return Math.min(1000, document.documentElement.clientWidth - 40);
  }
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

  function kresli(panel, ctx) {
    const {params, period, series, item, primary, peer, deps, db} = ctx;
    const href = deps.href, roky = period.filter((y) => series.has(y));
    const hodnota = (v) => deps.chartValue(v, item);
    const prvni = primary?.country?.code, druhy = peer?.code;

    // ---------- Volby ----------
    const pocet = [10, 15, 20].includes(Number(params.get('bump-pocet'))) ? Number(params.get('bump-pocet')) : 10;
    const skupina = ['eu', ...Object.keys(G.oblastiNazvy)].includes(params.get('bump-skupina')) ? params.get('bump-skupina') : 'svet';
    const vzestupne = params.get('bump-smer') === 'vzestupne';
    const nazvy = new Map(db.countries.map((c) => [c.code, c]));
    const dalsi = (params.get('bump-staty') || '').split(',').filter((c) => nazvy.has(c) && c !== prvni && c !== druhy).slice(0, 2);
    const veSkupine = (c) => skupina === 'svet' ? true : skupina === 'eu' ? Boolean(c.eu) : (c.eu ? 'evropa' : G.oblast(c.code)) === skupina;
    const nazevSkupiny = skupina === 'svet' ? L('všech států', 'all countries') : skupina === 'eu' ? 'EU27' : G.oblastiNazvy[skupina];

    // ---------- Pořadí v každém roce ----------
    const data = new Map(); // rok → {mapa: kód → {rank, value, breakBefore, note}, n}
    for (const y of roky) {
      const r = series.get(y).rows.filter((e) => e.value != null && veSkupine(e.country))
        .sort((a, b) => vzestupne ? a.value - b.value : b.value - a.value);
      const mapa = new Map();
      r.forEach((e, i) => {
        // Shodné hodnoty sdílejí pořadí.
        const rank = i && r[i - 1].value === e.value ? mapa.get(r[i - 1].country.code).rank : i + 1;
        mapa.set(e.country.code, {rank, value:e.value, breakBefore:e.breakBefore, note:e.note});
      });
      data.set(y, {mapa, n:r.length});
    }
    const maxN = Math.max(0, ...[...data.values()].map((d) => d.n));
    // Rozhodující rok: poslední s alespoň polovičním pokrytím (prognózy mívají málo zemí).
    const rokVyberu = [...roky].reverse().find((y) => data.get(y).n >= maxN / 2) || roky.at(-1);

    const zvyrazneni = [prvni, druhy, ...dalsi].filter(Boolean);
    const barvaStatu = new Map(zvyrazneni.map((c, i) => [c, G.barvyRad[i]]));
    const prvniVRoku = [...data.get(rokVyberu)?.mapa || []].sort((a, b) => a[1].rank - b[1].rank).slice(0, pocet).map(([c]) => c);
    const zobrazene = [...new Set([...prvniVRoku, ...zvyrazneni.filter((c) => roky.some((y) => data.get(y).mapa.has(c)))])];
    // Tři státy na čele dostanou vlastní tlumenou barvu (jen odstíny, které tu nepatří
    // vybranému, porovnávanému ani dalším státům), ostatní jsou šedé.
    const volne = [G.slovnik.kat2, G.slovnik.kat5, G.barvyRad[2], G.barvyRad[3]].filter((b) => ![...barvaStatu.values()].includes(b));
    const barvaCela = new Map(prvniVRoku.filter((c) => !barvaStatu.has(c)).slice(0, 3).map((c, i) => [c, volne[i]]).filter(([, b]) => b));

    // ---------- Ovládání ----------
    const skupiny = [['', L('Všechny státy', 'All countries')], ['eu', 'EU27'], ...Object.entries(G.oblastiNazvy)];
    const vyberDalsiho = G.html('label', 'graf-vyber');
    const pick = G.html('span', 'pick'), sel = document.createElement('select');
    sel.append(new Option(dalsi.length >= 2 ? L('Nejvýš dva další státy', 'Up to two more countries') : L('Vybrat stát…', 'Choose a country…'), ''));
    const kandidati = [...new Set([...prvniVRoku, ...[...data.get(rokVyberu)?.mapa.keys() || []]])].filter((c) => !barvaStatu.has(c));
    for (const c of kandidati.sort((a, b) => nazvy.get(a).name.localeCompare(nazvy.get(b).name, locale))) sel.append(new Option(nazvy.get(c).name, c));
    sel.disabled = dalsi.length >= 2;
    sel.onchange = () => { if (sel.value) location.hash = href({'bump-staty':[...dalsi, sel.value].join(',')}); };
    pick.append(sel);
    vyberDalsiho.append(L('Zvýraznit další ', 'Highlight another '), pick);
    panel.append(G.lista(
      G.prepinac(L('Počet', 'Number'), 'bump-pocet', [[null, '10'], ['15', '15'], ['20', '20']], pocet === 10 ? null : String(pocet), href),
      G.vyber(L('Pořadí v rámci', 'Rank within'), 'bump-skupina', skupiny, skupina === 'svet' ? '' : skupina, href),
      G.prepinac(L('První místo', 'First place'), 'bump-smer', [[null, L('Nejvyšší hodnota', 'Highest value')], ['vzestupne', L('Nejnižší hodnota', 'Lowest value')]], vzestupne ? 'vzestupne' : null, href),
      vyberDalsiho
    ));
    ctx.heading(L('Pořadí v čase', 'Rank over time'), [L('prvních ' + pocet + ' ' + (skupina === 'svet' ? 'států' : 'v ' + (skupina === 'eu' ? 'EU27' : 'oblasti ' + G.oblastiNazvy[skupina])) + ' v roce ' + rokVyberu,
      'Top ' + pocet + ' countries in ' + rokVyberu + (skupina === 'svet' ? '' : ' (' + nazevSkupiny + ')')),
      ...(vzestupne ? [L('1. = nejnižší hodnota', '1 = lowest value')] : []), roky[0] + '–' + roky.at(-1)].join(' · '));
    if (!zobrazene.length || roky.length < 2) { panel.append(deps.node('p', L('Ve zvoleném období a skupině není dost údajů pro pořadí.', 'There is not enough data for a ranking in this period and group.'))); return; }

    // ---------- Rozměry ----------
    const sirka = Math.max(280, sirkaPanelu(panel));
    const uzky = sirka < 540;
    const levy = uzky ? 92 : 168, pravy = uzky ? 92 : 168, nahore = 14, dole = 30;
    const W = Math.max(sirka, levy + pravy + roky.length * 28);
    const mimoPotreba = zobrazene.some((c) => roky.some((y) => (data.get(y).mapa.get(c)?.rank || 0) > pocet));
    // Pod hranicí prvních N je zhuštěné pásmo: pořadí > N v logaritmickém měřítku.
    const maxRank = Math.max(pocet + 1, ...zobrazene.flatMap((c) => roky.map((y) => data.get(y).mapa.get(c)?.rank || 0)));
    // Popisky na začátku čar mají všechny státy, i ty, které začínají pod hranicí. Pásmo musí mít pro ně místo.
    const podHranici = Math.max(...['zacatek', 'konec'].map((strana) => zobrazene.filter((c) => {
      const z = (strana === 'zacatek' ? roky : [...roky].reverse()).map((y) => data.get(y).mapa.get(c)).find(Boolean);
      return z && z.rank > pocet;
    }).length));
    const pasmo = mimoPotreba ? Math.max(66, zvyrazneni.length * 18 + 30, podHranici * 14 + 16) : 0, mezera = mimoPotreba ? 22 : 0;
    const H = G.vyska(Math.max(300, (pocet - 1) * 24 + nahore + dole + mezera + pasmo + 10), panel);
    const krokY = (H - nahore - dole - mezera - pasmo - 10) / (pocet - 1 || 1);
    const yHranice = nahore + (pocet - 1) * krokY + mezera / 2 + 2;
    const yPoradi = (rank) => rank <= pocet ? nahore + (rank - 1) * krokY :
      nahore + (pocet - 1) * krokY + mezera + pasmo * (maxRank > pocet + 1 ? Math.log(rank - pocet) / Math.log(maxRank - pocet) : 0);
    const xRok = (i) => levy + (roky.length === 1 ? 0 : i / (roky.length - 1)) * (W - levy - pravy);

    const ram = G.html('div', 'bump-ram');
    const posuv = G.html('div', 'bump-posuv');
    const svg = G.svg('svg', {class:'graf-hlavni bump-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Pořadí v čase · ', 'Rank over time · ') + item.name + ' · ' + roky[0] + '–' + roky.at(-1)});

    // Mřížka: roky svisle, pořadí vodorovně.
    const mrizka = G.svg('g', {class:'graf-mrizka bump-mrizka'});
    const krokPopisku = Math.max(1, Math.ceil(40 / ((W - levy - pravy) / Math.max(1, roky.length - 1))));
    roky.forEach((r, i) => {
      mrizka.append(G.svg('line', {x1:xRok(i), x2:xRok(i), y1:nahore - 8, y2:H - dole + 4}));
      if (!((roky.length - 1 - i) % krokPopisku)) svg.append(G.svg('text', {class:'bump-rok', x:xRok(i), y:H - 8, 'text-anchor':'middle'}, r));
    });
    svg.prepend(mrizka);
    if (mimoPotreba) {
      const y = yHranice;
      svg.append(G.svg('line', {class:'bump-hranice', x1:levy - 6, x2:W - pravy + 6, y1:y, y2:y}));
    }

    const bublina = G.bublina(ram);
    const obsah = (c, i) => {
      const d = data.get(roky[i]), z = d.mapa.get(c);
      const out = [G.html('strong', '', nazvy.get(c).name + ' · ' + roky[i])];
      if (!z) { out.push(G.html('span', '', L('Bez údaje', 'No data'))); return out; }
      out.push(G.html('span', '', L(z.rank + '. místo z ', 'rank ' + z.rank + ' of ') + d.n + ' (' + nazevSkupiny + ')'));
      const minule = i ? data.get(roky[i - 1]).mapa.get(c) : null;
      const posun = minule ? minule.rank - z.rank : null;
      out.push(G.html('small', '', [hodnota(z.value), posun ? (posun > 0 ? L('▲ o ', '▲ up ') + posun : L('▼ o ', '▼ down ') + -posun) + L(' proti ', ' from ') + roky[i - 1] : posun === 0 ? L('beze změny pořadí', 'same rank') : '',
        z.breakBefore ? L('zlom řady', 'break in series') : ''].filter(Boolean).join(' · ')));
      return out;
    };

    const poradiVybraneho = (c) => data.get(rokVyberu).mapa.get(c)?.rank ?? Infinity;
    const vPoradi = [...zobrazene].sort((a, b) => poradiVybraneho(a) - poradiVybraneho(b));
    const odkazy = new Map();
    const cary = G.svg('g', {class:'bump-cary'});
    const popisky = {zacatek:[], konec:[]};
    // Ostatní státy nejdřív, zvýrazněné navrch.
    for (const c of [...vPoradi.filter((c) => !barvaStatu.has(c) && !barvaCela.has(c)), ...vPoradi.filter((c) => barvaCela.has(c)).reverse(),
      ...[...barvaStatu.keys()].reverse().filter((c) => zobrazene.includes(c))]) {
      const barva = barvaStatu.get(c), cela = barvaCela.get(c), body = roky.map((y, i) => ({i, z:data.get(y).mapa.get(c)}));
      const zmeny = {stat:c, ...(c === druhy ? {porovnat:null} : {})};
      const a = G.svg('a', {href:href(zmeny), class:'bump-stat' + (barva ? ' zvyrazneny' : cela ? ' na-cele' : ''), 'data-geo':c,
        'aria-label':nazvy.get(c).name + ' · ' + L((data.get(rokVyberu).mapa.get(c)?.rank ?? '–') + '. místo v roce ' + rokVyberu + ' · vybrat stát',
          'rank ' + (data.get(rokVyberu).mapa.get(c)?.rank ?? '–') + ' in ' + rokVyberu + ' · select country')});
      a.style.setProperty('--barva', barva || cela || G.kontext);
      let d = '', dMimo = '';
      body.forEach(({i, z}) => {
        if (!z) return;
        const pred = i ? body[i - 1].z : null;
        const seg = pred && !z.breakBefore;
        const usek = 'M' + xRok(i - 1) + ' ' + yPoradi(pred?.rank) + 'L' + xRok(i) + ' ' + yPoradi(z.rank);
        if (seg && (pred.rank > pocet || z.rank > pocet)) dMimo += usek;
        else if (seg) d += usek;
      });
      a.append(G.svg('path', {class:'bump-zasah', d:d + dMimo || 'M0 0'}));
      if (d) a.append(G.svg('path', {class:'bump-cara', d}));
      if (dMimo) a.append(G.svg('path', {class:'bump-cara mimo', d:dMimo}));
      for (const {i, z} of body) if (z) a.append(G.svg('circle', {class:'bump-bod', cx:xRok(i), cy:yPoradi(z.rank), r:barva ? 4 : 3, 'data-i':i}));
      a.append(G.svg('circle', {class:'bump-aktivni-bod', r:6, cx:-20, cy:-20}));
      // Popisky na začátku a konci (u států pod hranicí jen zvýrazněné, pod sebou).
      for (const [strana, idx] of [['zacatek', body.findIndex((b) => b.z)], ['konec', body.findLastIndex((b) => b.z)]]) {
        if (idx < 0) continue;
        const z = body[idx].z;
        const vlevo = strana === 'zacatek';
        const y = yPoradi(z.rank);
        const jmeno = zkrat(nazvy.get(c).name, uzky ? L(11, 10) : 20);
        const text = vlevo ? z.rank + L('. ', ' ') + jmeno : jmeno + ' ' + z.rank + L('.', '');
        const x = vlevo ? xRok(idx) - 9 : xRok(idx) + 9;
        const t = G.svg('text', {class:'bump-popisek' + (barva ? ' silny' : ''), x, y:y + 4, 'text-anchor':vlevo ? 'end' : 'start'}, text);
        popisky[strana].push({t, y, x});
        a.append(t);
      }
      odkazy.set(c, a);
      cary.append(a);
    }
    svg.append(cary);
    // Popisky na stejné straně a ve stejném sloupci od sebe odsunout (shody, zhuštěné pásmo).
    for (const seznam of Object.values(popisky)) {
      const sloupce = new Map();
      for (const p of seznam) sloupce.set(p.x, [...(sloupce.get(p.x) || []), p]);
      for (const sl of sloupce.values()) {
        sl.sort((a, b) => a.y - b.y);
        let posledni = -Infinity;
        for (const p of sl) { p.y = Math.max(p.y, posledni + 14); posledni = p.y; p.t.setAttribute('y', p.y + 4); }
      }
    }

    // ---------- Interakce ----------
    const aktivniRok = new Map();
    const zvyrazni = (c, i, udalost) => {
      svg.classList.add('ma-aktivni');
      for (const [k, a] of odkazy) a.classList.toggle('aktivni', k === c);
      const a = odkazy.get(c), z = data.get(roky[i]).mapa.get(c);
      aktivniRok.set(c, i);
      const bod = a.querySelector('.bump-aktivni-bod');
      bod.setAttribute('cx', z ? xRok(i) : -20); bod.setAttribute('cy', z ? yPoradi(z.rank) : -20);
      if (udalost) bublina.ukazU(obsah(c, i), udalost);
      else {
        const k = ram.getBoundingClientRect(), s = svg.getBoundingClientRect(), mer = s.width / W;
        bublina.ukaz(obsah(c, i), s.left - k.left + xRok(i) * mer, s.top - k.top + (z ? yPoradi(z.rank) : nahore) * mer);
      }
    };
    const zrus = () => { svg.classList.remove('ma-aktivni'); for (const a of odkazy.values()) a.classList.remove('aktivni'); bublina.skryj(); };
    const nejblizsi = (e) => {
      const s = svg.getBoundingClientRect(), x = (e.clientX - s.left) * W / s.width;
      let best = 0;
      roky.forEach((_, i) => { if (Math.abs(xRok(i) - x) < Math.abs(xRok(best) - x)) best = i; });
      return best;
    };
    const poradiOdkazu = vPoradi;
    for (const [c, a] of odkazy) {
      a.addEventListener('pointermove', (e) => zvyrazni(c, nejblizsi(e), e));
      a.addEventListener('pointerleave', zrus);
      a.addEventListener('focus', () => zvyrazni(c, aktivniRok.get(c) ?? roky.indexOf(rokVyberu)));
      a.addEventListener('blur', zrus);
      a.addEventListener('keydown', (e) => {
        const i = aktivniRok.get(c) ?? roky.indexOf(rokVyberu);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); zvyrazni(c, Math.max(0, Math.min(roky.length - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); zvyrazni(c, e.key === 'Home' ? 0 : roky.length - 1); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const k = poradiOdkazu[poradiOdkazu.indexOf(c) + (e.key === 'ArrowDown' ? 1 : -1)];
          if (k) { aktivniRok.set(k, i); odkazy.get(k).focus(); }
        }
      });
    }

    posuv.append(svg);
    ram.append(posuv);
    panel.append(ram);
    // Na úzkém displeji se graf posouvá do strany: ukázat nejnovější roky (podle nich se pořadí určuje)
    // a upozornit, že starší roky jsou vlevo.
    if (W > sirka) {
      ram.classList.add('posuvny');
      const nahled = G.html('p', 'bump-posun-napoveda', L('← Starší roky jsou vlevo, graf posuneš do strany.', '← Earlier years are to the left, scroll the chart sideways.'));
      ram.before(nahled);
      const naKonec = () => { posuv.scrollLeft = posuv.scrollWidth; };
      naKonec();
      requestAnimationFrame(naKonec);
      const stin = () => ram.classList.toggle('na-zacatku', posuv.scrollLeft < 4);
      posuv.addEventListener('scroll', stin, {passive:true});
      requestAnimationFrame(stin);
    }
    if (ctx.focusedGeo && odkazy.get(ctx.focusedGeo)) requestAnimationFrame(() => odkazy.get(ctx.focusedGeo).focus({preventScroll:true}));

    // ---------- Legenda ----------
    const leg = G.html('div', 'bump-legenda');
    for (const [c, barva] of barvaStatu) {
      if (!zobrazene.includes(c)) continue;
      const p = G.html('span', 'bump-polozka');
      const vz = G.html('i'); vz.style.background = barva;
      p.append(vz, nazvy.get(c).name + (c === prvni ? L(' · vybraný', ' · selected') : c === druhy ? L(' · porovnávaný', ' · comparison') : ''));
      if (dalsi.includes(c)) {
        const x = document.createElement('a');
        x.href = href({'bump-staty':dalsi.filter((k) => k !== c).join(',') || null});
        x.textContent = '×'; x.className = 'bump-odebrat';
        x.setAttribute('aria-label', L('Zrušit zvýraznění · ', 'Remove highlight · ') + nazvy.get(c).name);
        p.append(x);
      }
      leg.append(p);
    }
    for (const [c, barva] of barvaCela) {
      const p = G.html('span', 'bump-polozka');
      const vz = G.html('i', 'na-cele'); vz.style.background = barva;
      p.append(vz, nazvy.get(c).name + ' · ' + L(data.get(rokVyberu).mapa.get(c).rank + '. v roce ', 'rank ' + data.get(rokVyberu).mapa.get(c).rank + ' in ') + rokVyberu);
      leg.append(p);
    }
    const ost = G.html('span', 'bump-polozka'); const vz = G.html('i', 'ostatni'); vz.style.background = G.kontext;
    ost.append(vz, L('Ostatní státy', 'Other countries')); leg.append(ost);
    if (mimoPotreba) { const m = G.html('span', 'bump-polozka'); m.append(G.html('i', 'mimo'), L('Pod ' + pocet + '. místem (pod čarou, zhuštěně)', 'Below rank ' + pocet + ' (under the line, compressed)')); leg.append(m); }
    for (const c of zvyrazneni) if (!zobrazene.includes(c)) leg.append(G.html('span', 'bump-polozka tiche', nazvy.get(c).name + L(' · bez údaje ve skupině', ' · no data in the group')));
    panel.append(leg);
    const pozn = [];
    if (rokVyberu !== roky.at(-1)) pozn.push(L('výběr podle roku ' + rokVyberu + ', pozdější roky mají méně údajů', 'selection based on ' + rokVyberu + ', later years have less data'));
    pozn.push(matchMedia('(pointer: coarse)').matches ? L('druhým klepnutím na čáru vybereš stát', 'tap a line twice to select the country') : L('šipkami ← → procházíš roky, ↑ ↓ státy', 'use ← → to move between years, ↑ ↓ between countries'));
    panel.append(G.html('p', 'bump-poznamka', pozn.join(' · ')));

    ctx.csvButton([[L('Stát', 'Country'), L('Kód', 'Code'), L('Rok', 'Year'), L('Hodnota', 'Value'), L('Pořadí', 'Rank'), L('Počet států ve skupině', 'Countries in the group')],
      ...vPoradi.flatMap((c) => roky.map((y) => { const z = data.get(y).mapa.get(c); return [nazvy.get(c).name, c, y, z?.value ?? null, z?.rank ?? null, data.get(y).n]; }))],
    'poradi-v-case-' + item.code + '-' + roky[0] + '-' + roky.at(-1));
  }

  G.registruj({
    id:'poradi-cas', nazev:L('Pořadí v čase', 'Rank over time'), rada:true, poradi:31,
    ikona:'M2 4l6 5 6-5 6 3 M2 14l6-5 6 5 6-3',
    // Když se o první místo dělí víc než deset států, pořadí nic neukáže.
    kdy:({section, naPrvnim}) => section.id !== 'vek' && !(naPrvnim > 10),
    kresli,
    metoda:L('Každá čára sleduje pořadí jednoho státu ve zvolené skupině; nahoře je první místo. Zobrazí se státy, které byly v rozhodujícím roce (poslední rok s dostatkem údajů) mezi prvními, a navíc vybraný, porovnávaný a další zvýrazněné státy. Tři státy na čele mají vlastní barvu, ostatní jsou šedé; každá čára má na obou koncích název a pořadí. Pod vodorovnou hranicí jsou roky, kdy stát z prvních míst vypadl. Chybějící rok nebo zlom řady čáru přeruší. Pořadí se počítá jen ze států s údajem v daném roce, takže se počet států mezi roky může lišit. Najetím nebo šipkami zobrazíš hodnotu a pořadí; kliknutím stát vybereš.', 'Each line follows the rank of one country in the chosen group; first place is at the top. The chart shows the countries that were at the top in the deciding year (the latest year with enough data), plus the selected, comparison and other highlighted countries. The three leading countries have their own colour and the rest are grey; each line has a name and rank at both ends. Below the horizontal line are the years in which a country dropped out of the top places. A missing year or a break in series interrupts the line. Ranks are based only on countries with data in the given year, so the number of countries can differ between years. Hover or use the arrow keys to see the value and rank; click to select the country.')
  });
})();
