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
const lut=makeLut([[22,52,125],[33,120,190],[120,190,215],[238,244,240],[250,190,120],[232,105,58],[160,35,35]]);
const LIM=50,H0=43.5,HA=10.33,frac=x=>(x+LIM)/(2*LIM),names=[null,fmt(.4)+' m',fmt(.8)+' m',fmt(1.5)+' m'],widths=[0,.10,.16,.235];
mode=2;let time=motion.matches?data.cases[2].peak:0;
$('.axis').innerHTML=[-50,-25,0,25,50].map(x=>'<span style="left:'+100*frac(x)+'%">'+fmt(x,0)+'</span>').join('');
function paint(){
 const d=data.cases[mode],i=round(time),k=Math.min(400,round(i/2)),u=d.u[k],a=d.h[k],v=d.p[i],f=d.val[i],b=d.q[i],N=48;
 const w0=canvas.clientWidth,[c,w,h]=context(canvas,w0<540?.72:.33),l=w*.11,r=w*.90,y=h*.66,th=Math.max(24,w*.05),x0=w*.78,fs=w<540?12:16;
 const at=(x,y,U,V,color,stroke)=>{c.fillStyle=color;c.fillRect(x,y,U,V);if(stroke){c.strokeStyle=stroke;c.lineWidth=1.6;c.strokeRect(x,y,U,V)}};
 const H=(x,y,t,color=white,al='center')=>label(c,t,x,y,color,fs,al),col=z=>'rgb('+lut[clamp(round(frac(z)*600),0,600)].join(',')+')';
 at(l*.2,y-th*1.6,l*.8,th*2.7,'#28617d','#a5d6e5');at(l*.22,y-th*1.55,l*.76,th*.7,'#153346');H(l*.6,y-th*2.05,tr('Nádrž','Tank'),muted);
 const g=c.createLinearGradient(l,0,r,0);a.forEach((z,j)=>g.addColorStop(j/N,col(z)));at(l,y-th/2,r-l,th,g,'#b3d2db');
 for(let j=3;j<47;j+=w<530?7:4){
  const X=l+(r-l)*j/N,L=clamp(u[j]/.39,-1.2,1.2)*Math.min(36,w*.072);
  if(Math.abs(L)>2)arrow(c,X-L/2,y,X+L/2,y,Math.abs(a[j])>28?white:'#102b40',5,2)
 }
 if(mode){
  const branch=d.ap[i],bw=w*widths[mode],bx=w*.715-bw,by=h*.17,bh=h*.23,air=d.air*Math.pow((H0+HA)/(H0+HA+branch),1/1.2);
  at(x0-th*.13,by+bh*.5,th*.26,y-th*.5-by-bh*.5,'#b2552d');at(bx+bw,by+bh*.4,x0-bx-bw+th*.13,bh*.2,'#b2552d');
  at(bx,by,bw,bh,col(branch),'#7fdcc4');
  const aw=Math.min(bw*.9,w*.085*Math.sqrt(air/108)),ah=bh*.3*Math.sqrt(air/108);
  c.beginPath();c.ellipse(bx+bw/2,by+1,aw/2,ah,0,0,pi);c.closePath();c.fillStyle='#fdfefe';c.fill();c.strokeStyle='#5c7f8e';c.lineWidth=1.3;c.stroke();
  H(bx+bw/2,by-fs*.95,tr('Odbočka ','Branch ')+names[mode],aqua);
  if(Math.abs(b)>.015)arrow(c,x0,y-th*.62-(b<0?h*.12:0),x0,y-th*.62-(b<0?0:h*.12),white,6,2.4);
  const X=l*.2;H(X,h*.07,'Qᵦ = '+fmt(b*2.206,2)+' L·s⁻¹',aqua,'left');H(X,h*.07+fs*1.55,'ΔHᵦ = '+fmt(branch,1)+' m',aqua,'left');H(X,h*.07+fs*3.1,tr('Vzduch ','Air ')+fmt(air,0)+' ml',white,'left')
 }else H(w*.5,h*.27,tr('Bez odbočky','No branch'),aqua);
 const angle=pi/2*(1-clamp(f/d.val[0],0,1));
 dot(c,r,y,th*.6,dark);line(c,r-Math.cos(angle)*th*.53,y+Math.sin(angle)*th*.53,r+Math.cos(angle)*th*.53,y-Math.sin(angle)*th*.53,gold,5);
 H(r,y-th*1.15,tr('Ventil','Valve'),gold);
 for(let j=0;j<=4;j++){const x=l+(r-l)*j/4;line(c,x,y+th*.78,x,y+th*.94,muted);H(x,y+th*.94+15,(12*j)+' m',muted)}
 $('#phase').textContent='t = '+i+' ms';$('#signal').textContent='ΔH = '+fmt(v,1)+' m';
 if(xy){const j=clamp(round(N*(xy[0]*w-l)/(r-l)),0,N);line(c,l+(r-l)*j/N,y-th*.75,l+(r-l)*j/N,y+th*.75,white,2);
 $('#pick').textContent='x = '+j+' m · ΔH = '+fmt(a[j],1)+' m · u = '+fmt(u[j],2)+' m·s⁻¹'}
 graph($('#g1'),[[data.cases[0].p.map((p,j)=>[j,p]),'line','#6f93a5'],[d.p.map((p,j)=>[j,p]),'line']],800,-50,50,'t (ms)','ΔH (m)',[i,v]);
 seek.value=i;seek.setAttribute('aria-valuetext',$('#phase').textContent)
}
function comparison(){
 const P=data.peaks,[c,X,Y,B]=graph($('#compare0'),[[P.map((a,j)=>[j+1,a[2]]),'dots'],[P.map((a,j)=>[j+1,a[1]]),'dots','#00767b']],P.length+1,0,60,tr('zkouška','run'),'ΔH (m)',null,true,1,6);
 const w=$('#compare0').clientWidth;c.clearRect(0,B+5,w,40);P.forEach((a,j)=>label(c,a[0],X(j+1),B+15,'#314e55',12));
 [[2,tr('bez','none')],[5,names[1]],[8,names[2]],[11,names[3]]].forEach(q=>label(c,q[1],X(q[0]),B+30,'#00616a',12,'center',650));
 graph($('#compare1'),[[data.fit,'line'],[data.obs,'samples']],800,-40,40,'t (ms)','ΔH (m)',null,true);
}
const refresh=()=>{paint();comparison()},jump=t=>{pause(true);time=t;paint()};
drag(canvas,(x,y,r)=>{xy=[x/r.width,y/r.height];paint()});drag($('#g1'),x=>jump($('#g1').pick(x)));
seek.oninput=()=>jump(+seek.value);$('#reset').onclick=()=>jump(data.cases[mode].peak);
all('.modes button').forEach((el,i)=>{el.setAttribute('aria-pressed',i===mode);el.onclick=()=>{mode=i;all('.modes button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));paint()}});
window.studyJump=(m,t)=>{all('.modes button')[m].click();jump(t)};
start(refresh,s=>{time=(time+s*1000/12)%800;paint()});
})();
