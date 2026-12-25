'use strict';

function renderPopulationPyramids(panel, countries, observations, year, source, selectedAge = 25) {
  const {L, locale} = StatJazyk;
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, {style:'percent', maximumFractionDigits:2});
  const ages = Array.from({length:21}, (_, i) => 100 - i * 5);
  const band = (age) => age === 100 ? '100+' : age + '–' + (age + 4);
  const groups = countries.map((country) => {
    const cells = observations?.[country.code];
    const rows = ages.map((age) => ({age, male:cells?.['vek-muzi-' + age]?.[0], female:cells?.['vek-zeny-' + age]?.[0]}));
    const complete = rows.every((r) => Number.isFinite(r.male) && Number.isFinite(r.female));
    const total = complete ? rows.reduce((sum, r) => sum + r.male + r.female, 0) : 0;
    return {country, rows, total};
  });
  const peak = Math.max(0, ...groups.filter((g) => g.total).flatMap((g) => g.rows.map((r) => Math.max(r.male, r.female) / g.total)));
  const scale = Math.max(1, Math.ceil(peak * 100)) / 100;
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const sourceLink = element('a', '', source.provider + ' · ' + source.shortName);
  sourceLink.href = source.url;
  const caption = element('p', 'pyramid-caption', L('Podíl na všech obyvatelích země k 1. červenci · historický odhad · ', 'Share of the total population on 1 July · historical estimate · '));
  caption.append(sourceLink);
  const grid = element('div', 'pyramids');
  panel.replaceChildren(caption, grid);
  for (const {country, rows, total} of groups) {
    const figure = element('figure', 'pyramid');
    figure.dataset.geo = country.code;
    figure.append(element('figcaption', '', country.name + (year ? ' · ' + year : '')));
    grid.append(figure);
    if (!total) {
      figure.append(element('p', '', L('Pro vybrané období chybí úplná věková struktura.', 'No complete age structure is available for the selected period.')));
      continue;
    }
    const axis = element('div', 'pyramid-axis');
    axis.append(element('span', '', L('Muži', 'Men')), element('span', '', L('Věk', 'Age')), element('span', '', L('Ženy', 'Women')));
    const plot = element('div', 'pyramid-plot');
    const readout = element('output', 'pyramid-readout');
    const ticks = element('div', 'pyramid-ticks');
    ticks.append(element('span', '', percent.format(scale)), element('span', '', '0'), element('span', '', percent.format(scale)));
    figure.append(axis, plot, ticks, readout);
    const select = (button) => {
      const previous = plot.querySelector('[aria-pressed="true"]');
      previous?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      readout.textContent = button.getAttribute('aria-label');
    };
    for (const {age, male, female} of rows) {
      const row = element('button', 'pyramid-band');
      row.type = 'button';
      row.dataset.age = age;
      const description = band(age) + L(' let · muži ', ' years · men ') + number.format(male) + ' (' + percent.format(male / total) +
        L(') · ženy ', ') · women ') + number.format(female) + ' (' + percent.format(female / total) + ')';
      row.setAttribute('aria-label', description);
      row.setAttribute('aria-pressed', 'false');
      function bar(count, cls) {
        const track = element('span', cls);
        const fill = element('i');
        fill.style.width = 100 * count / total / scale + '%';
        track.append(fill);
        return track;
      }
      row.append(bar(male, 'pyramid-male'), element('span', 'pyramid-age', band(age)), bar(female, 'pyramid-female'));
      row.onclick = () => select(row);
      row.onfocus = () => select(row);
      row.onpointerenter = (event) => { if (event.pointerType === 'mouse') select(row); };
      plot.append(row);
      if (age === selectedAge) select(row);
    }
  }
}
