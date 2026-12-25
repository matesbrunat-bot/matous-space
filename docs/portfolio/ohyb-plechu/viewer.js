(()=>{
'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],data=window.studyData,en=document.documentElement.lang==='en',tr=(a,b)=>en?b:a;
const fmt=(x,n=1)=>{const s=Number(x).toFixed(n);return (Number(s)===0?s.replace('-',''):s).replace('-','−').replace('.',en?'.':',')},clamp=(x,l,h)=>Math.min(h,Math.max(l,x)),round=Math.round,pi=Math.PI;
const canvas=$('#map'),run=$('#run'),seek=$('#seek'),motion=matchMedia('(prefers-reduced-motion: reduce)');
const aqua='#75e4d4',gold='#ffbc79',white='#effaff',muted='#c0d8e6',dark='#092235';
let mode=0,playing=!motion.matches,view=true,stamp=0,xy=null;
const makeLut=colors=>Array.from({length:601},(_,i)=>{const n=colors.length-1,p=i/600*n,j=Math.min(n-1,Math.floor(p)),s=p-j;return colors[j].map((v,k)=>round(v+(colors[j+1][k]-v)*s))});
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
function graph(el,series,xmax,lo,hi,xunit,yunit,marker=null,light=false,xt=4,yt=4){
 const [c,w,h]=context(el),L=46,R=w-16,T=32,B=h-35,X=x=>L+(R-L)*x/xmax,Y=y=>T+(B-T)*(hi-y)/(hi-lo),fg=light?'#314e55':muted;
 const grid=light?'#cedbd9':'#345264';label(c,yunit,4,11,fg,14,'left',600);label(c,xunit,R,11,fg,13,'right');
 for(let i=0;i<=yt;i++){let v=lo+i*(hi-lo)/yt,y=Y(v);line(c,L,y,R,y,Math.abs(v)<1e-8?fg:grid);label(c,fmt(v,Number.isInteger((hi-lo)/yt)?0:1),L-7,y,fg,12,'right')}
 for(let i=0;i<=xt;i++){let v=i*xmax/xt,x=X(v);label(c,fmt(v,Number.isInteger(v)?0:1),x,B+17,fg,12)}
 c.save();c.beginPath();c.rect(L,T-4,R-L+6,B-T+8);c.clip();
 for(const [pts,type,col] of series){
  const color=col||(type==='line'?(light?'#00767b':aqua):(light?'#bc532b':gold));
  if(type==='line'){c.beginPath();for(let [x,y] of pts)c.lineTo(X(x),Y(y));c.strokeStyle=color;c.lineWidth=2.3;c.stroke()}
  else for(let [x,y] of pts)dot(c,X(x),Y(y),type==='dots'?4:1.9,color);
 }
 if(marker){line(c,X(marker[0]),T,X(marker[0]),B,white);dot(c,X(marker[0]),Y(marker[1]),5,white);dot(c,X(marker[0]),Y(marker[1]),3,'#048b87')}
 c.restore();el.pick=r=>clamp((r-L)/(R-L),0,1)*xmax;return [c,X,Y,B];
}
function pause(p){playing=!p;run.textContent=playing?tr('Pozastavit','Pause'):tr('Přehrát','Play')}
function drag(el,fn){
 const handle=e=>{const r=el.getBoundingClientRect();fn(clamp(e.clientX-r.left,0,r.width),clamp(e.clientY-r.top,0,r.height),r)};
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);handle(e)};
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))handle(e)}
}
function start(refresh,advance){
 run.onclick=()=>{pause(playing)};
 motion.addEventListener('change',()=>{if(motion.matches)pause(true)});
 new IntersectionObserver(es=>{view=es[0].isIntersecting;stamp=0}).observe($('.scene'));
 new ResizeObserver(refresh).observe($('.scene'));
 function tick(t){
  if(playing&&view&&!document.hidden&&t-stamp>32){advance(Math.min(64,t-(stamp||t))*.001*(+$('#rate').value));stamp=t}
  requestAnimationFrame(tick)
 }
 pause(!playing);refresh();requestAnimationFrame(tick)
}
const LUTS=[makeLut([[28,63,148],[58,134,196],[154,204,223],[241,243,238],[247,189,131],[224,108,60],[156,37,39]]),makeLut([[223,234,240],[143,208,210],[47,165,160],[242,193,78],[226,112,58],[163,38,42]])];
const NX=data.nx,NY=data.ny,LOAD=.62,FREE=.9,LIMS=[[-450,450],[0,.16]],rad=pi/180;
let field=0,time=motion.matches?1:0;mode=1;
const V=v=>fmt(v,0)+' N';
for(const c of data.cases){const b=atob(c.b),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);c.f=new Int16Array(a.buffer);
 const s=c.s,k=c.k,n=s.length;c.t=s.map((x,i)=>i<=k?LOAD*x/s[k]:LOAD+(FREE-LOAD)*(s[k]-x)/(s[k]-s[n-1]))}
