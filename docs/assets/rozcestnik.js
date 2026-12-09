'use strict';

// Oživení dlaždic hlavního rozcestníku. Bez JavaScriptu zůstanou dlaždice ve výchozím (konečném) stavu.
(() => {
  const narrow = matchMedia('(max-width: 48rem)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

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
  if (data && !calm.matches) {
    const bars = [...data.querySelectorAll('.data-bars li')];
    const value = data.querySelector('.data-now b');
    const year = data.querySelector('.data-now span');
    const final = [value.textContent, year.textContent];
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
        value.textContent = bar.querySelector('b').textContent + ' %';
        year.textContent = 'v roce ' + bar.querySelector('span').textContent;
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

  // Vesmír: několik skutečných hvězd z fotografie občas jemně blikne a záře Mléčné dráhy pomalu dýchá.
  // Vrstva má stejné rozměry a ořez jako fotografie (object-fit: cover), proto sedí na hvězdy v obrázku.
  const sky = document.querySelector('.sky-gate');
  const photo = sky && sky.querySelector('.night-sky');
  const layer = sky && sky.querySelector('.sky-layer');
  if (!photo || !layer) return;
  // Polohy hvězd v % šířky a výšky fotografie (nejjasnější bodové zdroje nad obzorem).
  const stars = [[64.45,75.36],[91.66,60.16],[89.8,25.37],[92.62,53.13],[65.1,43.8],[79.54,59.04],[67.73,68.75],
    [88.84,67.2],[55.07,66.2],[35.87,31.17],[74.69,27.87],[76.25,60.72],[82.63,59.67],[50.0,76.31],[86.49,73.54],
    [51.03,67.57],[36.42,75.67],[70.27,5.78],[61.94,5.06],[72.31,74.01],[73.12,19.58],[90.77,50.49],[32.37,37.97],
    [32.85,18.05],[42.09,51.96],[36.89,19.75],[50.2,62.4],[66.19,15.24],[38.66,33.83],[66.02,48.38],[83.08,54.34],
    [86.89,39.45],[42.87,57.72],[51.26,26.19],[86.35,48.16],[29.68,9.54],[23.17,59.42],[44.81,32.97],[49.08,9.92],
    [95.12,23.12],[49.11,68.93],[86.23,5.37],[85.15,22.58],[15.1,27.41],[65.97,21.27],[45.01,43.06],[13.18,45.83],
    [30.21,5.23],[27.4,57.57],[64.27,41.3],[31.7,32.79],[29.06,52.96],[7.27,6.39],[34.34,20.25],[20.21,11.15],
    [22.66,67.97],[55.85,44.45],[67.8,36.34],[82.66,48.76]];
  const rand = (a, b) => a + Math.random() * (b - a);
  if (!calm.matches) {
    for (const [x, y] of stars) {
      const s = document.createElement('i');
      s.className = 'sky-star';
      s.style.cssText = `left:${x}%;top:${y}%;--size:${rand(7, 12).toFixed(1)}px;` +
        `animation-duration:${rand(5, 12).toFixed(2)}s;animation-delay:${rand(-12, 0).toFixed(2)}s`;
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
