'use strict';

// Dvojrozměrná (bivariátní) mapa: barva státu spojuje dva ukazatele, každý
// rozdělený na třetiny (tercily) → mřížka 3 × 3 barev.
// Volby v adrese: biv-druhy (kód druhého ukazatele), biv-vyrez (výřez mapy).
(() => {
  const S = StatGrafy;
  const {L, locale, mnozne} = StatJazyk;

  const M = StatGrafy.mapa;
  // Nabízené výřezy (tabulka sdílená s grafy/mapa.js v grafy/mapa-zaklad.js).
  const VYREZY = ['svet', 'evropa', 'asie', 'afrika', 'amerika'];

  // Paleta 3 × 3: index = třída druhého ukazatele × 3 + třída hlavního.
  // Hlavní ukazatel: → modrá (#1649cc), druhý: → oranžová (#d75f1a), oba vysoké tmavá, oba nízké žlutá
  // (šedá by splynula s územím bez údajů).
  // Postaveno v OKLab a ověřeno validátorem dataviz (--pairs all, povrch #f3f8ff):
  // nejhorší dvojice ΔE 15,8 (běžné vidění), 12,9 (protanopie/deuteranopie).
  const PALETA = [
    '#f1e68c', '#8ca9e3', '#3363d2',
    '#e3aa91', '#8c7292', '#413586',
    '#d16631', '#7f3846', '#380342'
  ];
  const TRIDY = L(['nízká', 'střední', 'vysoká'], ['low', 'medium', 'high']);
  const tretina = (i) => L(TRIDY[i] + ' třetina', ['lowest', 'middle', 'highest'][i] + ' third');

  // Výchozí druhý ukazatel podle tématu (jako u bodového grafu).
  const vychozi = {dluh:'dluh-hdp', ekonomika:'doziti', demografie:'hdp-obyvatele', zdravi:'hdp-obyvatele',
    podminky:'hdp-obyvatele', prace:'hdp-obyvatele', vzdelavani:'hdp-obyvatele', prostredi:'hdp-obyvatele', spolecnost:'hdp-obyvatele'};
  function kodDruheho(params, row, katalog) {
    const ok = (kod) => kod && kod !== row.code && (!katalog || katalog.some((i) => i.code === kod && i.topic !== 'vek'));
    const preferovany = row.code === 'dluh-hdp' ? 'saldo-hdp' : vychozi[row.topic];
    return [params.get('biv-druhy'), preferovany, 'hdp-obyvatele', 'doziti'].find(ok);
  }

  // Úklid předchozí mapy v témže panelu (sledování šířky).
  const zniceniPanelu = new WeakMap();

  const kratke = new Intl.NumberFormat(locale, {maximumSignificantDigits:3});
  const kompaktni = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, notation:'compact'});
  const cislo = (v) => (Math.abs(v) >= 10000 ? kompaktni.format(v) : kratke.format(v)).replace(/^-/, '−');
  const svetla = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b > .25;
  };
  const statu = (n) => n + ' ' + mnozne(n, ['stát', 'státy', 'států'], ['country', 'countries']);
  // Zalomí text na řádky podle přibližné šířky znaků.
  function zalom(text, sirka, znak = 6.6) {
    const max = Math.max(8, Math.floor(sirka / znak)), radky = [];
    let radek = '';
    for (const slovo of text.split(' ')) {
      if (radek && (radek + ' ' + slovo).length > max) { radky.push(radek); radek = slovo; }
      else radek = radek ? radek + ' ' + slovo : slovo;
    }
    if (radek) radky.push(radek);
    return radky;
  }

  async function kresli(panel, ctx) {
    zniceniPanelu.get(panel)?.();
    zniceniPanelu.delete(panel);
    const {params, item, deps, db} = ctx, href = deps.href, el = S.html;
    const vyrezy = M.vyrezy;
    const katalog = db.indicators.items;
    const druhy = katalog.find((i) => i.code === kodDruheho(params, item, katalog));
    const vyrez = VYREZY.includes(params.get('biv-vyrez')) ? params.get('biv-vyrez') : M.vychoziVyrez(ctx);
    const prvni = ctx.primary?.country?.code || ctx.country?.code, porovnavany = ctx.peer?.code;

    ctx.heading(L('Mapa dvou ukazatelů', 'Two-indicator map'), [item.name, druhy?.name].filter(Boolean).join(' × '));

    // --- Ovládání ---
    const temata = db.indicators.topics || {};
    const volbyDruheho = katalog.filter((i) => i.code !== item.code && i.topic !== 'vek')
      .map((i) => [i.code, i.name + (temata[i.topic] && i.topic !== item.topic ? ' · ' + temata[i.topic] : ''), i.topic])
      .sort((a, b) => (a[2] === item.topic ? 0 : 1) - (b[2] === item.topic ? 0 : 1));
    const vyberDruheho = S.vyber(L('Druhý ukazatel', 'Second indicator'), 'biv-druhy', volbyDruheho, druhy?.code, href);
    const vyrezNav = S.prepinac(L('Výřez', 'Area'), 'biv-vyrez', VYREZY.map((k) => [k, vyrezy[k].nazev]), vyrez, href);
    panel.append(S.lista(vyberDruheho, vyrezNav));
    if (!druhy) { panel.append(el('p', 'biv-prazdno', L('Druhý ukazatel není k dispozici.', 'The second indicator is not available.'))); return; }

    // --- Data ---
    const rok = ctx.year;
    const hodnotaDruheho = (r, kod) => {
      const v = db.indicatorData?.[r]?.[kod]?.[druhy.code]?.[0];
      return Number.isFinite(v) ? v : null;
    };
    const rokyDruheho = [...new Set([...(druhy.years || []), ...Object.keys(db.indicatorData || {})])]
      .filter((r) => Number(r) <= Number(rok)).sort((a, b) => Number(b) - Number(a));
    const rok2 = rokyDruheho.find((r) => [...ctx.visible].some((kod) => hodnotaDruheho(r, kod) != null)) || null;
    const podleKodu = new Map(ctx.rows.map((e) => [e.country.code, e]));
    const staty = db.countries.filter((c) => ctx.visible.has(c.code));
    const zaznamy = new Map();
    for (const c of staty) {
      const e = podleKodu.get(c.code);
      const x = Number.isFinite(e?.value) ? e.value : null;
      const y = rok2 ? hodnotaDruheho(rok2, c.code) : null;
      zaznamy.set(c.code, {country:c, x, y, poznamka:e?.note, uplny:x != null && y != null});
    }
    const uplne = [...zaznamy.values()].filter((z) => z.uplny);
    const tercily = (hodnoty) => {
      const s = hodnoty.slice().sort((a, b) => a - b);
      return [S.kvantil(s, 1 / 3), S.kvantil(s, 2 / 3), s[0], s.at(-1)];
    };
    const [x1, x2, xMin, xMax] = tercily(uplne.map((z) => z.x));
    const [y1, y2, yMin, yMax] = tercily(uplne.map((z) => z.y));
    const trida = (v, a, b) => v <= a ? 0 : v <= b ? 1 : 2;
    for (const z of uplne) { z.tx = trida(z.x, x1, x2); z.ty = trida(z.y, y1, y2); z.bunka = z.ty * 3 + z.tx; }
    const pocty = PALETA.map((_, i) => uplne.filter((z) => z.bunka === i).length);
    const chybi = zaznamy.size - uplne.length;

    const popisek = el('p', 'biv-popis');
    popisek.textContent = !rok2 ? L('Druhý ukazatel nemá údaje za rok ' + rok + ' ani dřívější.', 'The second indicator has no data for ' + rok + ' or earlier.') :
      L('Rok ', '') + rok + (rok2 !== rok ? L(' · druhý ukazatel z roku ' + rok2 + ' (nejbližší dostupný)', ' · second indicator from ' + rok2 + ' (nearest available)') : '') +
      L(' · obě hodnoty má ', ' · both values available for ') + statu(uplne.length) +
      (chybi ? L(', u ' + chybi + ' chybí aspoň jedna', ', at least one missing for ' + chybi) : '') + '.';
    panel.append(popisek);

    const plocha = el('div', 'biv-plocha');
    panel.append(plocha);
    plocha.textContent = L('Načítání mapy…', 'Loading map…');
    let data;
    try { data = await M.nactiPodklad(); }
    catch {
      if (!plocha.isConnected) return;
      const znovu = el('button', 'visual-download', L('Načíst znovu', 'Try again'));
      znovu.type = 'button';
      znovu.onclick = () => { panel.replaceChildren(); kresli(panel, ctx).then(() => S.nastroje(panel)); };
      plocha.replaceChildren(el('p', '', L('Mapový podklad se nepodařilo načíst.', 'The base map could not be loaded.')), znovu);
      return;
    }
    if (!plocha.isConnected) return;
    M.doplnVyrezy(data);
    if (uplne.length < 3) { plocha.replaceChildren(el('p', 'biv-prazdno', L('Na rozdělení do třetin je málo států s oběma údaji.', 'Too few countries have both values to divide them into thirds.'))); return; }

    // --- Rozměry ---
    const W = Math.max(280, plocha.clientWidth || panel.clientWidth || 600);
    const box = vyrezy[vyrez].box;
    const Hm = M.vyskaMapy({W, box, plocha, panel, strop:520});

    // Legenda pod mapou: vlevo hranice druhého ukazatele, pod čtvercem hranice hlavního.
    const uzka = W < 560;
    const c = uzka ? 38 : 44;                   // strana políčka
    // levý okraj čtverce podle délky popisků hranic druhého ukazatele
    const lx = Math.max(uzka ? 40 : 56, 16 + Math.max(...[y1, y2].map((v) => cislo(v).length)) * 6.9);
    const nazevY = druhy.name + ' (' + druhy.unit + (rok2 ? ', ' + rok2 : '') + ')';
    const nazevX = item.name + ' (' + (item.unit || '%') + ', ' + rok + ')';
    const radkyY = zalom(L('↑ vyšší: ', '↑ higher: ') + nazevY, W - 16);
    const prostorVpravo = W - (lx + 3 * c) - 28;
    const vysvetlivky = prostorVpravo >= 230;
    const radkyX = zalom(L('vyšší → ', 'higher → ') + nazevX, Math.max(200, W - 16));
    const ly0 = Hm + 18 + radkyY.length * 15;   // horní hrana čtverce
    const H = ly0 + 3 * c + 24 + radkyX.length * 15 + 8;

    // Statické plátno (bez přiblížení); mapová část je oříznutá, legenda je pod ní v témže svg.
    const platno = M.platno({W, H:Hm, vyskaSvg:H, box, svet:data.world, predpona:'biv', priblizeni:false,
      popis:item.name + ' × ' + druhy.name + ' · ' + rok + L(' · mapa ', ' · map: ') + vyrezy[vyrez].nazev,
      srafa:{pozadi:'#f1f3f6', cara:'#8697ad', tloustka:.4}});
    const {svg, defs, zeme, body:tecky, geoNaObraz} = platno;
    const obrysy = S.svg('g', {class:'biv-obrysy', 'aria-hidden':'true', transform:zeme.getAttribute('transform')});
    tecky.before(obrysy);
    const teckyPrvky = [];   // {e, bod}
    platno.onUmisteni(() => {
      obrysy.setAttribute('transform', zeme.getAttribute('transform'));
      for (const {e, bod} of teckyPrvky) { const [x, y] = geoNaObraz(bod); e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); }
    });

    const odkaz = (kod) => href({porovnat:kod === prvni ? porovnavany || null : kod});
    const popisStatu = (z) => [z.country.name,
      item.name + ' ' + (z.x == null ? L('bez údaje', 'no data') : deps.chartValue(z.x, item) + (z.uplny ? ' (' + tretina(z.tx) + ')' : '')),
      druhy.name + ' ' + (z.y == null ? L('bez údaje', 'no data') : deps.chartValue(z.y, druhy) + (z.uplny ? ' (' + tretina(z.ty) + ')' : ''))].join(' · ');
    const prvky = [];   // {kod, a, bunka}
    const barva = (z) => z.uplny ? PALETA[z.bunka] : platno.bezUdaje;
    for (const f of data.features) {
      const z = zaznamy.get(f.code);
      const maly = !f.path || f.maly;
      if (!z) {
        if (f.path) zeme.append(S.svg('path', {class:'biv-stat biv-mimo' + (podleKodu.has(f.code) ? '' : ' mapa-nesledovano'), d:f.path, 'fill-rule':'evenodd'}));
        continue;
      }
      const a = S.svg('a', {href:odkaz(f.code), 'data-kod':f.code, 'data-geo':f.code, 'aria-label':popisStatu(z)});
      if (f.code === prvni) a.classList.add('biv-prvni');
      if (f.code === porovnavany) a.classList.add('biv-druhy');
      if (!z.uplny) a.classList.add('biv-chybi');
      if (f.path) {
        const tvar = S.svg('path', {class:'biv-stat', d:f.path, 'fill-rule':'evenodd', fill:barva(z)});
        if (maly) { tvar.setAttribute('aria-hidden', 'true'); zeme.append(tvar); } else { a.append(tvar); zeme.append(a); }
      }
      if (maly) {
        const [x, y] = geoNaObraz(f.point), velikost = M.tecka(data, f)(platno.t.k);
        const tecka = S.svg('circle', {class:'biv-tecka', cx:x.toFixed(1), cy:y.toFixed(1), r:velikost.r.toFixed(1), 'pointer-events':velikost.klik ? 'auto' : 'none', fill:z.uplny ? PALETA[z.bunka] : '#e3e7ec'});
        a.append(tecka);
        teckyPrvky.push({e:tecka, bod:f.point});
        tecky.append(a);
      }
      prvky.push({kod:f.code, a, bunka:z.uplny ? z.bunka : null});
      // vybraný a porovnávaný stát: obrys navrch, aby ho nepřekryli sousedé
      if (f.path && (f.code === prvni || f.code === porovnavany)) {
        const tridaObrysu = f.code === prvni ? 'biv-obrys-prvni' : 'biv-obrys-druhy';
        obrysy.append(S.svg('path', {class:'biv-obrys-podklad', d:f.path}), S.svg('path', {class:'biv-obrys ' + tridaObrysu, d:f.path}));
      }
    }

    // --- Legenda ---
    const legenda = S.svg('g', {class:'biv-legenda'});
    svg.append(legenda);
    radkyY.forEach((r, i) => legenda.append(S.svg('text', {class:'biv-osa-nazev biv-osa-y', x:8, y:Hm + 26 + i * 15}, r)));
    const bunky = [];
    for (let ty2 = 0; ty2 < 3; ty2++) for (let tx2 = 0; tx2 < 3; tx2++) {
      const i = ty2 * 3 + tx2, x = lx + tx2 * c, y = ly0 + (2 - ty2) * c;
      const g = S.svg('g', {class:'biv-bunka', tabindex:0, role:'button', 'data-bunka':i,
        'aria-label':item.name + ': ' + tretina(tx2) + ', ' + druhy.name + ': ' + tretina(ty2) + L(' · států ', ' · countries: ') + pocty[i]});
      g.append(S.svg('rect', {x:x + 1, y:y + 1, width:c - 2, height:c - 2, fill:PALETA[i]}));
      g.append(S.svg('text', {class:'biv-pocet' + (svetla(PALETA[i]) ? '' : ' je-tmava'), x:x + c / 2, y:y + c / 2 + 4, 'text-anchor':'middle'}, String(pocty[i])));
      legenda.append(g);
      bunky.push(g);
    }
    // hranice tercilů
    const hraniceX = [[x1, lx + c], [x2, lx + 2 * c]], hraniceY = [[y1, ly0 + 2 * c], [y2, ly0 + c]];
    for (const [v, x] of hraniceX) {
      legenda.append(S.svg('line', {class:'biv-ryska', x1:x, x2:x, y1:ly0 + 3 * c, y2:ly0 + 3 * c + 5}));
      legenda.append(S.svg('text', {class:'biv-hranice', x, y:ly0 + 3 * c + 17, 'text-anchor':'middle'}, cislo(v)));
    }
    for (const [v, y] of hraniceY) {
      legenda.append(S.svg('line', {class:'biv-ryska', x1:lx - 5, x2:lx, y1:y, y2:y}));
      legenda.append(S.svg('text', {class:'biv-hranice', x:lx - 8, y:y + 4, 'text-anchor':'end'}, cislo(v)));
    }
    radkyX.forEach((r, i) => legenda.append(S.svg('text', {class:'biv-osa-nazev biv-osa-x', x:8, y:ly0 + 3 * c + 36 + i * 15}, r)));
    if (vysvetlivky) {
      const vx = lx + 3 * c + 28, vy = ly0 + 6, sirkaTextu = Math.min(420, W - vx - 8);
      const radky = [
        ['#3363d2', L('Modrá: vysoká hodnota – ', 'Blue: high value – ') + item.name],
        ['#d16631', L('Oranžová: vysoká hodnota – ', 'Orange: high value – ') + druhy.name],
        ['#380342', L('Tmavá: obojí vysoké', 'Dark: both high')],
        [PALETA[0], L('Žlutá: obojí nízké', 'Yellow: both low')],
        ['url(#' + platno.id('legenda-srafa') + ')', L('Šrafa: chybí údaj', 'Hatched: data missing')]
      ];
      const srafa2 = S.svg('pattern', {id:platno.id('legenda-srafa'), width:4, height:4, patternUnits:'userSpaceOnUse', patternTransform:'rotate(40)'});
      srafa2.append(S.svg('rect', {width:4, height:4, fill:'#f1f3f6'}), S.svg('path', {d:'M0 0V4', stroke:'#8697ad', 'stroke-width':1.6}));
      defs.append(srafa2);
      let yy = vy;
      for (const [b, t] of radky) {
        const r = zalom(t, sirkaTextu - 22, 6.8).slice(0, 2);
        legenda.append(S.svg('rect', {class:'biv-vzor', x:vx, y:yy - 9, width:12, height:12, fill:b}));
        r.forEach((s, i) => legenda.append(S.svg('text', {class:'biv-vysvetlivka', x:vx + 20, y:yy + 1 + i * 14}, s)));
        yy += 14 * r.length + 6;
      }
    }

    const obal = platno.obal;
    const pata = el('div', 'biv-pata');
    pata.append(el('span', 'biv-klic-chybi', L('Bez údaje', 'No data')), el('span', 'biv-klic-mimo', L('Mimo výběr', 'Not in selection')),
      el('span', 'biv-klic-vybrany', L('Vybraný stát', 'Selected country')));
    const ne = document.createElement('a');
    ne.href = 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/';
    ne.textContent = L('Podklad · Natural Earth', 'Base map · Natural Earth');
    pata.append(ne);
    plocha.replaceChildren(obal, pata);
    const bublina = S.bublina(plocha);

    // --- Zvýraznění kombinace z legendy ---
    let pripnuta = null;
    function zvyrazni(i) {
      svg.classList.toggle('biv-zvyrazneni', i != null);
      for (const p of prvky) p.a.classList.toggle('je-zvyrazneny', i != null && p.bunka === i);
      for (const g of bunky) g.classList.toggle('je-aktivni', i != null && Number(g.dataset.bunka) === i);
    }
    for (const g of bunky) {
      const i = Number(g.dataset.bunka);
      const ukaz = () => {
        zvyrazni(i);
        const ox = i % 3, oy = Math.floor(i / 3);
        const meze = (t, a, b, lo, hi) => [[lo, a], [a, b], [b, hi]][t].map(cislo).join(' – ');
        const d = document.createElement('div');
        d.append(el('strong', '', L('Států: ', 'Countries: ') + pocty[i]),
          el('span', '', item.name + ': ' + TRIDY[ox] + ' (' + M.sJednotkou(meze(ox, x1, x2, xMin, xMax), item.unit || '%') + ')'), document.createElement('br'),
          el('span', '', druhy.name + ': ' + TRIDY[oy] + ' (' + M.sJednotkou(meze(oy, y1, y2, yMin, yMax), druhy.unit) + ')'));
        const bx = g.getBoundingClientRect(), pb = plocha.getBoundingClientRect();
        bublina.ukaz(d, bx.left - pb.left + bx.width / 2, bx.top - pb.top);
      };
      const skryj = () => { zvyrazni(pripnuta); bublina.skryj(); };
      g.addEventListener('pointerenter', ukaz); g.addEventListener('focus', ukaz);
      g.addEventListener('pointerleave', skryj); g.addEventListener('blur', skryj);
      const prepni = () => { pripnuta = pripnuta === i ? null : i; for (const b of bunky) b.setAttribute('aria-pressed', String(pripnuta === Number(b.dataset.bunka))); zvyrazni(pripnuta ?? i); };
      g.addEventListener('click', prepni);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); prepni(); } });
    }

    // --- Bublina u státu ---
    const obsahBubliny = (kod) => {
      const z = zaznamy.get(kod);
      if (!z) return null;
      const d = document.createElement('div');
      d.append(el('strong', '', z.country.name));
      const radek = (nazev, v, t, ukazatel, r) => {
        const blok = el('div', 'biv-bublina-radek');
        blok.append(el('span', '', nazev + ': '), el('span', 'mono', v == null ? L('bez údaje', 'no data') : deps.chartValue(v, ukazatel)), document.createElement('br'),
          el('small', '', [z.uplny ? tretina(t) : null, r].filter(Boolean).join(' · ')));
        d.append(blok);
      };
      radek(item.name, z.x, z.tx, item, String(rok));
      radek(druhy.name, z.y, z.ty, druhy, rok2 ? String(rok2) : null);
      if (z.poznamka) d.append(el('small', '', z.poznamka));
      return d;
    };
    svg.addEventListener('pointerover', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (!a) { bublina.skryj(); return; }
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukazU(o, ev);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'touch') return;
      const a = ev.target.closest('a[data-kod]');
      if (a) { const o = obsahBubliny(a.dataset.kod); if (o) bublina.ukazU(o, ev); }
    });
    svg.addEventListener('pointerleave', () => bublina.skryj());
    svg.addEventListener('focusin', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (!a) return;
      const bx = a.getBoundingClientRect(), pb = plocha.getBoundingClientRect();
      const o = obsahBubliny(a.dataset.kod);
      if (o) bublina.ukaz(o, bx.left - pb.left + bx.width / 2, Math.max(0, bx.top - pb.top + bx.height / 2));
    });
    svg.addEventListener('focusout', (ev) => { if (ev.target.closest('a[data-kod]')) bublina.skryj(); });
    // Klik na stát: ke srovnání (bez úplného překreslení odkazem stačí změnit hash)
    svg.addEventListener('click', (ev) => {
      const a = ev.target.closest('a[data-kod]');
      if (!a) return;
      ev.preventDefault();
      location.hash = odkaz(a.dataset.kod);
    });

    // --- CSV ---
    const csv = [L(['Kód státu', 'Stát', item.name, 'Jednotka', 'Rok', 'Třetina', druhy.name, 'Jednotka', 'Rok', 'Třetina', 'Kombinace (hlavní/druhý)'],
      ['Country code', 'Country', item.name, 'Unit', 'Year', 'Third', druhy.name, 'Unit', 'Year', 'Third', 'Combination (main/second)'])];
    for (const z of zaznamy.values()) {
      csv.push([z.country.code, z.country.name, z.x ?? '', item.unit || '%', rok, z.uplny ? z.tx + 1 : '',
        z.y ?? '', druhy.unit, rok2 ?? '', z.uplny ? z.ty + 1 : '', z.uplny ? (z.tx + 1) + '/' + (z.ty + 1) : '']);
    }
    ctx.csvButton(csv, [L('bivariat', 'two-indicators'), item.code, druhy.code, rok].join('-'));

    M.putovniFokus(obal, svg, {vychozi:ctx.focusedGeo || prvni});
    if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});

    // překreslení při výrazné změně šířky
    const sledovac = new ResizeObserver(() => {
      if (!plocha.isConnected) { sledovac.disconnect(); return; }
      const w = plocha.clientWidth;
      if (w && Math.abs(w - W) > 40) { sledovac.disconnect(); S.prekresli(); }
    });
    sledovac.observe(plocha);
    zniceniPanelu.set(panel, () => sledovac.disconnect());
  }

  S.registruj({
    id:'bivariat', rodina:'mapa', nazev:L('Mapa dvou ukazatelů', 'Two-indicator map'), poradi:62, filtr:true,
    ikona:'M2 3h5v5H2z M8 3h5v5H8z M14 3h5v5h-5z M2 9h5v5H2z M8 9h5v5H8z M14 9h5v5h-5z',
    kdy:({section, row, time}) => !time && Boolean(section.indicatorTopic) && Boolean(row?.unit) && section.id !== 'vek',
    klice:(params, row) => [kodDruheho(params, row)].filter(Boolean),
    kresli,
    metoda:L('Barva státu spojuje dva ukazatele. Každý je rozdělen na třetiny států: nízká, střední a vysoká. Modrá znamená vysoký hlavní ukazatel, oranžová vysoký druhý ukazatel, tmavá obojí vysoké a žlutá obojí nízké. ', 'The colour of a country combines two indicators. Each is divided into thirds of countries: low, medium and high. Blue means a high main indicator, orange a high second indicator, dark both high and yellow both low. ') +
      L('Najetím na políčko legendy zvýrazníš státy této kombinace, kliknutím je ponecháš zvýrazněné. Šrafa znamená, že chybí aspoň jeden údaj. Kliknutím na stát ho vybereš ke srovnání.', 'Hover over a square in the legend to highlight the countries with that combination, click to keep them highlighted. Hatching means that at least one value is missing. Click a country to select it for comparison.')
  });
})();
