'use strict';

// Společná navigace úvodu, finančních pohledů a karet států:
// - naposledy zvolený stát (uloží se v prohlížeči, adresa má vždy přednost),
// - tlačítko Kopírovat odkaz (na telefonu systémové sdílení),
// - upozornění na neplatný odkaz a oprava adresy bez nového kroku v historii,
// - držení místa na stránce při překreslení (drzPosun).
const StatNavigace = (() => {
  const klic = 'stat-posledni';

  function posledniStat() {
    try { return localStorage.getItem(klic) || null; } catch { return null; }
  }
  function ulozStat(kod) {
    if (!kod) return;
    try { localStorage.setItem(klic, kod); } catch {}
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
    text.textContent = 'Kopírovat odkaz';
    const stav = document.createElement('span');
    stav.className = 'kopirovat-odkaz-stav';
    stav.setAttribute('role', 'status');
    tlacitko.append(text, stav);
    tlacitko.title = 'Zkopírovat odkaz na právě zobrazený výběr';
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
      ohlas(await zkopiruj(adresa) ? 'Odkaz zkopírován' : 'Odkaz se nepodařilo zkopírovat');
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
      addEventListener('scroll', zkrat, {passive:true});
      // Některé části se dorovnají až v dalším snímku (čáry v čase, řádek „kde jsem“); pokud čtenář
      // mezitím sám neposunul stránku, místo se srovná ještě jednou.
      const uvolneni = uvolni;
      const znovu = () => { if (uvolni === uvolneni && Math.abs(scrollY - nastaveno) < 1) srovnej(); };
      requestAnimationFrame(() => { znovu(); requestAnimationFrame(() => { znovu(); koren.style.overflowAnchor = ''; }); });
    };
  }
  // Přechod na jiný pohled začíná nahoře: poslední prvek ani výška se nedrží.
  function pustPosun() { posledniPrvek = null; uvolni?.(); }

  return {drzPosun, pustPosun, posledniStat, ulozStat, najdiStat, vychoziStat, odkazTlacitko, upozorni, skryjUpozorneni, opravAdresu};
})();
window.StatNavigace = StatNavigace;
