'use strict';

// Stránka O datech: počty a data vydání zdrojů z aktuálního katalogu (data/v1), datum v citaci
// a kopírování citace. Bez JavaScriptu zůstane statický text s orientačními počty.
(() => {
  const el = (id) => document.getElementById(id);
  const datum = (d) => d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear();
  // Data vydání chodí jako 2026-10-13 nebo 2026-10-21T11:00:00+0200; bereme jen den.
  const den = (text) => /^\d{4}-\d{2}-\d{2}/.test(text || '') ? text.slice(0, 10) : null;
  const cesky = (iso) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '. ' + iso.slice(0, 4);
  const vydavatel = (nazev) => nazev.startsWith('OSN') ? 'OSN' : nazev;

  const citace = el('od-citace');
  if (citace) citace.textContent = citace.textContent.replace(/staženo .*$/, 'staženo ' + datum(new Date()) + '.');
  el('od-kopirovat')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(citace.textContent);
      el('od-kopirovano').textContent = 'Citace je ve schránce.';
    } catch {
      getSelection().selectAllChildren(citace);
      el('od-kopirovano').textContent = 'Citaci jsme označili, zkopíruj ji klávesou Ctrl+C nebo Cmd+C.';
    }
  });

  async function nacti() {
    const zaklad = new URL('../data/v1/', document.baseURI);
    const index = await fetch(new URL('index.json', zaklad), {cache:'no-cache'}).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
    const katalog = await CountryDataStore.fetchFile(zaklad, index.catalog);
    el('od-staty').textContent = katalog.countries.length;
    el('od-ukazatele').textContent = katalog.indicators.items.length;
    const roky = katalog.years.map(Number);
    el('od-roky').textContent = Math.min(...roky) + '–' + Math.max(...roky);

    const souhrn = new Map();
    for (const s of [...Object.values(katalog.sources), ...Object.values(katalog.indicators.sources)]) {
      const v = vydavatel(s.provider || '');
      const z = souhrn.get(v) || {sady:0, vydani:null};
      z.sady += 1;
      const d = den(s.updated);
      if (d && (!z.vydani || d > z.vydani)) z.vydani = d;
      souhrn.set(v, z);
    }
    for (const radek of document.querySelectorAll('#od-zdroje tr[data-vydavatel]')) {
      const z = souhrn.get(radek.dataset.vydavatel);
      if (!z) continue;
      radek.querySelector('[data-pole="sady"]').textContent = z.sady;
      radek.querySelector('[data-pole="vydani"]').textContent = z.vydani ? cesky(z.vydani) : '—';
    }
    el('od-vydani').textContent = 'Současné vydání obsahuje data za roky ' + Math.min(...roky) + ' až ' + Math.max(...roky) + '.';
  }
  nacti().catch(() => { /* Statický text stránky zůstane. */ });
})();
