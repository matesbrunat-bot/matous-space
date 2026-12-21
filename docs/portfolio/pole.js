(async () => {
  const box=document.querySelector('.lab');
  const data=window.studyFlow;
  const en=document.documentElement.lang==='en';
  const tr=(cs,gb)=>en?gb:cs;
  const fmt=(n,d=2)=>n.toFixed(d).replace('.',en?'.':',').replace('-','−');
  const el=q=>box.querySelector(q);
  const buttons=q=>[...box.querySelectorAll(q)];
  try {
    const {w,h,t,artery:A,ranges,curves}=data;
    const N=t.length-1, size=w*h;
    const unpack=async str=>{
      const bytes=Uint8Array.from(atob(str),ch=>ch.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const a=new Uint8Array(await new Response(stream).arrayBuffer());
      if(a.length!==size*t.length) throw Error('Field size');
      for(let k=0;k<a.length;k+=w)for(let i=k+1;i<k+w;i++)a[i]+=a[i-1];
      return a;
    };
    const fields=await Promise.all(data.maps.map(unpack));
    data.maps=null;
    const canvas=el('canvas'),ctx=canvas.getContext('2d');
    canvas.width=w; canvas.height=h;
    const frame=ctx.createImageData(w,h);
    const ramp=['142c49','125c99','058fae','21c8b7','abeb9b','ffdc70','ff8045','e13841'];
    const signed=['28ddcf','139bb0','25506d','0a1c30','763b40','ec6942','ffcd82'];
    const palettes=A?[ramp,signed]:[signed,ramp];
    const colors=palettes.map(p=>{
      const stops=p.map(c=>c.match(/../g).map(u=>parseInt(u,16)));
      return Array.from({length:256},(_,i)=>{
        if(i===0)return A?[8,25,40]:[214,232,229];
        const x=(i-1)*(p.length-1)/254,k=Math.min(Math.floor(x),p.length-2);
        return stops[k].map((c,j)=>Math.round(c+(x-k)*(stops[k+1][j]-c)));
      });
    });
    const slider=el('input'),pause=el('.pause'),pace=el('select'),tip=el('.sample');
    const less=matchMedia('(prefers-reduced-motion: reduce)');
    const initial=A?7:16;
    let pos=initial,mode=0,series=A?1:0,run=!less.matches,visible=false,last=null,raf;
    const unit=i=>A||i===1?'m·s⁻¹':'s⁻¹';
    const timeLabel=x=>fmt(t[0]+x*(t[N]-t[0])/N,A?0:3)+(A?' ms':' s');
    const yLimits=A?[[-1.5,3.5],[-1.5,3.5]]:[[-1.1,1.1],[3.16,3.23]];
    function graph(){
      const [lo,hi]=yLimits[series];
      const points=curves[series].map((v,i)=>[1000*i/N,5+90*(hi-v)/(hi-lo)].join(',')).join(' ');
      el('polyline').setAttribute('points',points);
      const baseline=el('.baseline');
      baseline.setAttribute('d',lo<0?'M0 '+(5+90*hi/(hi-lo))+'h1000':'');
      el('.axis-y').innerHTML=[hi,lo].map(v=>'<span>'+fmt(v,!A&&series?2:1)+'</span>').join('');
      buttons('[data-series]').forEach((b,j)=>b.setAttribute('aria-pressed',j===series));
    }
    function palette(){
      buttons('[data-mode]').forEach((b,j)=>b.setAttribute('aria-pressed',j===mode));
      const [lo,hi]=ranges[mode];
      el('.ramp9 i').style.background='linear-gradient(90deg,'+palettes[mode].map(s=>'#'+s).join(',')+')';
      el('.ticks').innerHTML=Array.from({length:5},(_,i)=>'<span>'+fmt(lo+(hi-lo)*i/4,A?2:mode?1:0)+'</span>').join('');
      el('.units').textContent=unit(mode);
      el('.range-note').textContent=A?(mode?tr('Záporně zpět ke vstupu','Negative towards inlet'):tr('Velikost rychlosti','Speed')):
        (mode?tr('Velikost rychlosti','Speed'):tr('− po směru hodin · + proti směru','− clockwise · + anticlockwise'));
    }
    function sample(index,i=mode){
      const base=Math.min(N-1,Math.floor(pos)),f=pos-base,a=fields[i],k=base*size+index;
      return a[k]&&a[k+size]?a[k]+(a[k+size]-a[k])*f:0;
    }
    let pointer=null;
    function inspect(){
      if(!pointer)return;
      const [u,v]=pointer;
      const x=Math.round(u*(w-1)),y=Math.round(v*(h-1)),q=sample(y*w+x);
      if(!q){tip.hidden=true;return;}
      const [lo,hi]=ranges[mode],value=lo+(q-1)*(hi-lo)/254;
      const coords=A?'z = '+fmt(6+x*.125,1)+' mm · x = '+fmt(16-y*.125,1)+' mm':'x = '+fmt(x*.0025,3)+' m · y = '+fmt(.41-y*.0025,3)+' m';
      const clipped=!A&&!mode&&(q<=1||q>=255);
      tip.textContent=coords+'\n'+(clipped?(value<0?'≤ ':'≥ '):'≈ ')+fmt(value,!A&&!mode?1:2)+' '+unit(mode);
      tip.hidden=false;
      tip.style.left=Math.max(0,Math.min(canvas.clientWidth-tip.offsetWidth,canvas.clientWidth*u-tip.offsetWidth/2))+'px';
      tip.style.top=(canvas.clientHeight*v>tip.offsetHeight+12?canvas.clientHeight*v-tip.offsetHeight-10:canvas.clientHeight*v+10)+'px';
    }
    function draw(){
      const i=Math.min(N-1,Math.floor(pos)),f=pos-i,a=fields[mode],table=colors[mode],d=frame.data;
      // Interpolate signed values before mapping them to colour. Keep solid boundaries masked.
      for(let k=0,j=i*size;k<size;k++,j++){
        const q=a[j],r=a[j+size],c=table[q&&r?Math.round(q+(r-q)*f):0];
        const p=k*4;d[p]=c[0];d[p+1]=c[1];d[p+2]=c[2];d[p+3]=255;
      }
      ctx.putImageData(frame,0,0);
      slider.value=pos;
      const time=timeLabel(pos);
      slider.setAttribute('aria-valuetext',time);
      el('.now').textContent=time;
      el('.cursor').style.left=pos/N*100+'%';
      const [lo,hi]=yLimits[series];
      curves.forEach((c,j)=>{
        const value=c[i]+(c[i+1]-c[i])*f;
        buttons('output')[j].textContent=fmt(value,A?2:3)+(A?' m·s⁻¹':'');
        if(series===j)el('.cursor i').style.top=5+90*(hi-value)/(hi-lo)+'%';
      });
      inspect();
    }
    function loop(now){
      if(last!==null)pos=(pos+Math.min(now-last,100)*N/((t[N]-t[0])*(A?1:1000)*Number(pace.value)))%N;
      last=now;draw();raf=requestAnimationFrame(loop);
    }
    function play(on){
      cancelAnimationFrame(raf);last=null;run=on;
      pause.textContent=on?tr('Pozastavit','Pause'):tr('Přehrát','Play');
      if(on&&visible&&!document.hidden)raf=requestAnimationFrame(loop);
    }
    function seek(k){play(false);pos=Math.min(N,Math.max(0,k));draw();}
    slider.oninput=()=>seek(+slider.value);
    slider.onkeydown=e=>{
      if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();seek(Math.round(pos)+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1));
      }
    };
    pause.onclick=()=>play(!run);
    buttons('[data-at]').forEach(b=>b.onclick=()=>seek(+b.dataset.at));
    buttons('[data-mode]').forEach((b,j)=>b.onclick=()=>{mode=j;palette();draw();});
    buttons('[data-series]').forEach((b,j)=>b.onclick=()=>{series=j;graph();draw();});
    function hide(){tip.hidden=true;pointer=null;}
    function show(e){
      const b=canvas.getBoundingClientRect();
      pointer=[(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map(v=>Math.max(0,Math.min(1,v)));
      inspect();
    }
    canvas.onpointermove=canvas.onpointerdown=show;
    canvas.onpointerleave=e=>{if(e.pointerType!=='touch')hide();};
    canvas.onblur=hide;
    document.addEventListener('pointerdown',e=>{if(e.target!==canvas)hide();});
    canvas.onkeydown=e=>{
      if(e.key==='Escape')hide();
      const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!direction)return;
      e.preventDefault();
      pointer=(pointer||(A?[180/384,128/174]:[.4,.5])).map((v,j)=>Math.min(1,Math.max(0,v+direction[j]/(j?h-1:w-1))));
      inspect();
    };
    less.onchange=()=>{if(less.matches)play(false);};
    document.addEventListener('visibilitychange',()=>play(run));
    graph();palette();draw();
    box.classList.add('ready');
    new IntersectionObserver(([e])=>{visible=e.isIntersecting;play(run);}).observe(box);
    play(run);
  }catch(e){console.error(e);box.classList.add('failed');}
})();
