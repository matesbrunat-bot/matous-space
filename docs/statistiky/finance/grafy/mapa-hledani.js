'use strict';

// Rozšíření mapy hodnot (grafy/mapa.js): hledání státu, pohled v adrese a odkaz na něj.
// - Pole „Najít stát“ (vzor ARIA combobox) hledá v českých názvech bez ohledu na diakritiku
//   i podle kódu ISO a v nabídce ukazuje hodnotu za zobrazený rok. Výběr mapu plynule přiblíží
//   na stát, zaměří ho a otevře detail (StatGrafy.mapa.otevriDetail, je-li), jinak bublinu.
// - Přiblížení a posun se po ustálení zapíší do adresy jako mapa-pohled=k,x,y
//   (k násobek výchozího přiblížení výřezu, x,y střed pohledu v souřadnicích podkladu),
//   takže odkaz ukáže stejné místo i na jinak širokém displeji. Při načtení se pohled obnoví.
// - Tlačítko Kopírovat odkaz zkopíruje adresu i s pohledem.
(() => {
  const S = window.StatGrafy, M = S?.mapa;
  if (!M?.rozsir) return;
  const {L, locale} = StatJazyk;

  const KLIC = 'mapa-pohled';
  const bezDiakritiky = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  // Jiné běžné názvy (bez diakritiky), aby se stát našel i pod nimi.
  const prezdivky = L({
    US:'spojene staty americke amerika', GB:'velka britanie anglie skotsko uk', CZ:'ceska republika', NL:'holandsko',
    KR:'korea', KP:'kldr', AE:'emiraty sae', CD:'kongo zair', CG:'kongo', CI:'cote d ivoire', MK:'makedonie',
    SZ:'svazijsko', MM:'barma', CF:'car', ZA:'jar', BA:'bosna', DE:'nemecko', CH:'helvetia', VA:'vatikan'
  }, {
    US:'usa, united states of america, america', GB:'uk, great britain, england, scotland, wales, northern ireland', CZ:'czech republic', NL:'holland, the netherlands',
    KR:'republic of korea', KP:'dprk', AE:'uae, emirates', CD:'democratic republic of the congo, drc, congo, zaire', CG:'congo-brazzaville', CI:'ivory coast',
    MK:'macedonia', SZ:'swaziland', MM:'burma', CF:'car', TR:'turkey', VA:'vatican', RU:'russian federation', VN:'viet nam'
  });
  let pocitadlo = 0;

  // Výřez státu z obrysu: největší část a části poblíž ní (zámořská území a vzdálené ostrovy vynechá).
  function hraniceStatu(f) {
    if (!f.path) {
      const [x, y] = f.point;
      return [x - 1.2, y - 1, 2.4, 2];
    }
    const casti = f.path.split('M').filter(Boolean).map((cast) => {
      const c = cast.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i + 1 < c.length; i += 2) {
        x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]);
      }
      return {x0, y0, x1, y1, plocha:(x1 - x0) * (y1 - y0)};
    }).filter((c) => Number.isFinite(c.x0));
    if (!casti.length) return hraniceStatu({point:f.point});
    const hlavni = casti.reduce((a, b) => (b.plocha > a.plocha ? b : a));
    const cx = (hlavni.x0 + hlavni.x1) / 2, cy = (hlavni.y0 + hlavni.y1) / 2;
    const dosah = Math.max(4, 1.2 * Math.hypot(hlavni.x1 - hlavni.x0, hlavni.y1 - hlavni.y0));
    const blizke = casti.filter((c) => Math.hypot((c.x0 + c.x1) / 2 - cx, (c.y0 + c.y1) / 2 - cy) <= dosah);
    const x0 = Math.min(...blizke.map((c) => c.x0)), y0 = Math.min(...blizke.map((c) => c.y0));
    const x1 = Math.max(...blizke.map((c) => c.x1)), y1 = Math.max(...blizke.map((c) => c.y1));
    return [x0, y0, Math.max(x1 - x0, .5), Math.max(y1 - y0, .5)];
  }

  // Čárky v pohledu nech v adrese čitelné (URLSearchParams je zapíše jako %2C).
  const citelne = (adresa) => adresa.replace(/([#&]mapa-pohled=)([-\d.%C]*)/, (_, a, h) => a + h.replace(/%2C/g, ','));

  const zaokrouhli = (v, mista) => {
    const r = Number(v.toFixed(mista));
    return String(Object.is(r, -0) ? 0 : r);
  };

  async function zkopiruj(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const pole = document.createElement('textarea');
      pole.value = text;
      pole.setAttribute('readonly', '');
      pole.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.append(pole);
      pole.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      pole.remove();
      return ok;
    }
  }

  M.rozsir({id:'hledani', poradi:20, init(api) {
    const {platno, prvky, W, H, rezim, item, deps} = api;
    if (!platno.ovladani) return;
    const el = S.html;
    const cislo = ++pocitadlo;
    const idListu = 'mapa-hledani-list-' + cislo;
    const omezPohyb = matchMedia('(prefers-reduced-motion: reduce)');
    const casovace = {zapis:0, stav:0, animace:0};

    // ---------- Prvky ----------
    const obal = el('div', 'mapa-hledani mapa-hledani-' + rezim);
    const pole = el('div', 'mapa-hledani-pole');
    const stitek = el('label', 'mapa-hledani-stitek', L('Najít stát', 'Find a country'));
    const vstup = document.createElement('input');
    vstup.type = 'search';
    vstup.id = 'mapa-hledani-vstup-' + cislo;
    stitek.htmlFor = vstup.id;
    vstup.placeholder = L('Najít stát…', 'Find a country…');
    vstup.autocomplete = 'off';
    vstup.spellcheck = false;
    vstup.setAttribute('role', 'combobox');
    vstup.setAttribute('aria-autocomplete', 'list');
    vstup.setAttribute('aria-expanded', 'false');
    vstup.setAttribute('aria-controls', idListu);
    const seznam = el('ul', 'mapa-hledani-seznam');
    seznam.id = idListu;
    seznam.setAttribute('role', 'listbox');
    seznam.setAttribute('aria-label', L('Nalezené státy', 'Countries found'));
    seznam.hidden = true;
    pole.append(stitek, vstup, seznam);

    const kopirovat = el('button', 'mapa-hledani-odkaz');
    kopirovat.type = 'button';
    kopirovat.title = L('Kopírovat odkaz na tento pohled mapy', 'Copy a link to this map view');
    kopirovat.append(el('span', 'mapa-hledani-ikona'), el('span', 'mapa-hledani-text', L('Kopírovat odkaz', 'Copy link')));
    kopirovat.setAttribute('aria-label', L('Kopírovat odkaz', 'Copy link'));
    const hlaseni = el('span', 'mapa-hledani-stav');
    hlaseni.setAttribute('role', 'status');
    hlaseni.setAttribute('aria-live', 'polite');
    obal.append(pole, kopirovat, hlaseni);

    if (rezim === 'pohled') {
      api.pridejNaMapu(obal, 'vpravo-nahore');
      obal.parentElement.prepend(obal);
    } else {
      api.pridejDoListy(obal);
    }

    const ohlas = (text) => {
      hlaseni.textContent = text;
      clearTimeout(casovace.stav);
      if (text) casovace.stav = setTimeout(() => { hlaseni.textContent = ''; }, 2400);
    };

    // ---------- Seznam států ----------
    const jmenaDb = new Map((api.ctx.db?.countries || []).map((c) => [c.code, c.name]));
    function polozky() {
      const stav = api.stav();
      const vysledek = [];
      for (const [kod, z] of prvky) {
        const e = stav?.podleKodu.get(kod);
        const jmeno = e?.country.name || jmenaDb.get(kod);
        if (!jmeno) continue;
        let hodnota;
        if (!z.vybrany) hodnota = L('mimo výběr', 'not in selection');
        else if (!e || !Number.isFinite(e.value)) hodnota = L('bez údaje', 'no data');
        else hodnota = deps.chartValue(e.value, item);
        vysledek.push({kod, jmeno, hodnota, klic:bezDiakritiky(jmeno), slova:[...bezDiakritiky(jmeno + ' ' + (prezdivky[kod] || '')).split(/[\s,-]+/),
          ...L([], prezdivky[kod]?.split(', ') || [])]});
      }
      return vysledek;
    }
    function najdi(dotaz) {
      const q = bezDiakritiky(dotaz);
      const vse = polozky();
      const abecedne = (a, b) => a.jmeno.localeCompare(b.jmeno, locale);
      if (!q) return vse.sort(abecedne);
      const skore = (p) => {
        if (q.length <= 3 && p.kod.toLowerCase() === q) return 0;
        if (p.klic.startsWith(q)) return 1;
        if (p.slova.some((s) => s.startsWith(q))) return 2;
        if (p.klic.includes(q)) return 3;
        return null;
      };
      return vse.map((p) => ({...p, s:skore(p)})).filter((p) => p.s != null).sort((a, b) => a.s - b.s || abecedne(a, b));
    }

    let nalezene = [], aktivni = -1;
    const otevreno = () => !seznam.hidden;
    function zavri() {
      seznam.hidden = true;
      vstup.setAttribute('aria-expanded', 'false');
      vstup.removeAttribute('aria-activedescendant');
      aktivni = -1;
    }
    function vykresli() {
      seznam.replaceChildren();
      if (!nalezene.length) {
        const prazdno = el('li', 'mapa-hledani-prazdno', L('Žádný stát neodpovídá', 'No matching country'));
        prazdno.setAttribute('role', 'option');
        prazdno.setAttribute('aria-disabled', 'true');
        seznam.append(prazdno);
      }
      nalezene.forEach((p, i) => {
        const li = el('li', 'mapa-hledani-volba');
        li.id = idListu + '-' + p.kod;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(i === aktivni));
        li.dataset.kod = p.kod;
        li.append(el('span', 'mapa-hledani-jmeno', p.jmeno), el('span', 'mapa-hledani-hodnota', p.hodnota));
        seznam.append(li);
      });
      seznam.hidden = false;
      vstup.setAttribute('aria-expanded', 'true');
      // Na mapě přes celé okno se nabídka musí vejít do rámu mapy (ten ořezává přesah).
      if (rezim === 'pohled') {
        const volno = api.obal.getBoundingClientRect().bottom - pole.getBoundingClientRect().bottom - 10;
        seznam.style.maxHeight = Math.max(110, Math.min(272, volno)) + 'px';
      }
      nastavAktivni(aktivni);
    }
    function nastavAktivni(i) {
      aktivni = nalezene.length ? (i + nalezene.length) % nalezene.length : -1;
      for (const li of seznam.querySelectorAll('[role=option][data-kod]')) {
        const ano = li.dataset.kod === nalezene[aktivni]?.kod;
        li.setAttribute('aria-selected', String(ano));
        if (ano) li.scrollIntoView({block:'nearest'});
      }
      if (aktivni >= 0) vstup.setAttribute('aria-activedescendant', idListu + '-' + nalezene[aktivni].kod);
      else vstup.removeAttribute('aria-activedescendant');
    }
    function hledej(prazdnyTaky) {
      if (!vstup.value.trim() && !prazdnyTaky) { zavri(); return; }
      nalezene = najdi(vstup.value);
      aktivni = vstup.value.trim() && nalezene.length ? 0 : -1;
      vykresli();
    }

    vstup.addEventListener('input', () => hledej(false));
    vstup.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!otevreno()) { hledej(true); if (ev.key === 'ArrowUp') nastavAktivni(-1); else nastavAktivni(0); return; }
        nastavAktivni(aktivni + (ev.key === 'ArrowDown' ? 1 : -1));
      } else if (ev.key === 'Enter') {
        if (!otevreno()) return;
        ev.preventDefault();
        const p = nalezene[aktivni] || nalezene[0];
        if (p) vyber(p);
      } else if (ev.key === 'Escape') {
        if (otevreno()) { ev.preventDefault(); zavri(); }
        else if (vstup.value) { ev.preventDefault(); vstup.value = ''; }
      } else if (ev.key === 'Tab') {
        zavri();
      }
    });
    vstup.addEventListener('blur', () => zavri());
    // Klepnutí do nabídky nesmí vzít poli fokus dřív, než se volba vybere.
    seznam.addEventListener('pointerdown', (ev) => ev.preventDefault());
    seznam.addEventListener('click', (ev) => {
      const li = ev.target.closest('[data-kod]');
      const p = li && nalezene.find((x) => x.kod === li.dataset.kod);
      if (p) vyber(p);
    });

    // ---------- Přiblížení na stát ----------
    function letNa(cil, hotovo) {
      cancelAnimationFrame(casovace.animace);
      const t0 = platno.t, [x0, y0] = platno.obrazNaGeo([W / 2, H / 2]);
      const krok = (p) => {
        const k = Math.exp(Math.log(t0.k) + (Math.log(cil.k) - Math.log(t0.k)) * p);
        const x = x0 + (cil.x - x0) * p, y = y0 + (cil.y - y0) * p;
        platno.nastavPohled({k, tx:W / 2 - x * k, ty:H / 2 - y * k});
      };
      if (omezPohyb.matches) { krok(1); hotovo(); return; }
      const start = performance.now(), trvani = 650;
      const snimek = (ted) => {
        if (!api.svg.isConnected) return;
        const p = Math.min(1, (ted - start) / trvani);
        krok(p < .5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
        if (p < 1) casovace.animace = requestAnimationFrame(snimek);
        else hotovo();
      };
      casovace.animace = requestAnimationFrame(snimek);
    }
    function vyber(p) {
      const z = prvky.get(p.kod);
      vstup.value = p.jmeno;
      zavri();
      if (!z) return;
      const [bx, by, bw, bh] = hraniceStatu(z.f);
      // Malé státy nepřibližuj víc než zhruba 28× oproti celému světu.
      const kSvet = Math.min(W / 1000, H / 444);
      const strop = Math.min(platno.kMax, kSvet * 28);
      const k = Math.max(platno.kMin, Math.min(strop, Math.min(W / (bw * 1.35), H / (bh * 1.35))));
      letNa({k, x:bx + bw / 2, y:by + bh / 2}, () => {
        const odkaz = prvky.get(p.kod)?.odkaz;
        if (odkaz?.isConnected) odkaz.focus({preventScroll:true});
        if (typeof M.otevriDetail === 'function') M.otevriDetail(p.kod);
        else if (!odkaz) ohlas(p.jmeno + L(' je mimo výběr filtrů', ' is outside the filter selection'));
      });
    }

    // ---------- Pohled v adrese ----------
    const pohledVAdrese = () => {
      if (platno.jeVychozi()) return null;
      const [x, y] = platno.obrazNaGeo([W / 2, H / 2]);
      return [zaokrouhli(platno.t.k / platno.vychozi.k, 2), zaokrouhli(x, 1), zaokrouhli(y, 1)].join(',');
    };
    const nynejsiPohled = () => {
      const h = location.hash.slice(1);
      return new URLSearchParams(h.includes('=') ? h : '').get('zobrazeni') || h;
    };
    // Pohled se vztahuje k výřezu: bez výřezu v adrese ke Světu, proto se výchozí Evropa zapíše s ním.
    const vyrezKPohledu = (hodnota) => api.params.get('vyrez') || (hodnota && api.vyrez !== 'svet' ? api.vyrez : null);
    // Odkazy na tutéž mapu v panelu nesou aktuální pohled; přepnutí výřezu ho zahodí.
    function opravOdkazy(hodnota) {
      const pohled = nynejsiPohled();
      for (const a of api.panel.querySelectorAll('a[href^="#zobrazeni="]')) {
        const p = new URLSearchParams(a.getAttribute('href').slice(1));
        if (p.get('zobrazeni') !== pohled) continue;
        const puvodni = p.toString();
        if (hodnota && (p.get('vyrez') || api.vychoziVyrez) === api.vyrez) {
          p.set(KLIC, hodnota);
          if (vyrezKPohledu(hodnota)) p.set('vyrez', vyrezKPohledu(hodnota));
        } else p.delete(KLIC);
        if (p.toString() !== puvodni) a.setAttribute('href', citelne('#' + p));
      }
    }
    function zapis() {
      clearTimeout(casovace.zapis);
      if (!api.svg.isConnected) return;
      const hodnota = pohledVAdrese();
      const adresa = citelne(api.href({[KLIC]:hodnota, vyrez:vyrezKPohledu(hodnota)}));
      if (adresa !== location.hash) history.replaceState(history.state, '', adresa);
      opravOdkazy(hodnota);
    }
    function naplanuj() {
      clearTimeout(casovace.zapis);
      casovace.zapis = setTimeout(() => (platno.tahne() ? naplanuj() : zapis()), 450);
    }

    const zAdresy = api.params.get(KLIC);
    if (zAdresy && zAdresy !== pohledVAdrese()) {
      const [kr, x, y] = zAdresy.split(',').map(Number);
      if ([kr, x, y].every(Number.isFinite) && kr > 0) {
        const k = kr * platno.vychozi.k;
        platno.nastavPohled({k, tx:W / 2 - x * k, ty:H / 2 - y * k});
      }
    }
    const odhlas = api.on('umisteni', naplanuj);

    kopirovat.addEventListener('click', async () => {
      zapis();
      ohlas(await zkopiruj(location.href) ? L('Zkopírováno', 'Copied') : L('Odkaz se nepodařilo zkopírovat', 'The link could not be copied'));
    });

    return () => {
      odhlas();
      cancelAnimationFrame(casovace.animace);
      clearTimeout(casovace.stav);
      clearTimeout(casovace.zapis);
      obal.remove();
    };
  }});
})();
