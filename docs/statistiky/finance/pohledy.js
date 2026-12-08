'use strict';

// The finance directory and the reader use the same view names and destinations.
const financeViews = new Map([
  ['kniha', ['Rozpočtová', 'kniha']],
  ['srovnani', ['Srovnání', 'států']],
  ['vyvoj', ['Časové', 'řady']],
  ['tabulky', ['Datové', 'tabulky']]
]);

const statisticTopics = [
  ['dluh','dluh-hdp','Dluh a veřejné finance'],
  ['ekonomika','hdp-obyvatele','Ekonomika'],
  ['demografie','seniori','Demografie'],
  ['zdravi','doziti','Zdraví'],
  ['podminky','pitna-voda','Životní podmínky'],
  ['prace','zamestnanost','Trh práce'],
  ['vzdelavani','ocekavane-vzdelavani','Vzdělávání a výzkum'],
  ['prostredi','co2','Energie a životní prostředí'],
  ['spolecnost','hdi','Společnost a rozvoj'],
  ['vek','vek-muzi-25','Věková pyramida']
];

for (const menu of document.querySelectorAll('[data-topic-menu]')) {
  for (const [topic, metric, name] of statisticTopics) {
    const link = document.createElement('a');
    link.href = menu.dataset.topicMenu + '#zobrazeni=srovnani&ukazatel=' + topic + '.' + metric;
    link.dataset.topic = topic;
    link.textContent = name;
    menu.append(link);
  }
}

for (const menu of document.querySelectorAll('[data-finance-menu]')) {
  for (const [view, words] of financeViews) {
    const link = document.createElement('a');
    link.href = menu.dataset.financeMenu + '#' + view;
    link.dataset.view = view;
    const symbol = document.createElement('span');
    symbol.className = 'view-symbol';
    symbol.setAttribute('aria-hidden', 'true');
    link.append(symbol, words.join(' '));
    menu.append(link);
  }
}

// The overview and every finance view share this responsive navigation.
(() => {
  const rail = document.getElementById('nav-rail');
  const menu = document.getElementById('finance-nav');
  const toggle = document.getElementById('menu-toggle');
  if (!rail || !menu || !toggle) return;
  const compact = window.matchMedia('(max-width: 60rem)');
  function setOpen(open) {
    rail.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && rail.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!rail.contains(event.target)) setOpen(false);
  });
  rail.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !rail.contains(event.relatedTarget)) setOpen(false);
  });
  compact.addEventListener('change', () => {
    const navigationFocused = menu.contains(document.activeElement);
    setOpen(false);
    if (compact.matches && navigationFocused) toggle.focus();
  });
  window.addEventListener('hashchange', () => setOpen(false));
})();
