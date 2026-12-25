'use strict';

const tableCollator = new Intl.Collator(StatJazyk.locale, {numeric:true});

function searchText(value) {
  return value.toLocaleLowerCase(StatJazyk.locale).normalize('NFD').replace(/\p{M}/gu, '');
}

function rangeNumber(text) {
  // Čárka je česky desetinná, anglicky odděluje tisíce.
  const digits = text.trim().replace(/\s/g, '').replace('−', '-');
  const value = StatJazyk.english ? digits.replace(/,/g, '') : digits.replace(',', '.');
  if (!value) return null;
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
}

class FinanceTable {
  constructor({id, prefix, order = '', items = false, availability}, change) {
    this.id = id;
    this.prefix = prefix + '-';
    this.defaultOrder = order;
    this.items = items;
    this.tools = document.getElementById(id + '-tools');
    this.head = document.getElementById(id + '-head');
    this.tools.append(document.getElementById('list-controls').content.cloneNode(true));
    this.fields = Object.fromEntries([...this.tools.querySelectorAll('[data-field]')].map((e) => [e.dataset.field, e]));
    this.fields.udaje.append(new Option(availability[0], 'ano'), new Option(availability[1], 'ne'));
    if (items) {
      this.tools.querySelector('[data-search-label]').textContent = StatJazyk.L('Hledat položku', 'Find an item');
      this.tools.querySelector('[data-region-label]').hidden = true;
    } else {
      // Další skupiny států (eurozóna, OECD, G20, kontinenty) z grafy/mapa-skupiny.js.
      for (const [label, choices] of globalThis.StatGrafy?.skupiny?.nabidka || []) {
        const group = document.createElement('optgroup');
        group.label = label;
        group.append(...choices.map(([value, text]) => new Option(text, value)));
        this.fields.uzemi.append(group);
      }
    }
    this.reset = this.tools.querySelector('[data-reset]');
    this.range = this.tools.querySelector('details');
    this.reset.onclick = () => {
      const keys = [...Object.keys(this.fields), 'radit'];
      this.range.open = false;
      change(Object.fromEntries(keys.map((key) => [this.prefix + key, null])));
      this.fields.hledat.focus({preventScroll:true});
    };
    // Keep a single Back step for a continuous edit, including on an offline page.
    let editing;
    for (const [field, input] of Object.entries(this.fields)) {
      const typing = input.tagName === 'INPUT';
      input.addEventListener(typing ? 'input' : 'change', () => {
        const value = field === 'sloupec' && input.selectedIndex === 0 ? '' : input.value;
        change({[this.prefix + field]:value}, typing && editing === input);
        editing = typing ? input : null;
      });
      input.addEventListener('blur', () => { editing = null; });
    }
    this.head.addEventListener('click', (event) => {
      const sort = event.target.closest('button[data-sort]');
      if (!sort) return;
      const key = sort.dataset.sort;
      const active = sort.closest('th').getAttribute('aria-sort');
      const desc = active ? active === 'ascending' : sort.dataset.first === 'desc';
      const order = (desc ? '-' : '') + key;
      change({[this.prefix + 'radit']:order === this.defaultOrder ? null : order});
    });
  }

  headers(columns, order) {
    const active = this.head.contains(document.activeElement) && document.activeElement.dataset.sort;
    const tr = document.createElement('tr');
    for (const col of columns) {
      const th = document.createElement('th');
      th.scope = 'col';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'column-sort';
      button.dataset.sort = col.key;
      button.dataset.first = col.first || (col.numeric ? 'desc' : 'asc');
      button.textContent = col.label;
      button.setAttribute('aria-label', StatJazyk.L('Seřadit podle sloupce ', 'Sort by ') + col.label + (col.unit ? ' (' + col.unit + ')' : ''));
      if (col.key === order.replace(/^-/, '')) th.setAttribute('aria-sort', order.startsWith('-') ? 'descending' : 'ascending');
      th.append(button);
      if (col.unit) {
        const unit = document.createElement('span');
        unit.className = 'column-unit';
        unit.textContent = col.unit;
        if (col.info) unit.append(' ', col.info);
        th.append(unit);
      }
      tr.append(th);
    }
    this.head.replaceChildren(tr);
    if (active) tr.querySelector('[data-sort="' + active + '"]')?.focus({preventScroll:true});
  }

