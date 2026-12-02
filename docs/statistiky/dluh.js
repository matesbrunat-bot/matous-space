'use strict';

(() => {
  const chart = document.getElementById('debt-chart');
  const compact = matchMedia('(max-width: 40rem)');
  const format = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits: 2});
  const query = new URLSearchParams({freq:'A', sector:'S13', na_item:'GD', unit:'PC_GDP', geo:'CZ', sinceTimePeriod:'2015'});
  const source = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1?' + query;

  function draw(points) {
    const first = points[0], last = points.at(-1);
    const min = points.reduce((a, b) => a.value < b.value ? a : b);
    const max = Math.max(...points.map((p) => p.value));
    const width = compact.matches ? 420 : 1000, height = compact.matches ? 250 : 340;
    const left = 60, right = width - 18, top = 27, bottom = height - 31;
    const range = Math.max(1, max - min.value);
    const magnitude = 10 ** Math.floor(Math.log10(range / 4));
    const step = [1, 2, 5, 10].find((n) => n * magnitude >= range / 4) * magnitude;
    const lowTick = Math.floor((min.value - range * .06) / step);
    const highTick = Math.ceil((max + range * .06) / step);
    const x = (p) => first.year === last.year ? (left + right) / 2 : left + (p.year - first.year) / (last.year - first.year) * (right - left);
    const y = (p) => bottom - (p.value / step - lowTick) / (highTick - lowTick) * (bottom - top);
    const percent = (value) => format.format(value) + ' %';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', 'debt-title debt-values');
    function add(tag, attributes, text) {
      const element = document.createElementNS(svg.namespaceURI, tag);
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      if (text !== undefined) element.textContent = text;
      svg.append(element);
    }
    add('desc', {id:'debt-values'}, points.map((p) => p.year + ' · ' + percent(p.value) + ' HDP').join('. '));
    for (let tick = lowTick; tick <= highTick; tick++) {
      const value = tick * step, cy = y({value});
      add('line', {class:'grid', x1:left, x2:right, y1:cy, y2:cy});
      add('text', {x:left - 8, y:cy + 5, 'text-anchor':'end'}, percent(value));
    }
    const intervals = Math.min(compact.matches ? 3 : 5, last.year - first.year);
    for (let i = 0; i <= intervals; i++) {
      const year = first.year + (intervals ? Math.round(i / intervals * (last.year - first.year)) : 0);
      const cx = x({year});
      add('line', {class:'grid', x1:cx, x2:cx, y1:top, y2:bottom});
      add('text', {x:cx, y:bottom + 24, 'text-anchor':i === 0 ? 'start' : i === intervals ? 'end' : 'middle'}, year);
    }
    const path = points.map((p, i) => (points[i-1]?.year === p.year - 1 ? 'L' : 'M') + x(p) + ' ' + y(p)).join(' ');
    add('path', {class:'series', d:path});
    for (const [i, p] of points.entries()) {
      const isolated = points[i-1]?.year !== p.year - 1 && points[i+1]?.year !== p.year + 1;
      if (isolated || p === min || p === last) add('circle', {cx:x(p), cy:y(p), r:4.7});
    }
    if (min !== last && (Math.abs(x(min) - x(last)) > 96 || Math.abs(y(min) - y(last)) > 38)) {
      add('text', {class:'value', x:x(min), y:Math.min(bottom - 6, y(min) + 22), 'text-anchor':min === first ? 'start' : 'middle'}, percent(min.value));
    }
    add('text', {class:'value', x:x(last) - 3, y:y(last) - 11, 'text-anchor':'end'}, percent(last.value));
    chart.replaceChildren(svg);
  }

  async function refresh() {
    const response = await fetch(source);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (data.class !== 'dataset' || !data.id.every((dim, i) => dim === 'time' || data.size[i] === 1)) return;
    const index = data.dimension.time.category.index;
    const periods = Array.isArray(index) ? index.map((year, i) => [year, i]) : Object.entries(index);
    const points = periods.filter(([year, i]) => /^\d{4}$/.test(year) && Number.isFinite(data.value[i]))
      .map(([year, i]) => ({year:Number(year), value:data.value[i]})).sort((a, b) => a.year - b.year);
    if (!points.length) return;
    const last = points.at(-1);
    draw(points);
    document.querySelector('.debt-period').textContent = points.length === 1 ? last.year : points[0].year + '–' + last.year;
    document.getElementById('debt-example').textContent = 'V roce ' + last.year + ' připadlo na každých 100 Kč ročního HDP ' + format.format(last.value) + ' Kč dluhu.';
    compact.addEventListener('change', () => draw(points));
  }

  // The dated chart in the HTML stays readable when Eurostat is unavailable.
  refresh().catch(() => {});
})();
