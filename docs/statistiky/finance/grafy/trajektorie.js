'use strict';

// Propojený bodový graf (trajektorie): vodorovná osa = zvolený ukazatel, svislá = druhý ukazatel,
// body jsou roky jednoho státu spojené v časovém pořadí.
// Adresa: traj-y (kód ukazatele svislé osy), traj-staty (až dva další státy, kódy oddělené čárkou),
// traj-ostatni=ne (bez šedých teček ostatních států), traj-vyrez=vse (osy zahrnou i ostatní státy).
(() => {
  const G = StatGrafy;
  const cesky = new Intl.Collator('cs');
  const cislo = new Intl.NumberFormat('cs-CZ', {maximumSignificantDigits:3});
  const procentni = (m) => !m.unit || m.unit.startsWith('%');
  const znacka = (v, m) => G.popisOsy(v) + (procentni(m) ? ' %' : '');
  const zkrat = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const znamenko = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + cislo.format(Math.abs(v));
  const jednotkaZmeny = (m) => procentni(m) ? 'p. b.' : m.unit;

  // Výchozí ukazatel svislé osy podle vodorovného.
  const parovani = {
    'dluh-hdp':'saldo-hdp', 'saldo-hdp':'dluh-hdp', 'cisty-dluh-hdp':'saldo-hdp', 'primarni-saldo-hdp':'dluh-hdp',
    'strukturalni-saldo':'dluh-hdp', 'uroky-prijmy':'dluh-hdp', 'prijmy-hdp':'vydaje-hdp', 'vydaje-hdp':'prijmy-hdp',
    nezamestnanost:'inflace', inflace:'nezamestnanost', 'rust-hdp':'inflace', 'hdp-obyvatele':'doziti'
  };
  const vychoziY = (kod) => parovani[kod] || 'hdp-obyvatele';
  const kandidatiY = (params, row) => [params.get('traj-y'), vychoziY(row.code), 'doziti'].filter((k) => k && k !== row.code);

  let sledovac;
  function sirkaPanelu(panel) {
    const cs = getComputedStyle(panel);
    const vnitrni = () => panel.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const W = Math.max(280, Math.floor(vnitrni()));
    sledovac?.disconnect();
    if (typeof ResizeObserver === 'function') {
      sledovac = new ResizeObserver(() => {
        if (!panel.isConnected || panel.dataset.type !== 'trajektorie') { sledovac.disconnect(); return; }
        const nove = vnitrni();
        if (nove > 0 && Math.abs(Math.max(280, Math.floor(nove)) - W) > 20) { sledovac.disconnect(); G.prekresli(); }
      });
      sledovac.observe(panel);
    }
    return W;
  }

  // Výběr ukazatele svislé osy (skupiny podle témat jako u bodového grafu).
  function vyberUkazatele(db, aktualni, vynechat, href) {
    const label = G.html('label', 'graf-vyber traj-vyber-y');
    const pick = G.html('span', 'pick'), select = document.createElement('select');
    for (const [tema, nazev] of Object.entries(db.indicators.topics)) {
      if (tema === 'vek') continue;
      const polozky = db.indicators.items.filter((m) => m.topic === tema && m.code !== vynechat && m.unit);
      if (!polozky.length) continue;
      const skupina = document.createElement('optgroup');
      skupina.label = nazev;
      skupina.append(...polozky.map((m) => new Option(m.name, m.code)));
      select.append(skupina);
    }
    select.value = aktualni;
    select.onchange = () => { location.hash = href({'traj-y':select.value}); };
    pick.append(select);
    label.append('Svislá osa ', pick);
    return label;
  }

  function kresli(panel, ctx) {
    const {params, item, series, deps, db} = ctx;
    const {href, chartValue} = deps;
    const katalog = db.indicators.items;
    const yMetric = kandidatiY(params, item).map((k) => katalog.find((m) => m.code === k && m.topic !== 'vek')).find(Boolean);
    const nazvy = new Map(db.countries.map((c) => [c.code, c]));
    const prvni = ctx.country?.code || ctx.primary?.country?.code, druhy = ctx.peer?.code;
    const dalsi = (params.get('traj-staty') || '').split(',').filter((c, i, a) => nazvy.has(c) && c !== prvni && c !== druhy && a.indexOf(c) === i).slice(0, 2);
    const ostatniViditelne = params.get('traj-ostatni') !== 'ne';
    const vyrezVse = params.get('traj-vyrez') === 'vse';
    const period = (ctx.period || [...series.keys()]).filter((y) => series.has(y));

    ctx.heading('Trajektorie dvou ukazatelů', [item.name, yMetric?.name, period.length ? period[0] + '–' + period.at(-1) : ''].filter(Boolean).join(' · '));
    if (!yMetric) { panel.append(G.html('p', '', 'Pro tento ukazatel není k dispozici druhý ukazatel.')); return; }

    // ---------- Data ----------
    const bunka = (y, geo, kod) => { const c = db.indicatorData[y]?.[geo]?.[kod]; return c && Number.isFinite(c[0]) ? c : null; };
    const roky = period.filter((y) => yMetric.years?.includes(y) ?? true);
    const xMapa = new Map(roky.map((y) => [y, new Map(series.get(y).rows.filter((r) => r.value != null).map((r) => [r.country.code, r]))]));
    const bod = (geo, y) => {
      const a = xMapa.get(y)?.get(geo), b = bunka(y, geo, yMetric.code);
      if (!a || !b) return null;
      return {geo, rok:y, x:a.value, y:b[0], zlom:Boolean(a.breakBefore) || String(b[1] || '').includes('b'),
        odhad:String(b[1] || '').includes('e'), pozn:a.note || ''};
    };
    const zvyraznene = [prvni, druhy, ...dalsi].filter(Boolean);
    const barvy = new Map(zvyraznene.map((c, i) => [c, G.barvyRad[i]]));
    const drahy = new Map(zvyraznene.map((c) => [c, roky.map((y) => bod(c, y)).filter(Boolean)]));
    // Rok kontextu: poslední rok, kdy má obě hodnoty aspoň polovina států nejlépe pokrytého roku.
    const pocty = new Map(roky.map((y) => [y, db.countries.filter((c) => bod(c.code, y)).length]));
    const maxPocet = Math.max(0, ...pocty.values());
    const rokKontextu = [...roky].reverse().find((y) => pocty.get(y) >= maxPocet / 2 && maxPocet > 0) || null;
    const kontext = rokKontextu ? db.countries.filter((c) => !barvy.has(c.code)).map((c) => bod(c.code, rokKontextu)).filter(Boolean) : [];

    // ---------- Ovládání ----------
    const vyberDalsiho = G.html('label', 'graf-vyber');
    const pick = G.html('span', 'pick'), sel = document.createElement('select');
    sel.append(new Option(dalsi.length >= 2 ? 'Nejvýš čtyři státy' : 'Vybrat stát…', ''));
    const kandidati = db.countries.filter((c) => !barvy.has(c.code) && roky.some((y) => bod(c.code, y)))
      .sort((a, b) => cesky.compare(a.name, b.name));
    for (const c of kandidati) sel.append(new Option(c.name, c.code));
    sel.disabled = dalsi.length >= 2;
    sel.onchange = () => { if (sel.value) location.hash = href({'traj-staty':[...dalsi, sel.value].join(',')}); };
    pick.append(sel);
    vyberDalsiho.append('Přidat stát ', pick);
    const prohodit = G.html('button', 'traj-prohodit', '⇄ Prohodit osy');
    prohodit.type = 'button';
    prohodit.title = 'Na vodorovnou osu dát ' + yMetric.name + ', na svislou ' + item.name;
    prohodit.onclick = () => { location.hash = href({ukazatel:yMetric.topic + '.' + yMetric.code, 'traj-y':item.code}); };
    panel.append(G.lista(vyberUkazatele(db, yMetric.code, item.code, href), prohodit, vyberDalsiho));
    panel.append(G.lista(
      G.prepinac('Ostatní státy', 'traj-ostatni', [[null, 'Šedé tečky'], ['ne', 'Skrýt']], ostatniViditelne ? null : 'ne', href),
      ostatniViditelne && G.prepinac('Výřez os', 'traj-vyrez', [[null, 'Podle drah'], ['vse', 'Všechny státy']], vyrezVse ? 'vse' : null, href)));

    const sDrahou = zvyraznene.filter((c) => drahy.get(c).length);
    if (!sDrahou.length) {
      panel.append(G.html('p', '', 'Vybrané státy nemají v období ' + (period[0] || '') + '–' + (period.at(-1) || '') + ' údaje o obou ukazatelích. Zvol jiný ukazatel svislé osy nebo jiný stát.'));
      return;
    }

    // ---------- Rozměry a měřítka ----------
    const W = sirkaPanelu(panel), uzky = W < 540;
    const plocha = G.html('div', 'traj-plocha');
    panel.append(plocha);
    const H = G.vyska(uzky ? 380 : 480, plocha);
    const levy = uzky ? 44 : 58, pravy = 14, horni = 26, dolni = 40;
    const vsechnyBody = [...drahy.values()].flat();
    const doMeritka = vsechnyBody.concat(ostatniViditelne && vyrezVse ? kontext : []);
    const xs = doMeritka.map((p) => p.x), ys = doMeritka.map((p) => p.y);
    // Malá rezerva kolem dat, kladná data ale nepřetečou pod nulu (a záporná nad ni).
    const rozsah = (h, r) => {
      const lo = Math.min(...h), hi = Math.max(...h), pad = (hi - lo || Math.abs(hi) || 1) * r;
      return [lo >= 0 && lo - pad < 0 ? 0 : lo - pad, hi <= 0 && hi + pad > 0 ? 0 : hi + pad];
    };
    const sx = G.linearni(...rozsah(xs, .06), [levy, W - pravy], {pocet:uzky ? 4 : 6});
    const sy = G.linearni(...rozsah(ys, .08), [H - dolni, horni], {pocet:5});
    const [x0, x1] = sx.domena, [y0, y1] = sy.domena;
    const uvnitr = (p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;

    const svg = G.svg('svg', {class:'graf-hlavni traj-svg', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, role:'group',
      'aria-label':'Trajektorie · vodorovně ' + item.name + ', svisle ' + yMetric.name + ' · ' + roky[0] + '–' + roky.at(-1)});
    plocha.append(svg);
    const mrizka = G.svg('g', {class:'graf-mrizka traj-mrizka'});
    for (const t of sx.znacky) {
      mrizka.append(G.svg('line', {x1:sx(t), x2:sx(t), y1:horni, y2:H - dolni, class:t === 0 ? 'nula' : null}));
      mrizka.append(G.svg('text', {x:sx(t), y:H - dolni + 15, 'text-anchor':'middle', class:'traj-znacka'}, znacka(t, item)));
    }
    for (const t of sy.znacky) {
      mrizka.append(G.svg('line', {x1:levy, x2:W - pravy, y1:sy(t), y2:sy(t), class:t === 0 ? 'nula' : null}));
      mrizka.append(G.svg('text', {x:levy - 6, y:sy(t) + 4, 'text-anchor':'end', class:'traj-znacka'}, znacka(t, yMetric)));
    }
    svg.append(mrizka);
    svg.append(G.svg('text', {x:W - pravy, y:H - 6, 'text-anchor':'end', class:'traj-osa-nazev'}, '→ ' + zkrat(item.name, uzky ? 34 : 70) + ' (' + item.unit + ')'));
    svg.append(G.svg('text', {x:levy, y:horni - 10, 'text-anchor':'start', class:'traj-osa-nazev'}, '↑ ' + zkrat(yMetric.name, uzky ? 34 : 70) + ' (' + yMetric.unit + ')'));

    const bub = G.bublina(plocha);
    const hodnotaRadek = (m, v) => G.html('span', 'mono', zkrat(m.name, 38) + ': ' + chartValue(v, m));
    const obsah = (p, predchozi) => {
      const out = [G.html('strong', '', nazvy.get(p.geo).name + ' · ' + p.rok), hodnotaRadek(item, p.x), G.html('br'), hodnotaRadek(yMetric, p.y)];
      const pozn = [];
      if (predchozi) pozn.push('proti ' + predchozi.rok + ': ' + znamenko(p.x - predchozi.x) + ' ' + jednotkaZmeny(item) + ' / ' + znamenko(p.y - predchozi.y) + ' ' + jednotkaZmeny(yMetric));
      if (p.zlom) pozn.push('zlom v řadě');
      if (p.odhad) pozn.push('odhad');
      if (pozn.length) out.push(G.html('br'), G.html('small', '', pozn.join(' · ')));
      return out;
    };

    // ---------- Ostatní státy (šedé tečky) ----------
    const vrstvaKontextu = G.svg('g', {class:'traj-kontext'});
    let mimoVyrez = 0;
    if (ostatniViditelne) {
      for (const p of kontext) {
        if (!uvnitr(p)) { mimoVyrez += 1; continue; }
        const kruh = G.svg('circle', {cx:sx(p.x), cy:sy(p.y), r:3.2, class:'traj-tecka', 'data-geo':p.geo});
        kruh.addEventListener('pointerenter', (e) => { kruh.classList.add('aktivni'); bub.ukazU(obsah(p), e); });
        kruh.addEventListener('pointerleave', () => { kruh.classList.remove('aktivni'); bub.skryj(); });
        kruh.addEventListener('click', () => {
          location.hash = dalsi.length < 2 ? href({'traj-staty':[...dalsi, p.geo].join(',')}) : href({porovnat:p.geo});
        });
        vrstvaKontextu.append(kruh);
      }
    }
    svg.append(vrstvaKontextu);

    // ---------- Dráhy zvýrazněných států ----------
    const vrstvaDrah = G.svg('g', {class:'traj-drahy'});
    const prekazky = [];   // obdélníky bodů a popisků, které se nesmějí překrýt
    const skupiny = new Map();
    const aktivniIndex = new Map();
    for (const c of [...sDrahou].reverse()) {
      const body = drahy.get(c), barva = barvy.get(c);
      const zmeny = c === prvni ? {} : c === druhy ? {stat:c, porovnat:prvni} : {stat:c, 'traj-staty':[prvni, ...dalsi.filter((k) => k !== c)].join(',')};
      const a = G.svg('a', {href:href(zmeny), class:'traj-stat', 'data-geo':c,
        'aria-label':nazvy.get(c).name + ' · ' + body[0].rok + '–' + body.at(-1).rok + ' · ' + item.name + ' ' + chartValue(body[0].x, item) + ' → ' + chartValue(body.at(-1).x, item) +
          ', ' + yMetric.name + ' ' + chartValue(body[0].y, yMetric) + ' → ' + chartValue(body.at(-1).y, yMetric) + ' · šipkami procházíš roky'});
      a.style.setProperty('--barva', barva);
      let plna = '', prerusena = '';
      const sipky = G.svg('g', {class:'traj-sipky'});
      body.forEach((p, i) => {
        if (!i) return;
        const q = body[i - 1];
        const ax = sx(q.x), ay = sy(q.y), bx = sx(p.x), by = sy(p.y);
        const usek = 'M' + ax.toFixed(1) + ' ' + ay.toFixed(1) + 'L' + bx.toFixed(1) + ' ' + by.toFixed(1);
        const souvisle = !p.zlom && roky.indexOf(p.rok) - roky.indexOf(q.rok) === 1;
        if (souvisle) plna += usek; else prerusena += usek;
        // Šipka uprostřed úseku ukazuje směr času.
        const dx = bx - ax, dy = by - ay, delka = Math.hypot(dx, dy);
        if (delka >= 18) {
          const ux = dx / delka, uy = dy / delka, mx = ax + dx * .55, my = ay + dy * .55, s = 5;
          sipky.append(G.svg('path', {d:'M' + (mx + ux * s) + ' ' + (my + uy * s) + 'L' + (mx - ux * s - uy * s * .8) + ' ' + (my - uy * s + ux * s * .8) +
            'L' + (mx - ux * s + uy * s * .8) + ' ' + (my - uy * s - ux * s * .8) + 'Z'}));
        }
      });
      const cela = body.map((p, i) => (i ? 'L' : 'M') + sx(p.x).toFixed(1) + ' ' + sy(p.y).toFixed(1)).join('');
      a.append(G.svg('path', {class:'traj-zasah', d:cela}));
      if (plna) a.append(G.svg('path', {class:'traj-cara', d:plna}));
      if (prerusena) a.append(G.svg('path', {class:'traj-cara prerusena', d:prerusena}));
      a.append(sipky);
      body.forEach((p, i) => {
        const cx = sx(p.x), cy = sy(p.y);
        const r = i === body.length - 1 ? 5 : 3.4;
        a.append(G.svg('circle', {cx, cy, r, class:'traj-bod' + (i === 0 ? ' prvni' : i === body.length - 1 ? ' posledni' : ''), 'data-i':i}));
        prekazky.push({x:cx - r, y:cy - r, w:2 * r, h:2 * r});
      });
      a.append(G.svg('circle', {class:'traj-aktivni', r:8, cx:-50, cy:-50}));
      vrstvaDrah.prepend(a);
      skupiny.set(c, {a, body});
    }
    svg.append(vrstvaDrah);

    // ---------- Popisky roků (první a poslední vždy, ostatní když se vejdou) ----------
    const vrstvaPopisku = G.svg('g', {class:'traj-popisky', 'aria-hidden':'true'});
    const meze = {left:levy + 2, right:W - pravy - 2, top:horni - 4, bottom:H - dolni - 2};
    const kolize = (b) => prekazky.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const vejde = (b) => b.x >= meze.left && b.x + b.w <= meze.right && b.y >= meze.top && b.y + b.h <= meze.bottom;
    const umisti = (p, text, barva, nutne, silny) => {
      const cx = sx(p.x), cy = sy(p.y), w = text.length * 6.7 + 2, h = 12, m = 6;
      const moznosti = [
        {x:cx + m, y:cy - h / 2, kotva:'start', tx:cx + m},
        {x:cx - m - w, y:cy - h / 2, kotva:'end', tx:cx - m},
        {x:cx - w / 2, y:cy - m - h, kotva:'middle', tx:cx},
        {x:cx - w / 2, y:cy + m, kotva:'middle', tx:cx},
        {x:cx + m, y:cy - m - h, kotva:'start', tx:cx + m},
        {x:cx - m - w, y:cy + m, kotva:'end', tx:cx - m}
      ].map((o) => ({...o, w, h}));
      let misto = moznosti.find((o) => vejde(o) && !kolize(o));
      if (!misto && nutne) misto = moznosti.find(vejde) || moznosti[0];
      if (!misto) return;
      prekazky.push(misto);
      vrstvaPopisku.append(G.svg('text', {x:misto.tx, y:misto.y + 10, 'text-anchor':misto.kotva, style:'fill:' + barva, class:'traj-rok' + (silny ? ' silny' : '')}, text));
    };
    for (const c of sDrahou) {
      const {body} = skupiny.get(c);
      const jmeno = sDrahou.length > 1 ? (uzky ? c : zkrat(nazvy.get(c).name, 16)) + ' ' : '';
      umisti(body.at(-1), jmeno + body.at(-1).rok, barvy.get(c), true, true);
      if (body.length > 1) umisti(body[0], body[0].rok, barvy.get(c), true, false);
    }
    for (const c of sDrahou) {
      const {body} = skupiny.get(c);
      for (const p of body.slice(1, -1)) umisti(p, "'" + p.rok.slice(2), barvy.get(c), false, false);
    }
    svg.append(vrstvaPopisku);

    // ---------- Interakce ----------
    const poradiStatu = sDrahou;
    const aktivuj = (c, i, udalost) => {
      const {a, body} = skupiny.get(c);
      svg.classList.add('ma-aktivni');
      for (const [k, s] of skupiny) s.a.classList.toggle('aktivni', k === c);
      aktivniIndex.set(c, i);
      const p = body[i];
      const kruh = a.querySelector('.traj-aktivni');
      kruh.setAttribute('cx', sx(p.x)); kruh.setAttribute('cy', sy(p.y));
      if (udalost?.clientX != null) bub.ukazU(obsah(p, body[i - 1]), udalost);
      else {
        const k = plocha.getBoundingClientRect(), s = svg.getBoundingClientRect(), mer = s.width / W;
        bub.ukaz(obsah(p, body[i - 1]), s.left - k.left + sx(p.x) * mer, s.top - k.top + sy(p.y) * mer);
      }
    };
    const zrus = () => { svg.classList.remove('ma-aktivni'); for (const s of skupiny.values()) s.a.classList.remove('aktivni'); bub.skryj(); };
    for (const [c, {a, body}] of skupiny) {
      const nejblizsi = (e) => {
        const s = svg.getBoundingClientRect(), x = (e.clientX - s.left) * W / s.width, y = (e.clientY - s.top) * H / s.height;
        let best = 0, d = Infinity;
        body.forEach((p, i) => { const dd = Math.hypot(sx(p.x) - x, sy(p.y) - y); if (dd < d) { d = dd; best = i; } });
        return best;
      };
      a.addEventListener('pointermove', (e) => aktivuj(c, nejblizsi(e), e));
      a.addEventListener('pointerleave', zrus);
      a.addEventListener('focus', () => aktivuj(c, aktivniIndex.get(c) ?? body.length - 1));
      a.addEventListener('blur', zrus);
      a.addEventListener('keydown', (e) => {
        const i = aktivniIndex.get(c) ?? body.length - 1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); aktivuj(c, Math.max(0, Math.min(body.length - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); aktivuj(c, e.key === 'Home' ? 0 : body.length - 1); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const k = poradiStatu[poradiStatu.indexOf(c) + (e.key === 'ArrowDown' ? 1 : -1)];
          if (k) skupiny.get(k).a.focus();
        }
      });
    }
    if (ctx.focusedGeo && skupiny.get(ctx.focusedGeo)) requestAnimationFrame(() => skupiny.get(ctx.focusedGeo).a.focus({preventScroll:true}));

    // ---------- Legenda a poznámky ----------
    const leg = G.html('div', 'traj-legenda');
    for (const c of zvyraznene) {
      const p = G.html('span', 'traj-polozka' + (drahy.get(c).length ? '' : ' tiche'));
      const vz = G.html('i'); vz.style.background = barvy.get(c);
      const n = drahy.get(c).length;
      p.append(vz, nazvy.get(c).name + (c === prvni ? ' · vybraný' : c === druhy ? ' · porovnávaný' : '') + (n ? '' : ' · bez údajů'));
      if (dalsi.includes(c)) {
        const x = document.createElement('a');
        x.href = href({'traj-staty':dalsi.filter((k) => k !== c).join(',') || null});
        x.textContent = '×'; x.className = 'traj-odebrat';
        x.setAttribute('aria-label', 'Odebrat · ' + nazvy.get(c).name);
        p.append(x);
      }
      leg.append(p);
    }
    if (ostatniViditelne && kontext.length) {
      const p = G.html('span', 'traj-polozka');
      p.append(G.html('i', 'tecka'), 'Ostatní státy v roce ' + rokKontextu);
      leg.append(p);
    }
    panel.append(leg);
    const pozn = ['Prázdný kroužek = první rok, plný velký = poslední rok, šipky ukazují směr času'];
    if (vsechnyBody.some((p) => p.zlom) || sDrahou.some((c) => drahy.get(c).some((p, i, a) => i && roky.indexOf(p.rok) - roky.indexOf(a[i - 1].rok) > 1)))
      pozn.push('přerušovaně = zlom v řadě nebo chybějící rok');
    if (mimoVyrez) pozn.push(mimoVyrez + ' dalších států leží mimo výřez');
    pozn.push('šipkami ← → procházíš roky, ↑ ↓ státy · klik na šedou tečku stát přidá');
    panel.append(G.html('p', 'traj-poznamka', pozn.join(' · ')));

    ctx.csvButton([['Stát', 'Kód', 'Rok', 'Role', item.name + ' (' + item.unit + ')', yMetric.name + ' (' + yMetric.unit + ')', 'Zlom v řadě'],
      ...sDrahou.flatMap((c) => drahy.get(c).map((p) => [nazvy.get(c).name, c, p.rok, c === prvni ? 'vybraný' : c === druhy ? 'porovnávaný' : 'zvýrazněný', p.x, p.y, p.zlom ? 'ano' : ''])),
      ...(ostatniViditelne ? kontext.map((p) => [nazvy.get(p.geo).name, p.geo, p.rok, 'kontext', p.x, p.y, p.zlom ? 'ano' : '']) : [])],
    ['trajektorie', item.code, yMetric.code, roky[0], roky.at(-1)].join('-'));
  }

  G.registruj({
    id:'trajektorie', nazev:'Trajektorie', rada:true, poradi:64,
    ikona:'M3 15l4-5 5 2 3-6 4-3 M3 15h.1 M19 3h.1',
    kdy:({section, row}) => Boolean(row?.unit) && section.id !== 'vek',
    klice:(params, row) => kandidatiY(params, row),
    kresli,
    metoda:'Vodorovná osa ukazuje zvolený ukazatel, svislá druhý ukazatel vybraný nad grafem. Každý bod je jeden rok jednoho státu a čára je spojuje v časovém pořadí; šipky ukazují směr času, prázdný kroužek první a velký plný bod poslední rok. ' +
      'Barevně je vybraný a porovnávaný stát a až dva další přidané státy; šedé tečky jsou ostatní státy v posledním roce s dostatkem údajů. Bod vznikne jen v roce, kdy má stát oba údaje; chybějící rok nebo zlom řady naznačí přerušovaná čára. ' +
      'Ukázáním na dráhu nebo šipkami ← → zobrazíš hodnoty roku a změnu proti předchozímu roku.'
  });
})();
