'use strict';

// Detail státu na mapě hodnot (rozšíření StatGrafy.mapa, jen v samostatném pohledu #mapa).
//
// Klik nebo Enter na stát otevře panel s detailem: hodnota za zobrazený rok, pořadí,
// rozdíl proti mediánu EU27 a proti prvnímu státu, vývoj ve všech letech (sparkline),
// poznámka k údaji a odkazy na kartu státu, časové řady a rozpočtovou knihu.
// Na širokém displeji je panel vysouvací lišta vpravo přes mapu, na úzkém spodní list.
//
// Vybraný stát se na mapě zvýrazní silným obrysem a zapíše se do adresy jako
// `mapa-detail=XX` (bez překreslení). Otevření panelu je krok historie, takže ho zavře
// i tlačítko Zpět. Otevřením takové adresy se panel obnoví. Esc nebo tlačítko Zavřít panel zavře a vrátí fokus na stát.
// Při změně roku (posuvník, přehrávání) se obsah panelu přepočítá.
//
// V režimu 'graf' (mapa uvnitř Srovnání) rozšíření nic nedělá: klik na stát dál
// vybírá stát ke srovnání.
//
// Háček pro ostatní rozšíření (nastaví se při init, při zničení mapy se odebere):
//   StatGrafy.mapa.otevriDetail?.(kod, {fokus = true} = {}) → true, když se panel otevřel
//   StatGrafy.mapa.zavriDetail?.()
//   Příklad (hledání státu): if (StatGrafy.mapa.otevriDetail?.('CZ')) pole.value = '';
(() => {
  const S = StatGrafy, M = StatGrafy.mapa;
  const {english, L, locale, jednotkaCs} = StatJazyk;
  const PARAM = 'mapa-detail';
  // Fokus přenesený přes překreslení (např. po „Nastavit jako první stát“).
  let fokusPoPrekresleni = false;

  const vlajka = (kod) => {
    const k = {EL:'GR', UK:'GB'}[kod] || kod;
    return /^[A-Z]{2}$/.test(k) ? String.fromCodePoint(...[...k].map((c) => 0x1F1E6 + c.charCodeAt(0) - 65)) : '';
  };
  const parametrAdresy = () => {
    const h = location.hash.slice(1);
    return h.includes('=') ? new URLSearchParams(h).get(PARAM) : null;
  };

  M.rozsir({id:'detail-statu', poradi:30, init(api) {
    if (api.rezim !== 'pohled') return;
    const {ctx, item, deps, svg, prvky} = api;
    const el = S.html;
    const procenta = !item.unit || item.unit.startsWith('%');
    const poradova = english && jednotkaCs(item) === 'pořadí'; // „+31 places“, vyšší číslo je horší místo
    const jednotkaRozdilu = procenta ? L('p. b.', 'pp') : poradova ? 'places' : item.unit;
    const prvni = ctx.primary.country, druhy = ctx.peer || null;
    const kodOdkazu = (kod) => kod === prvni.code ? druhy?.code : kod;

    // --- Data ---
    const radkyRoku = (r) => String(r) === String(ctx.year) ? ctx.rows : ctx.series?.get(r)?.rows;
    const zaznam = (r, kod) => (radkyRoku(r) || []).find((e) => e.country.code === kod) || null;
    const medianRoku = (r) => ctx.series?.get(r)?.median ?? (String(r) === String(api.rok()) ? api.stav()?.median : null);
    const fmtRozdil = (d) => {
      const a = Math.abs(d);
      const f = new Intl.NumberFormat(locale, a > 0 && a < 1 ? {maximumSignificantDigits:2} : {maximumFractionDigits:1});
      return M.sJednotkou((d > 0 ? '+' : d < 0 ? '−' : '±') + f.format(a), poradova && a === 1 ? 'place' : jednotkaRozdilu);
    };

    // --- Kostra panelu ---
    const idNadpisu = 'mapa-detail-nadpis-' + Math.random().toString(36).slice(2, 8);
    const panel = el('aside', 'mapa-detail');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', idNadpisu);
    panel.hidden = true;
    const hlava = el('div', 'mapa-detail-hlava');
    const nadtitul = el('p', 'mapa-detail-nadtitul');
    const nadpis = el('h3', 'mapa-detail-nazev');
    nadpis.id = idNadpisu;
    nadpis.tabIndex = -1;
    const zavrit = el('button', 'mapa-detail-zavrit');
    zavrit.type = 'button';
    zavrit.setAttribute('aria-label', L('Zavřít detail státu', 'Close country details'));
    zavrit.title = L('Zavřít (Esc)', 'Close (Esc)');
    zavrit.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    hlava.append(el('div', 'mapa-detail-titul'), zavrit);
    hlava.firstChild.append(nadtitul, nadpis);
    const telo = el('div', 'mapa-detail-telo');
    panel.append(hlava, telo);
    // Panel visí v ploše mapy (ne v rámu s overflow:hidden), aby u nízké mapy mohl přesáhnout pod ni.
    if (getComputedStyle(api.plocha).position === 'static') api.plocha.style.position = 'relative';
    api.plocha.style.setProperty('--mapa-detail-vyska', api.H + 'px');
    api.plocha.append(panel);

    let kod = null;

    function zvyrazniNaMape() {
      for (const a of svg.querySelectorAll('a.mapa-detail-vybrany')) a.classList.remove('mapa-detail-vybrany');
      if (!kod) return;
      for (const a of svg.querySelectorAll('a[data-kod="' + kod + '"]')) a.classList.add('mapa-detail-vybrany');
    }
    function doPopredi() {
      // obrys nesmí překrýt sousední státy; přesun jen když stát nemá fokus
      const a = prvky.get(kod)?.odkaz;
      if (a && a.parentNode && a !== a.parentNode.lastChild && !a.contains(document.activeElement)) a.parentNode.append(a);
    }
    function zapisAdresu() {
      try { history.replaceState(history.state, '', api.href({[PARAM]:kod})); } catch {}
    }
    // Krok historie, který panel otevřel: Zpět z něj panel jen zavře (bez překreslení mapy),
    // s rokem a přiblížením, jaké jsou právě teď.
    const vlastniKrok = () => Boolean(history.state?.mapaDetail);
    let zapsanyKrok = vlastniKrok(), vracim = false;
    function bezDetailu(adresa) {
      const p = new URLSearchParams(new URL(adresa, location.href).hash.slice(1)), detail = p.get(PARAM);
      p.delete(PARAM);
      const cela = p.toString();
      p.delete('mapa-pohled'); p.delete('rok');
      if (p.get('vyrez') === api.vyrez) p.delete('vyrez');
      return {detail, cela, zaklad:p.toString()};
    }
    let posunPred = 0;
    const predKrokem = () => { posunPred = scrollY; };
    window.addEventListener('popstate', predKrokem);
    const zpet = (ev) => {
      if (!zapsanyKrok) return;
      const stara = bezDetailu(ev.oldURL), nova = bezDetailu(ev.newURL);
      if (!stara.detail || nova.detail || (!vracim && stara.zaklad !== nova.zaklad)) return;
      zapsanyKrok = false;
      // Prohlížeč s krokem zpět vrátil i posun z doby otevření; stránka má zůstat, kde je.
      history.replaceState({...history.state, posun:Math.round(posunPred)}, '', '#' + stara.cela);
      zavri({adresa:false, vratFokus:vracim});
      scrollTo({top:posunPred, behavior:'instant'});
      vracim = false;
      return true;
    };
    // Volá ho posluchač hashchange ve finance.js; true = krok jen zavřel panel, mapa se nekreslí znovu.
    M.zpetZDetailu = zpet;

    // --- Sparkline ---
    function sparkline(nazev) {
      const roky = api.roky;
      const body = roky.map((r) => ({r, v:zaznam(r, kod)?.value ?? null, m:medianRoku(r)}));
      const platne = body.filter((b) => Number.isFinite(b.v));
      const obal = el('figure', 'mapa-detail-vyvoj');
      const popis = el('figcaption', 'mapa-detail-popis');
      popis.append(el('span', '', L('Vývoj ', 'Trend ') + roky[0] + '–' + roky.at(-1)));
      const legenda = el('span', 'mapa-detail-klic');
      legenda.append(el('i', 'je-stat'), document.createTextNode(nazev), el('i', 'je-median'), document.createTextNode(L('medián EU27', 'EU27 median')));
      popis.append(legenda);
      obal.append(popis);
      if (platne.length < 2 || roky.length < 2) {
        obal.append(el('p', 'mapa-detail-tichy', platne.length ? L('Údaj je jen za jeden rok.', 'Data are available for one year only.') : L('Za žádný rok není údaj.', 'There are no data for any year.')));
        return obal;
      }
      const W = 288, H = 94, ol = 4, op = 4, oh = 18, od = 16;
      const vse = [...platne.map((b) => b.v), ...body.map((b) => b.m).filter(Number.isFinite)];
      let min = Math.min(...vse), max = Math.max(...vse);
      if (min === max) { min -= 1; max += 1; }
      const x = (i) => ol + (W - ol - op) * i / (roky.length - 1);
      const y = (v) => oh + (H - oh - od) * (1 - (v - min) / (max - min));
      const cesta = (klic) => {
        let d = '', kreslim = false;
        body.forEach((b, i) => {
          if (!Number.isFinite(b[klic])) { kreslim = false; return; }
          d += (kreslim ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(b[klic]).toFixed(1);
          kreslim = true;
        });
        return d;
      };
      const iAktualni = roky.findIndex((r) => String(r) === String(api.rok()));
      const s = S.svg('svg', {class:'mapa-detail-spark', viewBox:'0 0 ' + W + ' ' + H, width:W, height:H, tabindex:0, role:'group',
        'aria-label':L('Vývoj: ', 'Trend: ') + nazev + ', ' + roky[0] + '–' + roky.at(-1) +
          L('. Šipkami vlevo a vpravo procházej roky.', '. Use the left and right arrow keys to move through the years.'),
        'aria-describedby':idNadpisu + '-cteni', 'data-fokus':'spark'});
      if (min < 0 && max > 0) s.append(S.svg('line', {class:'mapa-detail-nula', x1:ol, x2:W - op, y1:y(0), y2:y(0)}));
      s.append(S.svg('line', {class:'mapa-detail-osa', x1:ol, x2:W - op, y1:H - od + 3, y2:H - od + 3}));
      if (iAktualni >= 0) s.append(S.svg('line', {class:'mapa-detail-letos', x1:x(iAktualni), x2:x(iAktualni), y1:12, y2:H - od + 3}));
      s.append(S.svg('path', {class:'mapa-detail-median', d:cesta('m')}), S.svg('path', {class:'mapa-detail-cara', d:cesta('v')}));
      // body v osamocených letech (bez sousedů by čára nebyla vidět)
      body.forEach((b, i) => {
        if (Number.isFinite(b.v) && !Number.isFinite(body[i - 1]?.v) && !Number.isFinite(body[i + 1]?.v))
          s.append(S.svg('circle', {class:'mapa-detail-samotny', cx:x(i), cy:y(b.v), r:1.8}));
      });
      const popisRoku = S.svg('g', {class:'mapa-detail-roky', 'aria-hidden':'true'});
      popisRoku.append(S.svg('text', {x:ol, y:H - 2}, String(roky[0])), S.svg('text', {x:W - op, y:H - 2, 'text-anchor':'end'}, String(roky.at(-1))));
      if (iAktualni >= 0) {
        // zobrazený rok nad svislou značkou
        const xa = x(iAktualni), kotva = xa - ol < 16 ? 'start' : W - op - xa < 16 ? 'end' : 'middle';
        popisRoku.append(S.svg('text', {x:xa, y:9, 'text-anchor':kotva, class:'je-letos'}, String(roky[iAktualni])));
      }
      s.append(popisRoku);
      if (iAktualni >= 0 && Number.isFinite(body[iAktualni].v))
        s.append(S.svg('circle', {class:'mapa-detail-letos-bod', cx:x(iAktualni), cy:y(body[iAktualni].v), r:4}));
      const kurzor = S.svg('g', {class:'mapa-detail-kurzor', visibility:'hidden'});
      const kLinka = S.svg('line', {y1:oh - 4, y2:H - od + 3}), kBod = S.svg('circle', {r:3.4});
      kurzor.append(kLinka, kBod);
      s.append(kurzor);

      const cteni = el('p', 'mapa-detail-cteni');
      cteni.id = idNadpisu + '-cteni';
      cteni.setAttribute('aria-live', 'polite');
      const textRoku = (i) => {
        const b = body[i];
        return b.r + ': ' + (Number.isFinite(b.v) ? deps.chartValue(b.v, item) : L('bez údaje', 'no data')) +
          (Number.isFinite(b.m) ? L(' · medián EU27 ', ' · EU27 median ') + deps.chartValue(b.m, item) : '');
      };
      let vybrany = null;
      const ukaz = (i) => {
        vybrany = i;
        if (i == null) { kurzor.setAttribute('visibility', 'hidden'); cteni.textContent = iAktualni >= 0 ? textRoku(iAktualni) : ''; return; }
        kurzor.setAttribute('visibility', 'visible');
        kLinka.setAttribute('x1', x(i)); kLinka.setAttribute('x2', x(i));
        const v = body[i].v;
        kBod.setAttribute('cx', x(i)); kBod.setAttribute('cy', Number.isFinite(v) ? y(v) : -20);
        cteni.textContent = textRoku(i);
      };
      const zUkazatele = (ev) => {
        const bx = s.getBoundingClientRect();
        const px = (ev.clientX - bx.left) * W / bx.width;
        return Math.max(0, Math.min(roky.length - 1, Math.round((px - ol) / ((W - ol - op) / (roky.length - 1)))));
      };
      s.addEventListener('pointermove', (ev) => ukaz(zUkazatele(ev)));
      s.addEventListener('pointerdown', (ev) => ukaz(zUkazatele(ev)));
      s.addEventListener('pointerleave', () => { if (document.activeElement !== s) ukaz(null); });
      s.addEventListener('focus', () => ukaz(vybrany ?? Math.max(0, iAktualni)));
      s.addEventListener('blur', () => ukaz(null));
      s.addEventListener('keydown', (ev) => {
        const krok = {ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1}[ev.key];
        let i = vybrany ?? Math.max(0, iAktualni);
        if (krok) i = Math.max(0, Math.min(roky.length - 1, i + krok));
        else if (ev.key === 'Home') i = 0;
        else if (ev.key === 'End') i = roky.length - 1;
        else return;
        ev.preventDefault();
        ukaz(i);
      });
      obal.append(s, cteni);
      ukaz(null);
      return obal;
    }

    // --- Obsah panelu ---
    function radek(nazev, hodnota, trida) {
      const r = el('div', 'mapa-detail-radek' + (trida ? ' ' + trida : ''));
      r.append(el('dt', '', nazev));
      const dd = el('dd', 'mono');
      if (hodnota instanceof Node) dd.append(hodnota); else dd.textContent = hodnota;
      r.append(dd);
      return r;
    }
    function rozdil(d, proti) {
      if (!Number.isFinite(d)) return '—';
      const f = document.createDocumentFragment();
      f.append(el('span', 'mapa-detail-znamenko ' + (d > 0 ? 'je-nad' : d < 0 ? 'je-pod' : 'je-rovno'), fmtRozdil(d)));
      if (poradova) f.append(el('small', '', (d > 0 ? 'ranked lower than ' : d < 0 ? 'ranked higher than ' : 'ranked the same as ') + proti));
      else f.append(el('small', '', (d > 0 ? L('vyšší než ', 'higher than ') : d < 0 ? L('nižší než ', 'lower than ') : L('stejně jako ', 'the same as ')) + proti));
      return f;
    }
    function tlacitko(text, akce, klic) {
      const b = el('button', 'mapa-detail-akce', text);
      b.type = 'button';
      b.dataset.fokus = klic;
      b.addEventListener('click', akce);
      return b;
    }
    function odkaz(text, adresa, klic, popis) {
      const a = el('a', 'mapa-detail-odkaz');
      a.href = adresa;
      a.dataset.fokus = klic;
      a.append(el('span', '', text));
      if (popis) a.append(el('small', '', popis));
      return a;
    }
    function prejdi(zmeny) {
      fokusPoPrekresleni = true;
      location.hash = api.href({...zmeny, [PARAM]:kod});
    }
    function adresaKarty() {
      const zaklad = document.getElementById('cards-link');
      const url = new URL(zaklad ? zaklad.href : '../staty/', location.href);
      const p = new URLSearchParams({stat:kod});
      if (kod !== prvni.code) p.set('porovnat', prvni.code);
      p.set('rok', String(api.rok()));
      url.hash = p.toString();
      return url.href;
    }

    function vykresli() {
      if (!kod) return;
      const fokusKlic = panel.contains(document.activeElement) ? document.activeElement.dataset?.fokus ||
        (document.activeElement === nadpis ? 'nadpis' : null) : null;
      const stav = api.stav(), rok = api.rok();
      const e = stav?.podleKodu.get(kod) || zaznam(rok, kod);
      const zeme = e?.country || ctx.rows.find((x) => x.country.code === kod)?.country;
      const nazev = zeme?.name || kod;
      const v = e?.value;
      const maHodnotu = Number.isFinite(v);

      nadtitul.textContent = L('Detail státu · ', 'Country details · ') + rok;
      nadpis.replaceChildren();
      const f = vlajka(kod);
      if (f) {
        const v = el('span', 'mapa-detail-vlajka', f);
        v.setAttribute('aria-hidden', 'true');
        nadpis.append(v);
      }
      nadpis.append(document.createTextNode(nazev));

      const obsah = [];
      const hodnota = el('div', 'mapa-detail-hodnota');
      hodnota.append(el('strong', 'mono', maHodnotu ? deps.chartValue(v, item) : L('bez údaje', 'no data')),
        el('span', '', item.name + (procenta ? ' · ' + (item.unit || '%') : '') + ' · ' + rok));
      obsah.push(hodnota);

      const cisla = el('dl', 'mapa-detail-cisla');
      const poradi = stav?.poradi.get(kod);
      cisla.append(radek(L('Pořadí', 'Rank'), poradi ? poradi + L('. z ', ' of ') + stav.pocet : '—'));
      const median = stav?.median;
      cisla.append(radek(L('Proti mediánu EU27', 'vs EU27 median'), maHodnotu && Number.isFinite(median) ? rozdil(v - median, L('medián', 'the median')) : '—'));
      if (Number.isFinite(median)) cisla.lastChild.title = L('Medián EU27 ', 'EU27 median ') + deps.chartValue(median, item);
      if (kod !== prvni.code) {
        const vp = stav?.podleKodu.get(prvni.code)?.value;
        cisla.append(radek(L('Proti státu ', 'vs ') + prvni.name, maHodnotu && Number.isFinite(vp) ? rozdil(v - vp, prvni.name) : '—'));
        if (Number.isFinite(vp)) cisla.lastChild.title = prvni.name + ' ' + deps.chartValue(vp, item);
      }
      obsah.push(cisla);

      obsah.push(sparkline(nazev));

      if (e?.note) obsah.push(el('p', 'mapa-detail-poznamka', e.note));
      const zdroj = e?.source || e?.zdroj;
      if (zdroj) {
        const p = el('p', 'mapa-detail-zdroj', L('Zdroj: ', 'Source: '));
        if (typeof zdroj === 'object' && zdroj.url) {
          const a = el('a', '', zdroj.name || zdroj.nazev || zdroj.url); a.href = zdroj.url; p.append(a);
        } else p.append(String(zdroj));
        obsah.push(p);
      }

      const akce = el('div', 'mapa-detail-tlacitka');
      if (kod === prvni.code) {
        akce.append(el('p', 'mapa-detail-tichy', L('Toto je první vybraný stát.', 'This is the first selected country.')));
      } else {
        const jeDruhy = kod === druhy?.code;
        const srovnani = tlacitko(jeDruhy ? L('Zrušit srovnání', 'Remove from comparison') : L('Porovnat s vybraným', 'Compare with selected'),
          () => prejdi({porovnat:jeDruhy ? null : kodOdkazu(kod), rok:String(api.rok())}), 'porovnat');
        srovnani.title = jeDruhy ? L('Srovnávat ' + prvni.name + ' znovu s mediánem EU27', 'Compare ' + prvni.name + ' with the EU27 median again') : L('Srovnat ' + nazev + ' se státem ' + prvni.name, 'Compare ' + nazev + ' with ' + prvni.name);
        if (jeDruhy) akce.append(el('p', 'mapa-detail-tichy mapa-detail-cely', L('Stát je vybraný ke srovnání se státem ', 'This country is selected for comparison with ') + prvni.name + '.'));
        const prvniTl = tlacitko(L('Nastavit jako první stát', 'Set as first country'), () => prejdi({stat:kod, porovnat:kod === druhy?.code ? null : druhy?.code || null,
          rok:String(api.rok())}), 'prvni');
        prvniTl.classList.add('je-druhotne');
        akce.append(srovnani, prvniTl);
      }
      obsah.push(akce);

      const odkazy = el('nav', 'mapa-detail-odkazy');
      odkazy.setAttribute('aria-label', L('Další pohledy na ', 'Other views of ') + nazev);
      odkazy.append(
        odkaz(L('Karta státu', 'Country profile'), adresaKarty(), 'karta', L('všechny ukazatele', 'all indicators')),
        odkaz(L('Časové řady', 'Time series'), api.href({zobrazeni:'vyvoj', porovnat:kod === prvni.code ? druhy?.code || null : kod, [PARAM]:null}), 'vyvoj',
          kod === prvni.code ? L('od roku ', 'since ') + api.roky[0] : L('proti státu ', 'compared with ') + prvni.name),
        odkaz(L('Rozpočtová kniha', 'Budget book'), '#zobrazeni=kniha&stat=' + encodeURIComponent(kod) + '&rok=' + encodeURIComponent(rok), 'kniha', L('příjmy a výdaje', 'revenue and expenditure')));
      obsah.push(odkazy);

      telo.replaceChildren(...obsah);
      if (fokusKlic) (panel.querySelector('[data-fokus="' + fokusKlic + '"]:not(:disabled)') || nadpis).focus({preventScroll:true});
    }

    function otevri(novy, {fokus = true, adresa = true} = {}) {
      if (!prvky.get(novy)?.vybrany && !api.stav()?.podleKodu.has(novy)) return false;
      const zavreny = !kod;
      kod = novy;
      panel.hidden = false;
      api.obal.classList.add('ma-detail');
      doPopredi();
      zvyrazniNaMape();
      vykresli();
      if (adresa) {
        if (zavreny) { history.pushState({...history.state, mapaDetail:true}, '', location.href); zapsanyKrok = true; }
        zapisAdresu();
      }
      if (fokus) nadpis.focus({preventScroll:true});
      return true;
    }
    function zavri({vratFokus = true, adresa = true} = {}) {
      if (!kod || vracim && adresa) return;
      if (adresa && zapsanyKrok && vlastniKrok()) { vracim = true; history.back(); return; }
      const byl = kod;
      kod = null;
      panel.hidden = true;
      api.obal.classList.remove('ma-detail');
      zvyrazniNaMape();
      if (adresa) zapisAdresu();
      if (vratFokus) {
        const a = prvky.get(byl)?.odkaz;
        (a?.isConnected && a.getAttribute('tabindex') !== '-1' ? a : api.obal).focus({preventScroll:true});
      }
    }

    zavrit.addEventListener('click', () => zavri());
    panel.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); zavri(); }
    });
    // Esc na mapě (fokus na státu) zavře panel také
    const escNaMape = (ev) => { if (ev.key === 'Escape' && kod && !panel.contains(ev.target)) { ev.preventDefault(); zavri(); } };
    api.obal.addEventListener('keydown', escNaMape);

    const odhlasit = [
      api.on('klik', ({kod:k, event}) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return; // nová karta: ponech odkaz
        event.preventDefault();
        if (k === kod && !panel.hidden) { nadpis.focus({preventScroll:true}); return; }
        otevri(k);
      }),
      api.on('obarveno', () => { if (kod) { zvyrazniNaMape(); vykresli(); } })
    ];

    const hacek = (k, volby) => svg.isConnected && otevri(String(k || '').toUpperCase(), volby);
    const zavriHacek = () => zavri();
    M.otevriDetail = hacek;
    M.zavriDetail = zavriHacek;

    // obnovení z adresy
    const zAdresy = parametrAdresy();
    if (zAdresy) {
      const fokus = fokusPoPrekresleni;
      fokusPoPrekresleni = false;
      if (!otevri(zAdresy, {fokus, adresa:false})) zapisAdresu();
    }

    return () => {
      for (const o of odhlasit) o();
      api.obal.removeEventListener('keydown', escNaMape);
      window.removeEventListener('popstate', predKrokem);
      if (M.zpetZDetailu === zpet) delete M.zpetZDetailu;
      panel.remove();
      if (M.otevriDetail === hacek) delete M.otevriDetail;
      if (M.zavriDetail === zavriHacek) delete M.zavriDetail;
    };
  }});
})();
