'use strict';

// Příběhy na mapě: připravené zastávky v pohledu Mapa světa (#mapa).
// Každý příběh = ukazatel + rok + výřez (případně přiblížení na box v souřadnicích
// podkladu mapa.json) + krátký komentář. Výběr příběhu přejde na jeho adresu
// (…&pribeh=<id>), mapa se překreslí a rozšíření ukáže kartu s popiskem a šipkami
// (v rohu `roh`, výchozí vpravo dole).
// Čísla v komentářích pocházejí z dat v docs/statistiky/data/v1/srovnani/ a ověřuje je
// test/finance-tabulky.test.cjs; při aktualizaci dat je přepočítej.
(() => {
  const S = StatGrafy, M = S.mapa;
  if (!M?.rozsir) return;

  const pribehy = [
    {id:'inflace-2022', nazev:'Inflační vlna roku 2022', ukazatel:'ekonomika.inflace', nazevUkazatele:'Spotřebitelská inflace', rok:'2022',
      vyrez:'evropa',
      text:'Medián EU27 vyskočil z 2,6 % v roce 2021 na 8,8 %. Nejvíc zdražovalo Pobaltí: Litva 19,7 %, Estonsko 19,4 % a Lotyšsko 17,3 %. ' +
        'Dvouciferná inflace zasáhla 10 z 27 států EU.'},
    {id:'inflace-2023', nazev:'Inflace se drží ve střední Evropě', ukazatel:'ekonomika.inflace', nazevUkazatele:'Spotřebitelská inflace', rok:'2023',
      vyrez:'evropa',
      text:'Medián EU27 klesl na 6,3 %, ale ve střední Evropě zdražování pokračovalo: Maďarsko 17,1 %, Polsko 11,5 %, Česko 10,7 % a Slovensko 10,5 %.'},
    {id:'dluh-2025', nazev:'Kdo překračuje 60 % HDP', ukazatel:'dluh.dluh-hdp', nazevUkazatele:'Hrubý veřejný dluh', rok:'2025',
      vyrez:'evropa',
      text:'Maastrichtskou hranici 60 % HDP překročilo 12 z 27 států EU, pět z nich má dluh nad 100 % HDP. ' +
        'Nejvýš je Řecko (145,4 %) a Itálie (136,7 %), Česko má 44,2 %.'},
    {id:'doziti-2021', nazev:'Pandemie zkrátila život', ukazatel:'zdravi.doziti', nazevUkazatele:'Naděje dožití při narození', rok:'2021',
      vyrez:'amerika', box:[195, 115, 230, 310],
      text:'Proti roku 2019 klesla naděje dožití ve 131 ze 156 států. Nejvíc v Latinské Americe: v Bolívii z 67,8 na 61,4 roku, ' +
        'v Paraguayi o 5,6 a v Mexiku o 4,8 roku. Česko ztratilo 2,0 roku.'},
    {id:'populace-2024', nazev:'Evropa, která ubývá', ukazatel:'demografie.rust-populace', nazevUkazatele:'Růst počtu obyvatel', rok:'2024',
      vyrez:'evropa',
      text:'Počet obyvatel klesal ve 22 ze 156 států, z toho v 8 státech EU. Nejrychleji ubývalo Moldavsko (−2,3 %), Albánie (−1,4 %) a Lotyšsko (−0,9 %).'},
    {id:'populace-zaliv-2024', nazev:'Nejrychlejší růst v Perském zálivu', ukazatel:'demografie.rust-populace', nazevUkazatele:'Růst počtu obyvatel',
      rok:'2024', vyrez:'blizky-vychod',
      text:'Nejrychleji ze všech států rostl Katar (7,3 %). Rychle přibývalo obyvatel i v dalších státech Perského zálivu: ' +
        've Spojených arabských emirátech (4,7 %), Saúdské Arábii (4,6 %) a Ománu (4,5 %), v Kuvajtu jen o 0,9 %. ' +
        'O více než 2,5 % za rok přibylo obyvatel ve 27 ze 156 států.'}
  ];
  M.pribehy = pribehy;

  // Adresa příběhu: čistý pohled Mapa, zachová se jen vybraný stát a srovnávaný stát.
  function adresa(p, params) {
    const q = new URLSearchParams({zobrazeni:'mapa', ukazatel:p.ukazatel, rok:p.rok});
    if (p.vyrez) q.set('vyrez', p.vyrez);
    for (const k of ['stat', 'porovnat']) if (params?.get(k)) q.set(k, params.get(k));
    q.set('pribeh', p.id);
    return '#' + q;
  }

  // Přiblížení na box se použije jen jednou po příchodu na adresu příběhu,
  // ne při každém překreslení (změna šířky, filtr), aby nepřebilo ruční posun.
  let prilozeno = null;
  let zaostritKartu = false;

  M.rozsir({id:'pribehy', poradi:30, init(api) {
    if (api.rezim !== 'pohled') return;
    const el = S.html, params = api.params;
    const aktivni = pribehy.find((p) => p.id === params.get('pribeh'));
    const indexAktivniho = pribehy.indexOf(aktivni);
    const sedi = aktivni && api.item.code === aktivni.ukazatel.split('.')[1];
    const odhlaseni = [];

    // --- Nabídka příběhů ---
    const obal = el('div', 'mapa-pribehy');
    const tlacitko = el('button', 'mapa-pribehy-tlacitko', 'Příběhy');
    tlacitko.type = 'button';
    tlacitko.setAttribute('aria-expanded', 'false');
    const nabidka = el('div', 'mapa-pribehy-nabidka');
    nabidka.id = 'mapa-pribehy-nabidka';
    nabidka.hidden = true;
    tlacitko.setAttribute('aria-controls', nabidka.id);
    const nadpis = el('p', 'mapa-pribehy-nadpis', 'Příběhy na mapě');
    nadpis.id = 'mapa-pribehy-nadpis';
    const seznam = el('ol', 'mapa-pribehy-seznam');
    seznam.setAttribute('aria-labelledby', nadpis.id);
    for (const p of pribehy) {
      const li = el('li');
      const a = el('a');
      a.href = adresa(p, params);
      a.dataset.pribeh = p.id;
      a.append(el('strong', '', p.nazev), el('small', '', p.nazevUkazatele + ' · ' + p.rok));
      if (p === aktivni) a.setAttribute('aria-current', 'step');
      a.addEventListener('click', () => { zaostritKartu = true; });
      li.append(a);
      seznam.append(li);
    }
    nabidka.append(nadpis, seznam);
    obal.append(tlacitko, nabidka);

    const otevri = (ano, zaostrit) => {
      nabidka.hidden = !ano;
      tlacitko.setAttribute('aria-expanded', String(ano));
      obal.classList.toggle('je-otevrena', ano);
      // Rám mapy ořezává přesah, nabídka se proto vejde do výšky mapy a zbytek posouvá.
      if (ano) nabidka.style.maxHeight = Math.max(160, api.obal.clientHeight - obal.offsetTop - obal.offsetHeight - 24) + 'px';
      if (ano && zaostrit) (seznam.querySelector('[aria-current]') || seznam.querySelector('a'))?.focus();
    };
    tlacitko.addEventListener('click', () => otevri(nabidka.hidden, true));
    obal.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !nabidka.hidden) { otevri(false); tlacitko.focus(); ev.preventDefault(); }
    });
    const venku = (ev) => { if (!obal.contains(ev.target)) otevri(false); };
    document.addEventListener('pointerdown', venku);
    obal.addEventListener('focusout', (ev) => { if (ev.relatedTarget && !obal.contains(ev.relatedTarget)) otevri(false); });
    api.pridejNaMapu(obal, 'vlevo-nahore');

    // --- Karta aktivního příběhu ---
    let karta = null;
    if (aktivni && sedi) {
      karta = el('section', 'mapa-pribeh-karta');
      karta.setAttribute('aria-labelledby', 'mapa-pribeh-titulek');
      const poradi = el('p', 'mapa-pribeh-poradi', 'Příběh ' + (indexAktivniho + 1) + ' z ' + pribehy.length);
      const titulek = el('h3', 'mapa-pribeh-titulek', aktivni.nazev);
      titulek.id = 'mapa-pribeh-titulek';
      titulek.tabIndex = -1;
      const text = el('p', 'mapa-pribeh-text', aktivni.text);
      const zdroj = el('p', 'mapa-pribeh-zdroj', aktivni.nazevUkazatele + ' · rok ' + aktivni.rok + ' · ' +
        (M.vyrezy[aktivni.vyrez]?.nazev || 'Svět'));
      const jinyRok = el('p', 'mapa-pribeh-jiny-rok');
      jinyRok.hidden = true;
      const navigace = el('nav', 'mapa-pribeh-navigace');
      navigace.setAttribute('aria-label', 'Další příběhy');
      const sipka = (p, popis, nazev, trida) => {
        if (!p) { const s = el('span', trida + ' je-neaktivni', popis); s.setAttribute('aria-hidden', 'true'); return s; }
        const a = el('a', trida, popis);
        a.href = adresa(p, params);
        a.title = p.nazev;
        a.setAttribute('aria-label', nazev + ': ' + p.nazev);
        a.addEventListener('click', () => { zaostritKartu = true; });
        return a;
      };
      const zavrit = el('a', 'mapa-pribeh-zavrit', 'Zavřít');
      zavrit.href = api.href({pribeh:null});
      zavrit.setAttribute('aria-label', 'Zavřít příběh');
      navigace.append(sipka(pribehy[indexAktivniho - 1], '← Předchozí', 'Předchozí příběh', 'mapa-pribeh-predchozi'),
        sipka(pribehy[indexAktivniho + 1], 'Další →', 'Další příběh', 'mapa-pribeh-dalsi'), zavrit);
      karta.append(poradi, titulek, text, zdroj, jinyRok, navigace);
      api.pridejNaMapu(karta, aktivni.roh || 'vpravo-dole');

      // Posuvník roku může ukázat jiný rok, než o kterém příběh mluví.
      const prepisRok = (r) => {
        const jiny = String(r) !== aktivni.rok;
        jinyRok.hidden = !jiny;
        text.classList.toggle('je-jiny-rok', jiny);
        if (!jiny) return;
        jinyRok.replaceChildren('Mapa teď ukazuje rok ' + r + '. ');
        const zpet = el('button', 'mapa-pribeh-zpet', 'Zpět na ' + aktivni.rok);
        zpet.type = 'button';
        zpet.addEventListener('click', () => { location.hash = adresa(aktivni, params); api.obarvi(aktivni.rok); });
        jinyRok.append(zpet);
      };
      odhlaseni.push(api.on('obarveno', prepisRok));
      prepisRok(api.rok());

      // Přiblížení na box příběhu, jednou po příchodu na jeho adresu.
      if (aktivni.box && prilozeno !== location.hash && String(api.rok()) === aktivni.rok) api.platno.prilozNa(aktivni.box);
      prilozeno = location.hash;
      if (zaostritKartu) { zaostritKartu = false; titulek.focus({preventScroll:true}); }
    } else {
      prilozeno = null;
    }

    return () => {
      document.removeEventListener('pointerdown', venku);
      for (const u of odhlaseni) u();
    };
  }});
})();
