'use strict';

// Společný základ všech grafů ve Statistikách: registr typů grafů, měřítka,
// oblasti světa, barvy řad, bublina s hodnotou a nástroje grafu
// (celá obrazovka, výška, uložení PNG a SVG). Každý typ grafu může žít ve
// vlastním souboru grafy/<typ>.js a přihlásí se přes StatGrafy.registruj().
const StatGrafy = (() => {
  const {L, locale} = StatJazyk;
  const SVG = 'http://www.w3.org/2000/svg';
  const typy = new Map();

  // Typ grafu:
  //   id       krátký název do adresy (typ=… nebo rada=…)
  //   nazev    popisek tlačítka
  //   ikona    cesta SVG ve viewBoxu 0 0 22 19
  //   rada     true = patří do zobrazení „Vývoj v čase“, jinak do „Jeden rok“
  //   kdy      ({section,row,time}) => bool, kdy se typ nabízí
  //   poradi   číslo pro řazení tlačítek (nižší dřív, výchozí 50)
  //   klice    (params,row) => [kódy dalších ukazatelů], které graf potřebuje načíst
  //   vsechnyRoky  true = potřebuje rozpočtová data všech let i v zobrazení jednoho roku
  //   filtr    true = nabídne odkaz „Filtrovat státy ↓“ (graf respektuje výběr států)
  //   kresli   (panel, ctx) => void | Promise
  //   metoda   text do „Jak číst graf“
  //   rodina   'mapa' = typ se nabízí i v hlavním pohledu Mapa (#mapa)
  function registruj(def) {
    if (!def?.id || typeof def.kresli !== 'function') throw new Error(L('Graf potřebuje id a kresli()', 'A chart needs id and kresli()'));
    typy.set(def.id, {poradi:50, rada:false, kdy:() => true, ...def});
  }
  const typ = (id) => typy.get(id);
  const nabidka = (podminky) => [...typy.values()].filter((t) => Boolean(t.rada) === Boolean(podminky.time) && t.kdy(podminky))
    .sort((a, b) => a.poradi - b.poradi);

  // ---------- Oblasti světa ----------
  const oblastiStaty = {
    evropa:'AD AL AT BA BE BG BY CH CY CZ DE DK EE EL ES FI FR GB HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA',
    asie:'AE AF AM AZ BD BT CN GE ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB MM MN MY NP OM PH PK QA SA SY TH TJ TM TR UZ VN YE',
    afrika:'AO BF BI BJ BW CD CF CG CI CM DJ DZ EG ER ET GA GH GM GN GQ GW KE LR LS LY MA ML MR MW MZ NA NE NG RW SD SL SN SO SS SZ TD TG TN TZ UG ZA ZM ZW',
    amerika:'AR BO BR BZ CA CL CO CR EC GT GY HN MX NI PA PE PY SR SV US UY VE',
    oceanie:'AU NZ'
  };
  const oblastiNazvy = {evropa:L('Evropa', 'Europe'), asie:L('Asie', 'Asia'), afrika:L('Afrika', 'Africa'), amerika:L('Amerika', 'Americas'), oceanie:L('Oceánie', 'Oceania')};
  const oblastStatu = new Map(Object.entries(oblastiStaty).flatMap(([o, s]) => s.split(' ').map((c) => [c, o])));
  const oblast = (kod) => oblastStatu.get(kod) || 'jine';

  // ---------- Barvy ----------
  // Ověřeno validátorem palety (všechny dvojice, povrch #f3f8ff): nejvýš čtyři
  // pojmenované řady. Další státy kreslete šedě jako kontext, ne další barvou.
  // Slovník barev (barvy.css): stejný význam ve všech grafech. Hodnoty čte z CSS
  // proměnných, záložní hodnoty platí, když barvy.css na stránce chybí.
  const slovnik = (() => {
    const zaloha = {stat:'#1649cc', 'stat-2':'#d75f1a', 'stat-3':'#14967a', 'stat-4':'#8f1f5c', median:'#46536a',
      kontext:'#6b84ab', 'kontext-slaba':'#9db1cc', prijmy:'#2458c0', 'prijmy-soucet':'#0c2b70', vydaje:'#9b2a2a',
      'vydaje-soucet':'#6a1b1b', rust:'#9b2a2a', pokles:'#2458c0', 'rust-tlumena':'#8e4545', 'pokles-tlumena':'#5b84bd', muzi:'#2f5fb3', zeny:'#14967a',
      'kat-1':'#2458c0', 'kat-2':'#b07d00', 'kat-3':'#14967a', 'kat-4':'#8f1f5c', 'kat-5':'#6a4ce2', 'kat-zbytek':'#9aa7b8'};
    let cs = null;
    try { cs = getComputedStyle(document.documentElement); } catch {}
    const out = {};
    for (const [k, v] of Object.entries(zaloha)) {
      const css = cs?.getPropertyValue('--barva-' + k).trim();
      out[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = /^#[0-9a-f]{6}$/i.test(css || '') ? css : v;
    }
    return Object.freeze(out);
  })();
  const barvyRad = [slovnik.stat, slovnik.stat2, slovnik.stat3, slovnik.stat4];
  const barvyKategorii = [slovnik.kat1, slovnik.kat2, slovnik.kat3, slovnik.kat4, slovnik.kat5];
  const kontext = slovnik.kontext;
  const sekvencni = [[208,225,249], [18,62,151]];       // světle → tmavě modrá
  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // Červená = víc, modrá = méně (stejně jako mapy, S.mapa.paleta).
  const divergentni = {zaporne:[18,62,151], stred:[239,242,245], kladne:hexRgb(slovnik.rust)};
  const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t)))).join(',') + ')';

  // ---------- Měřítka a značky os ----------
  function krok(hruby) {
    if (!(hruby > 0)) return 1;
    const rad = 10 ** Math.floor(Math.log10(hruby));
    return [1, 2, 2.5, 5, 10].find((n) => n * rad >= hruby) * rad;
  }
  // Lineární měřítko s „hezkými“ konci. nula=true vždy zahrne nulu.
  function linearni(min, max, rozsah, {pocet = 5, nula = false, rezerva = 0} = {}) {
    let lo = nula ? Math.min(0, min) : min, hi = nula ? Math.max(0, max) : max;
    if (lo === hi) { lo -= Math.abs(lo) * .1 || 1; hi += Math.abs(hi) * .1 || 1; }
    const pad = (hi - lo) * rezerva;
    if (!(nula && lo === 0)) lo -= pad;
    if (!(nula && hi === 0)) hi += pad;
    const k = krok((hi - lo) / pocet);
    const a = Math.floor(lo / k + 1e-9) * k, b = Math.ceil(hi / k - 1e-9) * k;
    const znacky = [];
    for (let v = a; v <= b + k / 2; v += k) znacky.push(Number(v.toPrecision(12)));
    const [r0, r1] = rozsah;
    const f = (v) => r0 + (v - a) / ((b - a) || 1) * (r1 - r0);
    f.znacky = znacky; f.domena = [a, b]; f.inverze = (p) => a + (p - r0) / ((r1 - r0) || 1) * (b - a); f.log = false;
    return f;
  }
  // Logaritmické měřítko (jen kladné hodnoty). Značky 1-2-5 v každém řádu.
  function logaritmicka(min, max, rozsah) {
    const lo = Math.max(min, 1e-12), hi = Math.max(max, lo * 1.0001);
    // Konce osy na nejbližší hodnotu řady 1-2-5, ne na celé řády (úzký rozsah tak nezůstane stlačený).
    const dolu = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return [5, 2, 1].map((m) => m * e).find((x) => x <= v * (1 + 1e-9)); };
    const nahoru = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map((m) => m * e).find((x) => x >= v * (1 - 1e-9)); };
    const d0 = dolu(lo), d1 = nahoru(hi), a = Math.log10(d0), b = Math.log10(d1);
    const [r0, r1] = rozsah;
    const f = (v) => r0 + (Math.log10(Math.max(v, 1e-12)) - a) / ((b - a) || 1) * (r1 - r0);
    const rady = b - a, nasobky = rady > 4 ? [1] : rady > 2 ? [1, 3] : rady > 1 ? [1, 2, 5] : [1, 1.5, 2, 3, 5, 7];
    f.znacky = [];
    for (let e = Math.floor(a); e <= Math.ceil(b); e++) for (const m of nasobky) {
      const v = Number((m * 10 ** e).toPrecision(12));
      if (v >= d0 * (1 - 1e-9) && v <= d1 * (1 + 1e-9)) f.znacky.push(v);
    }
    f.domena = [d0, d1]; f.inverze = (p) => 10 ** (a + (p - r0) / ((r1 - r0) || 1) * (b - a)); f.log = true;
    return f;
  }
  // Mez osy, když pár extrémů stlačí ostatní hodnoty k nule (medián pod 5 % největší hodnoty):
  // největší absolutní hodnota po vynechání nejvýš desetiny států, jinak null.
  function mezOsy(hodnoty) {
    const a = hodnoty.map(Math.abs).sort((x, y) => y - x);
    if (a.length < 10) return null;
    const median = kvantil([...a].reverse(), .5), nejvys = Math.floor(a.length / 10);
    let k = 0;
    while (k < nejvys && median < .05 * a[k]) k++;
    return k && a[k] > 0 && a[0] >= 3 * a[k] ? a[k] : null;
  }
  const meritko = (log, min, max, rozsah, volby) => log && min > 0 ? logaritmicka(min, max, rozsah) : linearni(min, max, rozsah, volby);

  // ---------- Statistika ----------
  function kvantil(serazene, p) {
    if (!serazene.length) return null;
    const i = (serazene.length - 1) * p, d = Math.floor(i), h = Math.ceil(i);
    return serazene[d] + (serazene[h] - serazene[d]) * (i - d);
  }
  function souhrn(hodnoty) {
    const s = hodnoty.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return null;
    const prumer = s.reduce((a, b) => a + b, 0) / s.length;
    return {n:s.length, min:s[0], q1:kvantil(s, .25), median:kvantil(s, .5), q3:kvantil(s, .75), max:s.at(-1), prumer};
  }
  // Lineární regrese y = a + b·x, vrací i Pearsonovo r.
  function regrese(body) {
    const n = body.length;
    if (n < 3) return null;
    const mx = body.reduce((s, p) => s + p.x, 0) / n, my = body.reduce((s, p) => s + p.y, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const {x, y} of body) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    if (!sxx || !syy) return null;
    const b = sxy / sxx;
    return {a:my - b * mx, b, r:sxy / Math.sqrt(sxx * syy), n};
  }

  // ---------- Prvky ----------
  function svg(tag, atributy = {}, text) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(atributy)) if (v != null) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function html(tag, trida, text) {
    const e = document.createElement(tag);
    if (trida) e.className = trida;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Bublina s hodnotou, která sleduje ukazatel. kontejner musí mít position:relative.
  function bublina(kontejner) {
    const b = html('div', 'graf-bublina');
    b.setAttribute('role', 'status');
    b.hidden = true;
    kontejner.classList.add('ma-bublinu');
    kontejner.append(b);
    return {
      ukaz(obsah, x, y) {
        b.replaceChildren(...[].concat(obsah).map((c) => typeof c === 'string' ? document.createTextNode(c) : c));
        b.hidden = false;
        const k = kontejner.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
        const left = Math.max(4, Math.min(k.width - w - 4, x - w / 2));
        const top = y - h - 12 < 0 ? y + 16 : y - h - 12;
        b.style.transform = 'translate(' + left + 'px,' + top + 'px)';
      },
      ukazU(obsah, udalost) {
        const k = kontejner.getBoundingClientRect();
        this.ukaz(obsah, udalost.clientX - k.left, udalost.clientY - k.top);
      },
      skryj() { b.hidden = true; }
    };
  }

  // Přepínač voleb zapsaných v adrese (sdílitelný stav grafu).
  // volby: [[hodnota, popisek], …]; hodnota null = výchozí (parametr se z adresy odstraní).
  // Skupina přepínacích tlačítek (role="group", aria-pressed), ne navigace: odkaz zůstává kvůli sdílení adresy.
  function prepinac(nazev, klic, volby, aktualni, href, extra = {}) {
    const nav = html('div', 'graf-prepinac');
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', nazev);
    nav.append(html('span', 'graf-prepinac-nazev', nazev));
    nav.lastChild.setAttribute('aria-hidden', 'true');
    for (const [hodnota, popisek] of volby) {
      const a = document.createElement('a');
      a.href = href({[klic]:hodnota, ...extra});
      a.textContent = popisek;
      a.setAttribute('role', 'button');
      const zvolena = (hodnota ?? null) === (aktualni ?? null);
      a.setAttribute('aria-pressed', String(zvolena));
      if (zvolena) a.setAttribute('aria-current', 'true');
      if (hodnota == null) a.dataset.vychozi = '';
      nav.append(a);
    }
    return nav;
  }
  // Řádek ovládacích prvků nad grafem.
  function lista(...prvky) {
    const d = html('div', 'graf-lista');
    d.append(...prvky.filter(Boolean));
    return d;
  }
  // Rozbalovací výběr zapsaný v adrese.
  function vyber(nazev, klic, volby, aktualni, href) {
    const label = html('label', 'graf-vyber');
    const pick = html('span', 'pick'), select = document.createElement('select');
    for (const [hodnota, popisek, skupina] of volby) {
      const o = new Option(popisek, hodnota ?? '');
      if (skupina) o.dataset.skupina = skupina;
      select.append(o);
    }
    select.value = aktualni ?? '';
    select.onchange = () => { location.hash = href({[klic]:select.value || null}); };
    pick.append(select);
    label.append(nazev + ' ', pick);
    return label;
  }

  // ---------- Výška grafu ----------
  const vysky = [['kompaktni', L('Nízký', 'Low'), .72], ['standard', L('Střední', 'Medium'), 1], ['vysoka', L('Vysoký', 'High'), 1.4], ['velka', L('Velmi vysoký', 'Very high'), 1.9]];
  let vyskaIndex = Math.max(0, vysky.findIndex(([k]) => k === (localStorage.getItem('stat-vyska') || 'standard')));
  // Výška kreslicí plochy: zaklad (px) × zvolený násobek; na celé obrazovce se roztáhne do okna.
  function vyska(zaklad, prvek) {
    const cela = prvek && document.fullscreenElement && document.fullscreenElement.contains(prvek);
    if (cela) return Math.max(zaklad, window.innerHeight - 190);
    return Math.round(zaklad * vysky[vyskaIndex][2]);
  }
  function zmenVysku(smer) {
    vyskaIndex = Math.max(0, Math.min(vysky.length - 1, vyskaIndex + smer));
    try { localStorage.setItem('stat-vyska', vysky[vyskaIndex][0]); } catch {}
    prekresli();
  }
  function prekresli() { window.dispatchEvent(new CustomEvent('statgrafy:prekresli')); }
  // Celá obrazovka posune stránku na začátek; po návratu se místo na stránce obnoví.
  let posunPredCelou = null;
  document.addEventListener('fullscreenchange', () => {
    const y = posunPredCelou;
    if (!document.fullscreenElement && y != null) { posunPredCelou = null; scrollTo({top:y, behavior:'instant'}); }
    requestAnimationFrame(() => {
      if (!document.fullscreenElement && y != null) scrollTo({top:y, behavior:'instant'});
      prekresli();
    });
  });

  // ---------- Export ----------
  function zalom(text, znaku) {
    const radky = [''];
    for (const slovo of text.split(' ')) {
      const delsi = radky.at(-1) ? radky.at(-1) + ' ' + slovo : slovo;
      if (delsi.length > znaku && radky.at(-1)) radky.push(slovo); else radky[radky.length - 1] = delsi;
    }
    return radky;
  }
  const styly = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
    'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order', 'visibility', 'display'];
  // nazev = nadpis obrázku (ukazatel a rok), puvod = řádek pod grafem; bez nich se uloží samotný graf.
  function samostatneSvg(original, nazev, puvod) {
    const kopie = original.cloneNode(true);
    const zdroj = [original, ...original.querySelectorAll('*')], cil = [kopie, ...kopie.querySelectorAll('*')];
    zdroj.forEach((e, i) => {
      const cs = getComputedStyle(e);
      cil[i].setAttribute('style', styly.map((p) => p + ':' + cs.getPropertyValue(p)).join(';'));
      cil[i].removeAttribute('class');
    });
    const box = original.getBoundingClientRect();
    const sirka = Math.round(box.width) || 800;
    let vyska = Math.round(box.height) || 500;
    const [vx, vy, vw, vh] = (kopie.getAttribute('viewBox') || '0 0 ' + sirka + ' ' + vyska).split(/[ ,]+/).map(Number);
    // Graf může mít pod viditelnou částí ještě legendu určenou jen pro obrázek (data-vyska-obrazku).
    const celkem = Number(original.dataset.vyskaObrazku) || vh, k = vw / sirka;
    vyska = Math.round(vyska * celkem / vh);
    const nahore = nazev ? 34 : 0, radky = puvod ? zalom(puvod, Math.floor((sirka - 16) / 6.4)) : [], dole = radky.length ? 12 + radky.length * 15 : 0;
    const text = (y, obsah, pismo) => kopie.append(svg('text', {x:vx + 8 * k, y, style:'fill:#102d53;font-family:"DM Sans",system-ui,sans-serif;' + pismo}, obsah));
    if (nazev) text(vy - 14 * k, nazev.length * 8.6 > sirka - 16 ? nazev.slice(0, Math.floor((sirka - 16) / 8.6) - 1) + '…' : nazev, 'font-weight:600;font-size:' + 16 * k + 'px');
    radky.forEach((r, i) => text(vy + celkem + (18 + i * 15) * k, r, 'font-size:' + 12 * k + 'px'));
    vyska += nahore + dole;
    kopie.setAttribute('xmlns', SVG);
    kopie.setAttribute('width', sirka);
    kopie.setAttribute('height', vyska);
    kopie.setAttribute('viewBox', [vx, vy - nahore * k, vw, celkem + (nahore + dole) * k].join(' '));
    const pozadi = svg('rect', {x:'-100000', y:'-100000', width:'200000', height:'200000', fill:'#f3f8ff'});
    kopie.insertBefore(pozadi, kopie.firstChild);
    if (nazev) kopie.insertBefore(svg('title', {}, nazev), kopie.firstChild);
    return {text:new XMLSerializer().serializeToString(kopie), sirka, vyska};
  }
  function stahni(blob, soubor) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = soubor;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function ulozSvg(prvek, soubor, nazev, zdroj) {
    const {text} = samostatneSvg(prvek, nazev, zdroj);
    stahni(new Blob([text], {type:'image/svg+xml'}), soubor + '.svg');
  }
  function ulozPng(prvek, soubor, nazev, zdroj) {
    const {text, sirka, vyska} = samostatneSvg(prvek, nazev, zdroj);
    const img = new Image(), meritko = 2;
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = sirka * meritko; c.height = vyska * meritko;
      const g = c.getContext('2d');
      g.fillStyle = '#f3f8ff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => b && stahni(b, soubor + '.png'), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  }

  // Vlastní export podle typu grafu: exportyTypu.set(typ, (format 'png'|'svg', svgGrafu, {ram, soubor, nazev}) => …).
  const exportyTypu = new Map();

  // ---------- Nástroje grafu ----------
  // Připojí k rámu grafu lištu: celá obrazovka, nižší / vyšší graf, PNG, SVG.
  // svgGrafu: () => hlavní <svg> grafu nebo null (pak se export nenabízí).
  function nastroje(ram, {nazev = L('graf', 'chart'), soubor = L('graf', 'chart'), svgGrafu = () => ram.querySelector('svg.graf-hlavni:not(.zeb-pripnute svg)') || null} = {}) {
    ram.querySelector(':scope > .graf-nastroje')?.remove();
    const bar = html('div', 'graf-nastroje');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', L('Nástroje grafu', 'Chart tools'));
    const tlacitko = (text, titulek, akce) => {
      const b = html('button', '', text);
      b.type = 'button'; b.title = titulek; b.setAttribute('aria-label', titulek);
      b.onclick = akce;
      bar.append(b);
      return b;
    };
    const cela = () => document.fullscreenElement === ram;
    if (document.fullscreenEnabled) {
      const fs = tlacitko(cela() ? L('Zavřít', 'Close') : L('Celá obrazovka', 'Full screen'), cela() ? L('Ukončit celou obrazovku', 'Exit full screen') : L('Zobrazit graf na celou obrazovku', 'Show the chart in full screen'), () => {
        if (cela()) document.exitFullscreen(); else { posunPredCelou = scrollY; ram.requestFullscreen?.().catch(() => {}); }
      });
      fs.classList.add('graf-cela');
    }
    const nizsi = tlacitko('−', L('Nižší graf', 'Shorter chart'), () => zmenVysku(-1));
    const vyssi = tlacitko('+', L('Vyšší graf', 'Taller chart'), () => zmenVysku(1));
    nizsi.disabled = vyskaIndex === 0; vyssi.disabled = vyskaIndex === vysky.length - 1;
    const stav = html('span', 'graf-vyska', vysky[vyskaIndex][1]);
    stav.setAttribute('aria-live', 'polite');
    vyssi.before(stav);
    if (svgGrafu()) {
      // Typ grafu může export nahradit vlastním (exportyTypu, např. karta mapy v grafy/mapa-export.js).
      const uloz = (format) => {
        const s = svgGrafu(), vlastni = exportyTypu.get(ram.dataset.type);
        if (!s) return;
        if (vlastni) vlastni(format, s, {ram, soubor, nazev});
        else {
          const zdroje = [...document.querySelectorAll(ram.id === 'debt-scatter' ? '#scatter-sources a' : '#compare-source a')].map((a) => a.textContent.trim());
          (format === 'png' ? ulozPng : ulozSvg)(s, soubor, nazev, zdroje.length ? L('Zdroj: ' + [...new Set(zdroje)].join(', '), 'Source: ' + [...new Set(zdroje)].join(', ')) : '');
        }
      };
      tlacitko('PNG', L('Uložit graf jako obrázek PNG', 'Save the chart as a PNG image'), () => uloz('png'));
      tlacitko('SVG', L('Uložit graf jako vektorový obrázek SVG', 'Save the chart as an SVG vector image'), () => uloz('svg'));
    }
    ram.prepend(bar);
    return bar;
  }

  // Plynulá animace mezi roky (např. přehrávání vývoje). Vrátí funkci zastav().
  function prehravej(roky, zacatek, krokMs, naRok, konec) {
    let i = Math.max(0, roky.indexOf(zacatek));
    if (i >= roky.length - 1) i = 0;
    naRok(roky[i]);
    const t = setInterval(() => {
      i += 1;
      if (i >= roky.length) { clearInterval(t); konec?.(); return; }
      naRok(roky[i]);
    }, krokMs);
    return () => clearInterval(t);
  }

  const cislo = new Intl.NumberFormat(locale, {maximumSignificantDigits:4});
  const kompaktni = new Intl.NumberFormat(locale, {maximumSignificantDigits:3, notation:'compact'});
  // Miliardy od tisíce výš se píší v bilionech.
  const biliony = (v, jednotka) => /^mld\.|\bbn\b|\bbillion\b/.test(jednotka || '') && Math.abs(v) >= 1000;
  const popisOsy = (v, jednotka) => (biliony(v, jednotka) ? cislo.format(v / 1000) + L(' bil.', 'tn') : Math.abs(v) >= 10000 ? kompaktni.format(v) : cislo.format(v)).replace(/^-/, '−');

  return {registruj, typ, nabidka, typy,
    oblast, oblastiNazvy, oblastiStaty,
    barvyRad, barvyKategorii, slovnik, kontext, sekvencni, divergentni, mix,
    krok, linearni, logaritmicka, meritko, mezOsy, biliony, kvantil, souhrn, regrese,
    svg, html, bublina, prepinac, vyber, lista,
    vyska, prekresli, nastroje, ulozPng, ulozSvg, samostatneSvg, stahni, exportyTypu, prehravej, popisOsy};
})();
window.StatGrafy = StatGrafy;

