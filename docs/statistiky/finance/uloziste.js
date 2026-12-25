'use strict';

// Each tab pins one index. All data URLs in it identify immutable content.
class CountryDataStore {
  static async open(base = new URL('data/v1/', StatJazyk.koren)) {
    const response = await fetch(new URL('index.json', base), {cache:'no-cache'});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const index = await response.json();
    if (index.schemaVersion !== 1 || !index.countries || !index.indicators || !index.budgetYears) {
      throw new Error(StatJazyk.L('Neplatný index dat', 'Invalid data index'));
    }
    // Ukazatele, ke kterým jsou v datech prognózy (graf Vývoj s prognózou se bez nich nenabízí).
    CountryDataStore.forecasts = index.forecasts || {};
    const catalog = StatJazyk.data(await CountryDataStore.fetchFile(base, index.catalog));
    const data = Object.fromEntries(catalog.years.map((year) => [year, {}]));
    return new CountryDataStore(base, index, {...catalog, data, indicatorData:{}});
  }

  static async fetchFile(base, path) {
    const match = /\.([a-f0-9]{24})\.json$/.exec(path);
    if (!match) throw new Error(StatJazyk.L('Neplatný odkaz v katalogu', 'Invalid link in the catalogue'));
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const bytes = await response.arrayBuffer();
    if (globalThis.crypto?.subtle) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hex = Array.from(digest.subarray(0,12), (b) => b.toString(16).padStart(2,'0')).join('');
      if (hex !== match[1]) throw new Error(StatJazyk.L('Nesouhlasí verze datového souboru', 'The data file version does not match'));
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  constructor(base, index, data) {
    this.base = base;
    this.index = index;
    this.data = data;
    this.files = new Map();
  }

  read(path) {
    if (!this.files.has(path)) {
      const request = CountryDataStore.fetchFile(this.base, path).then((file) => {
        this.include(file);
        return file;
      }).catch((error) => {
        this.files.delete(path);
        throw error;
      });
      this.files.set(path, request);
    }
    return this.files.get(path);
  }

  include(file) {
    if (file.year) {
      Object.assign(this.data.data[file.year], file.countries);
      return;
    }
    for (const [year, values] of Object.entries(file.years)) {
      if (file.topic === 'rozpocet') {
        this.data.data[year][file.country] = values;
      } else {
        const states = this.data.indicatorData[year] ||= {};
        if (file.country) Object.assign(states[file.country] ||= {}, values);
        else for (const [geo, cell] of Object.entries(values)) (states[geo] ||= {})[file.indicator] = cell;
      }
    }
  }

  profile(geo, topic) {
    const path = this.index.countries[geo]?.[topic];
    return path ? this.read(path) : Promise.resolve({country:geo, topic, years:{}});
  }

  indicator(code) {
    return this.read(this.index.indicators[code]);
  }

  budgetYear(year) {
    const path = this.index.budgetYears[year];
    return path ? this.read(path) : Promise.resolve();
  }
}
