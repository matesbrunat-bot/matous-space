'use strict';

// The finance directory and the reader use the same view names and destinations.
const financeViews = new Map([
  ['kniha', ['Rozpočtová', 'kniha']],
  ['srovnani', ['Srovnání', 'států']],
  ['vyvoj', ['Časové', 'řady']],
  ['tabulky', ['Datové', 'tabulky']]
]);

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
