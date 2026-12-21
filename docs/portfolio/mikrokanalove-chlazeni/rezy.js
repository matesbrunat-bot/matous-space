(() => {
  'use strict';
  const fig = document.querySelector('.experiment'), cases = window.channelFlow;
  if (!fig || !cases) return;
  const en = document.documentElement.lang === 'en';
  const tr = (cs,english) => en ? english : cs;
  const num = (v,n=1) => v.toFixed(n).replace('.',en ? '.' : ',');
  const get = selector => fig.querySelector(selector);
  const modes = [...fig.querySelectorAll('[data-mode]')];
  const positions = [...fig.querySelectorAll('[data-ix]')];
  const x = [.1,1,5,21.588,39.764];
  const maps = [...fig.querySelectorAll('.map')];
  const canvas = get('#particles'), context = canvas.getContext('2d');
  const pause = get('#pause'), pulse = get('#pulse'), pace = get('#pace');
  const palettes = [
    ['142658','1769b1','00a3c4','1ac6b1','9ce69b','f3ec78','ffc353','ff873e','eb4b35','bb2849','811c49'],
    ['091a36','183a80','1761ac','0f92c5','14c3bb','77e2ae','e3f589','ffae48']
  ];
  const tables = palettes.map(stops => {
    const rgb = stops.map(s=>s.match(/../g).map(v=>parseInt(v,16)));
    return Array.from({length:256},(_,i)=>{
      const p=i*(rgb.length-1)/255, k=Math.min(Math.floor(p),rgb.length-2);
      return rgb[k].map((v,j)=>Math.round(v+(p-k)*(rgb[k+1][j]-v)));
    });
  });
  const decode = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const trace = s => {
    const a=decode(s), b=new DataView(a.buffer);
    return Uint16Array.from({length:a.length/2},(_,i)=>b.getUint16(i*2,true));
  };
  let mode=0, index=3, run, times, heights, width, height;
  const stations=288, rows=35;
  const axis=Array.from({length:stations},(_,i)=>{
    const a=i/(stations-1); return .05*a+.95*a*a;
  });
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!reduced.matches, visible=false, wave=false, elapsed=0, last=0, raf=0;
  let period=0, lastTick='';
  const planes=[];
  function paint(target) {
    hide();
    const i=maps.indexOf(target);
    planes[i]=run.maps.map(sets=>decode(sets[i?index+1:0]));
    const ctx=target.getContext('2d');
    const pixels=ctx.createImageData(target.width,target.height);
    const lookup=tables[mode];
    planes[i][mode].forEach((v,i)=>{
      const [r,g,b]=lookup[v]; const j=4*i;
      pixels.data[j]=r; pixels.data[j+1]=g; pixels.data[j+2]=b; pixels.data[j+3]=255;
    });
    ctx.putImageData(pixels,0,0);
  }
  function section(i) {
    index=i;
    positions.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    get('.slice').style.left=100*x[i]/44.764+'%';
    get('#where').textContent='x = '+positions[i].textContent;
    paint(maps[1]);
    get('#value').textContent=tr('Maximum ','Peak ')+num(run.peaks[mode][i],mode?2:1)+(mode?' m·s⁻¹':' °C');
  }
  function quantity(i) {
    mode=i;
    modes.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    paint(maps[0]);
    get('#quantity').textContent=mode ? tr('Rychlost (m·s⁻¹)','Speed (m·s⁻¹)') : tr('Teplota (°C)','Temperature (°C)');
    get('.ramp i').style.background='linear-gradient(90deg,'+palettes[i].map(c=>'#'+c).join(',')+')';
    get('#ticks').replaceChildren(...(mode?[0,1,2,3,4,5,6,7]:[10,30,50,70,90,110]).map(v=>{
      const s=document.createElement('span');s.textContent=v;return s;
    }));
    section(index);
  }
  // Invert the travel times along a path. Coordinates use the actual x stations.
  function point(row,t) {
    const a=row*stations;
    let lo=0,hi=stations-1;
    while(hi-lo>1){
      const k=(hi+lo)>>1;
      if(times[a+k]<=t)lo=k;else hi=k;
    }
    const f=(t-times[a+lo])/(times[a+hi]-times[a+lo]);
    return [width*(axis[lo]+f*(axis[hi]-axis[lo])),
      height*(heights[a+lo]+f*(heights[a+hi]-heights[a+lo]))/65535];
  }
  function stroke(col,w) {
    context.strokeStyle=col; context.lineWidth=w; context.stroke();
  }
  function draw() {
    if(!width || !times)return;
    const c=context;
    c.clearRect(0,0,width,height);
    c.lineCap='round';
    const clock=elapsed%period;
    const tick=wave ? tr('Od vypuštění ','Since release ')+num(clock/1000)+' ms' :
      tr('Průchod středem ','Centre transit ')+num(times[18*stations-1]/1000)+' ms';
    if(tick!==lastTick){get('#transit').textContent=tick;lastTick=tick;}
    const r=width<500?1.32:1.85;
    const heads=[];
    c.beginPath();
    for(let i=0;i<rows;i++){
      const end=times[(i+1)*stations-1];
      const count=wave?1:Math.max(3,Math.round(width/146));
      for(let j=0;j<count;j++){
        // Each streak covers the same time interval. No random velocity or drift.
        const t=wave?clock:(elapsed+end*((j+.36*Math.sin(71*i+43*j*j))/count+i*.618034+i*i*.1337+1))%end;
        if(t>end)continue;
        const head=point(i,t);
        c.moveTo(...point(i,Math.max(0,t-(wave?325:220))));
        c.lineTo(...head);
        heads.push(head);
      }
    }
    stroke('rgba(1,21,39,.32)',wave?3.6:2.5);
    stroke(wave?'#fff':'rgba(235,252,255,.62)',wave?1.9:1);
    c.beginPath();
    for(const [x,y] of heads){const radius=wave?2.45:r;c.moveTo(x+radius,y);c.arc(x,y,radius,0,Math.PI*2);}
    c.fillStyle='#fff';c.fill();stroke('rgba(6,23,42,.53)',.65);
  }
  function resize() {
    hide();
    const ratio=Math.min(2,window.devicePixelRatio||1);
    width=canvas.clientWidth; height=canvas.clientHeight;
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    context.setTransform(ratio,0,0,ratio,0,0);draw();
  }
  function frame(now) {
    if(last)elapsed+=Math.min(100,now-last)*1000/Number(pace.value);
    last=now;draw();raf=requestAnimationFrame(frame);
  }
  function refresh() {
    cancelAnimationFrame(raf);last=0;
    pause.textContent=playing?tr('Pozastavit','Pause'):tr('Přehrát','Play');
    pulse.setAttribute('aria-pressed',String(wave));
    pulse.textContent=wave?tr('Souvislý proud','Continuous flow'):tr('Vypustit řadu částic','Release a row of particles');
    draw();
    if(playing&&visible&&!document.hidden)raf=requestAnimationFrame(frame);
  }
  function setCase(){
    run=cases[get('#flow-case').value];
    times=trace(run.times);heights=trace(run.heights);elapsed=0;
    period=0;
    for(let i=1;i<=rows;i++)period=Math.max(period,times[i*stations-1]);
    get('#bulk').textContent=num(run.outlet)+' °C';
    quantity(mode);refresh();
  }
  get('#flow-case').onchange=setCase;
  modes.forEach((b,i)=>b.onclick=()=>quantity(i));
  positions.forEach((b,i)=>b.onclick=()=>section(i));
  const tip=get('.local-value');
  const hide=()=>{tip.hidden=true;};
  for(const [i,map] of maps.entries()){
    let u=.5,v=.5;
    map.tabIndex=0;
    map.setAttribute('aria-description',tr('Šipkami posouvej bod odečtu, klávesou Escape jej skryješ.','Use arrow keys to sample the map. Press Escape to hide.'));
    function inspect() {
      const area=fig.getBoundingClientRect(), r=map.getBoundingClientRect();
      const xx=Math.round(u*(map.width-1)),yy=Math.round(v*(map.height-1));
      const k=yy*map.width+xx;
      const [temp,speed]=planes[i].map(m=>m[k]/255);
      const axis=i ? 'y' : 'x';
      const pos=i ? num((xx+.5)*231/map.width,0)+' µm' : num(xx*44.764/(map.width-1),2)+' mm';
      const height=i ? (1-(yy+.5)/map.height)*713 : (1-yy/(map.height-1))*713;
      tip.textContent=axis+' = '+pos+'   ·   '+tr('nad dnem ','above base ')+num(height,0)+' µm\n'+
        '≈ '+num(10+100*temp)+' °C     ≈ '+num(speed*7,2)+' m·s⁻¹';
      tip.hidden=false;
      const left=r.left-area.left+u*r.width,top=r.top-area.top+v*r.height;
      tip.style.left=Math.max(4,Math.min(area.width-tip.offsetWidth-4,left-tip.offsetWidth/2))+'px';
      tip.style.top=(top-tip.offsetHeight-13)+'px';
    }
    function sample(e){
      const r=map.getBoundingClientRect();
      u=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
      v=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
      inspect();
    }
    map.addEventListener('pointermove',sample);
    map.addEventListener('pointerdown',sample);
    map.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')hide();});
    map.addEventListener('blur',hide);
    map.addEventListener('focus',()=>{if(map.matches(':focus-visible'))inspect();});
    map.addEventListener('keydown',e=>{
      if(e.key==='Escape')hide();
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
      if(!delta)return;
      e.preventDefault();
      u=Math.max(0,Math.min(1,u+delta[0]/(map.width-1)));
      v=Math.max(0,Math.min(1,v+delta[1]/(map.height-1)));inspect();
    });
  }
  document.addEventListener('pointerdown',e=>{if(!maps.includes(e.target))hide();});
  pause.onclick=()=>{playing=!playing;refresh();};
  pulse.onclick=()=>{wave=!wave;elapsed=0;playing=true;refresh();};
  reduced.addEventListener('change',()=>{if(reduced.matches){playing=false;refresh();}});
  document.addEventListener('visibilitychange',refresh);
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;refresh();}).observe(fig);
  setCase();resize();
})();
