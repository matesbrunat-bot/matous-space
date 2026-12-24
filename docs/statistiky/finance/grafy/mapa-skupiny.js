'use strict';

// Skupiny států: členství v uskupeních (jediné místo v repozitáři) a řada
// „čipů“ nad mapou hodnot. Čip nastaví stávající filtr seznamu „Pořadí států“
// (parametr adresy poradi-uzemi), takže pořadí, počty, mapa i ostatní grafy
// ukazují stejný výběr. Kontinent (a EU27 nebo eurozóna) zároveň přepne výřez mapy.
//
// StatGrafy.skupiny:
//   nazvy                  kód → název ('eu', 'eurozona', 'oecd', 'g20', 'evropa' …)
//   nabidka                [[nadpis skupiny voleb, [[kód, název], …]], …] pro <select> filtru
//   clen(kod, stat, eu)    true/false: patří stát (kód státu) do skupiny; null = neznámá skupina
//   vyrez(kod)             klíč výřezu mapy pro skupinu, nebo null (celý svět)
(() => {
  const S = StatGrafy;

  // Členství k 15. 12. 2026 (ověřeno: ECB a Banque de France – Bulharsko je od 1. 1. 2026
  // 21. členem eurozóny; OECD má 38 členů, přistoupení Bulharska, Chorvatska a Rumunska
  // dosud neproběhlo). Kódy jsou jako v datech (Řecko = EL, Spojené království = GB).
  // Při změně členství uprav jen tento blok a datum.
  const CLENOVE = {
    eurozona:'AT BE BG CY DE EE EL ES FI FR HR IE IT LT LU LV MT NL PT SI SK',
    oecd:'AT AU BE CA CH CL CO CR CZ DE DK EE EL ES FI FR GB HU IE IL IS IT JP KR LT LU LV MX NL NO NZ PL PT SE SI SK TR US',
    // 19 států G20; Evropská unie a Africká unie jsou členy jako celky, na mapě je nevybarvujeme.
    g20:'AR AU BR CA CN DE FR GB ID IN IT JP KR MX RU SA TR US ZA'
  };
  const mnoziny = Object.fromEntries(Object.entries(CLENOVE).map(([k, v]) => [k, new Set(v.split(' '))]));

  const uskupeni = {eu:'EU27', eurozona:'Eurozóna', oecd:'OECD', g20:'G20'};
  const nazvy = {...uskupeni, 'mimo-eu':'Mimo EU', ...S.oblastiNazvy};
  const popisy = {eu:'27 členských států Evropské unie', eurozona:'21 států s eurem (od roku 2026 i Bulharsko)',
    oecd:'38 členských států OECD', g20:'19 států skupiny G20 (bez EU a Africké unie jako celků)'};

  // eu (a mimo-eu) řeší přímo filtr podle příznaku country.eu v datech.
  function clen(skupina, kod, eu) {
    if (skupina === 'eu') return eu !== false;
    if (skupina === 'mimo-eu') return eu === false;
    if (mnoziny[skupina]) return mnoziny[skupina].has(kod);
    if (S.oblastiNazvy[skupina]) return S.oblast(kod) === skupina;
    return null;
  }
  const vyrez = (skupina) => S.oblastiNazvy[skupina] && S.mapa?.vyrezy[skupina] ? skupina :
    ['eu', 'eurozona'].includes(skupina) ? 'evropa' : null;

  S.skupiny = {nazvy, popisy, clen, vyrez, clenove:CLENOVE,
    nabidka:[['Uskupení', Object.entries(uskupeni).filter(([k]) => k !== 'eu')], ['Kontinenty', Object.entries(S.oblastiNazvy)]]};

  // ---------- Čipy nad mapou ----------
  const KLIC = 'poradi-uzemi';
  S.mapa.rozsir({id:'skupiny', poradi:20, init(api) {
    const {ctx, href, params, rezim} = api;
    const aktualni = params.get(KLIC) || null;
    const radky = ctx.rows || [];
    const pocet = (skupina) => radky.filter((e) => e.value != null && (skupina == null || clen(skupina, e.country.code, e.country.eu))).length;

    const nav = S.html('nav', 'graf-prepinac mapa-skupiny' + (rezim === 'pohled' ? ' je-plovouci' : ''));
    nav.setAttribute('aria-label', 'Skupina států');
    nav.append(S.html('span', 'graf-prepinac-nazev', 'Skupina'));
    const volby = [[null, 'Svět'], ...Object.entries(uskupeni), ...Object.entries(S.oblastiNazvy)];
    for (const [kod, nazev] of volby) {
      const a = document.createElement('a');
      a.href = href({[KLIC]:kod, vyrez:vyrez(kod) || 'svet', 'mapa-trida':null, 'mapa-pohled':null});
      a.dataset.skupina = kod || 'svet';
      const n = pocet(kod);
      a.append(nazev);
      a.title = (kod ? popisy[kod] || nazev : 'Všechny státy') + ' · s údajem ' + n;
      if (kod === aktualni) a.setAttribute('aria-current', 'true');
      nav.append(a);
    }
    if (!aktualni) nav.querySelector('[data-skupina="svet"]').setAttribute('aria-current', 'true');
    if (rezim === 'pohled') {
      api.pridejNaMapu(nav, 'vlevo-nahore');
      // Na úzkém displeji je řada posuvná: zvolený čip posuň do zorného pole.
      const zvoleny = nav.querySelector('[aria-current]');
      requestAnimationFrame(() => { if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = zvoleny.offsetLeft - nav.clientWidth / 3; });
    } else api.pridejDoListy(nav);
    return () => nav.remove();
  }});
})();
