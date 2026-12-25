'use strict';

// Grafy věkové struktury: věková pyramida (typ „pyramida“) a věková skladba
// (typ „skladba“: 100% pruhy nebo trojúhelníkový graf). Volby se ukládají do
// adresy s prefixem vek-.
(() => {
  const G = StatGrafy;
  const {L, locale} = StatJazyk;
  const VEKY = Array.from({length:21}, (_, i) => i * 5);            // 0, 5, … 100 (100 = 100+)
  const pasmo = (v) => v === 100 ? '100+' : v + '–' + (v + 4);
  const SKUPINY = {deti:[0, 10], produktivni:[15, 60], seniori:[65, 100]};
  const SKUPINY_NAZVY = {deti:L('0–14 let', 'Ages 0–14'), produktivni:L('15–64 let', 'Ages 15–64'), seniori:L('65 a více let', 'Ages 65 and over')};
  const cela = new Intl.NumberFormat(locale);
  const des = (v, d = 1) => new Intl.NumberFormat(locale, {minimumFractionDigits:d, maximumFractionDigits:d}).format(v);
  const pct = (v, d = 1) => v == null || !Number.isFinite(v) ? '—' : des(v, d) + L(' %', '%');
  const OBRYS_ROKU = '#102d53';

  // Překreslí graf, když se změní šířka plochy (první vykreslení ve skrytém
  // zobrazení, otočení telefonu, změna okna).
  function sleduj(prvek, kresli, sirka) {
    const ro = new ResizeObserver(() => {
      if (!prvek.isConnected) { ro.disconnect(); return; }
      const w = prvek.clientWidth;
      if (w && Math.abs(w - sirka()) > 1) kresli();
    });
    ro.observe(prvek);
  }

  // ---------- Data pyramidy ----------
  function struktura(db, rok, kod) {
    const cells = db.indicatorData?.[rok]?.[kod];
    if (!cells) return null;
    const radky = VEKY.map((v) => ({vek:v, muzi:cells['vek-muzi-' + v]?.[0], zeny:cells['vek-zeny-' + v]?.[0]}));
    if (!radky.every((r) => Number.isFinite(r.muzi) && Number.isFinite(r.zeny))) return null;
    const celkem = radky.reduce((s, r) => s + r.muzi + r.zeny, 0);
    if (!(celkem > 0)) return null;
    const soucet = ([od, do_]) => radky.filter((r) => r.vek >= od && r.vek <= do_).reduce((s, r) => s + r.muzi + r.zeny, 0);
    const podil = (k) => soucet(SKUPINY[k]) / celkem * 100;
    // Medián věku odhadnutý lineárně uvnitř pětiletých skupin.
    let kumulace = 0, median = null;
    for (const r of radky) {
      const n = r.muzi + r.zeny;
      if (kumulace + n >= celkem / 2) { median = r.vek + 5 * (celkem / 2 - kumulace) / n; break; }
      kumulace += n;
    }
    const deti = podil('deti'), seniori = podil('seniori');
    return {rok, kod, radky, celkem, deti, produktivni:podil('produktivni'), seniori, index:deti > 0 ? seniori / deti * 100 : null, median,
      muzi:radky.reduce((s, r) => s + r.muzi, 0), zeny:radky.reduce((s, r) => s + r.zeny, 0)};
  }

  function zvyrazneni(params, item) {
    const p = params.get('vek-skupina');
    if (p && SKUPINY[p]) return {klic:p, veky:new Set(VEKY.filter((v) => v >= SKUPINY[p][0] && v <= SKUPINY[p][1]))};
    if (p === 'zadne') return {klic:p, veky:new Set()};
    const n = Number(p);
    if (p && VEKY.includes(n)) return {klic:p, veky:new Set([n])};
    const z = item.topic === 'vek' ? Number(item.code.split('-').at(-1)) : NaN;
    return {klic:null, veky:new Set(VEKY.includes(z) ? [z] : [])};
  }

  // ---------- Věková pyramida ----------
  function pyramida(panel, ctx) {
    const {db, params, deps} = ctx;
    const href = deps.href;
    const pocty = params.get('vek-mira') === 'pocet';
    const staty = [ctx.primary.country, ctx.peer].filter(Boolean);
    const prekryv = Boolean(ctx.peer) && params.get('vek-rozlozeni') === 'prekryv';
    const vsechnyRoky = (ctx.years?.length ? ctx.years : ctx.item.years || [ctx.year]).map(String);
    const roky = vsechnyRoky.filter((r) => staty.some((s) => struktura(db, r, s.code)));
    if (!roky.includes(String(ctx.year))) roky.push(String(ctx.year)), roky.sort();
    let rok = String(ctx.year);
    const rok2 = roky.includes(params.get('vek-rok2')) && params.get('vek-rok2') !== rok ? params.get('vek-rok2') : null;
    let zv = zvyrazneni(params, ctx.item);
    const zdroj = db.indicators?.sources?.WPP_AGE5;

    // Stejné měřítko pro všechny roky i oba státy, aby přehrávání a obrysy šly porovnat.
    const hodnota = (r, s, pohlavi) => pocty ? r[pohlavi] : r[pohlavi] / s.celkem * 100;
    let vrchol = 0;
    for (const r of roky) for (const st of staty) {
      const s = struktura(db, r, st.code);
      if (s) for (const radek of s.radky) vrchol = Math.max(vrchol, hodnota(radek, s, 'muzi'), hodnota(radek, s, 'zeny'));
    }

    ctx.heading(L('Věková pyramida', 'Population pyramid'), '');
    const titulek = panel.querySelector('.visual-caption');
    const nastaveni = G.lista(
      G.prepinac(L('Údaj', 'Measure'), 'vek-mira', [[null, L('Podíl v %', 'Share in %')], ['pocet', L('Počet osob', 'Number of people')]], pocty ? 'pocet' : null, href),
      ctx.peer && G.prepinac(L('Dva státy', 'Two countries'), 'vek-rozlozeni', [[null, L('Vedle sebe', 'Side by side')], ['prekryv', L('Přes sebe', 'Overlaid')]], prekryv ? 'prekryv' : null, href),
      G.prepinac(L('Zvýraznit', 'Highlight'), 'vek-skupina', [[null, L('Věk ukazatele', 'Indicator age')], ['deti', '0–14'], ['produktivni', '15–64'], ['seniori', '65+'], ['zadne', L('Nic', 'None')]],
        zv.klic && !SKUPINY[zv.klic] && zv.klic !== 'zadne' ? '' : zv.klic, href),
      G.vyber(L('Obrys roku', 'Outline of year'), 'vek-rok2', [[null, L('Žádný', 'None')], ...roky.filter((r) => r !== rok).map((r) => [r, r])], rok2, href));
    panel.append(nastaveni);

    // Posuvník roku a přehrávání.
    const casy = G.html('div', 'vek-roky');
    const prehrat = G.html('button', 'vek-prehrat', L('Přehrát', 'Play'));
    prehrat.type = 'button';
    prehrat.setAttribute('aria-label', L('Přehrát vývoj pyramidy po letech', 'Play the pyramid over the years'));
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = roky.length - 1; posuvnik.step = 1;
    posuvnik.value = roky.indexOf(rok);
    posuvnik.setAttribute('aria-label', L('Rok pyramidy', 'Pyramid year'));
    const vystup = G.html('output', 'vek-rok', rok);
    const meze = G.html('span', 'vek-meze', roky[0] + '–' + roky.at(-1) + ' · ' + roky.length + L(' let', ' years'));
    casy.append(prehrat, posuvnik, vystup, meze);
    if (roky.length > 1) panel.append(casy);

    const legenda = G.html('div', 'vek-legenda');
    const plocha = G.html('div', 'vek-plocha');
    const souhrn = G.html('div', 'vek-souhrn');
    panel.append(legenda, plocha, souhrn);
    const bublina = G.bublina(plocha);

    const barvaStatu = (i) => G.barvyRad[i];

    function popisRadku(vek, polozky) {
      const radky = [G.html('strong', '', L(pasmo(vek) + ' let', 'Ages ' + pasmo(vek)))];
      for (const {nazev, s} of polozky) {
        if (!s) continue;
        const r = s.radky.find((x) => x.vek === vek);
        radky.push(G.html('div', '', nazev + L(' · muži ', ' · men ') + cela.format(r.muzi) + ' (' + pct(r.muzi / s.celkem * 100, 2) + ')' +
          L(' · ženy ', ' · women ') + cela.format(r.zeny) + ' (' + pct(r.zeny / s.celkem * 100, 2) + ')'));
      }
      return radky;
    }

    function nastavZvyrazneni(vek) {
      zv = {klic:String(vek), veky:new Set([vek])};
      history.replaceState(null, '', href({'vek-skupina':String(vek)}));
      for (const a of nastaveni.querySelectorAll('.graf-prepinac[aria-label="' + L('Zvýraznit', 'Highlight') + '"] a')) { a.removeAttribute('aria-current'); a.setAttribute('aria-pressed', 'false'); }
    }

    let sirkaPlochy = 0;
    let fokus = null;   // {i, vek} po překreslení vrátí fokus na stejný řádek
    function nakresli() {
      sirkaPlochy = plocha.clientWidth;
      const W = Math.max(300, plocha.clientWidth || panel.clientWidth || 800);
      const s = staty.map((st) => struktura(db, rok, st.code));
      const s2 = rok2 ? staty.map((st) => struktura(db, rok2, st.code)) : [];
      titulek.textContent = staty.map((st) => st.name).join(' · ') + ' · ' + rok + (rok2 ? L(' (obrys ', ' (outline ') + rok2 + ')' : '') +
        ' · ' + (pocty ? L('počet osob', 'number of people') : L('podíl na obyvatelích země', 'share of the country’s population'));
      vystup.textContent = rok;
      // Rozvržení
      const dve = ctx.peer && !prekryv;
      const vedle = dve && W >= 640;
      const sirkaP = vedle ? (W - 28) / 2 : dve ? W : Math.min(W, 880);
      const vyskaP = G.vyska(dve && !vedle ? 380 : 460, panel);
      const pyramidy = dve ? [0, 1] : [0];
      const H = vedle || !dve ? vyskaP : vyskaP * 2 + 16;
      const svg = G.svg('svg', {class:'graf-hlavni vek-pyramida', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
        'aria-label':L('Věková pyramida · ', 'Population pyramid · ') + staty.map((st) => st.name).join(L(' a ', ' and ')) + ' · ' + rok});
      pyramidy.forEach((i) => {
        const x0 = vedle ? i * (sirkaP + 28) : (W - sirkaP) / 2, y0 = vedle || !dve ? 0 : i * (vyskaP + 16);
        const g = G.svg('g', {transform:'translate(' + x0 + ',' + y0 + ')'});
        svg.append(g);
        const top = 46, dole = 26, cw = sirkaP < 420 ? 40 : 48;
        const plotH = vyskaP - top - dole, rh = plotH / VEKY.length, cx = sirkaP / 2, half = cx - cw / 2 - 8;
        const m = G.linearni(0, vrchol || 1, [0, half], {pocet:sirkaP < 420 ? 2 : 4, nula:true});
        const xM = (v) => cx - cw / 2 - m(v), xZ = (v) => cx + cw / 2 + m(v);
        const yRadku = (vek) => top + (20 - vek / 5) * rh;
        const hlavni = s[i], nazev = staty[i].name;
        g.append(G.svg('text', {x:6, y:14, class:'vek-nadpis'}, nazev + ' · ' + rok + (prekryv ? L(' · obrys ', ' · outline ') + ctx.peer.name : '')));
        g.append(G.svg('text', {x:cx - cw / 2 - 4, y:36, 'text-anchor':'end'}, L('Muži', 'Men')));
        g.append(G.svg('text', {x:cx + cw / 2 + 4, y:36}, L('Ženy', 'Women')));
        g.append(G.svg('text', {x:cx, y:36, 'text-anchor':'middle'}, L('Věk', 'Age')));
        // Mřížka a osa
        const mriz = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'});
        for (const t of m.znacky) {
          if (m(t) > half + .5) continue;
          for (const x of [xM(t), xZ(t)]) {
            mriz.append(G.svg('line', {x1:x, x2:x, y1:top, y2:top + plotH, class:t === 0 ? 'nula' : null}));
            if (t === 0 && x !== xM(0)) continue;
            mriz.append(G.svg('text', {x, y:top + plotH + 16, 'text-anchor':x < 22 ? 'start' : x > sirkaP - 22 ? 'end' : 'middle'}, pocty ? G.popisOsy(t) : G.popisOsy(t) + (t ? L(' %', '%') : '')));
          }
        }
        g.append(mriz);
        if (!hlavni) {
          g.append(G.svg('text', {x:cx, y:top + plotH / 2, 'text-anchor':'middle', class:'vek-chybi'}, L('Pro rok ' + rok + ' chybí úplná věková struktura.', 'No complete age structure for ' + rok + '.')));
          return;
        }
        // Zvýrazněné věkové skupiny
        for (const vek of zv.veky) g.append(G.svg('rect', {x:4, y:yRadku(vek), width:sirkaP - 8, height:rh, class:'vek-zvyrazneni'}));
        // Pruhy
        // Muži a ženy mají ve všech pyramidách stejnou dvojici barev (slovník barev).
        // Státy se rozlišují nadpisem pyramidy, druhý stát v překryvu obrysem své barvy.
        const pruhy = G.svg('g', {'aria-hidden':'true'});
        const vyska = Math.max(1, rh - (rh > 10 ? 2 : 1));
        for (const r of hlavni.radky) {
          const y = yRadku(r.vek) + (rh - vyska) / 2, op = zv.veky.size && !zv.veky.has(r.vek) ? .62 : 1;
          const vm = hodnota(r, hlavni, 'muzi'), vz = hodnota(r, hlavni, 'zeny');
          pruhy.append(G.svg('rect', {x:xM(vm), y, width:Math.max(0, m(vm)), height:vyska, fill:G.slovnik.muzi, 'fill-opacity':op}));
          pruhy.append(G.svg('rect', {x:xZ(0), y, width:Math.max(0, m(vz)), height:vyska, fill:G.slovnik.zeny, 'fill-opacity':op}));
        }
        g.append(pruhy);
        // Obrysy: druhý stát přes sebe, stejný stát v jiném roce.
        const obrys = (st, barvaObrysu, carkovane) => {
          if (!st) return;
          for (const [pohlavi, x] of [['muzi', xM], ['zeny', xZ]]) {
            let d = 'M' + x(0) + ',' + (top + plotH);
            for (const r of st.radky) d += 'H' + x(hodnota(r, st, pohlavi)).toFixed(1) + 'V' + yRadku(r.vek).toFixed(1);
            d += 'H' + x(0);
            g.append(G.svg('path', {d, fill:'none', stroke:barvaObrysu, 'stroke-width':carkovane ? 1.6 : 2,
              'stroke-dasharray':carkovane ? '4 3' : null, 'stroke-linejoin':'round', class:'vek-obrys'}));
          }
        };
        if (prekryv) obrys(s[1], barvaStatu(1), false);
        if (rok2) obrys(s2[i], OBRYS_ROKU, true);
        // Popisky věku
        const krokPopisku = rh >= 12 ? 1 : 2;
        for (const r of hlavni.radky) {
          if ((r.vek / 5) % krokPopisku && !zv.veky.has(r.vek)) continue;
          g.append(G.svg('text', {x:cx, y:yRadku(r.vek) + rh / 2 + 4, 'text-anchor':'middle', class:zv.veky.has(r.vek) ? 'vek-popis is-zvyrazneny' : 'vek-popis'},
            pasmo(r.vek)));
        }
        // Zásahové řádky (myš, dotyk, klávesnice)
        const polozky = prekryv
          ? [{nazev:staty[0].name + ' ' + rok, s:s[0]}, {nazev:staty[1].name + ' ' + rok, s:s[1]}, ...(rok2 ? [{nazev:staty[0].name + ' ' + rok2, s:s2[0]}] : [])]
          : [{nazev:nazev + ' ' + rok, s:hlavni}, ...(rok2 ? [{nazev:nazev + ' ' + rok2, s:s2[i]}] : [])];
        const vychozi = [...zv.veky][0] ?? 25;
        const radky = G.svg('g', {class:'vek-radky'});
        for (const r of hlavni.radky) {
          const text = popisRadku(r.vek, polozky).map((e) => e.textContent).join(' · ');
          const h = G.svg('rect', {x:0, y:yRadku(r.vek), width:sirkaP, height:rh, class:'vek-radek', tabindex:r.vek === vychozi ? 0 : -1,
            role:'button', 'aria-label':text, 'data-vek':r.vek, 'data-i':i});
          const ukaz = (e) => {
            const box = plocha.getBoundingClientRect(), sb = svg.getBoundingClientRect(), k = sb.width / W;
            if (e) bublina.ukazU(popisRadku(r.vek, polozky), e);
            else bublina.ukaz(popisRadku(r.vek, polozky), sb.left - box.left + (x0 + cx) * k, sb.top - box.top + (y0 + yRadku(r.vek)) * k);
          };
          h.addEventListener('pointermove', ukaz);
          h.addEventListener('pointerleave', () => bublina.skryj());
          h.addEventListener('focus', () => ukaz());
          h.addEventListener('blur', () => bublina.skryj());
          h.addEventListener('click', () => { fokus = {i, vek:r.vek}; nastavZvyrazneni(r.vek); nakresli(); });
          h.addEventListener('keydown', (e) => {
            const kam = {ArrowUp:5, ArrowDown:-5, Home:100 - r.vek, End:-r.vek}[e.key];
            if (kam !== undefined) {
              e.preventDefault();
              const dalsi = radky.querySelector('[data-vek="' + Math.max(0, Math.min(100, r.vek + kam)) + '"]');
              if (dalsi) { h.setAttribute('tabindex', -1); dalsi.setAttribute('tabindex', 0); dalsi.focus(); }
            } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault(); fokus = {i, vek:r.vek}; nastavZvyrazneni(r.vek); nakresli();
            }
          });
          radky.append(h);
        }
        g.append(radky);
      });
      plocha.querySelector('svg')?.remove();
      plocha.prepend(svg);
      if (fokus) {
        svg.querySelectorAll('.vek-radek[tabindex="0"]').forEach((e) => e.setAttribute('tabindex', -1));
        const cil = svg.querySelector('.vek-radek[data-i="' + fokus.i + '"][data-vek="' + fokus.vek + '"]');
        cil?.setAttribute('tabindex', 0); cil?.focus({preventScroll:true});
        fokus = null;
      }

      // Legenda
      const klic = (text, styl) => { const k = G.html('span', 'vek-klic ' + styl.trida, text); k.style.setProperty('--barva', styl.barva); return k; };
      const polozkyLegendy = [];
      polozkyLegendy.push(klic(L('Muži', 'Men'), {trida:'is-plocha', barva:G.slovnik.muzi}), klic(L('Ženy', 'Women'), {trida:'is-plocha', barva:G.slovnik.zeny}));
      if (prekryv) polozkyLegendy.push(klic(staty[1].name + ' · ' + rok + L(' (obrys)', ' (outline)'), {trida:'is-obrys', barva:barvaStatu(1)}));
      if (rok2) polozkyLegendy.push(klic((prekryv ? staty[0].name : staty.map((st) => st.name).join(', ')) + ' · ' + rok2, {trida:'is-carkovane', barva:OBRYS_ROKU}));
      legenda.replaceChildren(...polozkyLegendy);
      legenda.hidden = polozkyLegendy.length < 2;

      // Souhrny 0–14 / 15–64 / 65+
      const tab = G.html('table', 'vek-tabulka');
      const hlava = document.createElement('tr');
      for (const t of [L('Stát · rok', 'Country · year'), '0–14', '15–64', '65+', L('Index stáří', 'Ageing index'), L('Medián věku', 'Median age'), L('Obyvatel', 'Population')]) {
        const th = G.html('th', '', t); th.scope = 'col'; hlava.append(th);
      }
      const thead = document.createElement('thead'); thead.append(hlava);
      const tbody = document.createElement('tbody');
      const radekSouhrnu = (st, x, i, obrysovy) => {
        const tr = document.createElement('tr');
        const th = G.html('th', 'vek-stat'); th.scope = 'row';
        const z = G.html('span', 'vek-klic ' + (obrysovy ? 'is-carkovane' : prekryv && i === 1 ? 'is-obrys' : 'is-plocha'), st.name + ' · ' + x.rok);
        z.style.setProperty('--barva', obrysovy ? OBRYS_ROKU : prekryv && i === 1 ? barvaStatu(1) : G.slovnik.muzi);
        th.append(z);
        tr.append(th);
        for (const v of [pct(x.deti), pct(x.produktivni), pct(x.seniori), x.index == null ? '—' : cela.format(Math.round(x.index)),
          x.median == null ? '—' : des(x.median) + L(' let', ' years'), cela.format(x.celkem)]) tr.append(G.html('td', '', v));
        tbody.append(tr);
      };
      staty.forEach((st, i) => {
        if (s[i]) radekSouhrnu(st, s[i], i, false);
        if (rok2 && s2[i]) radekSouhrnu(st, s2[i], i, true);
      });
      tab.append(thead, tbody);
      const pozn = G.html('p', 'vek-poznamka', L('Index stáří = počet lidí 65+ na 100 dětí do 14 let. Medián věku je odhad z pětiletých skupin. ', 'Ageing index = people aged 65+ per 100 children aged 0–14. Median age is estimated from five-year age groups. '));
      if (zdroj) { const a = G.html('a', '', zdroj.provider + ' · ' + zdroj.shortName); a.href = zdroj.url; pozn.append(L('Zdroj · ', 'Source · '), a); }
      souhrn.replaceChildren(tab, pozn);
    }
    nakresli();
    sleduj(plocha, nakresli, () => sirkaPlochy);

    // Rok: posuvník kreslí hned, adresa se upraví po puštění.
    let zastav = null;
    const prejdi = () => { location.hash = href({rok}); };
    posuvnik.addEventListener('input', () => { rok = roky[posuvnik.value]; nakresli(); });
    posuvnik.addEventListener('change', prejdi);
    prehrat.onclick = () => {
      if (zastav) { zastav(); zastav = null; prejdi(); return; }
      prehrat.textContent = L('Zastavit', 'Stop');
      prehrat.setAttribute('aria-label', L('Zastavit přehrávání', 'Stop playback'));
      zastav = G.prehravej(roky, rok, 900, (r) => {
        if (!plocha.isConnected) { zastav?.(); return; }
        rok = r; posuvnik.value = roky.indexOf(r); nakresli();
      }, () => { zastav = null; if (plocha.isConnected) prejdi(); });
    };

    const csv = [[L('Rok', 'Year'), L('Stát', 'Country'), L('Věk', 'Age'), L('Muži', 'Men'), L('Ženy', 'Women'), L('Muži (% obyvatel)', 'Men (% of population)'), L('Ženy (% obyvatel)', 'Women (% of population)')]];
    for (const r of [...new Set([rok, rok2].filter(Boolean))]) for (const st of staty) {
      const x = struktura(db, r, st.code);
      if (x) for (const radek of x.radky) csv.push([r, st.name, pasmo(radek.vek), radek.muzi, radek.zeny,
        radek.muzi / x.celkem * 100, radek.zeny / x.celkem * 100]);
    }
    ctx.csvButton(csv, 'vekova-pyramida-' + staty.map((st) => st.code).join('-') + '-' + rok);
  }

  // ---------- Věková skladba ----------
  const KLICE = ['deti', 'vek-15-64', 'seniori'];
  const barvySkladby = [G.mix(G.sekvencni[0], G.sekvencni[1], .08), G.mix(G.sekvencni[0], G.sekvencni[1], .55), G.mix(G.sekvencni[0], G.sekvencni[1], 1.05)];
  const textSkladby = ['#102d53', '#ffffff', '#ffffff'];
  const NAZVY = [L('0–14 let', 'Ages 0–14'), L('15–64 let', 'Ages 15–64'), L('65+ let', 'Ages 65+')];
  const PORADI_OBLASTI = ['evropa', 'asie', 'afrika', 'amerika', 'oceanie', 'jine'];

  function skladba(panel, ctx) {
    const {params, deps} = ctx, href = deps.href;
    const data = ctx.db.indicatorData[ctx.year] || {};
    const skupiny = ctx.entries.map((entry) => ({entry, kod:entry.country.code, v:KLICE.map((k) => data[entry.country.code]?.[k]?.[0])}))
      .filter(({v}) => v.every((x) => Number.isFinite(x) && x >= 0) && Math.abs(v[0] + v[1] + v[2] - 100) < .5);
    const trojuhelnik = params.get('vek-forma') === 'trojuhelnik';
    const razeni = ['deti', 'produktivni', 'seniori', 'abeceda', 'oblast'].includes(params.get('vek-razeni')) ? params.get('vek-razeni') : null;
    const oblast = G.oblastiNazvy[params.get('vek-oblast')] ? params.get('vek-oblast') : null;
    const cely = params.get('vek-priblizeni') === 'cely';
    const hlavni = ctx.primary.country.code, peer = ctx.peer?.code;
    const odkaz = (kod) => href({porovnat:kod === hlavni ? peer || null : kod});
    const popis = ({entry, v}) => [G.html('strong', '', entry.country.name + ' · ' + ctx.year),
      G.html('div', '', NAZVY.map((n, i) => n + ' ' + pct(v[i])).join(' · ')),
      G.html('small', '', L('Index stáří ', 'Ageing index ') + (v[0] > 0 ? cela.format(Math.round(v[2] / v[0] * 100)) : '—') + ' · ' + (G.oblastiNazvy[G.oblast(entry.country.code)] || L('Jiné', 'Other')))];
    const popisText = (g) => popis(g).map((e) => e.textContent).join(' · ');

    ctx.heading(L('Věková skladba obyvatel', 'Age structure of the population'), L('Státy s úplnou skladbou · ', 'Countries with complete data · ') + skupiny.length + ' · ' + ctx.year);
    panel.append(G.lista(
      G.prepinac(L('Forma', 'Form'), 'vek-forma', [[null, L('Pruhy', 'Bars')], ['trojuhelnik', L('Trojúhelník', 'Ternary plot')]], trojuhelnik ? 'trojuhelnik' : null, href),
      !trojuhelnik && G.vyber(L('Řadit', 'Sort by'), 'vek-razeni', [[null, L('Podle ukazatele', 'By indicator')], ['deti', L('Podíl dětí', 'Share of children')], ['produktivni', L('Podíl 15–64', 'Share aged 15–64')],
        ['seniori', L('Podíl seniorů', 'Share aged 65+')], ['abeceda', L('Abecedně', 'Alphabetical')], ['oblast', L('Podle oblasti', 'By region')]], razeni, href),
      G.prepinac(L('Zvýraznit oblast', 'Highlight region'), 'vek-oblast', [[null, L('Žádná', 'None')], ...Object.entries(G.oblastiNazvy)], oblast, href),
      trojuhelnik && G.prepinac(L('Rozsah', 'Range'), 'vek-priblizeni', [[null, L('Podle dat', 'Fit to data')], ['cely', L('Celý trojúhelník', 'Whole triangle')]], cely ? 'cely' : null, href)));
    const legenda = G.html('div', 'vek-legenda');
    NAZVY.forEach((n, i) => { const k = G.html('span', 'vek-klic is-plocha', n); k.style.setProperty('--barva', barvySkladby[i]); legenda.append(k); });
    legenda.append(G.html('span', 'vek-klic is-median', L('Medián států (hranice 0–14 a 65+)', 'Country median (limits of 0–14 and 65+)')));
    if (!trojuhelnik) panel.append(legenda);
    if (!skupiny.length) { panel.append(G.html('p', '', L('Ve výběru chybí úplná věková skladba.', 'The selection has no complete age structure.'))); return; }
    const plocha = G.html('div', 'vek-plocha');
    panel.append(plocha);
    const bublina = G.bublina(plocha);
    const platno = G.html('div', 'vek-platno');
    plocha.prepend(platno);
    let sirka = 0;
    const pripoj = (a, g, bod) => {
      a.addEventListener('pointermove', (e) => bublina.ukazU(popis(g), e));
      a.addEventListener('pointerleave', () => bublina.skryj());
      a.addEventListener('focus', () => { const p = bod(); bublina.ukaz(popis(g), p.x, p.y); });
      a.addEventListener('blur', () => bublina.skryj());
    };
    const vPlose = (svg, x, y, sirka) => {
      const box = plocha.getBoundingClientRect(), sb = svg.getBoundingClientRect(), k = sb.width / sirka;
      return {x:sb.left - box.left + x * k, y:sb.top - box.top + y * k};
    };

    function kresliPlochu() {
    sirka = plocha.clientWidth;
    const W = Math.max(300, plocha.clientWidth || panel.clientWidth || 800);
    platno.replaceChildren();
    bublina.skryj();
    if (trojuhelnik) {
      // Ternární graf: vrcholy děti (vlevo dole), 15–64 (vpravo dole), 65+ (nahoře).
      const H = G.vyska(Math.min(560, Math.max(340, W * .72)), panel);
      const m = {l:W < 500 ? 34 : 70, r:W < 500 ? 34 : 70, t:40, b:56};
      const strana = Math.min(W - m.l - m.r, (H - m.t - m.b) / (Math.sqrt(3) / 2));
      const vyskaT = strana * Math.sqrt(3) / 2;
      const ax = (W - strana) / 2, ay = m.t + vyskaT;
      const A = [ax, ay], B = [ax + strana, ay], C = [ax + strana / 2, m.t];
      let min = [0, 0, 0], S = 100;
      if (!cely) {
        min = [0, 1, 2].map((k) => Math.max(0, Math.floor((Math.min(...skupiny.map((g) => g.v[k])) - 2) / 5) * 5));
        S = 100 - min[0] - min[1] - min[2];
      }
      const bod = (v) => {
        const a = (v[0] - min[0]) / S, b = (v[1] - min[1]) / S, c = (v[2] - min[2]) / S;
        return [a * A[0] + b * B[0] + c * C[0], a * A[1] + b * B[1] + c * C[1]];
      };
      const svg = G.svg('svg', {class:'graf-hlavni vek-trojuhelnik', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
        'aria-label':L('Věková skladba států v trojúhelníku · ', 'Age structure of countries in a ternary plot · ') + ctx.year});
      svg.append(G.svg('path', {d:'M' + A + 'L' + B + 'L' + C + 'Z', class:'vek-troj-plocha'}));
      const mriz = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'});
      const krok = S > 60 ? 10 : 5;
      const okraj = [];
      for (let k = 0; k < 3; k++) {
        for (let v = Math.ceil((min[k] + .01) / krok) * krok; v < min[k] + S - .01; v += krok) {
          // Na přímce v_k = v: dva konce, kde jedna z ostatních složek je na minimu.
          const o1 = (k + 1) % 3, o2 = (k + 2) % 3;
          const p1 = [], p2 = [];
          p1[k] = v; p1[o1] = min[o1]; p1[o2] = 100 - v - min[o1];
          p2[k] = v; p2[o2] = min[o2]; p2[o1] = 100 - v - min[o2];
          const [x1, y1] = bod(p1), [x2, y2] = bod(p2);
          mriz.append(G.svg('line', {x1, y1, x2, y2}));
          // Popisek: děti na spodní hraně, 15–64 na pravé, 65+ na levé.
          const kde = k === 0 ? bod(p1[2] === min[2] ? p1 : p2) : k === 1 ? bod(p1[0] === min[0] ? p1 : p2) : bod(p1[1] === min[1] ? p1 : p2);
          const t = k === 0 ? {x:kde[0], y:kde[1] + 16, 'text-anchor':'middle'} : k === 1 ? {x:kde[0] + 7, y:kde[1] + 4} : {x:kde[0] - 7, y:kde[1] + 4, 'text-anchor':'end'};
          if (strana < 420 && krok === 5 && v % 10) continue;
          okraj.push(G.svg('text', {...t, class:'vek-troj-znacka'}, v + L(' %', '%')));
        }
      }
      svg.append(mriz, ...okraj);
      svg.append(G.svg('path', {d:'M' + A + 'L' + B + 'L' + C + 'Z', fill:'none', class:'vek-troj-obrys'}));
      const vrchol = (text, max, [x, y], atr) => {
        const t = G.svg('text', {x, y, class:'vek-troj-vrchol', ...atr});
        t.append(G.svg('tspan', {}, text), G.svg('tspan', {x, dy:14, class:'vek-troj-max'}, 'max. ' + max + L(' %', '%')));
        svg.append(t);
      };
      vrchol(L('Děti 0–14', 'Children 0–14'), min[0] + S, [A[0] + (W < 500 ? 10 : -6), A[1] + 32], {'text-anchor':W < 500 ? 'start' : 'end'});
      vrchol(L('15–64 let', 'Ages 15–64'), min[1] + S, [B[0] + (W < 500 ? -10 : 6), B[1] + 32], {'text-anchor':W < 500 ? 'end' : 'start'});
      vrchol(L('Senioři 65+', 'Older people 65+'), min[2] + S, [C[0] + 12, C[1] - 18], {});
      // Body: kontext, zvýrazněná oblast, vybrané státy nahoře.
      const vaha = (g) => g.kod === hlavni ? 3 : g.kod === peer ? 2 : oblast && G.oblast(g.kod) === oblast ? 1 : 0;
      const body = G.svg('g', {class:'vek-body'}), popisky = G.svg('g', {'aria-hidden':'true'});
      for (const g of [...skupiny].sort((a, b) => vaha(a) - vaha(b))) {
        const [x, y] = bod(g.v), w = vaha(g);
        const barva = w === 3 ? G.barvyRad[0] : w === 2 ? G.barvyRad[1] : w === 1 ? G.barvyRad[2] : G.kontext;
        const a = G.svg('a', {href:odkaz(g.kod), 'aria-label':popisText(g), 'data-geo':g.kod, class:w ? 'is-vybrany' : null});
        a.append(G.svg('circle', {cx:x, cy:y, r:11, fill:'transparent'}),
          G.svg('circle', {cx:x, cy:y, r:w >= 2 ? 6 : 4.5, fill:barva, 'fill-opacity':w || !oblast ? .95 : .45, stroke:'#fff', 'stroke-width':1}));
        pripoj(a, g, () => vPlose(svg, x, y, W));
        body.append(a);
        if (w >= 2) popisky.append(G.svg('text', {x:x + 9, y:y - 8, class:'vek-troj-stat'}, g.entry.country.name));
      }
      svg.append(body, popisky);
      platno.append(svg);
      if (oblast || peer) {
        const leg = G.html('div', 'vek-legenda');
        const k = (t, b) => { const e = G.html('span', 'vek-klic is-bod', t); e.style.setProperty('--barva', b); leg.append(e); };
        k(ctx.primary.country.name, G.barvyRad[0]);
        if (peer) k(ctx.peer.name, G.barvyRad[1]);
        if (oblast) k(G.oblastiNazvy[oblast], G.barvyRad[2]);
        k(L('Ostatní státy', 'Other countries'), G.kontext);
        if (!panel.querySelector('.vek-legenda')) plocha.before(leg);
      }
    } else {
      // 100% pruhy
      const poradi = {deti:(a, b) => b.v[0] - a.v[0], produktivni:(a, b) => b.v[1] - a.v[1], seniori:(a, b) => b.v[2] - a.v[2],
        abeceda:(a, b) => a.entry.country.name.localeCompare(b.entry.country.name, locale),
        oblast:(a, b) => PORADI_OBLASTI.indexOf(G.oblast(a.kod)) - PORADI_OBLASTI.indexOf(G.oblast(b.kod)) || b.v[2] - a.v[2]};
      const serazene = razeni ? [...skupiny].sort(poradi[razeni]) : skupiny;
      const lw = W < 500 ? 108 : 180, bw = W - lw - 12, rh = 20, osa = 38;
      const radky = [];
      let posledni = null;
      for (const g of serazene) {
        if (razeni === 'oblast' && G.oblast(g.kod) !== posledni) { posledni = G.oblast(g.kod); radky.push({nadpis:G.oblastiNazvy[posledni] || L('Jiné', 'Other')}); }
        radky.push(g);
      }
      const H = osa + radky.length * rh + 6;
      const svg = G.svg('svg', {class:'graf-hlavni vek-skladba', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
        'aria-label':L('Věková skladba států · ', 'Age structure of countries · ') + ctx.year});
      const x = (p) => lw + p / 100 * bw;
      const mriz = G.svg('g', {class:'graf-mrizka', 'aria-hidden':'true'});
      for (const t of bw < 320 ? [0, 50, 100] : [0, 25, 50, 75, 100]) {
        mriz.append(G.svg('line', {x1:x(t), x2:x(t), y1:18, y2:H}));
        mriz.append(G.svg('text', {x:x(t), y:12, 'text-anchor':t === 0 ? 'start' : t === 100 ? 'end' : 'middle'}, t + L(' %', '%')));
      }
      svg.append(mriz);
      const rady = G.svg('g');
      radky.forEach((g, i) => {
        const y = osa + i * rh;
        if (g.nadpis) { rady.append(G.svg('text', {x:4, y:y + rh - 5, class:'vek-oblast-nadpis'}, g.nadpis)); return; }
        const w = g.kod === hlavni ? 3 : g.kod === peer ? 2 : 0;
        const tlumit = oblast && G.oblast(g.kod) !== oblast && !w;
        const a = G.svg('a', {href:odkaz(g.kod), 'aria-label':popisText(g), 'data-geo':g.kod, class:'vek-radek-skladby' + (tlumit ? ' is-tlumeny' : '')});
        a.append(G.svg('rect', {x:0, y, width:W, height:rh, class:'vek-zasah'}));
        if (w) a.append(G.svg('rect', {x:0, y:y + 3, width:4, height:rh - 6, fill:G.barvyRad[w === 3 ? 0 : 1]}));
        const jmeno = g.entry.country.name;
        a.append(G.svg('text', {x:10, y:y + rh - 6, class:'vek-jmeno' + (w ? ' is-vybrany' : '')}, jmeno.length > (W < 500 ? 15 : 24) ? jmeno.slice(0, W < 500 ? 14 : 23).trimEnd() + '…' : jmeno));
        let p = 0;
        g.v.forEach((v, k) => {
          const x0 = x(p), sir = x(p + v) - x0;
          a.append(G.svg('rect', {x:x0, y:y + 3, width:Math.max(0, sir - (k < 2 ? 1 : 0)), height:rh - 6, fill:barvySkladby[k]}));
          if (sir > 38) a.append(G.svg('text', {x:x0 + sir / 2, y:y + rh - 6, 'text-anchor':'middle', class:'vek-segment', fill:textSkladby[k]}, des(v, 0) + L(' %', '%')));
          p += v;
        });
        pripoj(a, g, () => vPlose(svg, x(50), y, W));
        rady.append(a);
      });
      svg.append(rady);
      // Medián hranic skupin (kde obvykle končí děti a začínají senioři).
      const md = G.souhrn(skupiny.map((g) => g.v[0]))?.median, ms = G.souhrn(skupiny.map((g) => g.v[2]))?.median;
      const medianG = G.svg('g', {'aria-hidden':'true'});
      for (const p of [md, 100 - ms]) {
        if (!Number.isFinite(p)) continue;
        medianG.append(G.svg('line', {x1:x(p), x2:x(p), y1:osa - 3, y2:H, class:'vek-median'}));
      }
      svg.append(medianG);
      const svitek = G.html('div', 'vek-svitek');
      svitek.tabIndex = 0;
      svitek.setAttribute('role', 'region');
      svitek.setAttribute('aria-label', L('Podíly obyvatel podle věku', 'Population shares by age'));
      svitek.style.maxHeight = G.vyska(520, panel) + 'px';
      svitek.append(svg);
      platno.append(svitek);
      svitek.addEventListener('scroll', () => bublina.skryj());
      if (oblast && razeni === 'oblast') {
        const i = radky.findIndex((g) => g.nadpis === G.oblastiNazvy[oblast]);
        if (i > 0) svitek.scrollTop = osa + i * rh - 4;
      }
      if (ctx.focusedGeo) svg.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
    }
    }
    kresliPlochu();
    sleduj(plocha, kresliPlochu, () => sirka);
    ctx.csvButton([[L('Rok', 'Year'), L('Stát', 'Country'), L('Oblast', 'Region'), ...NAZVY.map((n) => n + ' (%)'), L('Index stáří', 'Ageing index')],
      ...skupiny.map((g) => [ctx.year, g.entry.country.name, G.oblastiNazvy[G.oblast(g.kod)] || L('Jiné', 'Other'), ...g.v, g.v[0] > 0 ? g.v[2] / g.v[0] * 100 : ''])],
    'vekove-skupiny-' + ctx.year);
  }

  G.registruj({
    id:'pyramida', nazev:L('Věková pyramida', 'Population pyramid'), ikona:'M8 3h6 M6 7h10 M4 11h14 M2 15h18 M11 2v14',
    kdy:({section, time}) => !time && section.id === 'vek',
    kresli:pyramida,
    metoda:L('Délka pruhu udává podíl věkové skupiny na všech obyvatelích země (nebo počet osob). Muži vlevo, ženy vpravo, všechny roky i oba státy mají stejnou stupnici. ', 'The length of a bar shows the share of the age group in the total population of the country (or the number of people). Men are on the left and women on the right; all years and both countries use the same scale. ') +
      L('Posuvníkem nebo tlačítkem Přehrát projdeš roky. Obrys ukáže druhý stát nebo stejný stát v jiném roce. Šipkami nahoru a dolů projdeš věkové skupiny, Enter skupinu zvýrazní. ', 'Use the slider or the Play button to move through the years. The outline shows a second country or the same country in another year. Use the up and down arrow keys to move between age groups and Enter to highlight one. ') +
      L('Tabulka pod grafem shrnuje podíly 0–14, 15–64 a 65+ let a index stáří (senioři na 100 dětí).', 'The table below the chart sums up the shares aged 0–14, 15–64 and 65+ and the ageing index (people aged 65+ per 100 children).')
  });
  G.registruj({
    id:'skladba', nazev:L('Věková skladba', 'Age structure'), filtr:true,
    ikona:'M2 4h18v4H2z M7 4v4 M14 4v4 M2 11h18v4H2z M10 11v4 M16 11v4',
    kdy:({row, time}) => !time && KLICE.includes(row.code),
    klice:() => KLICE,
    kresli:skladba,
    metoda:L('Pruhy: každý řádek představuje všechny obyvatele jednoho státu, šířka části je podíl věkové skupiny. Svislé čárkované čáry ukazují medián podílu dětí a seniorů. ', 'Bars: each row stands for the whole population of one country and the width of a segment is the share of the age group. Vertical dashed lines show the median shares of children and older people. ') +
      L('Trojúhelník: každý stát je bod; čím blíž je vrcholu, tím větší podíl té skupiny. Mřížka vede rovnoběžně s protější stranou vrcholu. ', 'Ternary plot: each country is a dot; the closer it is to a corner, the larger the share of that group. Grid lines run parallel to the side opposite the corner. ') +
      L('Graf ukazuje jen státy s údaji za všechny tři skupiny a respektuje filtr států.', 'The chart shows only countries with data for all three groups and follows the country filter.')
  });
})();
