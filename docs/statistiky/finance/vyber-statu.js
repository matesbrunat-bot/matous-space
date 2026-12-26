'use strict';

// Ve všech pohledech čteme původní volby přímo při otevření. Obsahují právě
// dostupné státy, omezení porovnání i zvláštní volby (medián, všechny státy).
const StatVyber = (() => {
  const {L, locale} = StatJazyk;
  const eu = 'AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
  const normal = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const element = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  function button(cls, text, action) {
    const b = element('button', cls, text);
    b.type = 'button';
    b.onclick = action;
    return b;
  }

  function otevri(select, label, initial = '') {
    const {oblast, oblastiNazvy} = StatGrafy;
    const groups = {...oblastiNazvy, jine:L('Ostatní', 'Other')};
    const options = [...select.options].filter(o => !o.hidden);
    const countries = options.filter(o => /^[A-Z]{2}$/.test(o.value))
      .sort((a,b) => a.text.localeCompare(b.text, locale));
    // Prázdná volba v doplňkových grafech je pouze pobídka „Přidat stát“.
    const special = select.id ? options.filter(o => !/^[A-Z]{2}$/.test(o.value)) : [];
    const dialog = element('dialog', 'stat-dialog');
    dialog.setAttribute('aria-labelledby', 'stat-dialog-title');
    const header = element('header', 'stat-hlavicka');
    const title = element('h2', '', label);
    title.id = 'stat-dialog-title';
    const close = button('stat-zavrit', '×', () => dialog.close());
    close.setAttribute('aria-label', L('Zavřít', 'Close'));
    const search = element('input', 'stat-dotaz');
    search.type = 'search';
    search.autocomplete = 'off';
    // Při klepnutí nech seznam odkrytý, klávesnici vyvolej až klepnutím do pole.
    search.autofocus = Boolean(initial) || !matchMedia('(pointer: coarse)').matches;
    search.placeholder = L('Název nebo kód státu', 'Country name or code');
    search.setAttribute('aria-label', search.placeholder);
    search.value = initial;
    header.append(title, close, search);
    const filters = element('div', 'stat-filtry');
    const count = element('span', 'stat-pocet');
    count.setAttribute('role','status');
    const list = element('div', 'stat-seznam');
    const shortcuts = element('div', 'stat-zkratky');
    dialog.append(header, filters, shortcuts, list);

    let filter = '';
    function choose(o) {
      dialog.close();
      if (select.value === o.value || o.disabled || !select.contains(o)) return;
      select.value = o.value;
      select.dispatchEvent(new Event('change', {bubbles:true}));
    }
    function entry(o) {
      const b = button('stat-volba', o.text, () => choose(o));
      b.disabled = o.disabled;
      if (o.selected) b.setAttribute('aria-current','true');
      if (select.id === 'country' && o.parentElement.tagName === 'OPTGROUP') {
        b.append(element('small', '', o.parentElement.label));
      }
      return b;
    }
    shortcuts.append(...special.map(entry));
    const belongs = (o, key) => !key || (key === 'eu' ? eu.includes(o.value) : oblast(o.value) === key);
    const aliases = {GB:'uk', EL:'gr', US:'usa', CZ:'cesko czechia czech republic'};
    function rank(o, q) {
      const code = o.value.toLowerCase(), name = normal(o.text.split(' · ')[0]);
      const other = normal((window.StatHledani?.prezdivky[o.value] || '') + ' ' + (aliases[o.value] || ''));
      if (code === q || name === q || aliases[o.value] === q) return 0;
      if (name.startsWith(q)) return 1;
      if (name.includes(q)) return 2;
      if (other.split(' ').some(word => word.startsWith(q)) || other.includes(q)) return 3;
      return -1;
    }
    function render() {
      const q = normal(search.value);
      let shown = countries.filter(o => belongs(o, filter));
      if (q) shown = shown.map(o => ({o, score:rank(o,q)})).filter(r => r.score >= 0)
        .sort((a,b) => a.score - b.score).map(r => r.o);
      count.textContent = L('Států', 'Countries') + ' · ' + shown.length;
      shortcuts.hidden = !!q || !special.length;
      list.replaceChildren();
      function grid(rows, name) {
        if (!rows.length) return;
        if (name) list.append(element('h3', '', name));
        const box = element('div', 'stat-mrizka');
        box.append(...rows.map(entry));
        list.append(box);
      }
      if (!shown.length) list.append(element('p','', L('Žádná shoda. Zkus jiný název nebo změň oblast.', 'No matches. Try another name or region.')));
      else if (filter || q) grid(shown);
      else for (const [k,name] of Object.entries(groups)) grid(shown.filter(o => belongs(o,k)), name);
      list.scrollTop = 0;
    }
    for (const [key, name] of Object.entries({'':L('Vše', 'All'), eu:'EU27', ...groups})) {
      if (key && !countries.some(o => belongs(o,key))) continue;
      const b = button('', name, () => {
        filter = key;
        for (const item of filters.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === b));
        render();
      });
      b.setAttribute('aria-pressed', String(!key));
      filters.append(b);
    }
    filters.append(count);
    search.oninput = render;
    dialog.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); dialog.close(); return; }
      if (e.target === search && e.key === 'Enter') {
        e.preventDefault();
        if (normal(search.value)) list.querySelector('button')?.click();
      }
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const items = [...list.querySelectorAll('button:enabled')];
      const i = items.indexOf(e.target);
      if (i < 0) items.at(e.key === 'ArrowDown' ? 0 : -1)?.focus();
      else if (i === 0 && e.key === 'ArrowUp') search.focus();
      else items[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    };
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    };
    const dismiss = () => dialog.close();
    window.addEventListener('hashchange', dismiss);
    dialog.onclose = () => {
      window.removeEventListener('hashchange', dismiss);
      dialog.remove();
    };
    render();
    (document.fullscreenElement || document.body).append(dialog);
    dialog.showModal();
  }

  // Nativní pole dál vykresluje hodnotu ve stylu konkrétního pohledu.
  // Jediným ovladatelným prvkem je tlačítko nad ním, včetně ovládání klávesnicí.
  function pripoj(select, label) {
    if (!window.HTMLDialogElement?.prototype.showModal) return;
    let trigger = select.previousElementSibling;
    if (!trigger?.classList.contains('stat-otevrit')) {
      if (!select.parentElement.classList.contains('pick')) {
        const wrap = element('span','stat-obal');
        select.before(wrap);
        wrap.append(select);
      }
      trigger = button('stat-otevrit','', () => otevri(select,label));
      trigger.setAttribute('aria-haspopup','dialog');
      trigger.onkeydown = e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || /^\p{L}$/u.test(e.key)) {
          e.preventDefault();
          otevri(select,label,e.key.length === 1 ? e.key : '');
        }
      };
      if (select.id) {
        trigger.id = select.id + '-vyber';
        const explicit = document.querySelector('label[for="' + select.id + '"]');
        if (explicit) explicit.htmlFor = trigger.id;
      }
      select.inert = true;
      select.before(trigger);
      select.addEventListener('change', () => pripoj(select,label));
    }
    trigger.disabled = select.disabled;
    trigger.setAttribute('aria-label', label + ' · ' + (select.selectedOptions[0]?.text || ''));
  }
  return {pripoj, eu};
})();