const axis=()=>{const [l,h]=LIMS[field];$('.scale').className='scale'+(field?' plast':'');$('.axis').innerHTML=[0,1,2,3,4].map(i=>'<span style="left:'+25*i+'%">'+fmt(l+(h-l)*i/4,field?2:0)+'</span>').join('');$('#unit').textContent=field?tr('Plastické přetvoření (bezrozměrné)','Plastic strain (dimensionless)'):tr('Napětí podél plechu (MPa)','Stress along the sheet (MPa)')};
function state(){
 const c=data.cases[mode],t=Math.min(time,FREE),n=c.t.length;let i=0;while(i<n-2&&c.t[i+1]<t)i++;
 const w=clamp((t-c.t[i])/(c.t[i+1]-c.t[i]),0,1),mix=a=>a[i]+(a[i+1]-a[i])*w,N=NX*NY*4,o=i*N,p=o+N;
 const g=(j,q)=>c.f[o+4*j+q]+(c.f[p+4*j+q]-c.f[o+4*j+q])*w;
 return {c,i,w,g,s:mix(c.s)-(time>FREE?(time-FREE)/(1-FREE)*1.6:0),F:mix(c.F),a:mix(c.a),load:t<=LOAD}
}
function tools(c,X,Y,s,half){
 const D=data.tool,poly=(pts,fill,stroke)=>{for(const g of half){c.beginPath();pts.forEach(p=>c.lineTo(X(g*(p[0]||-.06)),Y(p[1])));c.closePath();c.fillStyle=fill;c.fill()}for(const g of half){c.beginPath();pts.slice(0,-2).forEach(p=>c.lineTo(X(g*p[0]),Y(p[1])));c.strokeStyle=stroke;c.lineWidth=1.6;c.stroke()}};
 poly(D.die,'#3f5d6e','#9dbccb');poly(D.punch.map(p=>[p[0],p[1]-s]),'#4b6a7b','#b5cfdb')
}
function paint(){
 const q=state(),phone=canvas.clientWidth<540,[c,w,h]=context(canvas,phone?.66:.55),x0=-23,x1=23,k=w/(x1-x0),X=x=>(x-x0)*k,Y=y=>h*(phone?.57:.65)-y*k,fs=phone?12:16;
 tools(c,X,Y,q.s,[-1,1]);
 const L=LUTS[field],[lo,hi]=LIMS[field],P=[];
 for(let j=0;j<NX*NY;j++)P.push([q.g(j,0)/1000,q.g(j,1)/1000,field?q.g(j,3)/10000:q.g(j,2)/20]);
 for(const g of [-1,1])for(let r=0;r<NY-1;r++)for(let i=0;i<NX-1;i++){
  const a=r*NX+i,z=[a,a+1,a+NX+1,a+NX],v=(P[z[0]][2]+P[z[1]][2]+P[z[2]][2]+P[z[3]][2])/4,col='rgb('+L[clamp(round(600*(v-lo)/(hi-lo)),0,600)].join(',')+')';
  c.beginPath();for(const e of z)c.lineTo(X(g*P[e][0]),Y(P[e][1]));c.closePath();c.fillStyle=c.strokeStyle=col;c.lineWidth=.7;c.fill();c.stroke()
 }
 if(time>=FREE){const m=data.cases[mode].meas,c0=P[(NY-1)/2*NX+62],b=(180-m)/2*rad;c.setLineDash([6,5]);for(const g of [-1,1])line(c,X(g*c0[0]),Y(c0[1]),X(g*(c0[0]+20*Math.cos(b))),Y(c0[1]+20*Math.sin(b)),'#c2410c',phone?2:3);c.setLineDash([])}
 const st=time>=FREE?tr('Plech po odpružení','Sheet after springback'):q.load?tr('Zatěžování','Loading'):tr('Odlehčování','Unloading');
 label(c,tr('Razník','Punch'),X(0),Y(9.2-q.s),white,fs);label(c,tr('Matrice','Die'),X(0),Y(-8),white,fs);
 const bx=w*.98;line(c,bx-5*k,h-fs*2,bx,h-fs*2,muted,2);label(c,'5 mm',bx-2.5*k,h-fs*.9,muted,fs);
 $('#signal').textContent=time>=FREE?'α = '+fmt(q.a,1)+'° · '+tr('měření ','measured ')+fmt(data.cases[mode].meas,1)+'°':'F = '+fmt(Math.max(0,q.F),0)+' N · α = '+fmt(q.a,1)+'°';$('#phase').textContent=st+(time>=FREE?'':' · '+tr('zdvih ','stroke ')+fmt(q.s,2)+' mm');
 if(xy){let x=(xy[0]*w/k+x0),y=(h*(phone?.57:.65)-xy[1]*h)/k,b=0,d=1e9;P.forEach((p,j)=>{const e=Math.hypot(p[0]-Math.abs(x),p[1]-y);if(e<d){d=e;b=j}});
  if(d<1.2){c.beginPath();c.arc(X(Math.sign(x||1)*P[b][0]),Y(P[b][1]),6,0,2*pi);c.strokeStyle='#092235';c.lineWidth=4;c.stroke();c.strokeStyle=white;c.lineWidth=2;c.stroke();
   $('#pick').textContent=tr('Napětí podél plechu ','Stress along the sheet ')+fmt(q.g(b,2)/20,0)+' MPa · '+tr('plastické přetvoření ','plastic strain ')+fmt(q.g(b,3)/10000,3)+tr(' (bezrozměrné)',' (dimensionless)')}
  else $('#pick').textContent=tr('Klepni přímo na plech.','Tap the sheet itself.')}
 const D=q.c,pts=D.s.map((s,i)=>[s,Math.max(0,D.F[i])]),top=[800,1200,1600,2000][mode];
 graph($('#g1'),[[pts.slice(0,D.k+1),'line'],[pts.slice(D.k),'line','#c9a2e8']],5,0,top,tr('zdvih (mm)','stroke (mm)'),'F (N)',[time>FREE?D.s[D.s.length-1]:q.s,Math.max(0,q.F)],false,5);
 seek.value=round(time*1000);seek.setAttribute('aria-valuetext',$('#phase').textContent)
}
function comparison(){
 const A=data.angles,[c,X,Y,B]=graph($('#compare0'),[[A.map((a,j)=>[j+1,a[2]]),'dots'],[A.map((a,j)=>[j+1,a[1]]),'dots','#00767b']],A.length+1,40,100,'','α (°)',null,true,1,6),el=$('#compare0');
 c.clearRect(0,B+5,el.clientWidth,40);A.forEach((a,j)=>{const s=a[0].split('|');label(c,s[en?1:0],X(j+1),B+16,'#314e55',el.clientWidth<420?10.5:12);label(c,fmt(a[2],1),X(j+1),Y(a[2])-14,'#a3431f',12,'center',600);label(c,fmt(a[1],1),X(j+1),Y(a[1])+15,'#00616a',12,'center',600)});
 graph($('#compare1'),[[data.curve.map(a=>[a[0],a[1]]),'line'],[data.obs,'samples']],5,0,2000,tr('zdvih (mm)','stroke (mm)'),'F (N)',null,true,5);
}
const refresh=()=>{paint();comparison()},jump=t=>{pause(true);time=t;hold=9;paint()};axis();
drag(canvas,(x,y,r)=>{xy=[x/r.width,y/r.height];paint()});
seek.oninput=()=>jump(+seek.value/1000);$('#reset').onclick=()=>jump(LOAD);$('#after').onclick=()=>jump(1);
const group=(s,now,f)=>{const L=all(s+' button');L.forEach((el,i)=>{el.setAttribute('aria-pressed',i===now);el.onclick=()=>{f(i);L.forEach((b,j)=>b.setAttribute('aria-pressed',j===i));paint()}})};
group('.forces',mode,i=>mode=i);group('.fields',0,i=>{field=i;axis()});
window.studyJump=(m,f,t)=>{all('.forces button')[m].click();all('.fields button')[f].click();jump(t)};
let hold=9;
start(refresh,s=>{if(time>=1){hold+=s;if(hold<2.5)return;hold=0;time=0}else{time=Math.min(1,time+s/14)}paint()});
})();
