'use strict';

function createFinanceCharts({el, node, styled, svgNode, link, href, chartValue, chartPercent, number, tickStep, download}) {
  const labels = {poradi:'Žebříček', mapa:'Mapa', histogram:'Histogram', osa:'Srovnávací osa', body:'Bodový graf',
    skladba:'Věková skladba', pyramida:'Věková pyramida', prstenec:'Složení výdajů', cara:'Čáry', sloupce:'Sloupce'};
  const icons = {
    poradi:'M3 4h15 M3 9h11 M3 14h6', mapa:'M2 5l5-3 6 3 6-2v11l-6 3-6-3-5 2z M7 2v12 M13 5v12',
    histogram:'M2 16h18 M4 15v-5h4v5 M8 15V4h4v11 M12 15V7h4v8', osa:'M2 10h18 M5 7v6 M9 5v10 M16 6v8',
    body:'M4 13h.1 M7 9h.1 M12 12h.1 M13 6h.1 M18 3h.1', skladba:'M2 4h18v4H2z M7 4v4 M14 4v4 M2 11h18v4H2z M10 11v4 M16 11v4',
    prstenec:'M10 2a7.5 7.5 0 1 0 .1 0 M10 6a3.5 3.5 0 1 0 .1 0 M10 2v4 M14 10h3.5',
    cara:'M2 14l5-6 5 3 7-8', sloupce:'M3 16V9h3v7 M9 16V3h3v13 M15 16V6h3v10',
    pyramida:'M8 3h6 M6 7h10 M4 11h14 M2 15h18 M11 2v14'
  };
  const ageKeys = ['deti','vek-15-64','seniori'];
  const ageLabels = ['0–14 let','15–64 let','65 a více let'];
  const ageColors = ['#acd4e6','#3c71b5','#153875'];
  const agePercent = new Intl.NumberFormat('cs-CZ',{style:'percent',maximumFractionDigits:1});
  const partsPalette = ['#173d98','#245cba','#3988aa','#88b7d5','#b4cbe9'];
  let geography;
  let mapSizer;

  function selection(section, row, params, time) {
    const choices = time ? ['cara','sloupce'] : ['poradi','mapa','histogram','osa'];
    const age = ageKeys.includes(row.code);
    if (!time && row.unit) choices.push('body');
    if (!time && age) choices.unshift('skladba');
    if (!time && section.id === 'vek') choices.unshift('pyramida');
    if (!time && section.id === 'ucel') choices.unshift('prstenec');
    for (const t of StatGrafy.nabidka({section,row,time})) if (!choices.includes(t.id)) choices.push(t.id);
    let standard = time ? 'cara' : !row.unit ? 'osa' : 'poradi';
    if (!time && ['dluh-hdp','uroky-prijmy'].includes(row.code)) standard = 'body';
    if (!time && age) standard = 'skladba';
    if (!time && section.id === 'zdravi') standard = 'mapa';
    if (!time && section.id === 'vek') standard = 'pyramida';
    const key = time ? 'rada' : 'typ';
    const selected = choices.includes(params.get(key)) ? params.get(key) : standard;
    return {selected, choices, key};
  }

  function choose(section, row, params, time, table) {
    const nav = el('chart-types');
    nav.hidden = table;
    if (table) return '';
    const {selected, choices, key} = selection(section,row,params,time);
    const focused = nav.contains(document.activeElement) && document.activeElement.closest('a')?.dataset.type;
    const buttons = choices.map((type) => {
      const a = link(href({[key]:type, ukazatel:section.id + '.' + row.code}), '');
      a.dataset.type = type;
      const icon = svgNode('svg',{viewBox:'0 0 22 19','aria-hidden':'true'});
      const extra = StatGrafy.typ(type);
      icon.append(svgNode('path',{d:extra?.ikona || icons[type],'stroke-width':type === 'body' || extra?.tecky ? 3.6 : 1.65}));
      a.append(icon, node('span',extra?.nazev || labels[type]));
      if (type === selected) a.setAttribute('aria-current','true');
      return a;
    });
    nav.replaceChildren(...buttons);
    if (focused) buttons.find((a) => a.dataset.type === focused)?.focus({preventScroll:true});
    return selected;
  }

  function heading(panel, title, caption) {
    const head = styled('header','visual-heading');
    head.append(node('h3',title), styled('span','visual-caption',caption));
    panel.append(head);
  }

  function csvButton(container, rows, name) {
    const button = styled('button','visual-download','CSV grafu');
    button.type = 'button';
    button.onclick = () => download(rows, name);
    container.append(button);
  }

  function countryLink(entry, ctx) {
    const code = entry.country.code;
    const a = link(href({porovnat:code === ctx.primary.country.code ? ctx.peer?.code : code, rok:ctx.year}), entry.country.name);
    a.dataset.geo = code;
    a.title = [entry.country.name,chartValue(entry.value,ctx.item),entry.note].filter(Boolean).join(' · ');
    return a;
  }

  function scrollList(panel, name) {
    const list = styled('div','visual-list');
    list.tabIndex = 0;
    list.setAttribute('role','region');
    list.setAttribute('aria-label',name);
    panel.append(list);
    return list;
  }

  function bars(panel, ctx) {
    const {entries, available, primary, peer, item} = ctx;
    heading(panel,'Pořadí států','Státy s údajem ve výběru · ' + entries.length);
    if (!entries.length) return;
    const min = Math.min(0,...available.map((r) => r.value)), max = Math.max(0,...available.map((r) => r.value));
    const position = (v) => max === min ? 0 : (v-min)/(max-min)*100;
    const zero = position(0), head = styled('div','bar-head'), axis = styled('div','bar-axis');
    head.setAttribute('aria-hidden','true');
    const ticks = [...new Set([min, ...(zero > 12 && zero < 88 ? [0] : []), max])];
    for (const tick of ticks) {
      const label = node('span',number(tick));
      label.style.left = position(tick)+'%';
      axis.append(label);
    }
    head.append(node('span','Stát'),axis,node('span',item.unit || '%'));
    panel.append(head);
    const list = scrollList(panel,'Státy a hodnoty');
    list.style.setProperty('--zero',zero + '%');
    for (const entry of entries) {
      const a = countryLink(entry, ctx);
      a.className = 'visual-bar' + (entry.country === primary.country ? ' is-primary' : entry.country === peer ? ' is-peer' : '');
      const start = position(entry.value), track = styled('span','bar-track');
      const fill = styled('span','bar-fill');
      fill.classList.toggle('is-negative',entry.value < 0);
      fill.classList.toggle('is-zero',entry.value === 0);
      fill.style.left = Math.min(start,zero) + '%';
      fill.style.width = Math.abs(start-zero) + '%';
      track.setAttribute('aria-hidden','true');
      track.append(fill);
      a.setAttribute('aria-label',a.title);
      const value = item.unit && !item.unit.startsWith('%') ? number(entry.value) : chartPercent(entry.value).replace(/\s*%$/, '');
      a.replaceChildren(styled('span','bar-country',entry.country.name),track,
        styled('strong','bar-value',value));
      list.append(a);
    }
  }

  function histogram(panel, ctx) {
    const {entries, available, item} = ctx;
    heading(panel,'Rozdělení hodnot','Státy ve výběru · '+entries.length);
    if (!entries.length) return;
    const min = Math.min(...available.map((r) => r.value)), max = Math.max(...available.map((r) => r.value));
    const step = min === max ? 1 : tickStep((max-min)/7);
    const first = Math.floor(min/step), last = Math.ceil(max/step);
    const bounds = min === max ? [min] : Array.from({length:last-first+1},(_,i) => Number(((first+i)*step).toPrecision(14)));
    const bins = Array.from({length:Math.max(1,bounds.length-1)}, () => []);
    const index = (v) => {
      const end = bounds.findIndex((limit,i) => i>0 && v<limit);
      return end < 0 ? bins.length-1 : end-1;
    };
    entries.forEach((entry) => bins[index(entry.value)].push(entry));
    const peak = Math.max(...bins.map((b) => b.length));
    const unit = item.unit || '%';
    const boundText = (v) => new Intl.NumberFormat('cs-CZ',{maximumSignificantDigits:6}).format(v);
    const binText = (i) => min === max ? chartValue(min,item) : boundText(bounds[i]) +
      (i === bins.length-1 ? ' ≤ x ≤ ' : ' ≤ x < ') + boundText(bounds[i+1]) + ' ' + unit;
    const plot = styled('div','hist-plot'), range = styled('div','hist-range'), detail = styled('div','hist-detail');
    plot.setAttribute('role','group');
    plot.setAttribute('aria-label','Počet států v intervalech');
    panel.append(styled('p','visual-unit','Počet států'), plot, range, detail);
    const compactNumber = new Intl.NumberFormat('cs-CZ',{maximumSignificantDigits:4,notation:'compact'});
    bounds.forEach((v,i) => {
      const tick = node('span',Math.abs(v) >= 10000 ? compactNumber.format(v) : boundText(v));
      tick.style.left = (bounds.length === 1 ? 50 : i/(bounds.length-1)*100)+'%';
      range.append(tick);
    });
    range.after(styled('p','hist-unit',unit));
    function inspect(i) {
      [...plot.children].forEach((b,j) => b.setAttribute('aria-pressed',String(j === i)));
      const countries = styled('div','hist-members');
      for (const entry of bins[i]) {
        const a = countryLink(entry,ctx);
        a.append(' · ' + chartValue(entry.value,item));
        countries.append(a);
      }
      detail.replaceChildren(styled('strong','hist-label',binText(i) + ' · počet států ' + bins[i].length),countries);
    }
    bins.forEach((bin, i) => {
      const button = styled('button','hist-bin');
      button.type = 'button';
      button.dataset.count = bin.length;
      button.title = binText(i) + ' · počet států ' + bin.length;
      button.setAttribute('aria-label',button.title);
      button.style.setProperty('--height',100*bin.length/peak+'%');
      button.append(styled('span','hist-column'),styled('span','hist-count',bin.length));
      button.onclick = () => inspect(i);
      plot.append(button);
    });
    const active = entries.find((r) => r.country === ctx.peer) || entries.find((r) => r.country === ctx.primary.country);
    inspect(active ? index(active.value) : bins.findIndex((bin) => bin.length === peak));
  }

  function ageComposition(panel, ctx) {
    const data = ctx.db.indicatorData[ctx.year] || {};
    const groups = ctx.entries.map((entry) => ({entry, values:ageKeys.map((k) => data[entry.country.code]?.[k]?.[0])}))
      .filter(({values}) => values.every((v) => Number.isFinite(v) && v >= 0) && Math.abs(values.reduce((a,b) => a+b,0)-100) < .1);
    heading(panel,'Věková skladba obyvatel','Státy s úplnou skladbou · ' + groups.length);
    const legend = styled('div','parts-legend');
    ageLabels.forEach((label,i) => {
      const key = styled('span','parts-key',label);
      key.style.setProperty('--part',ageColors[i]);
      legend.append(key);
    });
    panel.append(legend);
    if (!groups.length) { panel.append(node('p','Ve výběru chybí úplná věková skladba.')); return; }
    const readout = styled('p','visual-readout');
    const describe = ({entry,values}) => entry.country.name + ' · ' + values.map((v,i) => ageLabels[i] + ' ' + chartPercent(v)).join(' · ');
    const selected = groups.find((g) => g.entry.country === ctx.peer) || groups.find((g) => g.entry.country === ctx.primary.country) || groups[0];
    readout.textContent = describe(selected);
    panel.append(readout);
    const list = scrollList(panel,'Podíly obyvatel podle věku');
    for (const group of groups) {
      const {entry,values} = group, a = countryLink(entry,ctx), track = styled('span','age-track');
      a.className = 'age-row';
      a.title = describe(group);
      a.setAttribute('aria-label',a.title);
      values.forEach((v,i) => {
        const segment = node('span');
        segment.style.width = v+'%';
        segment.style.background = ageColors[i];
        segment.append(node('small',agePercent.format(v/100)));
        track.append(segment);
      });
      a.replaceChildren(styled('span','bar-country',entry.country.name),track);
      a.onfocus = a.onpointerenter = () => { readout.textContent = describe(group); };
      a.onblur = a.onpointerleave = () => { readout.textContent = describe(selected); };
      list.append(a);
    }
    csvButton(panel,[['Rok','Stát',...ageLabels.map((s) => s+' (%)')],...groups.map((g) => [ctx.year,g.entry.country.name,...g.values])],
      'vekove-skupiny-'+ctx.year);
  }

  function spendingParts(section,cells) {
    const total = cells[section.root]?.[1];
    const groups = section.rows.filter((r) => r.parent === section.root && /^GF(0[1-9]|10)$/.test(r.code))
      .map((r) => ({...r,value:cells[r.code]?.[1]}));
    const sum = groups.reduce((s,r) => s+(r.value ?? 0),0);
    if (groups.length !== 10 || !(total > 0) || groups.some((r) => r.value == null || r.value < 0) || Math.abs(sum-total) > total*.001) return null;
    return {groups:groups.sort((a,b) => b.value-a.value),sum,total};
  }

  function ring(panel,ctx) {
    const {primary,year,section,accounts} = ctx, country = primary.country;
    heading(panel,'Složení veřejných výdajů',country.name + ' · ' + year + ' · COFOG');
    const verified = spendingParts(section,accounts(year,country,section));
    if (!verified) {
      panel.append(node('p','Pro tento stát a rok chybí úplný, součtově ověřený rozpis deseti účelů.')); return;
    }
    const {groups,sum,total} = verified;
    const parts = [...groups.slice(0,4),{name:'Ostatní účely',value:groups.slice(4).reduce((s,r) => s+r.value,0)}];
    const layout = styled('div','ring-layout'), keys = styled('div','ring-keys');
    const svg = svgNode('svg',{viewBox:'0 0 180 180',role:'img','aria-label':'Podíl účelů na celkových výdajích · ' + country.name});
    const currency = country.currency === 'CZK' ? 'Kč' : country.currency;
    const code = svgNode('text',{x:90,y:89,'text-anchor':'middle',class:'ring-code'});
    const when = svgNode('text',{x:90,y:109,'text-anchor':'middle',class:'ring-year'},country.code+' · '+year);
    function selectPart(index) {
      [...keys.children].forEach((key,i) => key.setAttribute('aria-pressed',String(i===index)));
      [...svg.querySelectorAll('circle')].forEach((arc,i) => arc.setAttribute('stroke-width',i===index ? 30 : 22));
      code.textContent = chartPercent(parts[index].value/total*100);
    }
    let offset = 0;
    parts.forEach((part,i) => {
      const fraction = 100*part.value/sum;
      const arc = svgNode('circle',{cx:90,cy:90,r:68,fill:'none',stroke:partsPalette[i],'stroke-width':24,
        pathLength:100,'stroke-dasharray':fraction+' '+(100-fraction),'stroke-dashoffset':-offset,transform:'rotate(-90 90 90)'});
      arc.append(svgNode('title',{},part.name+' · '+chartPercent(part.value/total*100)));
      arc.onclick = () => selectPart(i);
      svg.append(arc);
      offset += fraction;
      const key = styled('button','ring-key'), label = styled('span','parts-key',part.name);
      key.type = 'button';
      key.onclick = () => selectPart(i);
      label.style.setProperty('--part',partsPalette[i]);
      key.append(label,node('strong',chartPercent(part.value/total*100)));
      keys.append(key);
    });
    svg.append(code,when);
    const top = parts.findIndex((part) => part.code === ctx.item.code.slice(0,4));
    selectPart(top < 0 ? 4 : top);
    layout.append(svg,keys);
    const details = node('details'), list = styled('div','ring-detail');
    details.append(node('summary','Všech deset účelů a částky'),list);
    for (const group of groups) {
      const a = link(href({ukazatel:'ucel.'+group.code,typ:'poradi'}),group.name);
      const item = styled('div','ring-key');
      item.append(a,node('span',number(group.value/1000)+' mld. '+currency+' · '+chartPercent(group.value/total*100)));
      list.append(item);
    }
    panel.append(layout,details);
    csvButton(panel,[['Rok','Stát','Kód COFOG','Účel','mil. '+currency,'Podíl (%)'],
      ...groups.map((g) => [year,country.name,g.code,g.name,g.value,g.value/total*100])],'ucely-vydaju-'+country.code+'-'+year);
  }

  function loadMap() {
    if (!geography) {
      const embedded = el('map-snapshot');
      geography = (embedded ? Promise.resolve().then(() => JSON.parse(embedded.textContent)) :
        fetch('mapa.json?v=1').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }))
        .catch((e) => { geography = null; throw e; });
    }
    return geography;
  }

  async function map(panel, ctx) {
    const proportional = ['hdp','obyvatele'].includes(ctx.item.code) || ctx.item.topic === 'vek', zoom = ctx.params.get('vyrez') === 'evropa';
    heading(panel,proportional ? 'Mapa proporcionálních kruhů' : 'Mapa hodnot',ctx.item.unit || '%');
    const controls = styled('nav','map-controls');
    controls.setAttribute('aria-label','Výřez mapy');
    for (const [region,name] of [['svet','Svět'],['evropa','Evropa']]) {
      const a = link(href({typ:'mapa',vyrez:region === 'svet' ? null : region}),name);
      if ((region === 'evropa') === zoom) a.setAttribute('aria-current','true');
      controls.append(a);
    }
    const sheet = styled('div','map-sheet'), legend = styled('div','map-legend'), readout = styled('p','visual-readout');
    panel.append(controls,sheet,legend,readout);
    sheet.textContent = 'Načítání mapy…';
    let data;
    try { data = await loadMap(); }
    catch {
      if (!sheet.isConnected) return;
      const retry = node('button','Načíst znovu');
      retry.type = 'button';
      retry.onclick = () => { panel.replaceChildren(); map(panel,ctx); };
      sheet.replaceChildren(node('p','Mapový podklad se nepodařilo načíst.'),retry);
      return;
    }
    if (!sheet.isConnected) return;
    const extent = zoom ? data.europe : data.world;
    const svg = svgNode('svg',{viewBox:extent.join(' '),role:'group','aria-label':ctx.item.name+' · '+ctx.year});
    const defs = svgNode('defs',{}), stripe = zoom ? 1 : 3.8;
    const hatch = svgNode('pattern',{id:'map-missing',width:stripe,height:stripe,patternUnits:'userSpaceOnUse',patternTransform:'rotate(40)'});
    hatch.append(svgNode('rect',{width:stripe,height:stripe,fill:'#f4f6fb'}),svgNode('path',{d:'M0 0V'+stripe,stroke:'#71839c','stroke-width':stripe*.48}));
    defs.append(hatch); svg.append(defs);
    const values = ctx.available.map((e) => e.value), low = values.length ? Math.min(...values) : 0, high = values.length ? Math.max(...values) : 0;
    const maxRadius = zoom ? 7 : 28;
    const pale = [208,225,249], blue = [18,62,151], neutral = [239,242,245], warm = [160,78,42];
    const mix = (a,b,t) => 'rgb('+a.map((v,i) => Math.round(v+(b[i]-v)*t)).join(',')+')';
    function color(v) {
      if (low >= 0) return mix(pale,blue,high === low ? .65 : (v-low)/(high-low));
      return v < 0 ? mix(neutral,warm,v/low) : mix(neutral,blue,high > 0 ? v/high : 0);
    }
    const byCode = new Map(ctx.rows.map((r) => [r.country.code,r]));
    const defaultEntry = (ctx.peer && ctx.visible.has(ctx.peer.code) && byCode.get(ctx.peer.code)) ||
      (ctx.visible.has(ctx.primary.country.code) ? ctx.primary : ctx.entries[0]);
    const describe = (e) => [e.country.name,ctx.year,chartValue(e.value,ctx.item),e.note].filter(Boolean).join(' · ');
    const initial = defaultEntry ? describe(defaultEntry) : 'Ve výběru nejsou státy s dostupným údajem.';
    readout.textContent = initial;
    const bubbles = [];
    const locations = [];
    for (const feature of data.features) {
      const entry = byCode.get(feature.code), inside = ctx.visible.has(feature.code);
      const [cx,cy] = feature.point;
      const inView = cx >= extent[0] && cy >= extent[1] && cx <= extent[0]+extent[2] && cy <= extent[1]+extent[3];
      const active = entry && inside;
      const missing = inside && entry?.value == null;
      const fill = !entry || !inside ? '#dce4ec' : missing ? 'url(#map-missing)' : proportional ? '#cbdcf1' : color(entry.value);
      const shape = svgNode('path',{class:'map-land',d:feature.path,'fill-rule':'evenodd',fill});
      if (!active) { svg.append(shape); continue; }
      const a = svgNode('a',{href:href({porovnat:feature.code === ctx.primary.country.code ? ctx.peer?.code : feature.code,rok:ctx.year}),
        'data-geo':feature.code,'aria-label':describe(entry)});
      if (!inView) a.setAttribute('tabindex','-1');
      a.append(svgNode('title',{},describe(entry)),shape);
      if (entry === ctx.primary) a.classList.add('map-primary');
      if (entry.country === ctx.peer) a.classList.add('map-peer');
      a.onfocus = a.onpointerenter = () => { readout.textContent = describe(entry); };
      a.onblur = a.onpointerleave = () => { readout.textContent = initial; };
      svg.append(a);
      if (proportional && entry.value != null) {
        const r = high > 0 ? maxRadius*Math.sqrt(entry.value/high) : 0;
        const circle = svgNode('circle',{cx,cy,r:r || (zoom ? .4 : 1.8),fill:r ? '#2357ad' : 'none',class:'map-bubble'});
        // Make small circles usable even where a larger symbol overlaps the country.
        const symbol = a.cloneNode(false);
        symbol.removeAttribute('data-geo'); symbol.setAttribute('tabindex','-1');
        symbol.onpointerenter = a.onpointerenter; symbol.onpointerleave = a.onpointerleave;
        symbol.append(svgNode('title',{},describe(entry)),circle);
        bubbles.push({r,symbol});
      } else if (!feature.path || ['MT','LU'].includes(feature.code)) {
        a.append(svgNode('circle',{cx,cy,r:zoom ? .7 : 2.2,fill,class:'map-location'}));
        locations.push(a);
      }
    }
    svg.append(...locations);
    bubbles.sort((a,b) => b.r-a.r).forEach(({symbol}) => svg.append(symbol));
    sheet.replaceChildren(svg);
    if (ctx.focusedGeo) svg.querySelector('a[data-geo="'+ctx.focusedGeo+'"]')?.focus({preventScroll:true});
    if (values.length && !proportional) {
      const samples = low === high ? [low] : low < 0 && high > 0 ? [low,0,high] : [low,(low+high)/2,high];
      const key = styled('div','map-scale');
      const ramp = styled('div','map-ramp');
      ramp.style.background = samples.length === 1 ? color(low) : 'linear-gradient(90deg,'+samples.map(color).join(',')+')';
      const ticks = styled('div','map-ticks');
      samples.forEach((v) => ticks.append(node('span',chartValue(v,ctx.item))));
      key.append(ramp,ticks); legend.append(key);
    } else if (values.length) {
      const sizes = styled('div','bubble-key');
      for (const fraction of high > 0 ? [.25,1] : [0]) {
        const key = node('span'), circle = styled('i','bubble-sample');
        circle.dataset.radius = fraction ? maxRadius*Math.sqrt(fraction) : (zoom ? .4 : 1.8);
        key.append(circle,chartValue(high*fraction,ctx.item)); sizes.append(key);
      }
      legend.append(sizes);
      function sizeLegend() {
        const scale = svg.getScreenCTM()?.a;
        if (scale > 0) for (const circle of sizes.querySelectorAll('.bubble-sample')) {
          circle.style.setProperty('--diameter', (2*Number(circle.dataset.radius)*scale)+'px');
        }
      }
      sizeLegend();
      mapSizer = new ResizeObserver(sizeLegend);
      mapSizer.observe(svg);
    }
    const foot = styled('div','map-foot');
    foot.append(styled('span','map-missing-key','Bez údaje'),styled('span','map-other-key','Mimo výběr'),
      link('https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/','Podklad · Natural Earth'));
    panel.append(foot);
  }

  const methods = {
    poradi:'Pruh začíná na nule. Záporné hodnoty směřují doleva. Pořadí i výběr států odpovídají tabulce. Kliknutím na stát ho vybereš ke srovnání.',
    mapa:'Barva odpovídá hodnotě na stupnici. U celkového HDP a absolutních počtů obyvatel je hodnotě úměrná plocha kruhu. Výběrem země získáš přesnou hodnotu. Filtry států platí i pro mapu.',
    histogram:'Výška sloupce udává počet států ve stejně širokém intervalu. Kliknutím na interval zobrazíš jeho státy a jejich přesné hodnoty.',
    skladba:'Každý řádek představuje všechny obyvatele jednoho státu. Šířka části vyjadřuje podíl věkové skupiny. Řádek vyžaduje údaje za všechny tři skupiny.',
    pyramida:'Délka pruhu udává podíl skupiny na obyvatelstvu vlastní země. Obě země mají stejnou stupnici. Výběrem věku zobrazíš podíl i počet osob.',
    prstenec:'Čtyři největší účely výdajů mají vlastní výseč. Zbývajících šest je sečteno. Rozpis obsahuje podíly i částky za všech deset účelů.',
    body:'Každý bod spojuje dvě zveřejněné hodnoty jednoho státu. Volba druhého ukazatele mění svislou osu. Výběrem bodu zobrazíš dráhu státu v čase.',
    sloupce:'Dvojice sloupců patří jednomu roku a má společnou nulovou základnu. Chybějící hodnotu poznáš podle pomlčky v odečtu roku.',
    cara:el('method-trend').textContent, osa:el('method-year').textContent
  };
  function render(type,ctx) {
    const extra = StatGrafy.typ(type);
    const panel = el('annual-visual'), draw = extra ? (p, c) => extra.kresli(p, c) :
      {poradi:bars,histogram,mapa:map,skladba:ageComposition,pyramida,prstenec:ring}[type];
    const previous = panel.querySelector('.visual-list');
    const scroll = panel.dataset.type === type ? previous?.scrollTop : 0;
    const focused = panel.contains(document.activeElement) && document.activeElement?.dataset.geo;
    mapSizer?.disconnect();
    panel.replaceChildren();
    panel.hidden = !draw;
    panel.dataset.type = type;
    if (!draw) return;
    const byCode = new Map(ctx.available.map((r) => [r.country.code,r]));
    ctx.entries = [...ctx.visible].map((c) => byCode.get(c)).filter(Boolean);
    ctx.focusedGeo = focused;
    Object.assign(ctx, {type, deps:{el,node,styled,svgNode,link,href,chartValue,chartPercent,number,tickStep,download}, countryLink:(e) => countryLink(e,ctx),
      heading:(title,caption) => heading(panel,title,caption), csvButton:(rows,name) => csvButton(panel,rows,name)});
    const result = draw(panel,ctx);
    StatGrafy.nastroje(panel, {nazev:ctx.item.name + ' · ' + ctx.year, soubor:[type, ctx.item.code, ctx.year].join('-')});
    Promise.resolve(result).then(() => { if (panel.isConnected && panel.dataset.type === type)
      StatGrafy.nastroje(panel, {nazev:ctx.item.name + ' · ' + ctx.year, soubor:[type, ctx.item.code, ctx.year].join('-')}); });
    if (!ctx.entries.length && ['poradi','histogram'].includes(type)) panel.append(node('p','Ve výběru není žádná číselná hodnota.'));
    const list = panel.querySelector('.visual-list');
    if (list && scroll) list.scrollTop = scroll;
    if (list && focused) list.querySelector('[data-geo="'+focused+'"]')?.focus({preventScroll:true});
  }
  function pyramida(panel, ctx) {
    renderPopulationPyramids(panel, [ctx.primary.country, ctx.peer].filter(Boolean), ctx.db.indicatorData[ctx.year],
      ctx.year, ctx.db.indicators.sources.WPP_AGE5, Number(ctx.item.code.split('-').at(-1)));
  }
  const method = (type) => StatGrafy.typ(type)?.metoda || methods[type] || '';
  const extraKeys = (type, params, row) => StatGrafy.typ(type)?.klice?.(params, row) || [];
  const needsAllYears = (type) => Boolean(StatGrafy.typ(type)?.vsechnyRoky);
  const isExtra = (type) => typy.has(type);
  const typy = StatGrafy.typy;
  return {choose,selection,ageKeys,render,methods,method,extraKeys,needsAllYears,isExtra,spendingParts};
}
