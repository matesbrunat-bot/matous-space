(() => {
  const fig = document.querySelector('.experiment');
  const en = document.documentElement.lang === 'en';
  const modes = [...fig.querySelectorAll('[data-mode]')];
  const positions = [...fig.querySelectorAll('[data-ix]')];
  const pause = fig.querySelector('#pause');
  const probe = fig.querySelector('.probe');
  const labels = fig.querySelectorAll('.scale span');
  const images = fig.querySelectorAll('img');
  // Maxima of the sampled cross sections at x = 0.1, 1, 5, 21.588 and 39.764 mm.
  const peaks = [[34.3203,37.8686,45.6054,61.0281,75.0853],[4.63755,5.11194,5.99560,6.46273,6.48418]];
  let mode = 0, index = 0, timer;
  function show() {
    fig.classList.toggle('speed', mode === 1);
    modes.forEach((b,i) => b.setAttribute('aria-pressed',String(i===mode)));
    images.forEach((b,i) => b.setAttribute('aria-hidden',String(i!==mode)));
    positions.forEach((b,i) => b.setAttribute('aria-pressed',String(i===index)));
    probe.style.left = (7.7+index*18)+'%';
    probe.style.top = (30.5-index*5)+'%';
    const peak = peaks[mode][index].toFixed(mode?2:1);
    fig.querySelector('#value').textContent = (en?'Section peak ':'Maximum v řezu ')+(en?peak:peak.replace('.',','))+(mode?' m/s':' °C');
    labels[0].textContent=mode?'0 m/s':'14 °C';
    labels[1].textContent=mode?'7 m/s':'80 °C';
  }
  function play(run) {
    clearInterval(timer);
    timer = run ? setInterval(() => {index=(index+1)%5;show();},2600) : null;
    pause.textContent = run ? (en?'Pause':'Pozastavit') : (en?'Play':'Přehrát');
  }
  pause.onclick=()=>play(!timer);
  positions.forEach((b,i)=>b.onclick=()=>{play(false);index=i;show();});
  modes.forEach((b,i)=>b.onclick=()=>{mode=i;show();});
  show();
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
})();
