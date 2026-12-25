(()=>{
'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],data=window.studyData,probe=$('.scene').dataset.study==='probe',en=document.documentElement.lang==='en',tr=(a,b)=>en?b:a;
const fmt=(x,n=1)=>Number(x).toFixed(n).replace('.',en?'.':','),clamp=(x,l,h)=>Math.min(h,Math.max(l,x)),round=Math.round,pi=Math.PI;
const canvas=$('#map'),run=$('#run'),seek=$('#seek'),pos=$('#pos'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let mode=0,index=18,phase=probe?.48:.112,playing=!motion.matches,view=true,stamp=0,field,xy=null;
const aqua='#75e4d4',gold='#ffbc79',white='#effaff',muted='#c0d8e6',dark='#092235';
const colors=[[13,36,56],[22,81,116],[9,137,142],[88,219,188],[255,223,148],[245,118,71]];
const lut=Array.from({length:601},(_,i)=>{let j=Math.min(4,Math.floor(i/120)),s=i/120-j;return colors[j].map((v,k)=>round(v+(colors[j+1][k]-v)*s))});
const frac=x=>probe?Math.log1p(Math.max(0,x))/Math.log(151):(x+50)/100;
function axes(){
 $('.axis').innerHTML=(probe?[0,1,4,15,50,150]:[-50,-25,0,25,50]).map(x=>'<span style="left:'+100*frac(x)+'%">'+x+'</span>').join('');
}
function context(el,ratio){
 const w=el.clientWidth,h=ratio?round(w*ratio):el.clientHeight,d=Math.min(devicePixelRatio||1,2);
 if(el.width!==round(w*d)||el.height!==round(h*d)){el.width=round(w*d);el.height=round(h*d)}
 if(ratio)el.style.height=h+'px';
 const c=el.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);return [c,w,h];
}
function label(c,s,x,y,color=white,size=14,align='center',weight=500){
 c.font=weight+' '+size+'px "Segoe UI",sans-serif';c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)
}
function line(c,x,y,u,v,col,b=1){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=col;c.lineWidth=b;c.stroke()}
function arrow(c,x,y,u,v,col,l=5,b=1.5){
 const a=Math.atan2(v-y,u-x);line(c,x,y,u,v,col,b);c.beginPath();c.moveTo(u,v);
 for(let t of [a-.53,a+.53])c.lineTo(u-l*Math.cos(t),v-l*Math.sin(t));c.closePath();c.fillStyle=col;c.fill()
}
function dot(c,x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,pi*2);c.fill()}
function graph(el,series,xmax,lo,hi,xunit,yunit,marker=null,light=false,xt=4){
 const [c,w,h]=context(el),L=44,R=w-16,T=32,B=h-35,X=x=>L+(R-L)*x/xmax,Y=y=>T+(B-T)*(hi-y)/(hi-lo),fg=light?'#314e55':muted;
 const grid=light?'#cedbd9':'#345264';label(c,yunit,4,11,fg,14,'left',600);label(c,xunit,R,11,fg,13,'right');
 for(let i=0;i<=4;i++){let v=lo+i*(hi-lo)/4,y=Y(v);line(c,L,y,R,y,Math.abs(v)<1e-8?fg:grid);label(c,fmt(v,Number.isInteger((hi-lo)/4)?0:(hi-lo)<1?2:1),L-7,y,fg,12,'right')}
 for(let i=0;i<=xt;i++){let v=i*xmax/xt,x=X(v);label(c,fmt(v,Number.isInteger(v)?0:1),x,B+17,fg,12)}
 for(const [pts,type,col] of series){
  const color=col||(type==='line'?(light?'#00767b':aqua):(light?'#bc532b':gold));
  if(type==='line'){c.beginPath();for(let [x,y] of pts)c.lineTo(X(x),Y(y));c.strokeStyle=color;c.lineWidth=2.3;c.stroke()}
  else for(let [x,y] of pts)dot(c,X(x),Y(y),type==='dots'?3:1.9,color);
 }
 if(marker){line(c,X(marker[0]),T,X(marker[0]),B,white);dot(c,X(marker[0]),Y(marker[1]),5,white);dot(c,X(marker[0]),Y(marker[1]),3,'#048b87')}
 el.pick=r=>clamp((r-L)/(R-L),0,1)*xmax;
}
const img=document.createElement('canvas');img.width=121;img.height=93;
const ic=img.getContext('2d'),im=ic.createImageData(121,93),jpg=im.data,amplitudes=new Float32Array(5687);
function decode(){
 let [s,t]=data[mode].fields[index],b=Uint8Array.from(atob(t),c=>c.charCodeAt(0));
 field=Float32Array.from(new Int16Array(b.buffer),v=>v*s);
}
function metal(){
 const [c,w,h]=context(canvas,46/60),k=w/60,theta=phase*2*pi,co=Math.cos(theta),si=-Math.sin(theta),x=data[mode].data[index][0];
 for(let i=0;i<5687;i++){
  const p=6*i,u=field[p]*co+field[p+1]*si,v=field[p+2]*co+field[p+3]*si,z=field[p+4]*co+field[p+5]*si;
  let m=amplitudes[i]=Math.hypot(u,v,z),rgb=lut[Math.min(600,round(frac(m)*600))],a=i%121,r=Math.floor(i/121);
  for(let off of [(46-r)*121+a,(46+r)*121+a]){
   let j=4*off;jpg[j]=rgb[0];jpg[j+1]=rgb[1];jpg[j+2]=rgb[2];jpg[j+3]=255;
  }
 }
 ic.putImageData(im,0,0);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';c.drawImage(img,.5,.5,120,92,0,0,w,h);
 c.save();c.translate(20*k,h/2);
 for(let a=-18;a<=38;a+=w<445?4:2.5)for(let b=-20;b<=20;b+=w<445?4:2.5){
  const p=6*(round(2*(a+20))+121*round(2*Math.abs(b))),u=(field[p]*co+field[p+1]*si)*(b<0?-1:1),v=field[p+2]*co+field[p+3]*si,m=Math.hypot(u,v);
  if(m<.35||(!b&&Math.abs(a)<6.5))continue;
  const scale=(w<445?3.4:2)*k*Math.min(1,Math.log1p(m)/3.3)/m;
  arrow(c,a*k-u*scale/2,-b*k+v*scale/2,a*k+u*scale/2,-b*k-v*scale/2,m>15?'#11374b':'#defaf7',Math.min(5,m*scale*.43),1.25)
 }
 c.strokeStyle='rgba(255,255,255,.92)';c.setLineDash([6,5]);c.lineWidth=1.35;
 for(let r of mode?[9.34,18.4]:[6.15,12.4]){c.beginPath();c.arc(x*k,0,r*k,0,pi*2);c.stroke()}
 c.setLineDash([]);line(c,-6.3*k,0,6.3*k,0,dark,Math.max(4,k*.28+2));line(c,-6.3*k,0,6.3*k,0,'#ffb485',Math.max(2,k*.28));
 dot(c,x*k,0,4,white);dot(c,x*k,0,2,dark);c.restore();
 c.fillStyle='rgba(5,27,42,.86)';c.fillRect(0,0,130,29);label(c,'z = '+fmt(-.35,2)+' mm',10,15,white,13,'left');
 line(c,w-12-10*k,h-15,w-12,h-15,white,2);label(c,'10 mm',w-12-5*k,h-30,white,13);
 $('#phase').textContent=round(phase*360)+'° · '+fmt(phase*1000000/(mode?7000:900),1)+' µs';
 if(xy){
  let a=round(xy[0]*120),b=round((.5-xy[1])*92),m=amplitudes[Math.abs(b)*121+a];
  dot(c,a*w/120,(46-b)*h/92,5,white);dot(c,a*w/120,(46-b)*h/92,3,dark);
  $('#pick').textContent='x = '+fmt(a*.5-20)+' mm · y = '+fmt(b*.5)+' mm · |J| ≈ '+fmt(m,2)+' MA·m⁻²';
 }
}
function curves(){
 const d=data[mode].data,p=d[index],xx=mode?32:22;
 for(let j of [1,2]){
  let bounds=j===1?(mode?[0,12]:[0,2.8]):(mode?[-.1,.3]:[-3,1]);
  graph($('#g'+j),[[d.map(a=>[a[0],a[j]]),'line'],[d.map(a=>[a[0],a[j+2]]),'dots']],xx,...bounds,'x (mm)',j===1?'ΔL ('+(mode?'µH':'mH')+')':'ΔR (Ω)',[p[0],p[j]])
 }
 $('#location').textContent='x = '+fmt(p[0])+' mm';
 $('#signal').textContent='ΔL = '+fmt(p[1],2)+(mode?' µH':' mH')+'  ·  ΔR = '+fmt(p[2],3)+' Ω';
 pos.max=d.length-1;pos.value=index;pos.setAttribute('aria-valuetext', $('#location').textContent)
}
function pickPosition(x){
 const rows=data[mode].data;
 index=rows.reduce((i,a,j)=>Math.abs(a[0]-x)<Math.abs(rows[i][0]-x)?j:i,0);decode();curves();paint()
}
function comparison(){
 for(let i=0;i<2;i++){
  const el=$('#compare'+i);
  if(probe){
   const f=[2*pi*900/1000,2*pi*7000/1e6][i],d=data[i].data;
   graph(el,[[d.map(a=>[a[0],Math.hypot(a[1]*f,a[2])]),'line'],[d.map(a=>[a[0],Math.hypot(a[3]*f,a[4])]),'dots']],i?32:22,0,i?.6:16,'x (mm)','|ΔZ| (Ω)',null,true);
  }else if(!i){
   const d=data.holdout;
   graph(el,[[d.map((a,j)=>[j+1,a[1]]),'dots','#00767b'],[d.map((a,j)=>[j+1,a[2]]),'dots']],7,20,40,tr('zkouška','run'),'ΔH (m)',null,true,7);
   const c=el.getContext('2d'),w=el.clientWidth,h=el.clientHeight;
   c.clearRect(0,h-34,w,34);d.forEach((a,j)=>label(c,a[0],44+(w-60)*(j+1)/7,h-17,'#314e55',13));
  }else graph(el,[[data.cases[2].p.map((a,j)=>[j,a]),'line'],[data.obs,'samples']],800,-50,50,'t (ms)','ΔH (m)',null,true)
 }
}
function water(){
 const d=data.cases[mode],i=round(phase*1000),u=d.u[i],a=d.h[i],v=d.p[i],f=d.val[i],b=d.q[i];
 const [c,w,h]=context(canvas,wRatio()),l=w*.11,r=w*.90,y=h*.61,th=Math.max(26,w*.056),x0=w*.78,fs=w<540?12:16;
 const at=(x,y,U,V,color,stroke)=>{c.fillStyle=color;c.fillRect(x,y,U,V);if(stroke){c.strokeStyle=stroke;c.lineWidth=1.6;c.strokeRect(x,y,U,V)}};
 const H=(x,y,t,color=white)=>label(c,t,x,y,color,fs);
 const col=z=>'rgb('+lut[clamp(round(frac(z)*600),0,600)].join(',')+')';
 at(l*.2,y-th*1.6,l*.8,th*2.7,'#28617d','#a5d6e5');at(l*.22,y-th*1.55,l*.76,th*.7,'#153346');
 H(l*.58,y-th*2.1,'0 m',muted);
 const g=c.createLinearGradient(l,0,r,0);
 a.forEach((z,j)=>g.addColorStop(j/96,col(z)));at(l,y-th/2,r-l,th,g,'#b3d2db');
 for(let j=6;j<95;j+=w<530?14:8){
  let X=l+(r-l)*j/96,L=clamp(u[j]/.39,-1.2,1.2)*Math.min(36,w*.072);
  if(Math.abs(L)>2)arrow(c,X-L/2,y,X+L/2,y,'#102b40',5,2)
 }
 if(mode){
  const bx=w*.48,by=h*.14,bw=w*(mode===1?.16:.235),bh=h*.21;
  at(x0-th*.19,by+bh*.5,th*.38,y-by-bh*.5,col(v),'#8ed8cc');
  at(bx+bw,by+bh*.37,x0-bx-bw+th*.19,bh*.26,col(v));
  at(bx,by,bw,bh,col(v),'#b2f3df');
  H(bx+bw/2,by+bh*.5,mode===1?'AP2':'AP3',dark);
  H(bx+bw*.5,by*.48,mode===1?fmt(.8)+' m':fmt(1.5)+' m',aqua);
  if(Math.abs(b)>.015)arrow(c,x0,y-th*.6,x0,y-th*.6-clamp(b,-.5,.5)*h*.26,white,5,2);
  H(w*.25,h*.22,'Qᵦ = '+fmt(b*2.206,2)+' L·s⁻¹',aqua)
 }else H(w*.5,h*.25,tr('Bez odbočky','No branch'),aqua);
 const angle=pi/2*(1-clamp(f/d.val[0],0,1));
 dot(c,r,y,th*.6,dark);line(c,r-Math.cos(angle)*th*.53,y+Math.sin(angle)*th*.53,r+Math.cos(angle)*th*.53,y-Math.sin(angle)*th*.53,gold,5);
 H(r,y-th*1.2,tr('Ventil','Valve'),gold);
 for(let j=0;j<=4;j++){let x=l+(r-l)*j/4;line(c,x,y+th*.78,x,y+th*.94,muted);H(x,y+th*.94+15,(12*j)+' m',muted)}
 $('#phase').textContent='t = '+i+' ms';$('#signal').textContent='ΔH = '+fmt(v,2)+' m';
 if(xy){let j=clamp(round(96*(xy[0]*w-l)/(r-l)),0,96);line(c,l+(r-l)*j/96,y-th*.75,l+(r-l)*j/96,y+th*.75,white,2);
 $('#pick').textContent='x = '+fmt(j*.5)+' m · ΔH ≈ '+fmt(a[j],2)+' m · u ≈ '+fmt(u[j],3)+' m·s⁻¹'}
 graph($('#g1'),[[d.p.map((p,j)=>[j,p]),'line']],800,-50,50,'t (ms)','ΔH (m)',[i,v]);
}
function wRatio(){return canvas.clientWidth<540?.59:.31}
function paint(){
 if(probe)metal();else water();
 seek.value=round(phase*1000);seek.setAttribute('aria-valuetext',$('#phase').textContent)
}
function pause(p){playing=!p;run.textContent=playing?tr('Pozastavit','Pause'):tr('Přehrát','Play')}
function jump(t){pause(true);phase=t;paint()}
function drag(el,fn){
 const handle=e=>{const r=el.getBoundingClientRect();fn(clamp(e.clientX-r.left,0,r.width),clamp(e.clientY-r.top,0,r.height),r)};
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);handle(e)};
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))handle(e)}
}
function refresh(){if(probe){decode();curves()}paint();comparison()}
drag(canvas,(x,y,r)=>{xy=[x/r.width,y/r.height];paint()});
for(const el of all('.plot'))drag(el,x=>probe?pickPosition(el.pick(x)):jump(el.pick(x)/1000));
if(probe)pos.oninput=()=>{index=+pos.value;decode();curves();paint()};
seek.oninput=()=>jump(+seek.value/1000);
run.onclick=()=>pause(playing);
$('#reset').onclick=()=>jump(probe?0:data.cases[mode].peak/1000);
all('.modes button').forEach((el,i)=>el.onclick=()=>{
 mode=i;all('.modes button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
 if(probe)index=mode?13:18;refresh()
});
motion.addEventListener('change',()=>{if(motion.matches)pause(true)});
new IntersectionObserver(es=>{view=es[0].isIntersecting;stamp=0}).observe($('.scene'));
new ResizeObserver(refresh).observe($('.scene'));
function tick(t){
 if(playing&&view&&!document.hidden&&t-stamp>32){
  phase=(phase+Math.min(64,t-(stamp||t))*.001*(+$('#rate').value)/(probe?5:12))%(probe?1:.8);paint();stamp=t
 }
 requestAnimationFrame(tick)
}
axes();pause(!playing);refresh();requestAnimationFrame(tick);
})();
