'use strict';

// Společná navigace úvodu, finančních pohledů a karet států:
// - naposledy zvolený stát (uloží se v prohlížeči, adresa má vždy přednost),
// - tlačítko Kopírovat odkaz (na telefonu systémové sdílení),
// - upozornění na neplatný odkaz a oprava adresy bez nového kroku v historii,
// - držení místa na stránce při překreslení (drzPosun),
// - návrat na místo na stránce po obnovení a po kroku zpět (sledujPosun, vratPosun),
// - naposledy zobrazený ukazatel (platí jen v jedné kartě prohlížeče).
const StatNavigace = (() => {
  const {L} = StatJazyk;
  const klic = 'stat-posledni';

  function posledniStat() {
    try { return localStorage.getItem(klic) || null; } catch { return null; }
  }
  function ulozStat(kod) {
    if (!kod) return;
    try { localStorage.setItem(klic, kod); } catch {}
  }

  function posledniUkazatel() {
    try { return sessionStorage.getItem('stat-ukazatel') || null; } catch { return null; }
  }
  function ulozUkazatel(klicUkazatele) {
    try { sessionStorage.setItem('stat-ukazatel', klicUkazatele); } catch {}
  }

  // Kód státu bez ohledu na velikost písmen; vrátí stát ze seznamu, nebo null.
  function najdiStat(staty, kod) {
    if (!kod) return null;
    const hledany = String(kod).trim().toUpperCase();
    return staty.find((c) => c.code.toUpperCase() === hledany) || null;
  }

  // Výchozí stát: naposledy zvolený, jinak Česko, jinak první v seznamu.
  function vychoziStat(staty) {
    return najdiStat(staty, posledniStat()) || najdiStat(staty, 'CZ') || staty[0] || null;
  }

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

  // Tlačítko, které zkopíruje adresu stránky i s výběrem. Na dotykovém zařízení
  // se systémovým sdílením otevře nabídku sdílení.
  function odkazTlacitko(trida = '') {
    const tlacitko = document.createElement('button');
    tlacitko.type = 'button';
    tlacitko.className = ('kopirovat-odkaz ' + trida).trim();
    const text = document.createElement('span');
    text.textContent = L('Kopírovat odkaz', 'Copy link');
    const stav = document.createElement('span');
    stav.className = 'kopirovat-odkaz-stav';
    stav.setAttribute('role', 'status');
    tlacitko.append(text, stav);
    tlacitko.title = L('Zkopírovat odkaz na právě zobrazený výběr', 'Copy a link to the current selection');
    let casovac;
    const ohlas = (zprava) => {
      stav.textContent = zprava;
      tlacitko.classList.toggle('hotovo', Boolean(zprava));
      clearTimeout(casovac);
      casovac = setTimeout(() => { stav.textContent = ''; tlacitko.classList.remove('hotovo'); }, 2400);
    };
    tlacitko.addEventListener('click', async () => {
      const adresa = location.href;
      const dotyk = window.matchMedia('(pointer: coarse)').matches;
      if (dotyk && navigator.share) {
        try { await navigator.share({title:document.title, url:adresa}); return; }
        catch (chyba) { if (chyba?.name === 'AbortError') return; }
      }
      ohlas(await zkopiruj(adresa) ? L('Odkaz zkopírován', 'Link copied') : L('Odkaz se nepodařilo zkopírovat', 'The link could not be copied'));
    });
    return tlacitko;
  }

  // Upozornění nad obsahem. Zůstane, dokud čtenář nezmění výběr (adresu).
  let upozorneniAdresa = null;
  function upozorni(prvek, zpravy) {
    if (!prvek) return;
    prvek.textContent = zpravy.join(' ');
    prvek.hidden = !zpravy.length;
    upozorneniAdresa = zpravy.length ? location.hash : null;
  }
  function skryjUpozorneni(prvek) {
    if (prvek && !prvek.hidden && location.hash !== upozorneniAdresa) prvek.hidden = true;
  }
  // Přepíše adresu bez nového kroku v historii (opravený odkaz se nešíří dál).
  function opravAdresu(params) {
    history.replaceState(history.state, '', params.size ? '#' + params : location.pathname + location.search);
  }

  // ---------- Místo na stránce při překreslení ----------
  // Překreslení plochu nejdřív vyprázdní. Stránka se tím na okamžik zkrátí a prohlížeč ji
  // posune nahoru. drzPosun(plocha) proto před kreslením podrží výšku plochy a vrátí funkci,
  // která po kreslení nechá naposledy použitý ovládací prvek na stejném místě obrazovky.
  let posledniPrvek = null, uvolni = null;
  for (const udalost of ['pointerdown', 'click', 'input', 'change', 'keydown']) {
    document.addEventListener(udalost, (e) => { posledniPrvek = e.target instanceof Element ? e.target : null; }, {capture:true, passive:true});
  }
  function drzPosun(plocha) {
    const koren = document.body, vyska = () => plocha.getBoundingClientRect().height;
    const y = scrollY;
    // Prvek, který překreslení nahradí, zastoupí jeho nejbližší rodič s id.
    const kotvy = [];
    for (let e = posledniPrvek; e && plocha.contains(e) && e !== plocha; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if ((e === posledniPrvek || e.id) && r.height && r.bottom > 0 && r.top < innerHeight) kotvy.push({e, id:e.id, top:r.top});
    }
    uvolni?.();
    plocha.style.minHeight = Math.max(vyska(), y + innerHeight - (plocha.getBoundingClientRect().top + scrollY)) + 'px';
    koren.style.overflowAnchor = 'none';
    return () => {
      const spocti = () => {
        for (const k of kotvy) {
          const e = k.e.isConnected ? k.e : k.id && document.getElementById(k.id);
          const r = e && e.getBoundingClientRect();
          if (r?.height) return Math.max(0, scrollY + r.top - k.top);
        }
        return y;
      };
      // Kratší obsah: plocha zůstane jen tak vysoká, aby se pohled nepohnul, a s posunem nahoru se zkrátí.
      // Vlastní výška obsahu se měří bez zrušení min-height, jinak by prohlížeč posun přicvakl.
      const obsah = () => Math.max(0, ...[...plocha.children].map((d) => d.getBoundingClientRect()).filter((r) => r.height).map((r) => r.bottom)) -
        plocha.getBoundingClientRect().top;
      const zkrat = () => {
        const potreba = scrollY + innerHeight - (plocha.getBoundingClientRect().top + scrollY);
        if (obsah() >= potreba) uvolni?.(); else plocha.style.minHeight = potreba + 'px';
      };
      uvolni = () => { removeEventListener('scroll', zkrat); plocha.style.minHeight = ''; uvolni = null; };
      let nastaveno;
      const srovnej = () => {
        const cil = spocti();
        plocha.style.minHeight = Math.max(0, cil + innerHeight - (plocha.getBoundingClientRect().top + scrollY)) + 'px';
        if (Math.abs(cil - scrollY) > .5) scrollTo({top:cil, behavior:'instant'});
        nastaveno = scrollY;
      };
      srovnej();
      // Některé části se dorovnají až v dalším snímku (čáry v čase, řádek „kde jsem“); pokud čtenář
      // mezitím sám neposunul stránku, místo se srovná ještě jednou.
      const uvolneni = uvolni;
      const znovu = () => { if (uvolni === uvolneni && Math.abs(scrollY - nastaveno) < 1) srovnej(); };
      // Zkracování podle posunu začne až potom: srovnání samo posouvá stránku a plochu by předčasně uvolnilo.
      requestAnimationFrame(() => { znovu(); requestAnimationFrame(() => {
        znovu();
        koren.style.overflowAnchor = '';
        if (uvolni === uvolneni) { addEventListener('scroll', zkrat, {passive:true}); zkrat(); }
      }); });
    };
  }
  // Přechod na jiný pohled začíná nahoře: poslední prvek ani výška se nedrží.
  function pustPosun() { posledniPrvek = null; uvolni?.(); }

  // ---------- Místo na stránce po obnovení a po kroku zpět ----------
  // Obsah se kreslí až po načtení dat, prohlížeč proto nemá posun kam vrátit. Místo se ukládá
  // ke kroku historie (history.state.posun); nový krok ho nemá a začíná podle stránky.
  const ulozenyPosun = () => history.state?.posun ?? null;
  let vraciSe = false, zrusNavrat = null;
  function sledujPosun() {
    let casovac;
    vraciSe = ulozenyPosun() != null;
    const uloz = () => {
      clearTimeout(casovac);
      const y = Math.round(scrollY);
      if (vraciSe || (ulozenyPosun() ?? 0) === y) return;
      try { history.replaceState({...history.state, posun:y}, ''); } catch {}
    };
    addEventListener('scroll', () => { clearTimeout(casovac); casovac = setTimeout(uloz, 250); }, {passive:true});
    for (const udalost of ['pointerdown', 'click', 'keydown']) document.addEventListener(udalost, uloz, {capture:true, passive:true});
    addEventListener('pagehide', uloz);
    // Krok zpět nebo vpřed: uložené místo se do překreslení nesmí přepsat.
    addEventListener('popstate', () => { zrusNavrat?.(); vraciSe = ulozenyPosun() != null; });
  }
  // Po vykreslení vrátí stránku na uložené místo; grafy se dokreslují, proto na něj chvíli počká.
  function vratPosun() {
    if (!vraciSe) return;
    zrusNavrat?.();
    const cil = ulozenyPosun() ?? 0;
    const srovnej = () => { if (Math.abs(scrollY - cil) > 1) scrollTo({top:cil, behavior:'instant'}); };
    const hlidac = new ResizeObserver(srovnej);
    const uzivatel = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const konec = () => {
      hlidac.disconnect();
      clearTimeout(casovac);
      for (const u of uzivatel) removeEventListener(u, konec, true);
      zrusNavrat = null;
      vraciSe = false;
    };
    const casovac = setTimeout(konec, 1200);
    for (const u of uzivatel) addEventListener(u, konec, {capture:true, passive:true});
    zrusNavrat = konec;
    srovnej();
    hlidac.observe(document.body);
  }

  // Rok bez údajů: nejbližší rok s údaji (při shodě novější) a věta, která to řekne.
  const nejblizsiRok = (roky, rok) => [...roky].sort((a, b) => Math.abs(a - rok) - Math.abs(b - rok) || b - a)[0];
  const jinyRok = (nazev, chteny, rok) => L(nazev + ': za rok ' + chteny + ' údaje nejsou, zobrazuje se rok ' + rok + '.', nazev + ': no data for ' + chteny + ', showing ' + rok + ' instead.');

  return {nejblizsiRok, jinyRok, posledniUkazatel, ulozUkazatel, ulozenyPosun, sledujPosun, vratPosun, drzPosun, pustPosun, posledniStat, ulozStat, najdiStat, vychoziStat, odkazTlacitko, upozorni, skryjUpozorneni, opravAdresu};
})();
window.StatNavigace = StatNavigace;
