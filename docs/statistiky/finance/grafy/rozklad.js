'use strict';

// Rozklad meziroční změny veřejného dluhu (v p. b. HDP) na příspěvky:
// primární saldo, úroky, nominální růst HDP a vyrovnání stavů a toků.
// Adresa: rozklad-stat=porovnat (rozložit porovnávaný stát místo vybraného).
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const KLICE = ['dluh-hdp', 'saldo-hdp', 'primarni-saldo-hdp', 'rust-hdp', 'inflace', 'uroky-prijmy', 'prijmy-hdp'];
  const cislo = new Intl.NumberFormat(locale, {minimumFractionDigits:1, maximumFractionDigits:1});
  const pb = (v) => v == null ? '—' : (Math.abs(v) < .05 ? '±' : v > 0 ? '+' : '−') + cislo.format(Math.abs(v)) + L(' p. b.', ' pp');
  const proc = (v) => v == null ? '—' : cislo.format(v).replace('-', '−') + L(' %', '%');
  const osa = (v) => G.popisOsy(v).replace('-', '−');

  // Složky v pořadí skládání, barvy jsou kategorie ze slovníku barev (oranžová patří druhému státu). Zbytek je šedý: není to chování státu, ale účetní vyrovnání a chyba aproximace.
  const SLOZKY = [
    {klic:'primarni', nazev:L('Primární saldo', 'Primary balance'), kratce:L('primární saldo', 'primary balance'), barva:G.barvyKategorii[0]},
    {klic:'uroky', nazev:L('Úroky', 'Interest'), kratce:L('úroky', 'interest'), barva:G.barvyKategorii[1]},
    {klic:'rust', nazev:L('Nominální růst HDP', 'Nominal GDP growth'), kratce:L('růst HDP', 'GDP growth'), barva:G.barvyKategorii[2]},
    {klic:'zbytek', nazev:L('Vyrovnání stavů a toků a nevysvětlené', 'Stock-flow adjustment and unexplained'), kratce:L('zbytek', 'residual'), barva:G.slovnik.katZbytek}
  ];

  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const w = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(w > 0 ? w : Math.min(1000, document.documentElement.clientWidth - 40)));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'rozklad') { sledovac.disconnect(); return; }
        const nove = panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  // Rozklad jednoho roku. Hodnoty v % HDP, výsledné příspěvky v p. b. HDP.
  function rozlozRok(db, geo, rok) {
    const hodnota = (r, k) => { const v = db.indicatorData[r]?.[geo]?.[k]?.[0]; return Number.isFinite(v) ? v : null; };
    const predchozi = String(Number(rok) - 1);
    const d1 = hodnota(rok, 'dluh-hdp'), d0 = hodnota(predchozi, 'dluh-hdp');
    const saldo = hodnota(rok, 'saldo-hdp'), primarni = hodnota(rok, 'primarni-saldo-hdp');
    const realny = hodnota(rok, 'rust-hdp'), inflace = hodnota(rok, 'inflace');
    const urokyPrijmy = hodnota(rok, 'uroky-prijmy'), prijmy = hodnota(rok, 'prijmy-hdp');
    const out = {rok, d0, d1, saldo, primarniSaldo:primarni, realny, inflace, chybi:[], uplny:false};
    if (d1 == null || d0 == null) { out.chybi.push(L('dluh ', 'debt ') + (d0 == null ? predchozi : rok)); return out; }
    out.zmena = d1 - d0;
    // Úroky v % HDP: primární saldo − saldo (čisté úroky podle MMF). Bez primárního salda
    // náhradně hrubé úroky = úroky v % příjmů × příjmy v % HDP.
    let uroky = null, zdrojUroku = '';
    if (saldo != null && primarni != null) { uroky = primarni - saldo; zdrojUroku = L('primární saldo − saldo', 'primary balance − balance'); }
    else if (saldo != null && urokyPrijmy != null && prijmy != null) { uroky = urokyPrijmy * prijmy / 100; zdrojUroku = L('úroky v % příjmů × příjmy v % HDP', 'interest as % of revenue × revenue as % of GDP'); }
    if (saldo == null) out.chybi.push(L('saldo', 'balance'));
    else if (uroky == null) out.chybi.push(L('primární saldo nebo úroky', 'primary balance or interest'));
    if (realny == null) out.chybi.push(L('reálný růst HDP', 'real GDP growth'));
    if (inflace == null) out.chybi.push(L('inflace', 'inflation'));
    if (out.chybi.length) return out;
    const r = realny / 100, p = inflace / 100, g = (1 + r) * (1 + p) - 1;
    out.gNom = g * 100;
    out.zdrojUroku = zdrojUroku;
    out.primarni = -(saldo + uroky);
    out.uroky = uroky;
    out.rust = -d0 * g / (1 + g);
    out.rustRealny = -d0 * r / (1 + g);
    out.rustInflace = -d0 * p * (1 + r) / (1 + g);
    out.zbytek = out.zmena - out.primarni - out.uroky - out.rust;
    out.uplny = true;
    return out;
  }

  function kresli(panel, ctx) {
    const {params, db, deps, period} = ctx;
    const prvni = ctx.country || ctx.primary?.country, druhy = ctx.peer;
    const naDruhem = params.get('rozklad-stat') === 'porovnat' && druhy;
    const stat = naDruhem ? druhy : prvni;
    const roky = (period || db.years).filter((y) => db.years.includes(String(Number(y) - 1)) || db.indicatorData[String(Number(y) - 1)]);
    const data = roky.map((y) => rozlozRok(db, stat.code, y));
    const sDluhem = data.filter((d) => d.zmena != null);
    const uplne = data.filter((d) => d.uplny);

    ctx.heading(L('Rozklad změny dluhu', 'Debt change breakdown'), [stat.name, roky.length ? roky[0] + '–' + roky.at(-1) : '', L('p. b. HDP', 'pp of GDP')].filter(Boolean).join(' · '));
    if (druhy) panel.append(G.lista(G.prepinac(L('Stát', 'Country'), 'rozklad-stat', [[null, prvni.name], ['porovnat', druhy.name]], naDruhem ? 'porovnat' : null, deps.href)));
    if (!sDluhem.length) {
      panel.append(G.html('p', '', L('Stát ' + stat.name + ' nemá ve zvoleném období dluh ve dvou po sobě jdoucích letech, takže změnu nelze rozložit.',
        stat.name + ' has no debt figures for two consecutive years in the selected period, so the change cannot be broken down.')));
      return;
    }

    // ---------- Legenda ----------
    const legenda = G.html('ul', 'rozklad-legenda');
    for (const s of SLOZKY) {
      const li = G.html('li'), v = G.html('span', 'rozklad-vzorek');
      v.style.background = s.barva;
      li.append(v, s.nazev);
      legenda.append(li);
    }
    const liZmena = G.html('li', 'celkem');
    liZmena.append(G.html('span', 'rozklad-tecka'), L('Celková změna dluhu', 'Total change in debt'));
    legenda.append(liZmena);
    panel.append(legenda);

    // ---------- Rozměry a měřítko ----------
    const W = sirkaPanelu(panel), uzky = W < 540;
    const plocha = G.html('div', 'rozklad-plocha');
    panel.append(plocha);
    const H = G.vyska(uzky ? 330 : 380, plocha);
    const levy = uzky ? 36 : 46, pravy = 8, nahore = 14, dole = 26;
    const soucty = data.flatMap((d) => {
      if (!d.uplny) return [d.zmena ?? 0];
      const kladne = SLOZKY.reduce((s, k) => s + Math.max(0, d[k.klic]), 0);
      const zaporne = SLOZKY.reduce((s, k) => s + Math.min(0, d[k.klic]), 0);
      return [kladne, zaporne, d.zmena];
    });
    const y = G.linearni(Math.min(0, ...soucty), Math.max(0, ...soucty), [H - dole, nahore], {nula:true, pocet:uzky ? 4 : 6, rezerva:.04});
    const krokX = (W - levy - pravy) / roky.length;
    const sirkaSloupce = Math.max(8, Math.min(46, krokX * .62));
    const xStred = (i) => levy + krokX * (i + .5);

    const svg = G.svg('svg', {class:'graf-hlavni rozklad-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':L('Rozklad meziroční změny dluhu · ', 'Breakdown of the annual change in debt · ') + stat.name + ' · ' + roky[0] + '–' + roky.at(-1) + L(' · šipkami vlevo a vpravo procházíš roky', ' · use the left and right arrow keys to move between years')});
    plocha.append(svg);
    const mrizka = G.svg('g', {class:'graf-mrizka'});
    for (const t of y.znacky) {
      mrizka.append(G.svg('line', {x1:levy, x2:W - pravy, y1:y(t), y2:y(t), class:t === 0 ? 'nula' : null}));
      mrizka.append(G.svg('text', {x:levy - 5, y:y(t) + 4, 'text-anchor':'end', class:'rozklad-znacka'}, osa(t)));
    }
    svg.append(mrizka);
    const krokPopisku = Math.max(1, Math.ceil(34 / krokX));
    roky.forEach((r, i) => {
      if ((roky.length - 1 - i) % krokPopisku) return;
      svg.append(G.svg('text', {x:xStred(i), y:H - 8, 'text-anchor':'middle', class:'rozklad-rok'}, uzky && krokX < 34 ? "'" + r.slice(2) : r));
    });

    // ---------- Bublina ----------
    const bub = G.bublina(plocha);
    const radek = (nazev, v, trida = '') => G.html('span', 'rozklad-radek ' + trida, nazev + ': ' + pb(v));
    const obsah = (d) => {
      const out = [G.html('strong', '', stat.name + ' · ' + d.rok)];
      out.push(G.html('span', 'rozklad-radek', L('Dluh ', 'Debt ') + (Number(d.rok) - 1) + ' → ' + d.rok + ': ' + proc(d.d0) + ' → ' + proc(d.d1)));
      if (d.zmena != null) out.push(radek(L('Změna dluhu', 'Change in debt'), d.zmena, 'silne'));
      if (!d.uplny) { out.push(G.html('small', '', L('Rozklad chybí: ', 'Breakdown not available, missing: ') + d.chybi.join(', '))); return out; }
      out.push(radek(SLOZKY[0].nazev, d.primarni), radek(SLOZKY[1].nazev, d.uroky), radek(SLOZKY[2].nazev, d.rust));
      out.push(G.html('small', '', L('z toho reálný růst ', 'of which real growth ') + pb(d.rustRealny) + L(', inflace ', ', inflation ') + pb(d.rustInflace)));
      out.push(radek(L('Zbytek', 'Residual'), d.zbytek));
      out.push(G.html('small', '', L('saldo ', 'balance ') + proc(d.saldo) + L(' · růst ', ' · growth ') + proc(d.realny) + L(' · inflace ', ' · inflation ') + proc(d.inflace)));
      return out;
    };

    // ---------- Sloupce ----------
    const skupiny = [];
    const vybrany = G.svg('rect', {class:'rozklad-vyber', visibility:'hidden', y:nahore - 6, width:krokX, height:H - dole - nahore + 6});
    svg.append(vybrany);
    data.forEach((d, i) => {
      const g = G.svg('g', {class:'rozklad-rok-skupina', tabindex:i === data.length - 1 ? 0 : -1, role:'img',
        'aria-label':d.rok + ': ' + (d.zmena == null ? L('bez údaje o změně dluhu', 'no data on the change in debt') : L('změna dluhu ', 'change in debt ') + pb(d.zmena) +
          (d.uplny ? SLOZKY.map((s) => ', ' + s.kratce + ' ' + pb(d[s.klic])).join('') : L(', rozklad chybí: ', ', breakdown not available, missing: ') + d.chybi.join(', ')))});
      g.append(G.svg('rect', {class:'rozklad-zasah', x:xStred(i) - krokX / 2, y:nahore - 6, width:krokX, height:H - dole - nahore + 6}));
      if (d.uplny) {
        let nahoru = 0, dolu = 0;
        for (const s of SLOZKY) {
          const v = d[s.klic];
          if (!v) continue;
          const od = v > 0 ? nahoru : dolu, k = od + v;
          if (v > 0) nahoru = k; else dolu = k;
          const y0 = y(Math.max(od, k)), y1 = y(Math.min(od, k));
          g.append(G.svg('rect', {x:xStred(i) - sirkaSloupce / 2, y:y0, width:sirkaSloupce, height:Math.max(.5, y1 - y0), fill:s.barva, class:'rozklad-dil'}));
        }
      } else if (d.zmena != null) {
        g.append(G.svg('rect', {x:xStred(i) - sirkaSloupce / 2, y:Math.min(y(0), y(d.zmena)), width:sirkaSloupce,
          height:Math.max(.5, Math.abs(y(d.zmena) - y(0))), class:'rozklad-neuplny'}));
      }
      if (d.zmena != null) g.append(G.svg('circle', {cx:xStred(i), cy:y(d.zmena), r:uzky ? 4 : 5, class:'rozklad-celkem'}));
      const ukaz = (udalost) => {
        vybrany.setAttribute('x', xStred(i) - krokX / 2);
        vybrany.setAttribute('visibility', 'visible');
        if (udalost?.clientX) bub.ukazU(obsah(d), udalost);
        else {
          const s = svg.getBoundingClientRect(), k = plocha.getBoundingClientRect(), m = s.width / W;
          bub.ukaz(obsah(d), s.left - k.left + xStred(i) * m, s.top - k.top + y(Math.max(0, d.zmena ?? 0)) * m - 8);
        }
      };
      const skryj = () => { vybrany.setAttribute('visibility', 'hidden'); bub.skryj(); };
      g.addEventListener('pointermove', ukaz);
      g.addEventListener('pointerdown', ukaz);
      g.addEventListener('pointerleave', skryj);
      g.addEventListener('focus', () => ukaz());
      g.addEventListener('blur', skryj);
      g.addEventListener('keydown', (e) => {
        const cil = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:skupiny.length - 1}[e.key];
        if (cil == null) return;
        e.preventDefault();
        const dalsi = skupiny[Math.max(0, Math.min(skupiny.length - 1, cil))];
        for (const s of skupiny) s.setAttribute('tabindex', s === dalsi ? 0 : -1);
        dalsi.focus();
      });
      skupiny.push(g);
      svg.append(g);
    });

    // ---------- Souhrn ----------
    const souhrn = G.html('p', 'rozklad-souhrn');
    if (uplne.length) {
      const soucet = (k) => uplne.reduce((s, d) => s + d[k], 0);
      const prvniRok = uplne[0], posledni = uplne.at(-1);
      const souvisle = uplne.length === posledni.rok - prvniRok.rok + 1;
      souhrn.append(G.html('strong', '', L('Součet za ', 'Total for ') + (souvisle ? (Number(prvniRok.rok) - 1) + '–' + posledni.rok : uplne.length + L(' let s úplným rozkladem', ' years with a complete breakdown')) + ': '),
        L('změna dluhu ', 'change in debt ') + pb(soucet('zmena')) + L(' = primární saldo ', ' = primary balance ') + pb(soucet('primarni')) + L(', úroky ', ', interest ') + pb(soucet('uroky')) +
        L(', růst HDP ', ', GDP growth ') + pb(soucet('rust')) + L(', zbytek ', ', residual ') + pb(soucet('zbytek')));
    } else souhrn.textContent = L('Pro žádný rok nejsou k dispozici všechny údaje potřebné k rozkladu. Tečky ukazují jen celkovou změnu dluhu.', 'No year has all the data needed for the breakdown. The dots show only the total change in debt.');
    panel.append(souhrn);
    const chybi = data.filter((d) => d.zmena != null && !d.uplny);
    const pozn = [L('Kladný příspěvek dluh zvyšuje, záporný snižuje', 'A positive contribution raises debt, a negative one lowers it'), L('najeď na rok nebo jej vyber klávesou Tab, šipkami přecházíš mezi roky', 'hover over a year or select it with Tab, use the arrow keys to move between years')];
    if (chybi.length) pozn.push(L('světlý sloupec = jen celková změna (', 'light column = total change only (') + chybi.map((d) => d.rok).join(', ') + L(': chybí ', ': missing ') + [...new Set(chybi.flatMap((d) => d.chybi))].join(', ') + ')');
    panel.append(G.html('p', 'visual-unit', pozn.join(' · ')));

    ctx.csvButton([L(['Stát', 'Kód', 'Rok', 'Dluh předchozí rok (% HDP)', 'Dluh (% HDP)', 'Změna dluhu (p. b.)', 'Primární saldo (p. b.)', 'Úroky (p. b.)',
      'Nominální růst HDP (p. b.)', 'z toho reálný růst (p. b.)', 'z toho inflace (p. b.)', 'Vyrovnání stavů a toků a nevysvětlené (p. b.)',
      'Saldo (% HDP)', 'Primární saldo (% HDP)', 'Reálný růst HDP (%)', 'Inflace (%)', 'Nominální růst odhad (%)', 'Zdroj úroků', 'Chybí'],
    ['Country', 'Code', 'Year', 'Debt in previous year (% of GDP)', 'Debt (% of GDP)', 'Change in debt (pp)', 'Primary balance (pp)', 'Interest (pp)',
      'Nominal GDP growth (pp)', 'of which real growth (pp)', 'of which inflation (pp)', 'Stock-flow adjustment and unexplained (pp)',
      'Balance (% of GDP)', 'Primary balance (% of GDP)', 'Real GDP growth (%)', 'Inflation (%)', 'Nominal growth estimate (%)', 'Interest source', 'Missing']),
    ...data.map((d) => [stat.name, stat.code, d.rok, d.d0, d.d1, d.zmena ?? null, d.primarni ?? null, d.uroky ?? null, d.rust ?? null,
      d.rustRealny ?? null, d.rustInflace ?? null, d.zbytek ?? null, d.saldo, d.primarniSaldo, d.realny, d.inflace, d.gNom ?? null, d.zdrojUroku || '', d.chybi.join('; ')])],
    [L('rozklad-dluhu', 'debt-breakdown'), stat.code, roky[0], roky.at(-1)].join('-'));
  }

  G.registruj({
    id:'rozklad', nazev:L('Rozklad změny dluhu', 'Debt change breakdown'), rada:true, poradi:28,
    ikona:'M2 10h18 M5 10V4h3v6 M5 10v3h3v-3 M11 10V6h3v4 M11 10v5h3v-5 M17 10V7h3v3',
    kdy:({section, time}) => time && section.id === 'dluh',
    klice:() => KLICE,
    kresli,
    metoda:L('Sloupec rozkládá meziroční změnu hrubého dluhu v procentních bodech HDP podle identity Δd = −pb + i·d(t−1)/(1+g) − g·d(t−1)/(1+g) + zbytek. ' +
      'Primární saldo (pb) přispívá se záporným znaménkem: přebytek dluh snižuje. Úroky v % HDP počítáme jako primární saldo minus celkové saldo (čisté úroky); ' +
      'když primární saldo chybí, jako úroky v % příjmů × příjmy v % HDP. Úrok i·d(t−1)/(1+g) se tak nemusí odhadovat z implicitní sazby. ' +
      'Nominální růst g je aproximace (1 + reálný růst HDP) × (1 + spotřebitelská inflace) − 1, protože deflátor HDP v datech není; růstový efekt je −d(t−1)·g/(1+g). ' +
      'Zbytek dopočítáváme jako rozdíl skutečné změny a tří složek: obsahuje vyrovnání stavů a toků (nákup aktiv, kurzové přecenění dluhu v cizí měně, privatizace, změny rezerv), ' +
      'rozdíl mezi spotřebitelskou inflací a deflátorem a nesoulad zdrojů. U států EU jsou dluh a saldo z Eurostatu (EDP), primární saldo z MMF WEO. ' +
      'Tečka ukazuje celkovou změnu dluhu. Rok bez některého údaje má jen světlý sloupec celkové změny.',
      'Each column breaks down the annual change in gross debt, in percentage points of GDP, using the identity Δd = −pb + i·d(t−1)/(1+g) − g·d(t−1)/(1+g) + residual. ' +
      'The primary balance (pb) enters with a negative sign: a surplus lowers debt. Interest as % of GDP is the primary balance minus the overall balance (net interest). ' +
      'When the primary balance is missing, it is interest as % of revenue × revenue as % of GDP. This way the interest term i·d(t−1)/(1+g) need not be estimated from an implicit rate. ' +
      'Nominal growth g is approximated as (1 + real GDP growth) × (1 + consumer price inflation) − 1, because the data contain no GDP deflator. The growth effect is −d(t−1)·g/(1+g). ' +
      'The residual is the actual change minus the three components. It contains the stock-flow adjustment (purchases of assets, revaluation of foreign-currency debt, privatisation, changes in reserves), ' +
      'the gap between consumer price inflation and the deflator, and differences between sources. For EU countries, debt and the balance come from Eurostat (EDP) and the primary balance from the IMF WEO. ' +
      'The dot shows the total change in debt. A year with missing data has only a light column with the total change.')
  });
})();
