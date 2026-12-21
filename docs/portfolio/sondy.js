// Two ways to inspect a calculated field. A periodic 3-D solution or steady axisymmetric flow.
(async () => {
 const box=document.querySelector('.lab.explore');
 const $=s=>box.querySelector(s),all=s=>[...box.querySelectorAll(s)];
 const tr=(cz,en)=>document.documentElement.lang==='en'?en:cz;
 const fmt=(v,n=2)=>v.toFixed(n).replace('.',tr(',','.')).replace('-','−');
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
 const unpack=async v=>{
   const a=Uint8Array.from(atob(v),c=>c.charCodeAt(0));
   return new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 };
 function palette(colors) {
   const stops=colors.map(c=>c.match(/../g).map(x=>parseInt(x,16)));
   $('.ramp9 i').style.background='linear-gradient(90deg,'+colors.map(c=>'#'+c).join(',')+')';
   return Uint32Array.from({length:256},(_,i)=>{
     const x=i*(stops.length-1)/255,k=Math.min(Math.floor(x),stops.length-2);
     const [r,g,b]=stops[k].map((c,j)=>Math.round(c+(x-k)*(stops[k+1][j]-c)));
     return r|(g<<8)|(b<<16)|(255<<24);
   });
 }
 try {
 const {sac:A,cases}=window.flowStudy, slider=$('input[type=range]'),pause=$('.pause'),pace=$('select');
 const canvases=all('canvas'),out=all('output'),keys=all('[data-k]'),modes=all('[data-m]');
 const less=matchMedia('(prefers-reduced-motion: reduce)');
 const N=A?154:800;
 let k=A?0:1,series=0,pos=A?102:200,run=!less.matches,visible=false,last=null,raf;
 let curves,lo,hi,paint,select,tip=null;
 function graph(){
   [lo,hi]=A?[6,22]:series?[-3,48]:[0,5.4];
   $('.axis-y').innerHTML=[hi,lo].map(v=>'<span>'+fmt(v,Number.isInteger(v)?0:1)+'</span>').join('');
   $('.baseline').setAttribute('d',lo<0?'M0 '+(5+90*hi/(hi-lo))+'h1000':'');
   const lines=all('.graph polyline');
   for(let j=0;j<lines.length;j++){
     const points=curves[A?j:series].map((v,i)=>[1000*i/N,5+90*(hi-v)/(hi-lo)].join(','));
     lines[j].setAttribute('points',points.join(' '));
     if(A)lines[j].style.opacity=(j===k)?1:.62;
   }
   keys.forEach((v,i)=>v.setAttribute('aria-pressed',k===i));
   modes.forEach((v,i)=>v.setAttribute('aria-pressed',series===i));
   $('.cursor i').style.background=A&&k?'#ffbf6a':'#78e3d6';
 }
 function readout(){
   slider.value=pos;
   const label=A?fmt(pos*5,0)+' ms':fmt(pos/50-2)+' D';
   slider.setAttribute('aria-valuetext',label);$('.now').textContent=(A?'':'z = ')+label;
   $('.cursor').style.left=pos/N*100+'%';
   const i=Math.min(N-1,Math.floor(pos)),f=pos-i;
   curves.forEach((c,j)=>{
     const v=c[i]+(c[i+1]-c[i])*f;
     out[j].textContent=fmt(v)+(A?' cm·s⁻¹':'');
     if(j===(A?k:series))$('.cursor i').style.top=5+90*(hi-v)/(hi-lo)+'%';
   });
   if(!A){
     $('.slice').style.left=pos/N*100+'%';
     const x=pos/50-2;
     $('.slice').style.setProperty('--edge','calc(7px + '+(Math.abs(x)<1 ? .125*(1+Math.cos(Math.PI*x)):0)+' * (100% - 14px))');
   }
   if(tip)inspect();
 }
 if(A){
   const colors=palette(['183252','076ba3','08a2b1','28d4b4','baec8b','ffda65','ff7743','ed4052']);
   await Promise.all(cases.map(async c=>{
     const [p,s,a]=await Promise.all(c.maps.map(unpack));
     c.maps=[new Uint8Array(p),new Uint8Array(s),new Int8Array(a)];
     if(p.byteLength!==120*100*154||s.byteLength!==60*50*154||a.byteLength!==2*s.byteLength)throw Error('Pulse grid');
     c.curve.push(c.curve[0]);
   }));
   curves=cases.map(c=>c.curve);
   // Bilinear reconstruction with a fixed mask. No colour values from outside the lumen.
   const views=canvases.map((canvas,j)=>{
     const w=j?60:120,h=j?50:100,n=w*h,step=j?10:5,ctx=canvas.getContext('2d');
     const image=ctx.createImageData(600,500),rgba=new Uint32Array(image.data.buffer);
     const ids=[],idx=[],weights=[],mask=cases[0].maps[j];
     for(let v=0;v<500;v++)for(let u=0;u<600;u++){
       const x=clamp((u+.5)/step-.5,0,w-1.00001),y=clamp((v+.5)/step-.5,0,h-1.00001);
       const i=Math.floor(x)+w*Math.floor(y),a=x%1,b=y%1;
       const t=[i,i+1,i+w,i+w+1],q=[(1-a)*(1-b),a*(1-b),(1-a)*b,a*b].map((f,l)=>mask[t[l]]?f:0);
       const sum=q[0]+q[1]+q[2]+q[3];if(sum<.5)continue;
       ids.push(u+600*v);idx.push(i);for(let z of q)weights.push(z/sum);
     }
     const pixels=new Uint32Array(ids),source=new Uint16Array(idx),mix=new Float32Array(weights),val=new Float32Array(n);
     return (r,s,f)=>{
       const m=cases[k].maps[j];
       for(let i=0;i<n;i++)val[i]=(m[r*n+i]*(1-f)+m[s*n+i]*f-1)*255/254;
       for(let z=0,l=0;z<pixels.length;z++,l+=4){
         const i=source[z];
         rgba[pixels[z]]=colors[Math.round(val[i]*mix[l]+val[i+1]*mix[l+1]+val[i+w]*mix[l+2]+val[i+w+1]*mix[l+3])];
       }
       ctx.putImageData(image,0,0);
       if(!j||!$('.vectors').checked)return;
       const vectors=cases[k].maps[2];
       ctx.beginPath();
       for(let y=2;y<h;y+=3)for(let x=2;x<w;x+=3){
         const at=2*(x+y*w),u=10*x+5,v=10*y+5;
         const dx=vectors[r*n*2+at]*(1-f)+vectors[s*n*2+at]*f;
         const dy=-vectors[r*n*2+at+1]*(1-f)-vectors[s*n*2+at+1]*f;
         const len=Math.hypot(dx,dy);if(len<3)continue;
         const a=dx/len,b=dy/len,L=Math.min(11,2+len*.165),p=u+L*a,q=v+L*b;
         ctx.moveTo(u-a*L,v-b*L);ctx.lineTo(p,q);ctx.moveTo(p-4*a-3*b,q-4*b+3*a);ctx.lineTo(p,q);ctx.lineTo(p-4*a+3*b,q-4*b-3*a);
       }
       ctx.lineWidth=3.6;ctx.strokeStyle='#06172888';ctx.stroke();ctx.lineWidth=1.6;ctx.strokeStyle='#fff';ctx.stroke();
     };
   });
   paint=()=>{
     const r=Math.floor(pos)%154,s=(r+1)%154,f=pos%1;
     for(const draw of views)draw(r,s,f);
     readout();
   };
   select=()=>{
     const c=curves[k],buttons=all('[data-at]');
     buttons[1].dataset.at=c.indexOf(Math.max(...c));
     buttons[2].dataset.at=c.indexOf(Math.min(...c));
     graph();paint();
   };
   $('.vectors').onchange=paint;
 }else{
   const colors=palette(['25ddde','122542','105797','087fa0','069f9f','2bc79d','8edc84','d2e879','ffdd64','ffad4d','ff7642','ed4742','c83961']);
   const nx=801,ny=101,size=nx*ny;
   const radius=x=>Math.abs(x)<1 ? .375-.125*Math.cos(Math.PI*x):.5;
   await Promise.all(cases.map(async c=>{
     const a=new Int16Array(await unpack(c.flow));if(a.length!==size*2)throw Error('Tube grid');
     for(let i=0;i<a.length;i+=nx)for(let j=i+1;j<i+nx;j++)a[j]+=a[j-1];
     c.field=Float32Array.from(a,x=>x/6000);c.flow=null;
     c.axis=c.field.slice(size,size+nx);
   }));
   const canvas=canvases[0],ctx=canvas.getContext('2d'),img=ctx.createImageData(1600,320),rgba=new Uint32Array(img.data.buffer);
   const tracers=[];
   function speed(x,y,offset){
     const u=clamp((x+2)*50,0,799.9999),v=clamp(Math.abs(y)*200,0,99.9999);
     const i=Math.floor(u)+nx*Math.floor(v)+offset,a=u%1,b=v%1,F=cases[k].field;
     return (F[i]*(1-a)+F[i+1]*a)*(1-b)+(F[i+nx]*(1-a)+F[i+nx+1]*a)*b;
   }
   function spawn(p,start){
     for(let n=0;n<40;n++){
       p.x=start?Math.random()*16-2:-2;
       p.y=(Math.random()*2-1)*.49;
       if(Math.abs(p.y)<radius(p.x)-.004&&(start||Math.random()<1-4*p.y*p.y))break;
     }
     p.age=0;p.life=4+Math.random()*18;p.tail=[];
   }
   paint=dt=>{
     ctx.putImageData(img,0,0);
     const steps=Math.max(1,Math.ceil(dt/.005)),h=dt/steps;
     ctx.lineCap='round';
     for(const p of tracers){
       let {x,y}=p;
       for(let j=0;j<steps&&dt;j++){
         const a=x+h*.5*speed(x,y,size),b=y+h*.5*speed(x,y,0)*Math.sign(y);
         x+=h*speed(a,b,size);y+=h*speed(a,b,0)*Math.sign(b);
         if(x>14||x< -2||Math.abs(y)>=radius(x)){spawn(p,false);x=p.x;y=p.y;break;}
       }
       p.age+=dt;
       if(p.age>p.life){spawn(p,true);continue;}
       p.x=x;p.y=y;
       const X=(x+2)*100,Y=160-y*320;
       if(dt){p.tail.push([X,Y]);if(p.tail.length>8)p.tail.shift()}
       const rev=speed(x,y,size)<0,tail=p.tail;
       ctx.strokeStyle=rev?'#69ffff':'#ffffffae';ctx.lineWidth=rev?2.5:1.9;ctx.beginPath();
       for(const t of tail)ctx.lineTo(...t);
       ctx.stroke();ctx.fillStyle=rev?'#94ffff':'#fff';ctx.beginPath();ctx.arc(X,Y,rev?2.5:2,0,Math.PI*2);ctx.fill();
     }
   };
   select=()=>{
     const c=cases[k];
     curves=[Array.from(c.axis),c.wall];graph();
     for(let i=0;i<1600;i++){
       const x=(i+.5)/100-2;
       for(let j=0;j<320;j++){
         const y=(159.5-j)/320;
         rgba[j*1600+i]=Math.abs(y)>radius(x)?0:colors[clamp(Math.round((speed(x,y,size)+.5)*255/6),0,255)];
       }
     }
     tracers.length=0;
     for(let i=0;i<510;i++){const p={};spawn(p,true);tracers.push(p)}
     $('.end').textContent=fmt(c.end)+' D';
     $('.zone').style.width=Math.min(100,(c.end+2)*6.25)+'%';
     $('.zone').classList.toggle('beyond',c.end>14);
     paint(0);readout();
   };
 }
 function inspect(){
   const {j,u,v}=tip,el=canvases[j].parentElement.querySelector('.sample');
   if(A){
     const w=j?60:120,h=j?50:100,scale=w*.3;
     const x=Math.min(w-1,Math.floor(u*w)),y=Math.min(h-1,Math.floor(v*h)),idx=x+y*w;
     const r=Math.floor(pos)%154,s=(r+1)%154,f=pos%1,data=cases[k].maps[j];
     const q=data[r*w*h+idx]*(1-f)+data[s*w*h+idx]*f;
     el.hidden=!q;if(!q)return;
     el.textContent='x = '+fmt(.1-scale/2+(x+.5)*.3)+' mm · y = '+fmt(15-(y+.5)*.3)+' mm\n'+(j?'':'max ')+'≈ '+fmt((q-1)*76/254,1)+' cm·s⁻¹';
     el.style.left=clamp(canvases[j].clientWidth*u-el.offsetWidth/2,0,canvases[j].clientWidth-el.offsetWidth)+'px';
     el.style.top=(v<.5?'60%':'8%');
   }
 }
 function hide(){tip=null;all('.sample').forEach(e=>e.hidden=true)}
 function loop(t){
   const dt=last===null?0:Math.min(70,t-last)*.001*Number(pace.value);
   last=t;if(A)pos=(pos+dt*200)%N;paint(dt);raf=requestAnimationFrame(loop);
 }
 function play(b){
   cancelAnimationFrame(raf);last=null;run=b;
   pause.textContent=b?tr('Pozastavit','Pause'):tr('Přehrát','Play');
   if(b&&visible&&!document.hidden)raf=requestAnimationFrame(loop);
 }
 function seek(x){pos=clamp(x,0,N);if(A){play(false);paint()}else readout()}
 keys.forEach((b,j)=>b.onclick=()=>{k=j;select()});
 modes.forEach((b,j)=>b.onclick=()=>{series=j;graph();readout()});
 all('[data-at]').forEach(b=>b.onclick=()=>seek(+b.dataset.at));
 slider.oninput=()=>seek(+slider.value);
 slider.onkeydown=e=>{
   if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)){
     e.preventDefault();seek(Math.round(pos)+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1));
   }
 };
 canvases.forEach((canvas,j)=>{
   function move(e){
     const b=canvas.getBoundingClientRect(),u=clamp((e.clientX-b.left)/b.width,0,1),v=clamp((e.clientY-b.top)/b.height,0,1);
     if(!A){if(e.buttons||e.type==='pointerdown')seek(Math.round(N*u));return}
     hide();tip={j,u,v};inspect();
   }
   canvas.onpointermove=canvas.onpointerdown=move;
   canvas.onpointerleave=e=>{if(e.pointerType!=='touch')hide()};
   canvas.onblur=hide;
   canvas.onkeydown=e=>{
     if(e.key==='Escape')hide();
     const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!arrow)return;
     e.preventDefault();if(!A){seek(pos+(arrow[0]-arrow[1]));return}
     const p=tip||{u:j ? .4:.45,v:j ? .5:.23};tip={j,u:clamp(p.u+arrow[0]/(j?60:120),0,1),v:clamp(p.v+arrow[1]/(j?50:100),0,1)};inspect();
   };
 });
 document.addEventListener('pointerdown',e=>{if(!canvases.includes(e.target))hide()});
 pause.onclick=()=>play(!run);
 less.onchange=()=>{if(less.matches)play(false)};
 document.addEventListener('visibilitychange',()=>play(run));
 select();box.classList.add('ready');
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;play(run)}).observe(box);
 play(run);
 }catch(e){console.error(e);box.classList.add('failed')}
})();