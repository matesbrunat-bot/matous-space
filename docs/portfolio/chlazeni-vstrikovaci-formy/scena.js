/* Orthographic ray intersections with both faces of the cup. Lengths are in mm. */
(()=>{
'use strict';
const en=document.documentElement.lang==='en',l=(cs,eng)=>en?eng:cs;
const num=(v,n=1)=>v.toFixed(n).replace('.',l(',','.'));
const {cos,sin,PI,sqrt,abs,min,max}=Math,clamp=(x,a,b)=>max(a,min(x,b));
const palette=[[40,48,127],[21,137,198],[26,208,186],[251,213,94],[252,118,48],[189,37,73],[110,18,73]];
const grad=palette.map(c=>'rgb('+c+')').join(',');
const lookup=Array.from({length:601},(_,i)=>{
 const s=min(5,Math.floor(i/100)),f=i/100-s;
 return palette[s].map((c,k)=>c*(1-f)+palette[s+1][k]*f)
});
const fields={};
function source(name){
 if(fields[name])return fields[name];
 const d=window.coolingFields[name],raw=atob(d.values);
 const v=new Uint16Array(raw.length/2);
 for(let i=0;i<v.length;i++)v[i]=raw.charCodeAt(2*i)+256*raw.charCodeAt(2*i+1);
 return fields[name]={...d,temps:v,size:d.z.length*25}
}
function tube(ctx,from,to,r,special,opacity){
 const dx=to[0]-from[0],dy=to[1]-from[1],length=Math.hypot(dx,dy);
 const aspect=abs(to[2]-from[2])/Math.hypot(length,to[2]-from[2]);
 ctx.save();ctx.translate(from[0],from[1]);ctx.rotate(Math.atan2(dy,dx));ctx.globalAlpha=opacity;
 const shades=special?['#a8ffe9','#168e9b','#47e7d5','#bdfaf0','#35dcc8','#148680','#0e5969','#66cfce']:
 ['#9ce5ff','#0d5c87','#2b94be','#77d8f6','#3398bf','#125782','#093452','#56b7dd'];
 const g=ctx.createLinearGradient(0,-r,0,r);
 [0,.055,.16,.29,.45,.71,.9,1].forEach((v,i)=>g.addColorStop(v,shades[i]));
 ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,r*aspect,r,0,PI/2,1.5*PI);
 ctx.ellipse(length,0,r*aspect,r,0,1.5*PI,PI/2);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.ellipse(length,0,max(.4,r*aspect),r,0,0,2*PI);
 ctx.fillStyle=special?'#0c7074':'#073758';ctx.fill();ctx.strokeStyle=shades[0];ctx.lineWidth=max(.7,r*.06);ctx.stroke();
 ctx.restore()
}
function project(canvas,data,b,az,elev,bores,quick,hero){
 const box=canvas.getBoundingClientRect(),R=min(quick?.85:hero?2:1.55,devicePixelRatio||1);
 const w=canvas.width=Math.round(box.width*R),h=canvas.height=Math.round(box.height*R);
 const ctx=canvas.getContext('2d',{alpha:false}),img=document.createElement('canvas');
 const wide=bores||hero,scale=min(w/(wide?112:76),h/(wide?101:78));
 const a=cos(az),s=sin(az),c=cos(elev),t=sin(elev);
 const xy=(x,y,z)=>[(x*a+y*s)*scale+w/2, h/2+((x*s-y*a)*t-(z-25)*c)*scale,((x*s-y*a)*c+(z-25)*t)*scale];
 const g=ctx.createRadialGradient(w*.52,h*.42,0,w*.51,h*.48,max(w,h)*.69);
 g.addColorStop(0,'#18415a');g.addColorStop(.58,'#0b2132');g.addColorStop(1,'#06101c');
 ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 const pipes=[];
 if(bores){
  for(const [z,list] of [[-6,[-8,8]],[5,[-1,1]],[22,[-1,1]],[b?33:39,[-1,1]],[62,[-36,-18,0,18,36]]]){
   for(const sign of list){
    const special=b&&z===22,offset=z===-6||z===62?sign:sign*(15+.3*z+6*sqrt(1.09));
    const p=[-60,60].map(end=>special?xy(end,offset,z):xy(offset,end,z)).sort((u,v)=>u[2]-v[2]);
    pipes.push({p,d:(p[0][2]+p[1][2])/scale,hl:special});
   }
  }
  pipes.sort((x,y)=>x.d-y.d);
  for(const p of pipes)tube(ctx,...p.p,scale*3,p.hl,p.hl?.96:.63);
 }
 const bg=ctx.getImageData(0,0,w,h);
 const side=Math.ceil(scale*81),x0=Math.floor((w-side)/2),y0=Math.floor((h-side)/2);
 img.width=side;img.height=side;
 const fg=img.getContext('2d'),im=fg.createImageData(side,side),bytes=im.data;
 const inv=new Int32Array(side*side).fill(-1),cells=new Uint16Array(side*side),where=new Int32Array(side*side);
 const uv=new Float32Array(side*side*4);
 let count=0;
 for(let j=0;j<side;j++){
  const v=(h/2-y0-j-.5)/scale,z0=25+v*c;
  for(let i=0;i<side;i++){
   const u=(i+x0+.5-w/2)/scale;
   if(abs(u)>30.01)continue;
   let near=-1e4,q=0,z=0,kind=-1;
   // q is the horizontal depth, with the eye at positive depth.
   for(let inner=0;inner<=1;inner++){
    const r=15+.3*z0-inner*2*sqrt(1.09),A=c*c-.09*t*t,B=-v*t*c-r*.3*t,C=u*u+v*v*t*t-r*r;
    const det=B*B-A*C;
    if(det<0)continue;
    for(let k=-1;k<=1;k+=2){
     const depth=(-B+k*sqrt(det))/A,Z=z0+t*depth;
     if(depth>near&&Z>=inner*2&&Z<=50){near=depth;q=-v*t+c*depth;z=Z;kind=inner}
    }
   }
   if(abs(t)>1e-7)for(let k=0;k<3;k++){
    const Z=k===2?50:2*k,depth=(Z-z0)/t,Q=-v*t+c*depth,r2=u*u+Q*Q;
    if(depth>near&&(k===2?r2<=900&&r2>=(30-2*sqrt(1.09))**2:r2<=(15+.3*Z-k*2*sqrt(1.09))**2)){
     near=depth;z=Z;q=Q;kind=2+k
    }
   }
   if(kind===-1)continue;
   const rad=Math.hypot(u,q),x=a*u+s*q,y=s*u-a*q;
   const f=clamp(Math.atan2(abs(y),abs(x))*48/PI,0,24);
   const row=kind===2||kind===3?min(10,rad*10/data.r[10]):clamp(z<49?9+z:58+(z-49)/.6,10,59);
   const I=min(58,Math.floor(row)),J=min(23,Math.floor(f)),id=j*side+i;
   inv[id]=count;cells[count]=I*25+J;where[count]=id*4;
   const n=kind===1?-1:1,nu=kind<2?n*u/rad:0,nq=kind<2?n*q/rad:0,nz=kind<2?-.3*n:kind===2?-1:1;
   const light=clamp(-nu*.55+nq*.58+nz*.59,0,1);
   uv[4*count]=f-J;uv[4*count+1]=row-I;
   uv[4*count+2]=kind===1?.59+light*.23:.83+light*.2;
   uv[4*count+3]=kind===4?34:kind===0?22*Math.pow(max(0,-nu*.48+nq*.877),18)+19*Math.pow(abs(nu),8):0;
   count++
  }
 }
 const temp=(k,frame,d)=>{
  const o=frame*d.size+cells[k],x=uv[4*k],y=uv[4*k+1],m=d.temps;
  return ((m[o]*(1-x)+m[o+1]*x)*(1-y)+(m[o+25]*(1-x)+m[o+26]*x)*y)*.1
 };
 return {
  paint(frame,d){
   ctx.putImageData(bg,0,0);
   for(let k=0;k<count;k++){
    const color=lookup[clamp(Math.round((temp(k,frame,d)-30)*10),0,600)],li=uv[4*k+2],gl=uv[4*k+3],ix=where[k];
    for(let c=0;c<3;c++)bytes[ix+c]=color[c]*li+gl;
    bytes[ix+3]=255;
   }
   fg.putImageData(im,0,0);ctx.drawImage(img,x0,y0);
   if(bores){
    ctx.save();ctx.globalCompositeOperation='source-over';
    for(const p of pipes.filter(p=>p.d>0))tube(ctx,...p.p,scale*3,p.hl,p.hl?.18:.08);
    ctx.restore()
   }
  },
  pick(x,y,frame,d){
   const i=Math.floor(x*w)-x0,j=Math.floor(y*h)-y0,k=inv[j*side+i];
   return i>=0&&i<side&&j>=0&&j<side&&k>=0?temp(k,frame,d):null
  }
 }
}

function plot(canvas,d,frame){
 const ctx=canvas.getContext('2d'),size=canvas.getBoundingClientRect(),ratio=min(2,devicePixelRatio||1);
 canvas.width=Math.round(size.width*ratio);canvas.height=Math.round(size.height*ratio);ctx.scale(ratio,ratio);
 const w=size.width,h=size.height,end=d.curve.at(-1)[0],x=v=>37+(w-56)*v/end,y=v=>14+(h-44)*(180-v)/150;
 ctx.font='13px system-ui';ctx.textAlign='right';ctx.fillStyle='#bad0df';ctx.lineWidth=1;
 for(const v of [60,120,180]){
  ctx.fillText(v,30,y(v)+4);ctx.strokeStyle=v===60?'#829ba8':'#39505f';ctx.beginPath();
  ctx.moveTo(37,y(v));ctx.lineTo(w-19,y(v));ctx.stroke()
 }
 ctx.textAlign='center';
 for(let i=0;i<end-4;i+=end>100?40:15)ctx.fillText(i,x(i),h-9);
 ctx.fillText('s',w-13,h-9);ctx.fillText('°C',18,h-9);
 ctx.strokeStyle='#c9e6ef';ctx.beginPath();const here=x(d.curve[frame][0]);
 ctx.moveTo(here,8);ctx.lineTo(here,h-26);ctx.stroke();
 ['#ffb26d','#63e3e1'].forEach((col,i)=>{
  ctx.strokeStyle=ctx.fillStyle=col;ctx.lineWidth=2.2;ctx.beginPath();
  d.curve.forEach(row=>ctx.lineTo(x(row[0]),y(row[i+1])));ctx.stroke();
  ctx.beginPath();ctx.arc(here,y(d.curve[frame][i+1]),4,0,2*PI);ctx.fill()
 })
}
function init(el){
 const $=s=>el.querySelector(s),canvas=$('.view'),hero=el.classList.contains('opening');
 if(!canvas.getContext('2d',{alpha:false}))return;
 const initial=el.dataset.initial;
 let name=initial,d=source(name),az=.61,tilt=hero?.46:.39,bores=hero||name!=='first';
 let frame=Number(el.dataset.frame),raf,model,last=0,point=null,timer;
 el.classList.add('ready');
 if(!hero)$('.spectrum').style.background='linear-gradient(to right,'+grad+')';
 function readPoint(){
  const tooltip=$('.tooltip');
  if(!point){tooltip.hidden=true;return}
  const [x,y]=point,val=model.pick(x,y,frame,d);
  tooltip.hidden=val===null;
  if(val!==null){
   tooltip.style.left=100*x+'%';tooltip.style.top=100*y+'%';
   tooltip.textContent='≈ '+num(val)+' °C'
  }
 }
 function paint(){
  model.paint(frame,d);readPoint();
  if(hero)return;
  const row=d.curve[frame];
  $('.tempMax').textContent=num(row[1])+' °C';$('.probe').textContent=num(row[2])+' °C';
  $('.outW').textContent=num(d.water[frame][0],3)+' °C';
  $('.waterPower').textContent=num(d.water[frame][2],1)+' W';
  $('.time').textContent=num(row[0],frame===d.curve.length-1?2:0)+' s';
  $('.range').max=d.curve.length-1;$('.range').value=frame;$('.range').setAttribute('aria-valuetext',$('.time').textContent);
  $('.pipes').setAttribute('aria-pressed',String(bores));
  el.querySelectorAll('[data-field]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.field===name)));
  plot($('.plot'),d,frame)
 }
 function render(quick=false){
  if(!canvas.clientWidth)return;
  model=project(canvas,d,name==='C'||name==='W',az,tilt,bores,quick,hero);paint()
 }
 function stop(){
  if(raf)cancelAnimationFrame(raf);raf=0;
  if(!hero)$('.play').textContent=l('Přehrát','Play')
 }
 function animate(now){
  if(!last)last=now;
  const dt=1000/Number($('.speed').value),delta=Math.floor((now-last)/dt);
  if(delta>0){
   frame=min(frame+delta,d.curve.length-1);last+=delta*dt;paint();
   if(frame===d.curve.length-1){stop();return}
  }
  raf=requestAnimationFrame(animate)
 }
 if(!hero){
  $('.play').onclick=()=>{
   if(raf){stop();return}
   if(frame===d.curve.length-1){frame=0;paint()}
   $('.play').textContent=l('Pauza','Pause');last=0;raf=requestAnimationFrame(animate)
  };
  $('.range').oninput=e=>{stop();frame=+e.target.value;paint()};
  $('.pipes').onclick=()=>{bores=!bores;render()};
  $('.reset').onclick=()=>{stop();frame=0;point=null;az=.61;tilt=.39;render()};
  $('.last').onclick=()=>{stop();frame=d.curve.length-1;paint()};
  el.querySelectorAll('[data-field]').forEach(n=>n.onclick=()=>{
   stop();name=n.dataset.field;d=source(name);frame=min(frame,d.curve.length-1);render()
  });
  $('.plot').onclick=e=>{
   stop();frame=clamp(Math.round((e.offsetX-37)/($('.plot').clientWidth-56)*d.curve.at(-1)[0]),0,d.curve.length-1);paint()
  };
  new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)stop()}).observe(el)
 }
 let drag=null;
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,az,tilt];point=null;readPoint()
 };
 canvas.onpointermove=e=>{
  if(!drag)return;
  const dx=e.clientX-drag[0],dy=e.clientY-drag[1];
  if(Math.hypot(dx,dy)<4)return;
  az=drag[2]+dx*.012;tilt=clamp(drag[3]+dy*.009,-1.56,1.56);
  if(!timer)timer=requestAnimationFrame(()=>{timer=0;if(drag)render(true)})
 };
 canvas.onpointerup=e=>{
  if(!drag)return;
  if(Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<5){
   const rect=canvas.getBoundingClientRect();point=[(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height]
  }
  drag=null;render()
 };
 canvas.onpointercancel=()=>{drag=null;render()};
 canvas.onkeydown=e=>{
  const delta={ArrowDown:[0,-.16],ArrowUp:[0,.16],ArrowLeft:[-.16,0],ArrowRight:[.16,0]}[e.key];
  if(delta){e.preventDefault();point=null;az+=delta[0];tilt=clamp(tilt+delta[1],-1.56,1.56);render()}
  if(e.key==='Enter'){point=[.5,.57];readPoint()}
 };
 new ResizeObserver(()=>render()).observe(canvas);render()
}
if(window.coolingFields){
 for(const el of document.querySelectorAll('.cooling')){
  try{init(el)}catch(error){el.classList.remove('ready');console.error(error)}
 }
}
})();