// Dotyk: první klepnutí na stát v grafu jen ukáže jeho hodnotu, vybere ho až druhé klepnutí
// na tentýž stát. Platí pro všechny prvky s data-geo v grafech kromě map a rovnoběžných os (mají vlastní chování).
// Myš, klávesnice a čtečky obrazovky (klepnutí bez rozměru nebo bez pořadí) stát vyberou hned.
(function klepnutiNaStat() {
  let dotyk = false, ukazany = null;
  const cil = (e) => {
    const p = e.target.closest?.('svg.graf-hlavni [data-geo]:not(.par-stat), .country-tick');
    return p && StatGrafy.typ(p.closest('[data-type]')?.dataset.type)?.rodina !== 'mapa' ? p : null;
  };
  const posli = (prvek, druh, e) => prvek.dispatchEvent(new PointerEvent(druh, {bubbles:druh === 'pointermove', pointerType:'touch',
    clientX:e.clientX, clientY:e.clientY}));
  const skryj = (e) => { posli(ukazany, 'pointerleave', e); ukazany.classList.remove('je-klepnuty'); ukazany.blur?.(); ukazany = null; };
  document.addEventListener('pointerdown', (e) => {
    dotyk = e.pointerType === 'touch' && !(e.width === 0 && e.height === 0);
    if (ukazany && cil(e) !== ukazany) { skryj(e); }
  }, {capture:true, passive:true});
  document.addEventListener('click', (e) => {
    if (!dotyk || !e.detail) return;
    const p = cil(e);
    if (!p) return;
    if (p === ukazany) { ukazany = null; return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    ukazany = p;
    p.classList.add('je-klepnuty');
    p.focus?.({preventScroll:true});
    posli(p, 'pointerenter', e);
    posli(e.target, 'pointermove', e);
  }, true);
})();

// Ovládací řádky grafů (.graf-lista) se sbalí pod „Nastavení grafu“, aby graf
// začínal hned pod výběrem ukazatele (i na počítači). Souhrn v jednom řádku ukazuje
// zvolené hodnoty; poslední volba čtenáře (otevřít, zavřít) platí pro další grafy
// až do obnovení stránky.
(function sbalitNastaveni() {
  const {L} = StatJazyk;
  let otevreno = false;
  // Mapa si drží původní chování: na širokém displeji je nastavení otevřené.
  let otevrenoMapa = window.matchMedia('(min-width: 900px)').matches;
  const jeMapa = (lista) => Boolean(lista.closest('[data-page="mapa"]')) ||
    StatGrafy.typ(lista.closest('[data-type]')?.dataset.type)?.rodina === 'mapa';
  // Krátký souhrn voleb: hodnoty výběrů (bez prázdných „Nic“, „Žádná“, „Bez …“) a změněné přepínače.
  function souhrn(rada) {
    const casti = [];
    for (const lista of rada) for (const prvek of lista.querySelectorAll('select, nav.graf-prepinac')) {
      if (prvek.tagName === 'SELECT') {
        const text = prvek.selectedOptions[0]?.textContent.trim();
        if (!text || text.endsWith('…') || (prvek.value === '' && L(/^(Nic|Žádn|Bez )/, /^(None|Nothing|No |Without )/).test(text))) continue;
        // Samotné číslo (rok) by bez názvu volby nebylo srozumitelné.
        const nazev = /^\d/.test(text) ? prvek.closest('label')?.firstChild?.textContent.trim() : '';
        casti.push((nazev ? nazev + ' ' : '') + text);
      } else {
        const zvolene = [...prvek.querySelectorAll('a[aria-current]')];
        if (!zvolene.length || zvolene.some((a) => a.hasAttribute('data-vychozi'))) continue;
        const nazev = prvek.querySelector('.graf-prepinac-nazev')?.textContent.trim();
        casti.push((nazev ? nazev + ' ' : '') + zvolene.map((a) => a.textContent.trim()).join(', '));
      }
    }
    return casti.join(' · ');
  }
  function zabal(koren) {
    for (const lista of koren.querySelectorAll('.graf-lista')) {
      if (lista.closest('details')) continue;
      const rada = [lista];
      for (let dalsi = lista.nextElementSibling; dalsi?.classList.contains('graf-lista'); dalsi = dalsi.nextElementSibling) rada.push(dalsi);
      const obal = document.createElement('details');
      obal.className = 'graf-nastaveni';
      const mapa = jeMapa(lista);
      obal.open = mapa ? otevrenoMapa : otevreno;
      const nadpis = document.createElement('summary');
      nadpis.textContent = L('Nastavení grafu', 'Chart settings');
      const text = mapa ? '' : souhrn(rada);
      if (text) {
        const s = document.createElement('span');
        s.className = 'graf-nastaveni-souhrn';
        s.textContent = text;
        nadpis.append(s);
      }
      lista.before(obal);
      obal.append(nadpis, ...rada);
      obal.addEventListener('toggle', () => { if (mapa) otevrenoMapa = obal.open; else otevreno = obal.open; });
    }
  }
  const start = () => {
    zabal(document);
    new MutationObserver(() => zabal(document)).observe(document.body, {childList:true, subtree:true});
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
