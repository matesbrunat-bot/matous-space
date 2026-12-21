// Fields share a player. Only the channel is a transient solve. The wave maps
// use complex amplitudes. Both steady flows advect passive markers.
(async()=>{
 const root=document.querySelector('.instrument');
 const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
 const tr=(a,b)=>document.documentElement.lang==='en'?b:a;
 const fmt=(n,d=2)=>Number(n).toFixed(d).replace('.',tr(',','.')).replace('-','−');
 const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
 try{
 const {type,w,h,cases,paths,probes,freq,polys}=window.articleData;
 const B=type==='branch',C=type==='channel',N=type==='vane',M=type==='meta',E=!!freq;
 const canvas=$('canvas'),ctx=canvas.getContext('2d'),size=w*h;
 const pixels=document.createElement('canvas');pixels.width=w;pixels.height=h;
 const pen=pixels.getContext('2d'),img=pen.createImageData(w,h),rgba=new Uint32Array(img.data.buffer);
 const off=document.createElement('canvas');off.width=canvas.width;off.height=canvas.height;
 const sx=canvas.width/(w-1),sy=canvas.height/(h-1);
 const palette=E?['1de0dc','11afc1','0e6695','102032','994347','f07041','ffd080']:
 N?['413176','7941a1','be3c6b','ea623e','ffb740','fff18b']:
 ['123966','006fa6','009daa','36ceac','acf090','ffdc66','ff8040','ed3d49'];
 const rgb=palette.map(c=>c.match(/../g).map(s=>parseInt(s,16)));
 const colors=Uint32Array.from({length:256},(_,i)=>{
   const z=i*(rgb.length-1)/255,k=Math.min(Math.floor(z),rgb.length-2);
   const [r,g,b]=rgb[k].map((c,j)=>Math.round(c+(z-k)*(rgb[k+1][j]-c)));
   return r|g<<8|b<<16|255<<24;
 });
 $('.ramp9 i').style.background='linear-gradient(90deg,'+palette.map(s=>'#'+s).join(',')+')';
 const fields=await Promise.all(cases.map(async ([scale,code])=>{
   const bytes=Uint8Array.from(atob(code),s=>s.charCodeAt(0));
   const a=new Int16Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
   if(a.length!==size*(B?3:C?161:N?1:2))throw Error('Incorrect field length');
   for(let p=0;p<a.length;p+=w)for(let i=p+1;i<p+w;i++)a[i]+=a[i-1];
   return Float32Array.from(a,x=>x===-32768?NaN:x/scale);
 }));
 window.articleData.cases=null;
 const slider=$('input[type=range]'),pace=$('select'),pause=$('.pause'),readings=all('output'),keys=all('[data-case]');
 const less=matchMedia('(prefers-reduced-motion: reduce)');
 const limit=B?80:C?160:N?74:360,unit=B?'m·s⁻¹':C?'µmol·L⁻¹':N?'K':M?'kV·m⁻¹':'V·m⁻¹';
 let mode=N?1:0,pos=B?40:C?24:N?29:0,run=!less.matches,last=null,raf,visible=false;
 let lo,hi,scale,low,high,points,curves,clock=0,dots=[],picked=null;
 const names=all('.cursor .value11');
 function sample(x,y,offset=0){
   if(x<0||y<0||x>w-1||y>h-1)return NaN;
   const ix=Math.min(w-2,Math.floor(x)),iy=Math.min(h-2,Math.floor(y));
   const i=iy*w+ix+offset,a=x-ix,b=y-iy,F=fields[mode];
   return F[i]*(1-a)*(1-b)+F[i+1]*a*(1-b)+F[i+w]*(1-a)*b+F[i+w+1]*a*b;
 }
 function section(j,u){
   const angle=(j===0?55:-35)*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
   return [125+25*(3*cs-sn*u),100-25*(3*sn+cs*u)];
 }
 function electric(i,phase){
   const z=phase*Math.PI/180,F=fields[mode];
   return (F[i]*Math.cos(z)-F[size+i]*Math.sin(z))/(M?1000:1);
 }
 const coord=t=>N?(probes[mode][t][0]+90)/180:t/limit;
 const height=v=>100*(hi-v)/(hi-lo);
 function graph(){
   const F=fields[mode];
   if(B){
     curves=[0,1].map(j=>Array.from({length:81},(_,i)=>sample(...section(j,(i-40)/50),size*2)));
   }else if(C){
     curves=points.map(([x,y])=>Array.from({length:161},(_,i)=>F[i*size+y*w+x]));
   }else if(N){
     curves=[3,4].map(j=>probes[mode].map(q=>q[j]));
   }else{
     const [x,y]=picked,i=x+y*w;
     curves=[Array.from({length:361},(_,a)=>electric(i,a))];
     hi=Math.max(M ? .01:.1,Math.hypot(F[i],F[i+size])/(M?1000:1)*1.06);lo=-hi;
     $('.site11').textContent='x = '+fmt(M?x*.08-10:x/3-60,1)+' mm · '+(M?'y = '+fmt(17-y*.08,1):'z = '+fmt(30-y/3,1))+' mm';
   }
   $('.axis-y').innerHTML=[hi,lo].map(n=>'<span>'+fmt(n,N?0:Math.abs(n)<.2?3:Math.abs(n)<1?2:1)+'</span>').join('');
   $('.baseline').setAttribute('d',lo<0?'M0 50h1000':'');
   all('.graph polyline').forEach((el,j)=>{
     const pts=curves[j].map((v,i)=>[1000*coord(i),height(v)].join(',')).join(' ');
     el.setAttribute('points',pts);
   });
 }
 function meter(){
   if(N){
     const q=probes[mode][pos],err=q[3]-q[4];
     $('.site11').textContent=(Math.abs(q[0])<.05?tr('U náběžné hrany','Near leading edge'):q[0]<0?tr('Tlaková strana','Pressure side'):tr('Sací strana','Suction side'))+' · '+tr('model − měření','model − measured')+' = '+(err>=.05?'+':'')+fmt(Math.abs(err)<.05?0:err,1)+' K';
   }
   let s=B?fmt((pos-40)/50)+' mm':C?fmt(pos*.05)+' s':N?fmt(probes[mode][pos][0],2)+' %':fmt(pos,0)+'°';
   if(E)s+=' · '+fmt(pos/360*1000/freq[mode],1)+' ps';
   slider.value=N?Math.round(coord(pos)*18000):pos;slider.setAttribute('aria-valuetext',s);$('.now').textContent=s;
   $('.cursor').style.left=coord(pos)*100+'%';
   const i=Math.min(limit-1,Math.floor(pos)),f=pos-i;
   curves.forEach((v,j)=>{
     const a=v[i]+(v[i+1]-v[i])*f;
     readings[j].textContent=fmt(a,N?1:B||C?3:Math.abs(a)<1?3:2)+' '+unit;
     names[j].style.top=height(a)+'%';
   });
 }
 function field(){
   const F=fields[mode],ph=pos*Math.PI/180,co=Math.cos(ph)/(M?1000:1),si=Math.sin(ph)/(M?1000:1);
   const i=Math.min(159,Math.floor(pos)),t=pos-i;
   for(let j=0;j<size;j++){
     let v=E?F[j]*co-F[j+size]*si:B?F[j+size*2]:C?F[j+i*size]*(1-t)+F[j+(i+1)*size]*t:F[j];
     if(!Number.isFinite(v)){rgba[j]=0;continue}
     const frac=E ? .5+.5*Math.sign(v)*Math.sqrt(Math.abs(v)/high):(v-low)/(high-low);
     rgba[j]=colors[clamp(Math.round(frac*255),0,255)];
   }
   pen.putImageData(img,0,0);
   const dest=off.getContext('2d');
   dest.clearRect(0,0,off.width,off.height);
   dest.drawImage(pixels,.5,.5,w-1,h-1,0,0,off.width,off.height);
 }
 const mint='#78e3d6',gold='#ffd07e';
 function dot(x,y,c,r=5){
   ctx.beginPath();ctx.arc(x*sx,y*sy,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
   ctx.strokeStyle='#071621';ctx.lineWidth=2;ctx.stroke();
 }
 function path(pts,c,width=2){
   ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x*sx,y*sy);
   ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();
 }
 function reset(p,inside){
   p.x=inside?Math.random()*245:1;p.y=inside?Math.random()*200:100+26*(Math.random()*2-1);
   if(inside)for(let n=0;n<40&&!Number.isFinite(sample(p.x,p.y));n++){p.x=Math.random()*245;p.y=Math.random()*200}
   p.age=0;p.life=.03+Math.random()*.09;p.tail=[];
 }
 function branch(dt){
   const steps=Math.max(1,Math.ceil(dt/.00008)),a=25000*dt/steps;
   for(const p of dots){
     if(dt){
       for(let j=0;j<steps;j++){
         const x=p.x+.5*a*sample(p.x,p.y),y=p.y-.5*a*sample(p.x,p.y,size);
         if(!Number.isFinite(x+y)){reset(p,false);break}
         p.x+=a*sample(x,y);p.y-=a*sample(x,y,size);
         if(!(p.x<250&&p.y>0&&p.y<200)){reset(p,false);break}
       }
       p.age+=dt;if(p.age>p.life)reset(p,true);
       p.tail.push([p.x,p.y]);if(p.tail.length>6)p.tail.shift();
     }
     path(p.tail,'#ffffffaa',1.8);
     ctx.fillStyle='white';ctx.beginPath();ctx.arc(p.x*sx,p.y*sy,2.1,0,2*Math.PI);ctx.fill();
   }
   for(let j=0;j<2;j++){
     const line=[section(j,-.8),section(j,.8)],color=j?gold:mint;
     path(line,'#041c2c',5);path(line,color,2.5);
     dot(...section(j,(pos-40)/50),color,8);
   }
 }
 function vane(dt){
   if(mode===1){
     clock=(clock+dt*500000)%150;
     paths.forEach(([start,line],j)=>{
       const t=(clock+150-(start%150)+j*53)%150;
       for(let k=Math.floor(t);k<line.length;k+=150){
         if(k<1)continue;
         path(line.slice(Math.max(0,k-20),k+1),'#a6e5f7ad',2.2);
       }
     });
   }
   for(const q of probes[mode])dot(q[1],q[2],'#efffff',3.3);
   const p=probes[mode][pos];dot(p[1],p[2],gold,11);dot(p[1],p[2],'#10243a',4);
 }
 function draw(dt=0){
   if(E||C)field();
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(off,0,0);
   if(B)branch(dt);
   else if(N)vane(dt);
   else if(C){points.forEach(([x,y],j)=>dot(x,y,j?gold:mint,9))}
   else{
     if(M&&$('.overlay11').checked){
       ctx.fillStyle='#ffdc8c38';ctx.strokeStyle='#ffdc8c80';ctx.lineWidth=1.1;
       ctx.beginPath();for(const poly of polys){poly.forEach(([x,y],j)=>j?ctx.lineTo(x*sx,y*sy):ctx.moveTo(x*sx,y*sy));ctx.closePath()}
       ctx.fill();ctx.stroke();
     }
     if(!M){
       if(mode>=2)for(const r of [25,21,13]){
         ctx.beginPath();ctx.arc(180*sx,197.1*sy,r*3*sx,0,Math.PI*2);
         ctx.strokeStyle='#d5efffbb';ctx.lineWidth=1.8;ctx.stroke()
       }
       path([[124.2,90],[235.8,90]],'#f6ffff',3);
       path([[90,61],[146,61],[173,84]],'#e4f6fb',1.6);
       path([[171.6,85.5],[188.4,85.5]],gold,5);
     }
     dot(...picked,'white',9);dot(...picked,'#143347',4);
   }
   if(!dt||E||C)meter();
 }
 function select(){
   low=N?420:0;high=B ? .7:C?(mode ? .3:2.5):N?740:M?40:48;
   const ticks=E?[-high,-high/4,0,high/4,high]:Array.from({length:5},(_,i)=>low+(high-low)*i/4);
   $('.ticks').innerHTML=ticks.map(n=>'<span>'+fmt(n,N||E?0:C?3:3).replace(/([.,]\d*?)0+$/,'$1').replace(/[.,]$/,'')+'</span>').join('');
   keys.forEach((b,j)=>b.setAttribute('aria-pressed',j===mode));
   all('[data-for]').forEach(el=>el.hidden=!el.dataset.for.split(',').includes(String(mode)));
   if(B){
     lo=0;hi=.75;dots=Array.from({length:430},()=>{const p={};reset(p,true);return p});
   }else if(C){lo=0;hi=high;points=[[90,10],[200,10]]}
   else if(N){pos=probes[mode].findIndex(p=>Math.abs(p[0])<.1);all('[data-at]')[1].dataset.at=pos;lo=510;hi=680;pause.disabled=pace.disabled=mode===0;$('.gas-only').hidden=mode!==0}
   else{
     picked=M?[[154,155],[24,178],[17,117]][mode]:[180,60];
   }
   graph();if(B||N)field();draw();
 }
 function seek(x){if(E||C)play(false);pos=clamp(Math.round(x),0,limit);draw()}
 function probe(x,y){
   if(N){
     let best=Infinity,index=0;probes[mode].forEach((q,i)=>{const d=Math.hypot(q[1]-x,q[2]-y);if(d<best){best=d;index=i}});seek(index);
   }else if(E&&Number.isFinite(fields[mode][y*w+x])){picked=[x,y];graph();draw()}
   else if(B){
     let best=Infinity,index=0;
     for(let i=0;i<=80;i++)for(let j=0;j<2;j++){const [a,b]=section(j,(i-40)/50),d=Math.hypot(a-x,b-y);if(d<best){best=d;index=i}}
     seek(index);
   }
 }
 function loop(t){
   const dt=last===null?0:Math.min(t-last,70)*.001*Number(pace.value);
   last=t;
   if(E)pos=(pos+dt*90)%360;
   if(C){pos=(pos+dt*20)%160}
   draw(dt*(N?1/2200:B?1/75:1));raf=requestAnimationFrame(loop);
 }
 function play(b){
   cancelAnimationFrame(raf);last=null;run=b;
   const go=b&&!(N&&mode===0);
   pause.textContent=go?tr('Pozastavit','Pause'):tr('Přehrát','Play');
   if(go&&visible&&!document.hidden)raf=requestAnimationFrame(loop);
 }
 pause.onclick=()=>{if(C&&pos>=160&& !run)pos=0;play(!run)};
 keys.forEach((b,j)=>b.onclick=()=>{mode=j;select();play(run)});
 all('[data-at]').forEach(b=>b.onclick=()=>seek(+b.dataset.at));
 slider.max=N?18000:limit;
 slider.oninput=()=>{
   if(!N)return seek(+slider.value);
   const target=+slider.value/18000;
   let closest=0;for(let i=1;i<=limit;i++)if(Math.abs(coord(i)-target)<Math.abs(coord(closest)-target))closest=i;
   seek(closest);
 };
 function arrow(e){
   const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d)return;
   e.preventDefault();
   if(E&&e.target===canvas)probe(clamp(picked[0]+d[0],0,w-1),clamp(picked[1]+d[1],0,h-1));
   else seek(pos+d[0]-d[1]);
 }
 slider.onkeydown=canvas.onkeydown=arrow;
 canvas.onpointerdown=canvas.onpointermove=e=>{
   if(!e.buttons&&e.type!=='pointerdown')return;
   const r=canvas.getBoundingClientRect();
   probe(clamp(Math.round((w-1)*(e.clientX-r.left)/r.width),0,w-1),clamp(Math.round((h-1)*(e.clientY-r.top)/r.height),0,h-1));
 };
 if(M)$('.overlay11').onchange=()=>draw();
 less.onchange=()=>{if(less.matches)play(false)};
 document.addEventListener('visibilitychange',()=>play(run));
 select();root.classList.add('ready');
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;play(run)}).observe(root);play(run);
 }catch(e){console.error(e);root.classList.add('failed')}
})();