'use strict';

// Glóbus: ortografická projekce Země obarvená stejnou stupnicí jako mapa hodnot
// (StatGrafy.mapa.stupnice). Kreslí se na <canvas> vlastní projekcí bez knihoven.
// Podklad mapa-globus.json (zeměpisné souřadnice, viz statistiky/mapa/priprav_globus.py).
// Volby v adrese sdílí s mapou hodnot: mapa-stupnice, mapa-tridy, mapa-stred,
// mapa-smer, mapa-rozsah, mapa-trida (+ rok). Natočení a přiblížení si pamatuje
// v rámci stránky (překreslení po kliknutí na stát glóbem neotočí zpět).
//
// Ořez u obzoru: každý prstenec se promítne do souřadnic pohledu (z > 0 = přivrácená
// polokoule). Skryté úseky se promítnou na obzor podle azimutu a spojí obloukem
// obzoru; prstenec, který odděluje přední a zadní pól a jehož vnitřek (strana se
// středem prstence) leží vzadu, přidá do cesty celý obzor. Výplň evenodd pak dá
// přesně průnik státu s přivrácenou polokoulí, i přes antimeridián a póly.
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L, locale} = StatJazyk;
  const {stupnice} = M;
  const STUPEN = Math.PI / 180;
  const VYCHOZI = {lon:15, lat:42, k:1};      // střed na Evropě (Česko v horní polovině)
  const K_MIN = .8, K_MAX = 9;
  const PREDVOLBY = [[L('Evropa', 'Europe'), 15, 48], [L('Afrika', 'Africa'), 18, 3], [L('Asie', 'Asia'), 92, 32], [L('Amerika', 'Americas'), -80, 12], [L('Oceánie', 'Oceania'), 145, -22]];
  // MIMO: stát vyřazený filtry; NESLEDOVANO: území, pro které data nejsou (světlejší, jako --mapa-* v grafy/mapa.css).
  const MIMO = '#dce4ec', NESLEDOVANO = '#ebeff4', OBRYS = 'rgba(250,252,255,.9)', TMAVY = '#183861';
  const zniceniPanelu = new WeakMap();
  let pamet = {...VYCHOZI};
  let klepnuty = null;                          // stát vybraný prstem: po překreslení ukáže bublinu

  // ---------- Podklad ----------
  let podklad = null;
  function nactiGlobus() {
    if (!podklad) {
      // Přenosná kopie (statistiky/import_finance.py) vkládá podklad jako #globus-snapshot.
      const vlozeny = document.getElementById('globus-snapshot');
      podklad = (vlozeny ? Promise.resolve().then(() => JSON.parse(vlozeny.textContent)) :
        fetch(new URL('finance/mapa-globus.json?v=1', StatJazyk.koren)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }))
        .then(dekoduj)
        .catch((e) => { podklad = null; throw e; });
    }
    return podklad;
  }
  const vektor = (lon, lat) => {
    const l = lon * STUPEN, f = lat * STUPEN, c = Math.cos(f);
    return [c * Math.cos(l), c * Math.sin(l), Math.sin(f)];
  };
  // Rozbalí rozdílově kódované prstence na jednotkové vektory a spočte pro ně
  // obalovou čepičku (střed, sin poloměru) a obdélník v délce/šířce pro hledání.
  function dekoduj(data) {
    const q = data.q || 100, polovina = 180 * q;
    const staty = data.features.map((f) => {
      let lon0 = 180, lon1 = -180, lat0 = 90, lat1 = -90, nejvetsi = 0;
      const ringy = f.rings.map((r) => {
        const n = r.length / 2, v = new Float64Array(n * 3), sev = new Uint8Array(n);
        const na180 = new Uint8Array(n);
        let x = 0, y = 0, sx = 0, sy = 0, sz = 0;
        for (let i = 0; i < n; i++) {
          x += r[2 * i]; y += r[2 * i + 1];
          const lon = x / q, lat = y / q;
          if (lon < lon0) lon0 = lon; if (lon > lon1) lon1 = lon;
          if (lat < lat0) lat0 = lat; if (lat > lat1) lat1 = lat;
          const [a, b, c] = vektor(lon, lat);
          v[3 * i] = a; v[3 * i + 1] = b; v[3 * i + 2] = c;
          sx += a; sy += b; sz += c;
          na180[i] = Math.abs(x) === polovina ? 1 : Math.abs(y) === polovina / 2 ? 2 : 0;   // 2 = pól
        }
        // Hrana po antimeridiánu nebo k pólu je jen řez polygonu (Rusko, Fidži, Antarktida) – nekreslí se obrysem.
        for (let i = 0; i < n; i++) {
          const a = na180[i], b = na180[(i + 1) % n];
          sev[i] = (a && b) || a === 2 || b === 2 ? 1 : 0;
        }
        const d = Math.hypot(sx, sy, sz) || 1, c = [sx / d, sy / d, sz / d];
        let minCos = 1;
        for (let i = 0; i < n; i++) minCos = Math.min(minCos, v[3 * i] * c[0] + v[3 * i + 1] * c[1] + v[3 * i + 2] * c[2]);
        const rho = Math.acos(Math.max(-1, Math.min(1, minCos)));
        nejvetsi = Math.max(nejvetsi, rho);
        return {n, v, sev, c, sinRho:rho >= Math.PI / 2 ? 2 : Math.sin(rho) + 1e-9};
      });
      const [lon, lat] = f.point;
      return {kod:f.code, ringy, lon, lat, bod:vektor(lon, lat), maly:nejvetsi < .45 * STUPEN,
        obd:ringy.length ? [lon0, lat0, lon1, lat1] : null};
    });
    // Zeměpisná síť po 15°, vzorkovaná po 2°.
    const sit = [];
    for (let lon = -180; lon < 180; lon += 15) {
      const cara = [];
      for (let lat = -90; lat <= 90; lat += 2) cara.push(...vektor(lon, lat));
      sit.push(Float64Array.from(cara));
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const cara = [];
      for (let lon = -180; lon <= 180; lon += 2) cara.push(...vektor(lon, lat));
      sit.push(Float64Array.from(cara));
    }
    return {staty, podleKodu:new Map(staty.map((s) => [s.kod, s])), sit};
  }

  // ---------- Projekce ----------
  // Báze pohledu: e (východ), s (sever) a c (k divákovi) ve středu (lon, lat).
  function baze(lon, lat) {
    const l = lon * STUPEN, f = lat * STUPEN, sl = Math.sin(l), cl = Math.cos(l), sf = Math.sin(f), cf = Math.cos(f);
    return {e:[-sl, cl, 0], s:[-sf * cl, -sf * sl, cf], c:[cf * cl, cf * sl, sf]};
  }
  const zabal = (a) => a > Math.PI ? a - 2 * Math.PI : a <= -Math.PI ? a + 2 * Math.PI : a;

  // Přidá prstenec do výplně F a obrysu T. Vrátí true, když má cesta dostat celý obzor.
  function pridejPrstenec(ring, B, F, T, cx, cy, R) {
    const {e, s, c} = B, v = ring.v, n = ring.n, sev = ring.sev;
    const cz = ring.c[0] * c[0] + ring.c[1] * c[1] + ring.c[2] * c[2];
    if (cz < -ring.sinRho) return false;                          // celý vzadu
    const X = (i) => v[3 * i] * e[0] + v[3 * i + 1] * e[1] + v[3 * i + 2] * e[2];
    const Y = (i) => v[3 * i] * s[0] + v[3 * i + 1] * s[1] + v[3 * i + 2] * s[2];
    const Z = (i) => v[3 * i] * c[0] + v[3 * i + 1] * c[1] + v[3 * i + 2] * c[2];
    if (cz > ring.sinRho) {                                        // celý vpředu
      let x = cx + R * X(0), y = cy - R * Y(0);
      F.moveTo(x, y); T.moveTo(x, y);
      for (let i = 1; i <= n; i++) {
        const j = i % n;
        x = cx + R * X(j); y = cy - R * Y(j);
        F.lineTo(x, y);
        if (sev[i - 1]) T.moveTo(x, y); else T.lineTo(x, y);
      }
      F.closePath();
      return false;
    }
    // Částečně viditelný prstenec.
    const obzor = (a0, a1) => {
      const d = zabal(a1 - a0), kroky = Math.ceil(Math.abs(d) / .07);
      for (let k = 1; k <= kroky; k++) { const a = a0 + d * k / kroky; F.lineTo(cx + R * Math.cos(a), cy - R * Math.sin(a)); }
    };
    let px = X(0), py = Y(0), pz = Z(0), pa = Math.atan2(py, px), vinuti = 0, pero = false;
    if (pz > 0) { F.moveTo(cx + R * px, cy - R * py); T.moveTo(cx + R * px, cy - R * py); pero = true; }
    else F.moveTo(cx + R * Math.cos(pa), cy - R * Math.sin(pa));
    for (let i = 1; i <= n; i++) {
      const j = i % n, x = X(j), y = Y(j), z = Z(j), a = Math.atan2(y, x), hrana = !sev[i - 1];
      vinuti += zabal(a - pa);
      const sx = cx + R * x, sy = cy - R * y;
      if (pz > 0 && z > 0) {
        F.lineTo(sx, sy);
        if (hrana) { if (!pero) T.moveTo(cx + R * px, cy - R * py); T.lineTo(sx, sy); pero = true; } else { T.moveTo(sx, sy); pero = true; }
      } else if ((pz > 0) !== (z > 0)) {
        // průsečík hrany s obzorem (rovina z = 0), normovaný na kružnici
        const t = pz / (pz - z), ix0 = px + (x - px) * t, iy0 = py + (y - py) * t, d = Math.hypot(ix0, iy0) || 1;
        const ix = ix0 / d, iy = iy0 / d, ia = Math.atan2(iy, ix), bx = cx + R * ix, by = cy - R * iy;
        if (pz > 0) {
          F.lineTo(bx, by);
          if (hrana) { if (!pero) T.moveTo(cx + R * px, cy - R * py); T.lineTo(bx, by); }
          pero = false;
          obzor(ia, a);
        } else {
          obzor(pa, ia);
          F.lineTo(bx, by); F.lineTo(sx, sy);
          T.moveTo(bx, by);
          if (hrana) T.lineTo(sx, sy); else T.moveTo(sx, sy);
          pero = true;
        }
      } else {
        obzor(pa, a);
      }
      px = x; py = y; pz = z; pa = a;
    }
    F.closePath();
    // Prstenec obtáčí osu pohledu a jeho vnitřek leží vzadu → přidat celý obzor.
    return Math.abs(vinuti) > Math.PI && cz < 0;
  }

  // ---------- Hlavní kreslení ----------
  async function kresli(panel, ctx) {
    zniceniPanelu.get(panel)?.();
    zniceniPanelu.delete(panel);
    const {params, item, deps} = ctx, href = deps.href, el = S.html;
    const rezim = ctx.rezim === 'pohled' ? 'pohled' : 'graf';
    const typStupnice = ['kvantily', 'intervaly'].includes(params.get('mapa-stupnice')) ? params.get('mapa-stupnice') : 'spojita';
    const pocetTrid = Math.max(3, Math.min(7, Number(params.get('mapa-tridy')) || 5));
    const rezimStredu = ['nula', 'median', 'ne'].includes(params.get('mapa-stred')) ? params.get('mapa-stred') : 'auto';
    const obracene = params.get('mapa-smer') === 'obracene';
    const rozsahVse = params.get('mapa-rozsah') === 'vse';
    const vybraneTridy = new Set((params.get('mapa-trida') || '').split(',').filter((t) => /^\d$/.test(t)).map(Number));
    const jednotka = item.unit || '%';
    const omezPohyb = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const radkyRoku = (rok) => rok === ctx.year ? ctx.rows : ctx.series?.get(rok)?.rows;
    const roky = [...(ctx.series?.keys() || [])].filter((r) => ctx.series.get(r)?.available?.length)
      .sort((a, b) => Number(a) - Number(b));
    if (!roky.includes(ctx.year)) roky.push(ctx.year), roky.sort((a, b) => Number(a) - Number(b));
    const medianRoku = (rok) => {
      const s = ctx.series?.get(rok);
      if (s && 'median' in s) return s.median;
      const eu = (radkyRoku(rok) || []).filter((r) => r.value != null && r.country.eu !== false).map((r) => r.value);
      return S.souhrn(eu)?.median ?? null;
    };
    const vsechnyHodnoty = rozsahVse ? roky.flatMap((r) => (radkyRoku(r) || []).filter((e) => ctx.visible.has(e.country.code)).map((e) => e.value))
      .filter(Number.isFinite) : null;

    ctx.heading(L('Glóbus', 'Globe'), [item.name, jednotka].join(' · '));

    // --- Ovládání ---
    const natoceni = el('nav', 'graf-prepinac globus-predvolby');
    natoceni.setAttribute('aria-label', L('Natočit glóbus', 'Rotate the globe'));
    natoceni.append(el('span', 'graf-prepinac-nazev', L('Natočit na', 'Rotate to')));
    const hlavniLista = S.lista(natoceni);
    panel.append(hlavniLista);

    const volby = el('details', 'mapa-volby');
    volby.append(el('summary', '', L('Stupnice a střed', 'Scale and midpoint')));
    volby.open = ['mapa-stupnice', 'mapa-tridy', 'mapa-stred', 'mapa-smer', 'mapa-rozsah'].some((k) => params.has(k));
    const radaVoleb = [
      S.prepinac(L('Stupnice', 'Scale'), 'mapa-stupnice', [[null, L('Spojitá', 'Continuous')], ['kvantily', L('Kvantily', 'Quantiles')], ['intervaly', L('Stejné intervaly', 'Equal intervals')]],
        typStupnice === 'spojita' ? null : typStupnice, href, {'mapa-trida':null})];
    if (typStupnice !== 'spojita') radaVoleb.push(S.prepinac(L('Počet tříd', 'Number of classes'), 'mapa-tridy',
      [3, 4, 5, 6, 7].map((n) => [n === 5 ? null : String(n), String(n)]), pocetTrid === 5 ? null : String(pocetTrid), href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac(L('Střed', 'Midpoint'), 'mapa-stred', [[null, L('Automaticky', 'Automatic')], ['nula', L('Nula', 'Zero')], ['median', L('Medián EU', 'EU median')], ['ne', L('Bez středu', 'No midpoint')]],
      rezimStredu === 'auto' ? null : rezimStredu, href, {'mapa-trida':null}));
    radaVoleb.push(S.prepinac(L('Směr barev', 'Colour direction'), 'mapa-smer', [[null, L('Běžný', 'Normal')], ['obracene', L('Obrácený', 'Reversed')]], obracene ? 'obracene' : null, href));
    radaVoleb.push(S.prepinac(L('Rozsah stupnice', 'Scale range'), 'mapa-rozsah', [[null, L('Zvolený rok', 'Selected year')], ['vse', L('Všechny roky', 'All years')]], rozsahVse ? 'vse' : null, href, {'mapa-trida':null}));
    volby.append(S.lista(...radaVoleb));
    panel.append(volby);

    const casova = el('div', 'mapa-cas');
    const prehrat = el('button', 'mapa-prehrat', L('Přehrát', 'Play'));
    prehrat.type = 'button';
    const posuvnik = document.createElement('input');
    posuvnik.type = 'range'; posuvnik.min = 0; posuvnik.max = Math.max(0, roky.length - 1); posuvnik.step = 1;
    posuvnik.value = Math.max(0, roky.indexOf(ctx.year));
    posuvnik.setAttribute('aria-label', L('Rok glóbu', 'Globe year'));
    const rokText = el('output', 'mapa-rok', String(ctx.year));
    casova.append(prehrat, rokText, posuvnik, el('span', 'mapa-roky', roky.length > 1 ? roky[0] + '–' + roky.at(-1) : ''));
    if (roky.length > 1) panel.append(casova);

    const plocha = el('div', 'mapa-plocha globus-plocha');
    const legenda = el('div', 'mapa-legenda');
    panel.append(plocha, legenda);
    plocha.textContent = L('Načítání glóbu…', 'Loading globe…');

    let data;
    try { data = await nactiGlobus(); }
    catch {
      if (!plocha.isConnected) return;
      const znovu = el('button', 'visual-download', L('Načíst znovu', 'Try again'));
      znovu.type = 'button';
      znovu.onclick = () => { panel.replaceChildren(); kresli(panel, ctx).then(() => S.nastroje(panel)); };
      plocha.replaceChildren(el('p', '', L('Podklad glóbu se nepodařilo načíst.', 'The globe data could not be loaded.')), znovu);
      return;
    }
    if (!plocha.isConnected) return;

    // --- Stav roku ---
    let rok = ctx.year, stav = null;
    const csvRadky = [];
    function pripravRok(r) {
      const radky = radkyRoku(r) || [];
      const podleKodu = new Map(radky.map((e) => [e.country.code, e]));
      const sHodnotou = radky.filter((e) => e.value != null).sort((a, b) => b.value - a.value);
      const poradi = new Map();
      sHodnotou.forEach((e, i) => poradi.set(e.country.code, i && e.value === sHodnotou[i - 1].value ? poradi.get(sHodnotou[i - 1].country.code) : i + 1));
      const viditelne = sHodnotou.filter((e) => ctx.visible.has(e.country.code));
      const hodnoty = vsechnyHodnoty || viditelne.map((e) => e.value);
      const median = medianRoku(r);
      const mn = Math.min(...hodnoty), mx = Math.max(...hodnoty);
      const stred = rezimStredu === 'nula' ? 0 : rezimStredu === 'median' ? median : rezimStredu === 'ne' ? null : (mn < 0 && mx > 0 ? 0 : null);
      const skala = stupnice(hodnoty, {typ:typStupnice, tridy:pocetTrid, stred, obracene, orez:true});
      return {rok:r, radky, podleKodu, poradi, pocet:sHodnotou.length, viditelne, skala, median};
    }

    // --- Plátno ---
    const obal = el('div', 'mapa-obal mapa-platno globus-obal');
    const platno = document.createElement('canvas');
    platno.className = 'globus-platno';
    platno.setAttribute('aria-hidden', 'true');
    const g = platno.getContext('2d');
    const rohy = {};
    for (const roh of ['vlevo-nahore', 'vpravo-nahore', 'vlevo-dole', 'vpravo-dole']) {
      rohy[roh] = el('div', 'mapa-roh mapa-roh-' + roh);
    }
    obal.append(platno, ...Object.values(rohy));
    obal.tabIndex = 0;
    obal.setAttribute('role', 'group');
    obal.setAttribute('aria-roledescription', L('glóbus', 'globe'));
    const napoveda = el('p', 'globus-napoveda', L('Táhnutím glóbus otočíš, kolečkem nebo dvěma prsty přiblížíš. Na klávesnici: šipky otáčejí, + a − přibližují, 0 vrátí výchozí pohled.', 'Drag to rotate the globe, zoom with the wheel or two fingers. On the keyboard: arrow keys rotate, + and − zoom, 0 resets the view.'));
    napoveda.id = 'globus-napoveda-' + Math.random().toString(36).slice(2, 8);
    obal.setAttribute('aria-describedby', napoveda.id);
    const seznam = el('ul', 'globus-staty');
    seznam.setAttribute('aria-label', L('Státy na glóbu podle pořadí · šipkami nahoru a dolů procházíš, Enter vybere ke srovnání', 'Countries on the globe by rank · use the up and down arrow keys to move, Enter to select for comparison'));
    plocha.replaceChildren(obal, napoveda, seznam);
    const bublina = S.bublina(plocha);

    let W = 0, H = 0, pismo = '', dpr = 1, cx = 0, cy = 0, R0 = 0;
    function rozmery() {
      W = Math.max(260, plocha.clientWidth || panel.clientWidth || 600);
      H = M.vyskaMapy({W, box:[0, 0, 1, 1], plocha, panel, rezim, strop:560});
      if (rezim === 'pohled') H = Math.min(H, 760, W);
      H = Math.max(H, Math.min(W, 520));
      pismo = '600 11.5px ' + (getComputedStyle(platno).fontFamily || 'system-ui');
      dpr = Math.min(2, window.devicePixelRatio || 1);
      platno.width = Math.round(W * dpr); platno.height = Math.round(H * dpr);
      platno.style.width = W + 'px'; platno.style.height = H + 'px';
      cx = W / 2; cy = H / 2; R0 = Math.min(W, H) / 2 - 10;
      sfera = null;
    }

    // --- Pohled ---
    let pohled = {...pamet};
    const omez = () => {
      pohled.lat = Math.max(-85, Math.min(85, pohled.lat));
      pohled.lon = ((pohled.lon + 540) % 360) - 180;
      pohled.k = Math.max(K_MIN, Math.min(K_MAX, pohled.k));
      pamet = {...pohled};
    };

    // --- Barvy ---
    const srafa = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 6;
      const p = c.getContext('2d');
      p.fillStyle = '#f4f6fb'; p.fillRect(0, 0, 6, 6);
      p.strokeStyle = '#71839c'; p.lineWidth = 1.3;
      p.beginPath(); p.moveTo(-1, 7); p.lineTo(7, -1); p.moveTo(-1, 1); p.lineTo(1, -1); p.moveTo(5, 7); p.lineTo(7, 5); p.stroke();
      return g.createPattern(c, 'repeat');
    })();
    const sledovane = new Set(ctx.rows.map((e) => e.country.code));
    const vybrany = (kod) => ctx.visible.has(kod) && sledovane.has(kod);
    const vybraneKody = new Set(data.staty.map((s) => s.kod).filter(vybrany));
    const barvaPodkladu = (kod) => sledovane.has(kod) ? MIMO : NESLEDOVANO;
    const jeMimo = data.staty.some((s) => sledovane.has(s.kod) && !vybraneKody.has(s.kod));
    const jeNesledovano = data.staty.some((s) => !sledovane.has(s.kod));
    const barvy = new Map(), tridy = new Map();
    let zvyrazneni = null;   // (kod) => bool, z legendy
    const ztlumeny = (kod) => (zvyrazneni && !zvyrazneni(kod)) ||
      (!zvyrazneni && vybraneTridy.size > 0 && vybraneKody.has(kod) && !vybraneTridy.has(tridy.get(kod)));

    // --- Vykreslení snímku ---
    let sfera = null, cesty = [], najety = null, pozadavek = 0;
    const prvni = ctx.primary.country.code, druhy = ctx.peer?.code;
    function prekresli() { if (!pozadavek) pozadavek = requestAnimationFrame(snimek); }
    function snimek() {
      pozadavek = 0;
      const t0 = performance.now();
      const R = R0 * pohled.k, B = baze(pohled.lon, pohled.lat);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      // moře se stínováním
      if (!sfera || sfera.R !== R) {
        const more = g.createRadialGradient(cx - R * .35, cy - R * .4, R * .05, cx, cy, R);
        more.addColorStop(0, '#f1f7fe'); more.addColorStop(.7, '#dce9f7'); more.addColorStop(1, '#c3d6ec');
        const stin = g.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R * 1.02);
        stin.addColorStop(0, 'rgba(255,255,255,.16)'); stin.addColorStop(.55, 'rgba(255,255,255,0)');
        stin.addColorStop(.85, 'rgba(14,43,99,.06)'); stin.addColorStop(1, 'rgba(14,43,99,.2)');
        const zare = g.createRadialGradient(cx, cy, R * .98, cx, cy, R * 1.06);
        zare.addColorStop(0, 'rgba(36,79,166,.16)'); zare.addColorStop(1, 'rgba(36,79,166,0)');
        sfera = {R, more, stin, zare};
      }
      g.beginPath(); g.arc(cx, cy, R * 1.06, 0, 2 * Math.PI); g.fillStyle = sfera.zare; g.fill();
      g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.fillStyle = sfera.more; g.fill();

      // zeměpisná síť
      g.beginPath();
      for (const cara of data.sit) {
        let pz = -1, px = 0, py = 0;
        for (let i = 0; i < cara.length; i += 3) {
          const x = cara[i] * B.e[0] + cara[i + 1] * B.e[1] + cara[i + 2] * B.e[2];
          const y = cara[i] * B.s[0] + cara[i + 1] * B.s[1] + cara[i + 2] * B.s[2];
          const z = cara[i] * B.c[0] + cara[i + 1] * B.c[1] + cara[i + 2] * B.c[2];
          if (i && (pz > 0) !== (z > 0)) {
            const t = pz / (pz - z), ix = px + (x - px) * t, iy = py + (y - py) * t, d = Math.hypot(ix, iy) || 1;
            if (z > 0) g.moveTo(cx + R * ix / d, cy - R * iy / d); else g.lineTo(cx + R * ix / d, cy - R * iy / d);
          }
          if (z > 0) { if (i && pz > 0) g.lineTo(cx + R * x, cy - R * y); else if (!i) g.moveTo(cx + R * x, cy - R * y); else g.lineTo(cx + R * x, cy - R * y); }
          px = x; py = y; pz = z;
        }
      }
      g.strokeStyle = 'rgba(80,112,160,.22)'; g.lineWidth = .7; g.stroke();

      // státy
      cesty = [];
      g.lineJoin = 'round';
      // Obrysy všech států jednou cestou (jeden tah štětcem); zvýrazněné státy mají vlastní.
      const obrysy = new Path2D(), zvlast = new Set([prvni, druhy, najety]);
      for (const st of data.staty) {
        if (!st.ringy.length) continue;
        const F = new Path2D(), T = zvlast.has(st.kod) ? new Path2D() : obrysy;
        let obzor = false, neco = false;
        for (const ring of st.ringy) {
          const cz = ring.c[0] * B.c[0] + ring.c[1] * B.c[1] + ring.c[2] * B.c[2];
          if (cz < -ring.sinRho) continue;
          neco = true;
          if (pridejPrstenec(ring, B, F, T, cx, cy, R)) obzor = !obzor;
        }
        if (!neco && !obzor) continue;
        if (obzor) { F.moveTo(cx + R, cy); F.arc(cx, cy, R, 0, 2 * Math.PI); F.closePath(); }
        const kod = st.kod;
        g.globalAlpha = ztlumeny(kod) ? .22 : 1;
        g.fillStyle = barvy.get(kod) || barvaPodkladu(kod);
        g.fill(F, 'evenodd');
        cesty.push({st, F, T});
      }
      g.globalAlpha = 1;
      g.strokeStyle = OBRYS; g.lineWidth = .6; g.stroke(obrysy);
      // drobné státy jako tečky
      const tecky = [];
      for (const st of data.staty) {
        if (!(st.maly || !st.ringy.length) || !vybraneKody.has(st.kod)) continue;
        const b = st.bod, z = b[0] * B.c[0] + b[1] * B.c[1] + b[2] * B.c[2];
        if (z <= .02) continue;
        const x = cx + R * (b[0] * B.e[0] + b[1] * B.e[1] + b[2] * B.e[2]), y = cy - R * (b[0] * B.s[0] + b[1] * B.s[1] + b[2] * B.s[2]);
        tecky.push({st, x, y});
        g.globalAlpha = ztlumeny(st.kod) ? .22 : 1;
        g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI);
        g.fillStyle = barvy.get(st.kod) || barvaPodkladu(st.kod); g.fill();
        g.strokeStyle = '#f5faff'; g.lineWidth = 1; g.stroke();
      }
      g.globalAlpha = 1;
      cesty.tecky = tecky;
      // stínování koule přes státy
      g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.fillStyle = sfera.stin; g.fill();
      // zvýraznění: vybraný, srovnávaný a najetý stát
      for (const {st, T} of cesty) {
        const k = st.kod;
        if (k !== prvni && k !== druhy && k !== najety) continue;
        g.strokeStyle = TMAVY; g.lineWidth = k === najety ? 2.2 : 1.6;
        g.setLineDash(k === druhy && k !== najety ? [4, 2] : []);
        g.stroke(T);
      }
      g.setLineDash([]);
      for (const {st, x, y} of tecky) {
        if (![prvni, druhy, najety].includes(st.kod)) continue;
        g.beginPath(); g.arc(x, y, 5, 0, 2 * Math.PI); g.strokeStyle = TMAVY; g.lineWidth = 2; g.stroke();
      }
      // okraj koule
      g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.strokeStyle = 'rgba(36,79,166,.45)'; g.lineWidth = 1; g.stroke();
      // popisky vybraných států
      g.font = pismo;
      g.textAlign = 'center';
      for (const kod of [prvni, druhy]) {
        const st = kod && data.podleKodu.get(kod), e = st && stav.podleKodu.get(kod);
        if (!e) continue;
        const b = st.bod, z = b[0] * B.c[0] + b[1] * B.c[1] + b[2] * B.c[2];
        if (z <= .15) continue;
        const x = cx + R * (b[0] * B.e[0] + b[1] * B.e[1] + b[2] * B.e[2]), y = cy - R * (b[0] * B.s[0] + b[1] * B.s[1] + b[2] * B.s[2]);
        if (x < 0 || x > W || y < 0 || y > H) continue;
        g.lineWidth = 3.2; g.strokeStyle = 'rgba(243,248,255,.9)'; g.lineJoin = 'round';
        g.strokeText(e.country.name, x, y - 8); g.fillStyle = '#132542'; g.fillText(e.country.name, x, y - 8);
      }
      platno.dataset.snimek = (performance.now() - t0).toFixed(2);
    }

    // --- Hledání státu pod ukazatelem ---
    function statNa(px, py) {
      const R = R0 * pohled.k, x = (px - cx) / R, y = -(py - cy) / R, r2 = x * x + y * y;
      if (r2 > 1) return null;
      for (const {st, x:tx, y:ty} of cesty.tecky || []) if (Math.hypot(tx - px, ty - py) <= 6) return st.kod;
      const z = Math.sqrt(1 - r2), B = baze(pohled.lon, pohled.lat);
      const v = [0, 1, 2].map((i) => x * B.e[i] + y * B.s[i] + z * B.c[i]);
      const lon = Math.atan2(v[1], v[0]) / STUPEN, lat = Math.asin(Math.max(-1, Math.min(1, v[2]))) / STUPEN;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const {st, F} of cesty) {
        const o = st.obd;
        if (!o || lon < o[0] - .5 || lon > o[2] + .5 || lat < o[1] - .5 || lat > o[3] + .5) continue;
        if (g.isPointInPath(F, px * dpr, py * dpr, 'evenodd')) return st.kod;
      }
      return null;
    }
    const promitni = (st) => {
      const B = baze(pohled.lon, pohled.lat), R = R0 * pohled.k, b = st.bod;
      const z = b[0] * B.c[0] + b[1] * B.c[1] + b[2] * B.c[2];
      return {x:cx + R * (b[0] * B.e[0] + b[1] * B.e[1] + b[2] * B.e[2]), y:cy - R * (b[0] * B.s[0] + b[1] * B.s[1] + b[2] * B.s[2]), z};
    };

    // --- Bublina ---
    const obsahBubliny = (kod) => {
      const e = stav.podleKodu.get(kod);
      if (!e || !ctx.visible.has(kod)) return null;
      const p = stav.poradi.get(kod);
      const silne = document.createElement('strong'); silne.textContent = e.country.name;
      const d = document.createElement('div');
      d.append(silne, el('span', 'mono', deps.chartValue(e.value, item)), document.createElement('br'),
        el('small', '', [p ? L('pořadí ' + p + ' z ' + stav.pocet, 'rank ' + p + ' of ' + stav.pocet) : L('bez údaje', 'no data'), String(stav.rok)].join(' · ')));
      if (e.note) d.append(document.createElement('br'), el('small', '', e.note));
      return d;
    };
    function ukazBublinu(kod, x, y) {
      const o = kod && obsahBubliny(kod);
      if (!o) { bublina.skryj(); return; }
      const bx = obal.getBoundingClientRect(), pb = plocha.getBoundingClientRect();
      bublina.ukaz(o, bx.left - pb.left + x, bx.top - pb.top + y);
    }
    function najed(kod) {
      if (!vybraneKody.has(kod)) kod = null;
      if (kod !== najety) { najety = kod; prekresli(); }
    }

    // --- Obarvení pro rok ---
    const odkaz = (kod) => href({porovnat:kod === prvni ? ctx.peer?.code : kod, rok:String(rok)});
    function popisStatu(e) {
      const p = stav.poradi.get(e.country.code);
      return [e.country.name, deps.chartValue(e.value, item), p ? L('pořadí ' + p + ' z ' + stav.pocet, 'rank ' + p + ' of ' + stav.pocet) : L('bez údaje', 'no data'), String(stav.rok), e.note]
        .filter(Boolean).join(' · ');
    }
    let aktivniOdkaz = null;
    function obarvi(r) {
      rok = r;
      stav = pripravRok(r);
      const {podleKodu, skala} = stav;
      rokText.textContent = String(r);
      posuvnik.value = Math.max(0, roky.indexOf(r));
      posuvnik.setAttribute('aria-valuetext', String(r));
      barvy.clear(); tridy.clear();
      for (const kod of vybraneKody) {
        const v = podleKodu.get(kod)?.value;
        if (!Number.isFinite(v) || !skala) { barvy.set(kod, srafa); continue; }
        barvy.set(kod, skala.barva(v));
        tridy.set(kod, skala.trida(v));
      }
      // seznam států (dostupná náhrada glóbu pro klávesnici a čtečky)
      const fokus = document.activeElement?.closest?.('.globus-staty a')?.dataset.geo;
      const radky = [...stav.viditelne, ...stav.radky.filter((e) => e.value == null && ctx.visible.has(e.country.code))]
        .filter((e) => data.podleKodu.has(e.country.code));
      seznam.replaceChildren(...radky.map((e) => {
        const li = document.createElement('li'), a = document.createElement('a');
        a.href = odkaz(e.country.code); a.dataset.geo = e.country.code; a.tabIndex = -1;
        a.textContent = popisStatu(e);
        li.append(a);
        return li;
      }));
      const cil = seznam.querySelector('a[data-geo="' + (fokus || aktivniOdkaz || prvni) + '"]') || seznam.querySelector('a');
      if (cil) { cil.tabIndex = 0; aktivniOdkaz = cil.dataset.geo; if (fokus) cil.focus({preventScroll:true}); }
      // souhrn pro čtečky
      const v = stav.viditelne;
      const souhrn = !v.length ? L('Ve výběru nejsou státy s údajem.', 'There are no countries with data in the selection.') :
        L(v.length + ' států s údajem. Nejvyšší ', v.length + (v.length === 1 ? ' country' : ' countries') + ' with data. Highest: ') +
        v[0].country.name + ' (' + deps.chartValue(v[0].value, item) + L('), nejnižší ', '), lowest: ') +
        v.at(-1).country.name + ' (' + deps.chartValue(v.at(-1).value, item) + ').';
      obal.setAttribute('aria-label', L('Glóbus · ', 'Globe · ') + item.name + ' · ' + r + '. ' + souhrn);
      kresliLegendu();
      csvRadky.length = 0;
      csvRadky.push(L(['Rok', 'Kód státu', 'Stát', item.name, 'Jednotka', 'Pořadí', 'Třída', 'Od', 'Do', 'Poznámka'],
        ['Year', 'Country code', 'Country', item.name, 'Unit', 'Rank', 'Class', 'From', 'To', 'Note']));
      for (const e of stav.radky.filter((x) => ctx.visible.has(x.country.code))) {
        const tr = Number.isFinite(e.value) && skala?.tridy ? skala.trida(e.value) : null;
        const t2 = tr != null ? skala.tridy[tr] : null;
        csvRadky.push([r, e.country.code, e.country.name, e.value, jednotka, stav.poradi.get(e.country.code) ?? '', tr != null ? tr + 1 : '',
          t2?.od ?? '', t2?.do ?? '', e.note || '']);
      }
      prekresli();
    }

    // --- Legenda (vzhled jako mapa hodnot) ---
    function zvyrazni(test) { zvyrazneni = test; prekresli(); }
    function kresliLegendu() {
      legenda.replaceChildren();
      const {skala} = stav;
      const krokTrid = skala ? (skala.max - skala.min) / (skala.tridy?.length || 5) : 1;
      const mista = Math.max(0, Math.min(3, 1 - Math.floor(Math.log10(krokTrid || 1))));
      const fmt = new Intl.NumberFormat(locale, {maximumFractionDigits:mista});
      const cislo = (v) => fmt.format(v).replace('-', '−');
      const stredText = skala?.divergentni ? L(' · střed ', ' · midpoint ') + cislo(skala.stred) + (rezimStredu === 'median' ? L(' (medián EU)', ' (EU median)') : '') : '';
      if (!skala) legenda.append(el('p', 'mapa-prazdno', L('Ve výběru nejsou státy s dostupným údajem za rok ' + rok + '.', 'There are no countries with data for ' + rok + ' in the selection.')));
      else if (skala.tridy) {
        const sez = el('div', 'mapa-tridy');
        sez.setAttribute('role', 'group');
        sez.setAttribute('aria-label', L('Třídy hodnot · najetím zvýrazníš státy, kliknutím je ponecháš zvýrazněné', 'Value classes · hover to highlight countries, click to keep them highlighted'));
        const pocty = skala.tridy.map(() => 0);
        for (const e of stav.viditelne) pocty[skala.trida(e.value)] += 1;
        skala.tridy.forEach((tr, i) => {
          const zapnuta = vybraneTridy.has(i), nove = new Set(vybraneTridy);
          if (zapnuta) nove.delete(i); else nove.add(i);
          const a = document.createElement('a');
          a.className = 'mapa-trida';
          a.href = href({'mapa-trida':nove.size ? [...nove].sort().join(',') : null});
          if (zapnuta) a.setAttribute('aria-pressed', 'true');
          if (vybraneTridy.size && !zapnuta) a.classList.add('je-vypnuta');
          const vzor = el('i', 'mapa-vzor'); vzor.style.background = tr.barva;
          const text = cislo(tr.od) + ' – ' + cislo(tr.do);
          a.append(vzor, el('span', '', text), el('small', '', pocty[i] + '×'));
          a.title = M.sJednotkou(text, jednotka) + L(' · států ', ' · countries: ') + pocty[i];
          a.setAttribute('aria-label', a.title + (zapnuta ? L(' · zvýrazněno', ' · highlighted') : ''));
          const ukaz = () => zvyrazni((kod) => tridy.get(kod) === i);
          a.addEventListener('pointerenter', ukaz); a.addEventListener('focus', ukaz);
          a.addEventListener('pointerleave', () => zvyrazni(null)); a.addEventListener('blur', () => zvyrazni(null));
          sez.append(a);
        });
        if (vybraneTridy.size) {
          const zrus = document.createElement('a');
          zrus.className = 'mapa-trida-zrus'; zrus.href = href({'mapa-trida':null}); zrus.textContent = L('Zrušit zvýraznění', 'Clear highlighting');
          sez.append(zrus);
        }
        legenda.append(el('span', 'mapa-klic-nazev', (typStupnice === 'kvantily' ? L('Kvantilové třídy', 'Quantile classes') : L('Stejně široké třídy', 'Equal-width classes')) + ' · ' + jednotka + stredText), sez);
      } else {
        const klic = el('div', 'mapa-spojita'), pruh = el('div', 'mapa-pruh');
        const {vzorky} = skala;
        const pozice = (v) => (v - skala.min) / ((skala.max - skala.min) || 1) * 100;
        pruh.style.background = 'linear-gradient(90deg,' + Array.from({length:11}, (_, i) =>
          skala.barva(skala.min + (skala.max - skala.min) * i / 10) + ' ' + i * 10 + '%').join(',') + ')';
        const znacky = el('div', 'mapa-znacky');
        for (const v of vzorky) { const s = el('span', '', (v === skala.min && skala.dole ? '≤ ' : v === skala.max && skala.nahore ? '≥ ' : '') + cislo(v)); s.style.left = pozice(v) + '%'; znacky.append(s); }
        const ukazatel = el('i', 'mapa-pruh-ukazatel'); ukazatel.hidden = true;
        pruh.append(ukazatel);
        const stitek = el('span', 'mapa-pruh-stitek');
        pruh.addEventListener('pointermove', (ev) => {
          const bx = pruh.getBoundingClientRect(), p = Math.max(0, Math.min(1, (ev.clientX - bx.left) / bx.width));
          const v = skala.min + p * (skala.max - skala.min), d = (skala.max - skala.min) / 10;
          const zaDole = skala.dole && p <= .05, zaNahore = skala.nahore && p >= .95;
          const v0 = zaDole ? -Infinity : v - d / 2, v1 = zaNahore ? Infinity : v + d / 2;
          ukazatel.hidden = false; ukazatel.style.left = p * 100 + '%';
          const uvnitr = (e) => e && Number.isFinite(e.value) && e.value >= v0 && e.value <= v1;
          zvyrazni((kod) => uvnitr(stav.podleKodu.get(kod)));
          stitek.textContent = M.sJednotkou(zaDole ? '≤ ' + cislo(v1) : zaNahore ? '≥ ' + cislo(v0) : cislo(v0) + ' – ' + cislo(v1), jednotka) + L(' · států ', ' · countries: ') + stav.viditelne.filter(uvnitr).length;
        });
        pruh.addEventListener('pointerleave', () => { ukazatel.hidden = true; stitek.textContent = ''; zvyrazni(null); });
        klic.append(el('span', 'mapa-klic-nazev', L('Spojitá stupnice · ', 'Continuous scale · ') + jednotka + stredText), pruh, znacky, stitek);
        legenda.append(klic);
      }
      const pata = el('div', 'mapa-pata');
      pata.append(el('span', 'mapa-klic-chybi', L('Bez údaje', 'No data')));
      if (jeMimo) pata.append(el('span', 'mapa-klic-mimo globus-klic-mimo', L('Mimo výběr', 'Not in selection')));
      if (jeNesledovano) pata.append(el('span', 'mapa-klic-nesledovano globus-klic-nesledovano', L('Nesledovaný stát', 'Not covered')));
      const ne = document.createElement('a');
      ne.href = 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/';
      ne.textContent = L('Podklad · Natural Earth', 'Base map · Natural Earth');
      pata.append(ne);
      legenda.append(pata);
    }

    // --- Otáčení a přiblížení ---
    let animace = 0;
    const zastavAnimaci = () => { if (animace) cancelAnimationFrame(animace); animace = 0; };
    function natoc(lon, lat, k = pohled.k) {
      zastavAnimaci();
      if (omezPohyb) { pohled = {lon, lat, k}; omez(); prekresli(); return Promise.resolve(); }
      const z = {...pohled}, dl = zabal((lon - z.lon) * STUPEN) / STUPEN, t0 = performance.now();
      const doba = Math.min(900, 300 + Math.hypot(dl, lat - z.lat) * 5);
      return new Promise((hotovo) => {
        const krok = (t) => {
          const p = Math.min(1, (t - t0) / doba), e = p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
          pohled = {lon:z.lon + dl * e, lat:z.lat + (lat - z.lat) * e, k:z.k + (k - z.k) * e};
          omez(); snimek();
          animace = p < 1 ? requestAnimationFrame(krok) : 0;
          if (p >= 1) hotovo();
        };
        animace = requestAnimationFrame(krok);
      });
    }
    function priblizNa(k) { pohled.k = k; omez(); prekresli(); aktualizujOvladani(); }

    const ovladani = el('div', 'mapa-zoom');
    ovladani.setAttribute('role', 'toolbar');
    ovladani.setAttribute('aria-label', L('Přiblížení glóbu', 'Globe zoom'));
    const tlacitko = (text, popisek, akce) => {
      const b = el('button', '', text); b.type = 'button'; b.title = popisek; b.setAttribute('aria-label', popisek);
      b.onclick = akce; ovladani.append(b); return b;
    };
    const plus = tlacitko('+', L('Přiblížit', 'Zoom in'), () => priblizNa(pohled.k * 1.5));
    const minus = tlacitko('−', L('Oddálit', 'Zoom out'), () => priblizNa(pohled.k / 1.5));
    tlacitko('⟲', L('Výchozí pohled', 'Reset view'), () => natoc(VYCHOZI.lon, VYCHOZI.lat, VYCHOZI.k).then(aktualizujOvladani));
    rohy['vpravo-nahore'].append(ovladani);
    function aktualizujOvladani() {
      plus.disabled = pohled.k >= K_MAX - 1e-6; minus.disabled = pohled.k <= K_MIN + 1e-6;
      platno.classList.toggle('je-priblizena', pohled.k > 1.05);
    }
    for (const [nazev, lon, lat] of PREDVOLBY) {
      const b = el('button', 'globus-predvolba', nazev);
      b.type = 'button';
      b.onclick = () => natoc(lon, lat);
      natoceni.append(b);
    }

    // klávesnice na rámu glóbu
    obal.addEventListener('keydown', (ev) => {
      if (ev.target !== obal) return;
      const krok = (ev.shiftKey ? 30 : 10) / Math.sqrt(pohled.k);
      const posun = {ArrowLeft:[-krok, 0], ArrowRight:[krok, 0], ArrowUp:[0, krok], ArrowDown:[0, -krok]}[ev.key];
      if (posun) { zastavAnimaci(); pohled.lon += posun[0]; pohled.lat += posun[1]; omez(); snimek(); ukazStred(); }
      else if (ev.key === '+' || ev.key === '=') priblizNa(pohled.k * 1.4);
      else if (ev.key === '-') priblizNa(pohled.k / 1.4);
      else if (ev.key === '0' || ev.key === 'Home') natoc(VYCHOZI.lon, VYCHOZI.lat, VYCHOZI.k).then(aktualizujOvladani);
      else if (ev.key === 'Enter' && najety && vybraneKody.has(najety)) location.hash = odkaz(najety);
      else return;
      ev.preventDefault();
    });
    // po otočení klávesnicí ukáže stát uprostřed glóbu
    function ukazStred() {
      const kod = statNa(cx, cy);
      najed(kod);
      ukazBublinu(kod, cx, cy);
    }
    obal.addEventListener('blur', () => { bublina.skryj(); najed(null); });

    // kolečko
    platno.addEventListener('wheel', (ev) => {
      // kolečko dolů oddaluje jen k výchozí velikosti, dál posouvá stránku
      if (ev.deltaY > 0 && !ev.ctrlKey && pohled.k <= VYCHOZI.k) return;
      // nahoru se odrolovaná stránka nejdřív vrátí na začátek
      if (ev.deltaY < 0 && !ev.ctrlKey && !ev.metaKey && pohled.k <= VYCHOZI.k && scrollY > 0 && !document.fullscreenElement) return;
      const nk = Math.max(ev.ctrlKey ? K_MIN : Math.min(VYCHOZI.k, pohled.k), Math.min(K_MAX, pohled.k * Math.exp(-ev.deltaY * (ev.deltaMode ? .05 : .0018))));
      if (nk === pohled.k) return;
      ev.preventDefault();
      zastavAnimaci();
      priblizNa(nk);
    }, {passive:false});

    // tažení, setrvačnost a gesto dvěma prsty
    const ukazatele = new Map();
    let tah = null, posunuto = false, dotyk = false, rychlost = [0, 0], posledni = 0, setrvacnost = 0;
    const bod = (ev) => { const bx = platno.getBoundingClientRect(); return [ev.clientX - bx.left, ev.clientY - bx.top]; };
    platno.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      zastavAnimaci(); cancelAnimationFrame(setrvacnost); setrvacnost = 0;
      ukazatele.set(ev.pointerId, bod(ev));
      dotyk = ev.pointerType === 'touch';
      posunuto = false; rychlost = [0, 0]; posledni = performance.now();
      tah = {pohled:{...pohled}, body:new Map(ukazatele)};
    });
    platno.addEventListener('pointermove', (ev) => {
      if (!tah || !ukazatele.has(ev.pointerId)) {
        if (ev.pointerType === 'touch') return;
        const [x, y] = bod(ev), kod = statNa(x, y);
        najed(kod);
        platno.style.cursor = kod && vybraneKody.has(kod) ? 'pointer' : '';
        ukazBublinu(kod, x, y);
        return;
      }
      const pred = ukazatele.get(ev.pointerId);
      ukazatele.set(ev.pointerId, bod(ev));
      const pp = [...ukazatele.values()], pz = [...tah.body.values()];
      if (pp.length >= 2 && pz.length >= 2) {
        const d0 = Math.hypot(pz[0][0] - pz[1][0], pz[0][1] - pz[1][1]) || 1, d1 = Math.hypot(pp[0][0] - pp[1][0], pp[0][1] - pp[1][1]);
        pohled.k = tah.pohled.k * d1 / d0;
        posunuto = true;
      } else {
        const a = tah.body.get(ev.pointerId), b = ukazatele.get(ev.pointerId);
        if (!a) return;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (!posunuto && Math.hypot(dx, dy) < 4) return;
        if (!posunuto) { try { platno.setPointerCapture(ev.pointerId); } catch {} bublina.skryj(); najed(null); }
        posunuto = true;
        const naStupen = 1 / (R0 * tah.pohled.k) / STUPEN;
        pohled.lon = tah.pohled.lon - dx * naStupen;
        pohled.lat = tah.pohled.lat + dy * naStupen;
        const ted = performance.now(), dt = Math.max(1, ted - posledni);
        rychlost = [-(b[0] - pred[0]) * naStupen / dt, (b[1] - pred[1]) * naStupen / dt];
        posledni = ted;
      }
      platno.classList.add('je-tazena');
      omez(); prekresli();
    });
    const konecTahu = (ev) => {
      if (!ukazatele.delete(ev.pointerId)) return;
      tah = ukazatele.size ? {pohled:{...pohled}, body:new Map(ukazatele)} : null;
      platno.classList.remove('je-tazena');
      aktualizujOvladani();
      if (tah || !posunuto || omezPohyb || performance.now() - posledni > 80) return;
      // setrvačnost: rychlost ve stupních za ms, útlum za snímek
      let [vl, vf] = rychlost, cas = performance.now();
      const krok = (t) => {
        const dt = Math.min(40, t - cas); cas = t;
        pohled.lon += vl * dt; pohled.lat += vf * dt;
        const utlum = Math.pow(.93, dt / 16.7); vl *= utlum; vf *= utlum;
        omez(); snimek();
        setrvacnost = Math.hypot(vl, vf) > .002 ? requestAnimationFrame(krok) : 0;
      };
      if (Math.hypot(vl, vf) > .01) setrvacnost = requestAnimationFrame(krok);
    };
    platno.addEventListener('pointerup', konecTahu);
    platno.addEventListener('pointercancel', konecTahu);
    platno.addEventListener('pointerleave', (ev) => { if (!tah) { bublina.skryj(); najed(null); } else if (ev.pointerType !== 'mouse') konecTahu(ev); });
    platno.addEventListener('click', (ev) => {
      if (posunuto) { posunuto = false; return; }
      const [x, y] = bod(ev), kod = statNa(x, y);
      const vybran = kod && vybraneKody.has(kod);
      if (dotyk) { najed(kod); ukazBublinu(kod, x, y); }
      if (!vybran) return;
      const pred = location.hash;
      location.hash = odkaz(kod);
      if (dotyk && location.hash !== pred) klepnuty = {kod, x, y};
    });

    // seznam států: jedna zarážka tabulátoru, šipky mezi státy, fokus natočí glóbus
    seznam.addEventListener('keydown', (ev) => {
      const a = ev.target.closest('a[data-geo]');
      if (!a) return;
      const vsechny = [...seznam.querySelectorAll('a[data-geo]')], i = vsechny.indexOf(a);
      const j = {ArrowDown:i + 1, ArrowRight:i + 1, ArrowUp:i - 1, ArrowLeft:i - 1, Home:0, End:vsechny.length - 1}[ev.key];
      if (j == null) return;
      ev.preventDefault();
      const cil = vsechny[Math.max(0, Math.min(vsechny.length - 1, j))];
      a.tabIndex = -1; cil.tabIndex = 0; cil.focus();
    });
    seznam.addEventListener('focusin', (ev) => {
      const a = ev.target.closest('a[data-geo]'), st = a && data.podleKodu.get(a.dataset.geo);
      if (!st) return;
      aktivniOdkaz = st.kod;
      for (const b of seznam.querySelectorAll('a[tabindex="0"]')) if (b !== a) b.tabIndex = -1;
      a.tabIndex = 0;
      najed(st.kod);
      const ukaz = () => { const p = promitni(st); if (a === document.activeElement) ukazBublinu(st.kod, p.x, p.y); };
      const p = promitni(st);
      if (p.z > .55 && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) ukaz();
      else { bublina.skryj(); natoc(st.lon, Math.max(-60, Math.min(70, st.lat))).then(ukaz); }
    });
    seznam.addEventListener('focusout', () => { bublina.skryj(); najed(null); });

    // --- Přehrávání ---
    let zastavPrehravani = null;
    const zapisRok = () => { if (String(rok) !== String(ctx.year)) location.hash = href({rok:String(rok)}); };
    posuvnik.addEventListener('input', () => { zastav(false); obarvi(roky[Number(posuvnik.value)]); });
    posuvnik.addEventListener('change', () => zapisRok());
    function zastav(zapsat) {
      if (!zastavPrehravani) return;
      zastavPrehravani(); zastavPrehravani = null;
      prehrat.textContent = L('Přehrát', 'Play'); prehrat.removeAttribute('aria-pressed');
      if (zapsat) zapisRok();
    }
    prehrat.onclick = () => {
      if (zastavPrehravani) { zastav(true); return; }
      prehrat.textContent = L('Zastavit', 'Stop'); prehrat.setAttribute('aria-pressed', 'true');
      zastavPrehravani = S.prehravej(roky, rok, 900, (r) => {
        if (!platno.isConnected) { znic(); return; }
        obarvi(r);
      }, () => { zastavPrehravani = null; if (platno.isConnected) { prehrat.textContent = L('Přehrát', 'Play'); prehrat.removeAttribute('aria-pressed'); zapisRok(); } });
    };

    // --- Zničení ---
    let sledovac = null, znicena = false;
    function znic() {
      if (znicena) return;
      znicena = true;
      zastavPrehravani?.(); zastavPrehravani = null;
      zastavAnimaci(); cancelAnimationFrame(setrvacnost); cancelAnimationFrame(pozadavek);
      sledovac?.disconnect(); sledovac = null;
      bublina.skryj();
      if (zniceniPanelu.get(panel) === znic) zniceniPanelu.delete(panel);
    }
    zniceniPanelu.set(panel, znic);

    rozmery();
    aktualizujOvladani();
    obarvi(ctx.year);
    snimek();
    ctx.csvButton(csvRadky, [L('globus', 'globe'), item.code, ctx.year].join('-'));
    const png = el('button', 'visual-download', L('PNG glóbu', 'Globe PNG'));
    png.type = 'button';
    png.onclick = () => {
      snimek();
      platno.toBlob((b) => {
        if (!b) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = [L('globus', 'globe'), item.code, rok].join('-') + '.png';
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }, 'image/png');
    };
    panel.append(png);

    if (ctx.focusedGeo) seznam.querySelector('a[data-geo="' + ctx.focusedGeo + '"]')?.focus({preventScroll:true});
    if (klepnuty) { najed(klepnuty.kod); ukazBublinu(klepnuty.kod, klepnuty.x, klepnuty.y); klepnuty = null; }

    // změna šířky: jen přepočítat plátno
    sledovac = new ResizeObserver(() => {
      if (!plocha.isConnected) { znic(); return; }
      const w = plocha.clientWidth;
      if (w && Math.abs(w - W) > 8) { rozmery(); prekresli(); }
    });
    sledovac.observe(plocha);
  }

  S.registruj({
    id:'mapa-globus', rodina:'mapa', nazev:L('Glóbus', 'Globe'), poradi:30, filtr:true, vsechnyRoky:true, kresli,
    ikona:'M11 1.5a8 8 0 1 0 .01 0 M3 9.5h16 M11 1.5c-3 2.4-3 13.6 0 16 M11 1.5c3 2.4 3 13.6 0 16',
    metoda:L('Glóbus ukazuje Zemi v ortografické projekci, tedy tak, jak ji vidíme z velké dálky: plochy u okraje jsou zkrácené, uprostřed nezkreslené. ', 'The globe shows the Earth in an orthographic projection, as seen from a great distance: areas near the edge are foreshortened, areas in the centre are not distorted. ') +
      L('Barva státu odpovídá hodnotě na stejné stupnici jako mapa hodnot (spojitá, kvantilové nebo stejně široké třídy, volitelný střed v nule nebo mediánu EU27). ', 'The colour of a country shows its value on the same scale as the map of values (continuous, quantile or equal-width classes, with an optional midpoint at zero or the EU27 median). ') +
      L('Tažením glóbus otočíš, kolečkem nebo dvěma prsty přiblížíš, na klávesnici otáčejí šipky. Najetím zobrazíš hodnotu a pořadí, kliknutím stát vybereš ke srovnání. ', 'Drag to rotate the globe, zoom with the wheel or two fingers, or rotate with the arrow keys. Hover to see the value and rank, click a country to select it for comparison. ') +
      L('Šrafování znamená chybějící údaj, šedá stát mimo výběr filtrů. Posuvník a tlačítko Přehrát ukazují jiné roky. Hranice: Natural Earth 1:50m, zjednodušené na zhruba 8 km.', 'Hatching means missing data, grey means a country outside the filter selection. The slider and the Play button show other years. Borders: Natural Earth 1:50m, simplified to about 8 km.')
  });
})();
