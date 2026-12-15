'use strict';

// Společná navigace úvodu, finančních pohledů a karet států:
// - naposledy zvolený stát (uloží se v prohlížeči, adresa má vždy přednost),
// - tlačítko Kopírovat odkaz (na telefonu systémové sdílení),
// - upozornění na neplatný odkaz a oprava adresy bez nového kroku v historii.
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

  return {posledniStat, ulozStat, najdiStat, vychoziStat, odkazTlacitko, upozorni, skryjUpozorneni, opravAdresu};
})();
window.StatNavigace = StatNavigace;
