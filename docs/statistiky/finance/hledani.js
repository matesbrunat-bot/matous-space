'use strict';

// Hledání ukazatele a státu: jedno pole s našeptávačem (vzor ARIA combobox).
// - Prohledává všechny položky z polí Téma a Položka (tematické ukazatele, rozpočty, sociální dávky)
//   a všechny státy. Diakritika ani velká písmena nehrají roli, stát najde i podle kódu ISO.
// - Na úvodu (prvek #uvod-hledani) si katalog načte až při prvním použití pole. Volba ukazatele
//   otevře Srovnání států, volba státu kartu státu.
// - Ve Srovnání, na Mapě a v Časových řadách se pole vloží nad pole Téma a Položka. Data převezme
//   z události statistiky:vykresleno (finance.js) a volba jen změní ukazatel nebo stát v adrese,
//   stejně jako výběrová pole. Jiný systém přechodů stránka nemá.
(() => {
  const bezDiakritiky = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Jiné běžné názvy států (bez diakritiky).
  const prezdivky = {
    US:'usa spojene staty americke amerika', GB:'velka britanie anglie skotsko uk', CZ:'ceska republika cesko', NL:'holandsko',
    KR:'jizni korea', AE:'emiraty sae', CD:'kongo zair', CG:'kongo', MK:'makedonie', SZ:'svazijsko', MM:'barma',
    CF:'car', ZA:'jar', BA:'bosna', CH:'svycarsko', EL:'recko', CN:'cina'
  };
  const bezMetodiky = (name) => name.replace(/\s*\((?:COFOG|ESSPROS)\)/g, '');
  const NEJVIC = 12;
  let pocitadlo = 0;

  // Položky hledání: ukazatele ze všech témat (bez sekcí jen pro jeden stát) a státy.
  function polozky(sections, countries) {
    const vysledek = [];
    // Tematické ukazatele mají při stejné shodě přednost před rozpočtovými položkami.
    const poradi = [...sections].sort((a, b) => Boolean(b.indicatorTopic) - Boolean(a.indicatorTopic));
    for (const section of poradi) {
      if (section.country || section.profile) continue;
      const rows = section.rows.filter((row) => row.parent);
      const tema = bezMetodiky(section.name);
      const skupina = section.indicatorTopic ? '' : section.source?.startsWith('spr_') ? 'sociální dávky' : 'rozpočet';
      const kde = skupina ? tema + ' (' + skupina + ')' : tema;
      for (const row of rows) {
        const dvojnik = rows.some((o) => o.code !== row.code && o.name === row.name);
        const rodic = dvojnik && section.rows.find((o) => o.code === row.parent)?.name;
        const nazev = rodic ? row.name + ' · ' + rodic : row.name;
        vysledek.push({druh:'ukazatel', nazev, kde, klic:section.id + '.' + row.code,
          text:bezDiakritiky(nazev), okoli:bezDiakritiky(tema + ' ' + skupina + ' ' + row.code), vek:section.id === 'vek'});
      }
    }
    for (const c of countries) {
      vysledek.push({druh:'stat', nazev:c.name, kod:c.code, text:bezDiakritiky(c.name),
        okoli:bezDiakritiky(c.code + ' ' + (prezdivky[c.code] || '') + (c.code === 'EL' ? ' gr' : '') + (c.code === 'GB' ? ' uk' : ''))});
    }
    return vysledek;
  }

  // Nižší skóre = lepší shoda; null = položka neodpovídá všem slovům dotazu.
  function skore(p, dotaz, slova) {
    if (!slova.every((s) => p.text.includes(s) || p.okoli.includes(s))) return null;
    let s = p.text.startsWith(dotaz) ? 0 : p.text.split(/[\s·(),–-]+/).some((w) => w.startsWith(slova[0])) ? 1 : p.text.includes(dotaz) ? 2 : 3;
    if (p.druh === 'stat' && p.okoli.split(/\s+/).includes(dotaz)) s = 0;
    // Věkové skupiny pyramidy (Muži · 0–4 let…) jsou dlouhý seznam, mají až za ostatními.
    return s + (p.vek ? 4 : 0) + (p.druh === 'stat' ? 0 : .5);
  }

  function hledej(seznam, dotaz) {
    const q = bezDiakritiky(dotaz).trim().replace(/\s+/g, ' ');
    if (!q) return [];
    const slova = q.split(' ');
    // Při stejném skóre rozhoduje pořadí v katalogu (hlavní ukazatel tématu bývá první).
    return seznam.map((p, i) => ({p, i, s:skore(p, q, slova)})).filter((x) => x.s != null)
      .sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.p);
  }

  function uzel(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  // Pole s našeptávačem. nacti() vrací seznam položek (může být asynchronní), vyber(p) provede volbu.
  function vytvorPole({popisek, napoveda, popisStatu, nacti, vyber}) {
    const cislo = ++pocitadlo;
    const obal = uzel('div', 'hledani');
    const label = uzel('label', 'hledani-popisek', popisek);
    const input = uzel('input', 'hledani-pole');
    const list = uzel('ul', 'hledani-nabidka');
    const stav = uzel('p', 'hledani-stav');
    input.id = 'hledani-pole-' + cislo;
    list.id = 'hledani-nabidka-' + cislo;
    label.htmlFor = input.id;
    Object.assign(input, {type:'search', autocomplete:'off', spellcheck:false, placeholder:napoveda});
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', list.id);
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', popisek);
    list.hidden = true;
    stav.setAttribute('role', 'status');
    stav.className = 'hledani-stav';
    const misto = uzel('div', 'hledani-misto');
    misto.append(input, list);
    obal.append(label, misto, stav);

    let seznam = null, vysledky = [], aktivni = -1, nacitani = null;

    async function data() {
      if (seznam) return seznam;
      nacitani ||= Promise.resolve(nacti()).then((s) => (seznam = s)).catch(() => { nacitani = null; return null; });
      return nacitani;
    }

    function zavri() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      aktivni = -1;
    }

    function zvyrazni(i) {
      aktivni = i;
      for (const [j, li] of [...list.children].entries()) li.setAttribute('aria-selected', String(j === i));
      const li = list.children[i];
      if (li) {
        input.setAttribute('aria-activedescendant', li.id);
        li.scrollIntoView({block:'nearest'});
      } else input.removeAttribute('aria-activedescendant');
    }

    async function ukaz() {
      const dotaz = input.value;
      const s = await data();
      if (dotaz !== input.value) return;
      if (!s) {
        stav.textContent = 'Seznam ukazatelů a států se nepodařilo načíst.';
        return zavri();
      }
      const vse = hledej(s, dotaz);
      vysledky = vse.slice(0, NEJVIC);
      list.replaceChildren(...vysledky.map((p, i) => {
        const li = uzel('li', 'hledani-volba hledani-' + p.druh);
        li.id = list.id + '-' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.append(uzel('span', 'hledani-nazev', p.nazev), uzel('span', 'hledani-kde', p.druh === 'stat' ? popisStatu : p.kde));
        return li;
      }));
      if (!dotaz.trim()) stav.textContent = '';
      else if (!vse.length) stav.textContent = 'Nic nenalezeno. Zkus jiné slovo nebo kratší část názvu.';
      else stav.textContent = vse.length > NEJVIC ? 'Zobrazeno ' + NEJVIC + ' z ' + vse.length + ' výsledků, upřesni hledání.' :
        vse.length === 1 ? '1 výsledek' : vse.length + (vse.length < 5 ? ' výsledky' : ' výsledků');
      const otevrit = vysledky.length > 0;
      list.hidden = !otevrit;
      input.setAttribute('aria-expanded', String(otevrit));
      zvyrazni(otevrit ? 0 : -1);
    }

    function zvol(i) {
      const p = vysledky[i];
      if (!p) return;
      zavri();
      input.value = '';
      stav.textContent = '';
      vyber(p);
    }

    input.addEventListener('focus', () => { data(); });
    input.addEventListener('input', ukaz);
    input.addEventListener('keydown', (e) => {
      const n = vysledky.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) { if (input.value.trim()) ukaz(); return; }
        if (!n) return;
        zvyrazni(e.key === 'ArrowDown' ? (aktivni + 1) % n : (aktivni - 1 + n) % n);
      } else if (e.key === 'Enter') {
        if (!list.hidden && aktivni >= 0) {
          e.preventDefault();
          zvol(aktivni);
        }
      } else if (e.key === 'Escape') {
        if (!list.hidden) {
          e.preventDefault();
          zavri();
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
          stav.textContent = '';
        }
      } else if (e.key === 'Tab') zavri();
    });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) zavri(); }, 0));
    // Kliknutí do nabídky nesmí vzít poli fokus dřív, než se volba provede.
    list.addEventListener('pointerdown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const li = e.target.closest('li[role=option]');
      if (li) zvol([...list.children].indexOf(li));
    });
    list.addEventListener('pointermove', (e) => {
      const li = e.target.closest('li[role=option]');
      if (li) {
        const i = [...list.children].indexOf(li);
        if (i !== aktivni) zvyrazni(i);
      }
    });
    return obal;
  }

  // ---------- Úvod ----------
  function uvod(misto) {
    const base = new URL('data/v1/', document.baseURI);
    async function nacti() {
      const shared = window.statistikyIndex ||= fetch(new URL('index.json', base), {cache:'no-cache'})
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      const index = await shared.catch((e) => { window.statistikyIndex = null; throw e; });
      const odpoved = await fetch(new URL(index.catalog, base));
      if (!odpoved.ok) throw new Error('HTTP ' + odpoved.status);
      const katalog = await odpoved.json();
      const temata = Object.entries(katalog.indicators?.topics || {}).map(([id, name]) => ({id, name, indicatorTopic:true,
        rows:katalog.indicators.items.filter((i) => i.topic === id).map((i) => ({...i, parent:'ukazatele'}))}));
      const kryti = {id:'kryti', name:'Rozpočtová bilance', source:'gov_10a_main',
        rows:[{code:'TE', parent:null, name:'Výdaje celkem'}, {code:'TR', parent:'TE', name:'Krytí veřejných výdajů příjmy'}]};
      const staty = katalog.countries.filter((c) => index.countries?.[c.code]).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
      return polozky([...katalog.sections, kryti, ...temata], staty);
    }
    misto.replaceChildren(vytvorPole({
      popisek:'Najít ukazatel nebo stát', napoveda:'Např. nezaměstnanost, dožití, Německo', popisStatu:'Stát · karta státu', nacti,
      vyber(p) {
        location.href = p.druh === 'stat' ? 'staty/#' + new URLSearchParams({stat:p.kod}) :
          'finance/#' + new URLSearchParams({zobrazeni:'srovnani', ukazatel:p.klic});
      }
    }));
    misto.hidden = false;
  }

  // ---------- Srovnání, Mapa a Časové řady ----------
  function finance() {
    const filtry = document.querySelector('#comparison .comparison-filters');
    if (!filtry) return;
    let db = null, pole = null, pohled = 'srovnani';
    const pohledy = ['srovnani', 'mapa', 'vyvoj'];
    window.addEventListener('statistiky:vykresleno', (e) => {
      try { obnov(e); } catch (chyba) { console.warn('Hledání:', chyba); }
    });
    function obnov(e) {
      const view = e.detail?.view;
      if (view) pohled = view;
      if (e.detail?.db && e.detail.db !== db) {
        db = e.detail.db;
        pole?.remove();
        pole = null;
      }
      if (!db) return;
      if (!pole) {
        pole = vytvorPole({
          popisek:'Najít ukazatel nebo stát', napoveda:'Např. nezaměstnanost, dožití, Německo', popisStatu:'Stát · vybrat jako první stát',
          nacti:() => polozky(db.sections, db.countries),
          vyber(p) {
            const fragment = location.hash.slice(1);
            const params = new URLSearchParams(fragment.includes('=') ? fragment : '');
            params.delete('zobrazeni');
            if (p.druh === 'stat') {
              params.set('stat', p.kod);
              if (params.get('porovnat') === p.kod) params.delete('porovnat');
            } else {
              params.set('ukazatel', p.klic);
              for (const k of ['poradi-od', 'poradi-do', 'poradi-hledat']) params.delete(k);
            }
            location.hash = 'zobrazeni=' + pohled + '&' + params;
          }
        });
        pole.classList.add('hledani-srovnani');
        filtry.before(pole);
      }
      pole.hidden = !pohledy.includes(view) || document.getElementById('comparison')?.classList.contains('table-mode');
    }
  }

  window.StatistikyHledani = {polozky, hledej, vytvorPole};
  const misto = document.getElementById('uvod-hledani');
  if (misto) uvod(misto);
  else finance();
})();
