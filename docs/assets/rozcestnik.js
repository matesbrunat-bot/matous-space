'use strict';

// Oživení dlaždic hlavního rozcestníku. Bez JavaScriptu zůstanou dlaždice ve výchozím (konečném) stavu.
// Animace běží i při systémovém omezení animací (Windows je má často vypnuté), na přání Jany z 9. 12. 2026.
(() => {
  const narrow = matchMedia('(max-width: 48rem)');

  // Portfolio: Kármánova vírová stezka se rozběhne, když na dlaždici najedu myší (nebo na ni přejdu klávesnicí).
  const lab = document.querySelector('.lab-gate');
  const labAnim = lab && lab.querySelector('.lab-anim');
  if (labAnim) {
    const start = () => {
      if (labAnim.src) return;
      labAnim.addEventListener('load', () => labAnim.classList.add('is-ready'), {once: true});
      labAnim.src = narrow.matches ? labAnim.dataset.srcNarrow : labAnim.dataset.src;
    };
    lab.addEventListener('pointerover', start);
    lab.addEventListener('focus', start);
  }

  // Statistiky: sloupce dluhu rostou rok po roku a velké číslo nahoře ukazuje právě dorůstající rok.
  // Hraje jednou po zobrazení dlaždice a znovu po najetí myší.
  const data = document.querySelector('.data-gate');
  if (data) {
    const bars = [...data.querySelectorAll('.data-bars li')];
    const value = data.querySelector('.data-now b');
    const year = data.querySelector('.data-now span');
    const final = [value.textContent, year.textContent];
    // Anglický rozcestník (/en/) píše „44.2%“ a „in 2025“, český „44,2 %“ a „v roce 2025“.
    const en = document.documentElement.lang.startsWith('en');
    const step = 170;
    let timers = [];
    let playing = false;
    const play = () => {
      if (playing) return;
      playing = true;
      timers.forEach(clearTimeout);
      data.classList.remove('is-growing');
      void data.offsetWidth; // restart CSS animací
      data.classList.add('is-growing');
      bars.forEach((bar, i) => timers.push(setTimeout(() => {
        bars.forEach((b) => b.classList.toggle('is-current', b === bar));
        value.textContent = bar.querySelector('b').textContent + (en ? '%' : ' %');
        year.textContent = (en ? 'in ' : 'v roce ') + bar.querySelector('span').textContent;
      }, i * step + 120)));
      timers.push(setTimeout(() => {
        bars.forEach((b) => b.classList.remove('is-current'));
        [value.textContent, year.textContent] = final;
        data.classList.remove('is-growing');
        playing = false;
      }, bars.length * step + 700));
    };
    new IntersectionObserver((entries, observer) => {
      if (entries.some((e) => e.isIntersecting)) { play(); observer.disconnect(); }
    }, {threshold: .35}).observe(data);
    data.addEventListener('pointerenter', play);
    data.addEventListener('focus', play);
  }

  // Vesmír: největší a nejjasnější hvězdy z fotografie občas jemně zablikají.
  // Vrstva má stejné rozměry a ořez jako fotografie (object-fit: cover), proto sedí na hvězdy v obrázku.
  const sky = document.querySelector('.sky-gate');
  const photo = sky && sky.querySelector('.night-sky');
  const layer = sky && sky.querySelector('.sky-layer');
  if (!photo || !layer) return;
  // Polohy 21 nejjasnějších hvězd v % šířky a výšky fotografie (skript work/rozcestnik-dlazdice/hvezdy.py).
  const stars = [[64.45,75.36],[91.66,60.16],[89.8,25.37],[92.62,53.13],[65.1,43.8],[79.54,59.04],[67.73,68.75],
    [88.84,67.2],[55.07,66.2],[35.87,31.17],[74.69,27.87],[76.25,60.72],[82.63,59.67],[86.49,73.54],
    [51.03,67.57],[36.42,75.67],[32.37,37.97],[42.09,51.96],[50.2,62.4],[38.66,33.83],[66.02,48.38]];
  const rand = (a, b) => a + Math.random() * (b - a);
  {
    for (const [x, y] of stars) {
      const s = document.createElement('i');
      s.className = 'sky-star';
      s.style.cssText = `left:${x}%;top:${y}%;--size:${rand(20, 28).toFixed(1)}px;` +
        `animation-duration:${rand(3, 6).toFixed(2)}s;animation-delay:${rand(-6, 0).toFixed(2)}s`;
      layer.append(s);
    }
  }
  const fit = () => {
    const box = sky.getBoundingClientRect();
    const ratio = (photo.naturalWidth || 900) / (photo.naturalHeight || 600);
    const scale = Math.max(box.width / ratio, box.height);
    const w = scale * ratio, h = scale;
    const [px, py] = getComputedStyle(photo).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    layer.style.width = w + 'px';
    layer.style.height = h + 'px';
    layer.style.left = (box.width - w) * px + 'px';
    layer.style.top = (box.height - h) * py + 'px';
    layer.classList.add('is-ready');
  };
  if (photo.complete) fit(); else photo.addEventListener('load', fit, {once: true});
  new ResizeObserver(fit).observe(sky);
})();
