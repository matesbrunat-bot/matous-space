'use strict';

// Řádek „kde jsem“ pod nadpisem pohledu, například
// Statistiky › Srovnání států › Zdraví › Naděje dožití při narození · Německo · 2024.
// Každý článek kromě posledního je odkaz o úroveň výš: na úvod, na pohled se stejným státem,
// na téma (výchozí položka tématu) a u státu na jeho kartu. Odkazy jen mění parametry adresy,
// kterým stránka už rozumí (finance.js, karty.js).
// Obecný popis pohledu (#view-lead) se ukáže jen při první návštěvě daného pohledu,
// pak ho nahradí tento řádek.
(() => {
  const el = (id) => document.getElementById(id);
  const finance = Boolean(el('comparison'));
  const karty = Boolean(el('card-controls'));
  if (!finance && !karty) return;
  const KLIC_POPISY = 'statistiky-videne-popisy';
  // Přenosná kopie (vložená data) nemá sousední stránky: odkazy mimo pohled vedou na veřejný web.
  const web = el('snapshot') ? 'https://matous.space/statistiky/' : '../';

  function uzel(tag, text, className) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (className) n.className = className;
    return n;
  }

  function radek() {
    let nav = el('kde-jsem');
    if (!nav) {
      nav = uzel('nav', null, 'kde-jsem');
      nav.id = 'kde-jsem';
      nav.setAttribute('aria-label', 'Kde jsem');
      const nadpis = document.querySelector('.book-head h1');
      nadpis.after(nav);
    }
    return nav;
  }

  // clanky: [{text, href}] nebo skupina posledních údajů [{text, href}, …] spojených tečkou.
  function vykresli(clanky) {
    const ol = uzel('ol');
    clanky.forEach((clanek, i) => {
      const li = uzel('li');
      const posledni = i === clanky.length - 1;
      for (const [j, cast] of (Array.isArray(clanek) ? clanek : [clanek]).entries()) {
        if (!cast?.text) continue;
        if (j && li.childNodes.length) li.append(uzel('span', ' · ', 'kde-jsem-tecka'));
        if (cast.href) {
          const a = uzel('a', cast.text);
          a.href = cast.href;
          if (cast.title) a.title = cast.title;
          li.append(a);
        } else {
          const span = uzel('span', cast.text);
          if (posledni && j === 0) span.setAttribute('aria-current', 'page');
          li.append(span);
        }
      }
      if (li.childNodes.length) ol.append(li);
    });
    radek().replaceChildren(ol);
  }

  // Popis pohledu: při první návštěvě ano, při dalších už ne (rozhoduje se jednou za načtení stránky).
  const rozhodnuto = new Map();
  function popis(pohled) {
    const lead = document.querySelector('.book-head .view-lead');
    if (!lead) return;
    if (!rozhodnuto.has(pohled)) {
      let videne = [];
      try { videne = JSON.parse(localStorage.getItem(KLIC_POPISY) || '[]'); } catch {}
      if (!Array.isArray(videne)) videne = [];
      rozhodnuto.set(pohled, videne.includes(pohled));
      if (!videne.includes(pohled)) {
        try { localStorage.setItem(KLIC_POPISY, JSON.stringify([...videne, pohled])); } catch {}
      }
    }
    lead.classList.toggle('view-lead-videno', rozhodnuto.get(pohled));
  }

  const vybrano = (id) => {
    const s = el(id);
    const o = s?.selectedOptions?.[0];
    return o ? {value:o.value, text:o.textContent} : null;
  };
  const hashParams = () => {
    const f = location.hash.slice(1);
    return new URLSearchParams(f.includes('=') ? f : '');
  };

  // ---------- Rozpočtová kniha, Srovnání, Mapa, Časové řady, Datové tabulky ----------
  function financeRadek(view) {
    const params = hashParams();
    const nazevPohledu = [el('title-first')?.textContent, el('title-last')?.textContent].filter(Boolean).join(' ');
    const stat = params.get('stat');
    const pohledHref = (v, extra = {}) => {
      const p = new URLSearchParams({zobrazeni:v});
      if (stat) p.set('stat', stat);
      for (const [k, val] of Object.entries(extra)) if (val) p.set(k, val);
      return '#' + p;
    };
    const clanky = [{text:'Statistiky', href:web}];
    const tabulkaUkazatelu = el('comparison').classList.contains('table-mode') && !el('comparison').hidden;
    const graf = !el('comparison').hidden;
    if (graf) {
      const tema = vybrano('compare-section'), polozka = vybrano('compare-item'), zeme = vybrano('compare-country');
      clanky.push({text:nazevPohledu, href:tabulkaUkazatelu ? pohledHref('tabulky') : pohledHref(view)});
      if (tabulkaUkazatelu) clanky.push({text:'Ukazatele států', href:pohledHref('tabulky', {tabulka:'ukazatele'})});
      if (tema) {
        const p = new URLSearchParams(params);
        p.set('ukazatel', tema.value);
        for (const k of ['poradi-od', 'poradi-do', 'poradi-hledat']) p.delete(k);
        p.delete('zobrazeni');
        clanky.push({text:tema.text, href:'#zobrazeni=' + view + '&' + p, title:'Téma ' + tema.text + ' s výchozí položkou'});
      }
      let obdobi = '';
      if (tabulkaUkazatelu) obdobi = '';
      else if (view === 'vyvoj') {
        const od = el('trend-from')?.value, doRoku = el('trend-to')?.value;
        obdobi = od && doRoku ? (od === doRoku ? od : od + '–' + doRoku) : '';
      } else obdobi = el('compare-year')?.value || '';
      const temaKarty = tema && el('compare-section').querySelector('optgroup[label="Ukazatele států"] option[value="' + CSS.escape(tema.value) + '"]');
      const karta = zeme && web + 'staty/#' + new URLSearchParams(temaKarty ? {stat:zeme.value, tema:tema.value} : {stat:zeme.value});
      clanky.push([{text:polozka?.text}, !tabulkaUkazatelu && zeme && {text:zeme.text, href:karta, title:'Karta státu ' + zeme.text}, {text:obdobi}]);
    } else {
      const zeme = vybrano('country'), rok = el('year')?.value;
      clanky.push({text:nazevPohledu, href:pohledHref(view)});
      if (zeme?.value) {
        // Na počítači jsou vidět obě strany knihy: v řádku stojí ta, ve které je otevřená položka.
        const obeStrany = !window.matchMedia('(max-width: 40rem)').matches;
        const vydajeOtevrene = ['vydaje', 'gfs_vydaje', 'ucel', 'cn_ucel'].some((klic) => params.has(klic));
        const prijmyOtevrene = ['prijmy', 'gfs_prijmy'].some((klic) => params.has(klic));
        const strana = view !== 'kniha' ? '' : !obeStrany ? (params.get('strana') === 'TE' ? 'Výdaje' : 'Příjmy') :
          vydajeOtevrene && !prijmyOtevrene ? 'Výdaje' : prijmyOtevrene && !vydajeOtevrene ? 'Příjmy' : 'Příjmy a výdaje';
        clanky.push([{text:zeme.text, href:web + 'staty/#' + new URLSearchParams({stat:zeme.value}), title:'Karta státu ' + zeme.text}, {text:strana}, {text:rok}]);
      } else clanky.push([{text:'Všechny státy'}, {text:rok}]);
    }
    vykresli(clanky);
    popis(tabulkaUkazatelu ? 'ukazatele' : view);
  }

  // ---------- Karty států ----------
  function kartyRadek() {
    const zeme = vybrano('stat'), tema = vybrano('tema'), druhy = vybrano('porovnat');
    if (!zeme || el('card-controls').hidden) return;
    const clanky = [{text:'Statistiky', href:web}, {text:'Karty států', href:'./'},
      {text:zeme.text + (druhy?.value ? ' a ' + druhy.text : ''), href:'#' + new URLSearchParams({stat:zeme.value, ...(druhy?.value ? {porovnat:druhy.value} : {})})}];
    if (tema) clanky.push({text:tema.text});
    vykresli(clanky);
    popis('karty');
  }

  if (finance) {
    window.addEventListener('statistiky:vykresleno', (e) => {
      try { financeRadek(e.detail?.view); } catch (chyba) { console.warn('Řádek „kde jsem“:', chyba); }
    });
  } else {
    // Karty se překreslí po změně adresy a po načtení dat; řádek se obnoví po každém vykreslení listu.
    const obnov = () => requestAnimationFrame(() => { try { kartyRadek(); } catch (chyba) { console.warn('Řádek „kde jsem“:', chyba); } });
    // Sleduje jen list a ovládání, ne samotný řádek (jinak by se překresloval stále dokola).
    const pozorovatel = new MutationObserver(obnov);
    pozorovatel.observe(el('card-controls'), {attributes:true, attributeFilter:['hidden']});
    for (const id of ['sheet-topic', 'sheet-columns', 'sheet-rows']) if (el(id)) pozorovatel.observe(el(id), {childList:true, characterData:true, subtree:true});
    window.addEventListener('hashchange', obnov);
  }
})();
