'use strict';

// Titles of the finance views. The navigation itself is static markup in each page.
const financeViews = new Map([
  ['kniha', StatJazyk.L(['Rozpočtová', 'kniha'], ['Budget', 'book'])],
  ['srovnani', StatJazyk.L(['Srovnání', 'států'], ['Compare', 'countries'])],
  ['mapa', StatJazyk.L(['Mapa', 'světa'], ['World', 'map'])],
  ['vyvoj', StatJazyk.L(['Časové', 'řady'], ['Time', 'series'])],
  ['tabulky', StatJazyk.L(['Datové', 'tabulky'], ['Data', 'tables'])]
]);

// The overview and every finance view share this responsive navigation.
(() => {
  const rail = document.getElementById('nav-rail');
  const menu = document.getElementById('finance-nav');
  const toggle = document.getElementById('menu-toggle');
  if (!rail || !menu || !toggle) return;
  const compact = window.matchMedia('(max-width: 40rem)');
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
