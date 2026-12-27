(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const en = document.documentElement.lang === 'en';
  const cards = [...document.querySelectorAll('#studie .study-card')];
  const controls = [...get('filters').querySelectorAll('select')];
  const subjects = [...get('subjects').querySelectorAll('button')];
  const features = [...document.querySelectorAll('[data-feature]')];
  const more = get('show-field');
  const video = document.querySelector('#preview video');
  const pause = get('pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let selected, visible = false, auto = !reduced.matches && !navigator.connection?.saveData;

  function filter() {
    const active = controls.filter(select => select.value);
    let count = 0;
    for (const card of cards) {
      card.hidden = !active.every(select => card.dataset[select.id].split(' ').includes(select.value));
      if (!card.hidden) count++;
    }
    get('count').textContent = count;
    get('empty').hidden = count !== 0;
    get('clear').hidden = active.length === 0;
  }
  function apply(values) {
    for (const select of controls) select.value = values[select.id] || '';
    filter();
  }
  // Old links from study pages and bookmarks still reach their selection.
  const legacy = {
    validace: {test: 'measurement'}, replikace: {test: 'replication'},
    prumysl: {area: 'energy'}, uceni: {test: 'benchmark'}, zabava: {}
  };
  function fromHash() {
    const key = location.hash.slice(1);
    if (!Object.hasOwn(legacy, key)) return;
    apply(legacy[key]);
    get('studie').scrollIntoView();
  }
  window.addEventListener('hashchange', fromHash);
  for (const control of controls) control.addEventListener('change', filter);
  get('clear').onclick = () => { apply({}); controls[0].focus(); };
  document.querySelector('.all-studies').onclick = () => apply({});
  more.onclick = () => apply({field: selected});

  function updateButton() {
    pause.textContent = video.paused ? (en ? 'Play' : 'Přehrát') : (en ? 'Pause' : 'Pozastavit');
  }
  function playback() {
    if (!visible || !auto || document.hidden) { video.pause(); return; }
    video.play().catch(error => {
      if (error.name !== 'AbortError') updateButton();
    });
  }
  function choose(field) {
    if (field === selected) return;
    selected = field;
    const feature = features.find(f => f.dataset.feature === field);
    for (const panel of features) panel.hidden = panel !== feature;
    for (const button of subjects) button.setAttribute('aria-pressed', String(button.dataset.field === field));
    more.querySelector('span').textContent = cards.filter(c => c.dataset.field.split(' ').includes(field)).length;
    const card = cards.find(c => c.href === feature.querySelector('a').href);
    video.pause();
    video.poster = card.querySelector('img').src;
    video.src = feature.dataset.video;
    get('visual').textContent = card.querySelector('img').alt;
    video.onloadeddata = () => { get('visual').textContent = feature.dataset.caption; };
    pause.hidden = false;
    updateButton();
    playback();
  }
  video.onplay = video.onpause = updateButton;
  video.onerror = () => {
    if (!video.error) return;
    pause.hidden = true;
  };
  pause.onclick = () => { auto = video.paused; playback(); };
  reduced.addEventListener('change', () => { auto = !reduced.matches; playback(); });
  document.addEventListener('visibilitychange', playback);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    playback();
  }).observe(video);
  for (const button of subjects) button.onclick = () => {
    choose(button.dataset.field);
    const rect = video.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > innerHeight) video.scrollIntoView({block: 'nearest'});
  };
  get('subjects').hidden = more.hidden = get('filters').hidden = false;
  choose(subjects[0].dataset.field);
  filter();
  fromHash();
})();