  select(records, params, columns) {
    const read = (key) => params.get(this.prefix + key) || '';
    const measures = columns.filter((col) => col.range);
    const choices = this.fields.sloupec;
    if (measures.some((col, i) => choices.options[i]?.text !== col.range || choices.options[i]?.value !== col.key) ||
        choices.options.length !== measures.length) {
      choices.replaceChildren(...measures.map((col) => new Option(col.range, col.key)));
    }
    const measure = measures.find((col) => col.key === read('sloupec')) || measures[0];
    for (const [key, field] of Object.entries(this.fields)) {
      let value = key === 'sloupec' ? measure.key : read(key);
      if (field.tagName === 'SELECT' && ![...field.options].some((o) => o.value === value)) value = '';
      if (field.value !== value) field.value = value;
    }
    const text = searchText(this.fields.hledat.value).trim();
    const words = text.split(/\s+/).filter(Boolean);
    const region = !this.items && this.fields.uzemi.value, availability = this.fields.udaje.value;
    const from = rangeNumber(this.fields.od.value), to = rangeNumber(this.fields.do.value);
    const bounded = from !== null || to !== null;
    const reversed = from !== null && to !== null && from > to;
    const invalid = (n) => n !== null && !Number.isFinite(n);
    const rangeError = invalid(from) || invalid(to) ? StatJazyk.L('Zadej číselnou hodnotu.', 'Enter a number.') : reversed ? StatJazyk.L('Dolní mez je vyšší než horní.', 'The lower limit is higher than the upper limit.') : '';
    this.fields.od.setAttribute('aria-invalid', String(invalid(from) || reversed));
    this.fields.do.setAttribute('aria-invalid', String(invalid(to) || reversed));
    if (bounded && !this.bounded) this.range.open = true;
    this.bounded = bounded;
    this.range.querySelector('summary').textContent = bounded ?
      [measure.range, from !== null && StatJazyk.L('od ', 'from ') + this.fields.od.value, to !== null && StatJazyk.L('do ', 'to ') + this.fields.do.value].filter(Boolean).join(' · ') :
      StatJazyk.L('Rozmezí hodnot', 'Value range');
    const orderParam = read('radit');
    const order = columns.some((col) => col.key === orderParam.replace(/^-/, '')) ? orderParam : this.defaultOrder;
    this.headers(columns, order);
    const result = records.filter((r) => {
      if (region === 'srovnatelne') { if (!r.srovnatelne) return false; }
      else if (region && (globalThis.StatGrafy?.skupiny?.clen(region, r.code, r.eu) ?? r.eu === (region === 'eu')) === false) return false;
      if (availability && r.hasData !== (availability === 'ano')) return false;
      const value = r[measure.key];
      if (bounded && (rangeError || value == null || (from !== null && value < from) || (to !== null && value > to))) return false;
      if (!words.length) return true;
      const haystack = searchText([r.nazev, r.code, !this.items && globalThis.StatHledani?.prezdivky[r.code], r.path].filter(Boolean).join(' '));
      return words.every((word) => haystack.includes(word));
    });
    if (order) {
      const key = order.replace(/^-/, ''), direction = order.startsWith('-') ? -1 : 1;
      result.sort((a, b) => {
        const x = a[key], y = b[key];
        const missingX = x == null || x === '', missingY = y == null || y === '';
        if (missingX !== missingY) return missingX ? 1 : -1;
        if (!missingX) {
          const delta = typeof x === 'number' ? x - y : tableCollator.compare(x, y);
          if (delta) return delta * direction;
        }
        return tableCollator.compare(a.nazev, b.nazev);
      });
    }
    this.filtered = Boolean(words.length || region || availability || bounded);
    this.flat = this.filtered || order !== this.defaultOrder;
    this.reset.hidden = !this.flat && measure === measures[0];
    const count = this.tools.querySelector('[data-count]');
    const message = rangeError || [this.items ? StatJazyk.L('Položky', 'Items') : StatJazyk.L('Státy', 'Countries'), result.length + ' / ' + records.length].join(' · ');
    if (count.textContent !== message) count.textContent = message;
    return result;
  }

  showRows(tbody, fragment, columns) {
    if (!fragment.childNodes.length) {
      const row = document.createElement('tr'), cell = document.createElement('td');
      cell.colSpan = columns;
      cell.className = 'list-empty';
      cell.textContent = this.items ? StatJazyk.L('Výběru neodpovídá žádná položka.', 'No items match the selection.') : StatJazyk.L('Výběru neodpovídá žádný stát.', 'No countries match the selection.');
      row.append(cell);
      fragment.append(row);
    }
    tbody.replaceChildren(fragment);
  }
}
