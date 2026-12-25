'use strict';

// Zkrácený výpis dlouhých grafů na telefonu (žebříček, Změna, Teplotní mapa).
// Na úzkém dotykovém displeji nemají grafy vlastní svislý posuv, aby tah prstem
// posouval stránku. Místo toho ukážou prvních 20 států (vybraný a porovnávaný stát
// vždy) a tlačítko „Zobrazit všech N států“. Rozbalení platí do obnovení stránky
// pro stejný graf, ukazatel a rok.
(() => {
  const {L} = StatJazyk;
  const G = StatGrafy;
  const LIMIT = 20;
  const dotyk = window.matchMedia('(max-width: 640px) and (hover: none), (max-width: 640px) and (pointer: coarse)');
  const rozbalene = new Set();
  let zamerit = null;

  // Vrátí počet zobrazených položek, nebo null, když se nezkracuje.
  function limit(klic, celkem) {
    if (!dotyk.matches || rozbalene.has(klic) || celkem <= LIMIT + 2) return null;
    return LIMIT;
  }
  // Prvních LIMIT položek v daném pořadí a k tomu položky, které musí zůstat (vybrané státy).
  function zkrat(polozky, klic, musi = () => false) {
    if (limit(klic, polozky.length) == null) return {polozky, zkraceno:false};
    return {polozky:polozky.filter((p, i) => i < LIMIT || musi(p)), zkraceno:true};
  }
  // Tlačítko pod grafem; po rozbalení se graf překreslí a fokus přejde na první nově zobrazený řádek.
  function tlacitko(panel, klic, celkem, dalsiGeo) {
    const b = G.html('button', 'graf-vsechny', L('Zobrazit všech ' + celkem + ' států', 'Show all ' + celkem + ' countries'));
    b.type = 'button';
    b.onclick = () => {
      rozbalene.add(klic);
      zamerit = dalsiGeo || null;
      G.prekresli();
    };
    panel.append(b);
    return b;
  }
  // Po překreslení vrátí fokus na řádek, kterým výpis pokračuje.
  function obnovFokus(panel) {
    if (!zamerit) return;
    const geo = zamerit;
    zamerit = null;
    requestAnimationFrame(() => panel.querySelector('[data-geo="' + geo + '"]')?.focus({preventScroll:true}));
  }
  // Na telefonu graf nesmí mít vlastní svislý posuv.
  const bezPosuvu = () => dotyk.matches;
  dotyk.addEventListener?.('change', () => G.prekresli());

  G.mobilVypis = {limit, zkrat, tlacitko, obnovFokus, bezPosuvu, LIMIT};
})();
