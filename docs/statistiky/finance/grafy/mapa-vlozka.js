'use strict';

// Rozšíření mapy hodnot: vložená mapa Evropy ve výřezu Svět.
// Jen v samostatném zobrazení (rezim 'pohled') a na šířku aspoň 700 px. Vložka leží
// vlevo nahoře pod lištou nad severním Pacifikem (vlevo dole je legenda,
// vpravo dole Austrálie), přebírá výplně hlavní mapy při každém přebarvení a kliknutím přiblíží mapu na Evropu.
// Když se nevejde vedle legendy nebo detailu, grafy/mapa-rozvrzeni.js ji skryje (třída je-v-ceste).
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {L} = StatJazyk;
  const NS = 'http://www.w3.org/2000/svg';

  // Obdélník obrysu v souřadnicích podkladu (cache podle prvku podkladu).
  const obdelniky = new WeakMap();
  function obdelnik(f) {
    if (!obdelniky.has(f)) {
      const c = (f.path || '').match(/-?\d+(?:\.\d+)?/g) || [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i + 1 < c.length; i += 2) {
        const x = +c[i], y = +c[i + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      obdelniky.set(f, [x0, y0, x1, y1]);
    }
    return obdelniky.get(f);
  }

  M.rozsir({id:'vlozka-evropa', poradi:40, init(api) {
    const box = M.vyrezy.evropa.box;
    if (api.rezim !== 'pohled' || api.W < 700 || api.vyrez !== 'svet' || !box) return;

    // ~17 % šířky, ale nejvýš 34 % výšky mapy, aby nízká mapa nezmizela pod vložkou
    const sirka = Math.round(Math.min(api.W * .17, api.H * .34 * box[2] / box[3])), vyska = Math.round(sirka * box[3] / box[2]);
    if (sirka < 140) return;
    const vlozka = S.html('div', 'mapa-vlozka');
    vlozka.tabIndex = 0;
    vlozka.setAttribute('role', 'button');
    vlozka.setAttribute('aria-label', L('Evropa zvětšeně · kliknutím přiblížíš mapu na Evropu', 'Enlarged view of Europe · click to zoom the map to Europe'));
    vlozka.title = L('Přiblížit na Evropu', 'Zoom to Europe');
    vlozka.style.width = sirka + 'px';

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mapa-vlozka-svg');
    svg.setAttribute('viewBox', box.join(' '));
    svg.setAttribute('width', sirka);
    svg.setAttribute('height', vyska);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');

    // vlastní šrafa „bez údaje“ (šrafa hlavní mapy se mění s jejím přiblížením)
    const idSrafy = api.platno.id('vlozka-srafa');
    const defs = document.createElementNS(NS, 'defs');
    const s = 1.6;
    defs.innerHTML = '<pattern id="' + idSrafy + '" width="' + s + '" height="' + s + '" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">' +
      '<rect width="' + s + '" height="' + s + '" fill="#f4f6fb"/><path d="M0 0V' + s + '" stroke="#71839c" stroke-width="' + (s * .45) + '"/></pattern>';
    const more = document.createElementNS(NS, 'rect');
    more.setAttribute('class', 'mapa-vlozka-more');
    for (const [k, v] of Object.entries({x:box[0] - 50, y:box[1] - 50, width:box[2] + 100, height:box[3] + 100})) more.setAttribute(k, v);
    const zeme = document.createElementNS(NS, 'g'), tecky = document.createElementNS(NS, 'g');
    svg.append(defs, more, zeme, tecky);

    // jen státy, jejichž obrys zasahuje do výřezu Evropy
    const [bx0, by0] = box, bx1 = box[0] + box[2], by1 = box[1] + box[3];
    const kopie = [];
    for (const [kod, z] of api.prvky) {
      if (!z.f.path) continue;
      const [x0, y0, x1, y1] = obdelnik(z.f);
      if (x1 < bx0 || x0 > bx1 || y1 < by0 || y0 > by1) continue;
      const g = document.createElementNS(NS, 'g');
      const tvar = document.createElementNS(NS, 'path');
      tvar.setAttribute('d', z.f.path);
      tvar.setAttribute('fill-rule', 'evenodd');
      g.append(tvar);
      zeme.append(g);
      let tecka = null;
      if (z.f.maly && z.vybrany) {
        tecka = document.createElementNS(NS, 'circle');
        tecka.setAttribute('cx', z.f.point[0]); tecka.setAttribute('cy', z.f.point[1]); tecka.setAttribute('r', 1.5);
        tecka.setAttribute('class', 'mapa-vlozka-tecka');
        tecky.append(tecka);
      }
      kopie.push({kod, z, g, tvar, tecka});
    }

    function prebarvi() {
      for (const {z, g, tvar, tecka} of kopie) {
        const fill = z.tvar.getAttribute('fill');
        const vypln = fill && fill.startsWith('url(') ? 'url(#' + idSrafy + ')' : fill;
        tvar.setAttribute('class', z.tvar.getAttribute('class') || 'mapa-stat');
        if (vypln) tvar.setAttribute('fill', vypln); else tvar.removeAttribute('fill');
        g.setAttribute('class', z.odkaz?.getAttribute('class') || '');
        if (tecka) {
          if (vypln) tecka.setAttribute('fill', vypln);
          tecka.setAttribute('class', 'mapa-vlozka-tecka ' + (z.odkaz?.getAttribute('class') || ''));
        }
      }
    }

    // vložka zmizí, když je hlavní mapa přiblížená (Evropa je pak vidět přímo)
    const vychoziK = api.platno.vychozi.k;
    const umisteni = (t) => { vlozka.hidden = t.k > vychoziK * 1.5; };
    const priblizNaEvropu = () => api.platno.prilozNa(box);
    vlozka.addEventListener('click', priblizNaEvropu);
    vlozka.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault(); ev.stopPropagation();
      priblizNaEvropu();
    });

    vlozka.append(svg, S.html('span', 'mapa-vlozka-nazev', L('Evropa', 'Europe')));
    api.pridejNaMapu(vlozka, 'vlevo-nahore');
    prebarvi();
    umisteni(api.platno.t);
    const odhlas = [api.on('obarveno', prebarvi), api.on('umisteni', umisteni)];
    return () => { odhlas.forEach((f) => f()); vlozka.remove(); };
  }});
})();
