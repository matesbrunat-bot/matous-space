(()=>{"use strict";
const C=[{"t": -7, "ts": 16.4, "tm": 15.2, "f": 41, "fm": 38, "fn": 11, "te": -2.6, "xa": 1.2, "xs": 4.7, "xe": 6.7, "xx": 3.1, "u": 0.649}, {"t": -4, "ts": 17.0, "tm": 15.9, "f": 40, "fm": 38, "fn": 13, "te": 0.0, "xa": 1.6, "xs": 4.8, "xe": 6.7, "xx": 3.4, "u": 0.651}, {"t": 0, "ts": 17.6, "tm": 16.7, "f": 41, "fm": 39, "fn": 20, "te": 3.3, "xa": 2.5, "xs": 5.1, "xe": 6.6, "xx": 4.0, "u": 0.648}, {"t": 4, "ts": 18.4, "tm": 17.8, "f": 41, "fm": 40, "fn": 27, "te": 6.8, "xa": 3.5, "xs": 5.5, "xe": 6.6, "xx": 4.7, "u": 0.631}, {"t": 7, "ts": 18.8, "tm": 18.3, "f": 43, "fm": 42, "fn": 34, "te": 9.1, "xa": 4.6, "xs": 5.9, "xe": 6.6, "xx": 5.3, "u": 0.62}, {"t": 12, "ts": 19.7, "tm": 19.3, "f": 47, "fm": 47, "fn": 50, "te": 13.4, "xa": 7.3, "xs": 6.9, "xe": 6.6, "xx": 7.1, "u": 0.603}],N=119,W=357,L=198,H=79.5,K=H/(W/2);
const el=document.querySelector("#deska");if(!el)return;const $=s=>el.querySelector(s),cs=el.dataset.lang==="cs";
const nf=(x,d)=>x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d}).replace("-","\u2212"),pc=x=>nf(x,0)+(cs?" %":"%");
const cv=$("canvas"),c=cv.getContext("2d"),sl=$("input"),play=$("[data-play]"),pace=$("select"),qb=[...el.querySelectorAll("[data-q]")];
const S=[[11,42,60],[20,89,107],[35,149,143],[143,211,164],[244,227,161],[255,179,92]],LUT=new Uint8ClampedArray(768);
for(let i=0;i<256;i++){const v=i/255*5,k=Math.min(4,v|0),t=v-k;for(let j=0;j<3;j++)LUT[i*3+j]=S[k][j]+(S[k+1][j]-S[k][j])*t}
const off=[0,1].map(()=>{const o=document.createElement("canvas");o.width=o.height=N;return o});
let P=null,q=0,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=true;
// částice: x0 = poloha v protiproudé části, s = uražená část dráhy; svislá složka rychlosti je všude stejná
const D=2,M=64,pt=[];for(let v=0;v<D;v++)for(let i=0;i<M;i++)pt.push({v,x:(i+.5)/M*W,s:(i*.618034)%1});
const poz=(v,x0,s)=>{const y1=L+x0/2*K,y=y1-s*(L+H),x=y>L?x0-(y-L)/K:y<0?x0-y/K:x0;return v?[x,L-y]:[x,y]};
function map(){if(!P)return;for(let v=0;v<2;v++){const x=off[v].getContext("2d"),im=x.createImageData(N,N),b=(+sl.value*4+q*2+v)*N*N;for(let r=0;r<N;r++)for(let k=0;k<N;k++){const i=P[b+(N-1-r)*N+k]*3,o=(r*N+k)*4;im.data[o]=LUT[i];im.data[o+1]=LUT[i+1];im.data[o+2]=LUT[i+2];im.data[o+3]=255}x.putImageData(im,0,0)}}
function sipka(x,y,X,Y,b){const a=Math.atan2(Y-y,X-x);c.strokeStyle=c.fillStyle=b;c.lineWidth=3;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.beginPath();c.moveTo(X+8*Math.cos(a),Y+8*Math.sin(a));c.lineTo(X+7*Math.cos(a+2.2),Y+7*Math.sin(a+2.2));c.lineTo(X+7*Math.cos(a-2.2),Y+7*Math.sin(a-2.2));c.fill()}
function draw(){const d=Math.min(2,devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w)return;if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
 c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);const st=w<h,pw=st?w:w/2,ph=st?h/2:h,fs=Math.max(13,Math.min(18,pw*.036)),s=Math.min((pw-24)/W,(ph-fs*7.2)/W),k=C[+sl.value];
 for(let v=0;v<2;v++){const ox=(st?0:v*w/2)+(pw-W*s)/2,oy=(st?v*h/2:0)+fs*4.5+(ph-fs*7.2-W*s)/2,X=x=>ox+x*s,Y=y=>oy+(L+H-y)*s;
  c.save();c.beginPath();[[0,0],[0,L],[W/2,L+H],[W,L],[W,0],[W/2,-H]].forEach((p,i)=>i?c.lineTo(X(p[0]),Y(p[1])):c.moveTo(X(p[0]),Y(p[1])));c.closePath();c.fillStyle="#0f2e3f";c.fill();c.save();c.clip();if(P){c.imageSmoothingEnabled=true;c.drawImage(off[v],ox,oy,W*s,W*s)}
  c.setLineDash([5,5]);c.strokeStyle="rgba(255,255,255,.45)";c.lineWidth=1;for(const y of[0,L]){c.beginPath();c.moveTo(X(0),Y(y));c.lineTo(X(W),Y(y));c.stroke()}c.setLineDash([]);
  c.lineCap="round";for(const p of pt)if(p.v===v){const a=poz(v,p.x,p.s),b=poz(v,p.x,Math.max(0,p.s-.03));c.strokeStyle="rgba(6,25,37,.55)";c.lineWidth=4.2;c.beginPath();c.moveTo(X(b[0]),Y(b[1]));c.lineTo(X(a[0]),Y(a[1]));c.stroke();c.strokeStyle="#fff";c.lineWidth=2;c.stroke()}
  c.restore();c.strokeStyle="#d5e6ea";c.lineWidth=2;c.lineJoin="round";c.stroke();c.restore();
  c.fillStyle="#e3f1f4";c.textBaseline="middle";c.font="600 "+fs*1.06+"px system-ui,sans-serif";c.textAlign="left";c.fillText(v?(cs?"Vzduch z domu ven":"Air leaving the home"):(cs?"Vzduch zvenku do domu":"Air entering the home"),st?14:v*w/2+14,(st?v*h/2:0)+fs);
  const hd=v?[k.xe,k.xx]:[k.xa,k.xs],te=v?[21,k.te]:[k.t,k.ts],tx=i=>q?nf(hd[i],1)+" g/kg".replace("/kg","·kg⁻¹"):nf(te[i],te[i]%1?1:0)+" °C";
  c.font="600 "+fs+"px system-ui,sans-serif";const vs=v?[W*.2,-H*.62]:[W*.2,L+H*.62],vy=v?[W*.8,L+H*.62]:[W*.8,-H*.62],e=v?1:-1,g=26;
  const x1=X(vs[0]),y1=Y(vs[1]),x2=X(vy[0]),y2=Y(vy[1]);sipka(x1-g*.7,y1+e*g*1.1,x1-2,y1+e*4,"#fff");sipka(x2+4,y2+e*-4,x2+g*.7,y2-e*g*1.05,"#fff");
  c.fillStyle="#e3f1f4";c.textAlign="center";c.fillText(tx(0),Math.max(x1-g*.4,ox+fs*1.5),y1+e*(g+fs*1.25));c.fillText(tx(1),Math.min(x2+g*.4,ox+W*s-fs*1.5),y2-e*(g+fs*1.25+4))}
}
function text(){const k=C[+sl.value],t=nf(k.t,0)+" °C",m=cs?"měření ":"measured ";$("[data-k]").textContent=t;sl.setAttribute("aria-valuetext",t);$("[data-a]").innerHTML=nf(k.ts,1)+" °C <small>("+nf(k.tm,1)+" °C)</small>";$("[data-b]").innerHTML=pc(k.f)+" <small>("+pc(k.fm)+")</small>";$("[data-c]").textContent=pc(k.fn);
 $("[data-n]").textContent=q?(cs?"Obsah vodní páry (g·kg⁻¹)":"Water vapour content (g·kg⁻¹)"):(cs?"Teplota vzduchu (°C)":"Air temperature (°C)");$("[data-lo]").textContent=q?"1":"\u22127";$("[data-hi]").textContent=q?"7":"21";
 qb.forEach(b=>b.setAttribute("aria-pressed",+b.dataset.q===q));play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play")}
let id=0,rada=false;function loop(t){id=0;if(!run||!seen||document.hidden)return;const dt=Math.min(.05,(t-last)/1000||0);last=t;const ds=C[+sl.value].u/((L+H)/1000)/+pace.value*dt;for(const p of pt){p.s+=ds;if(p.s>1)p.s=rada?0:p.s-1}if(rada&&pt[0].s===0)pt.forEach(p=>p.s=0);draw();id=requestAnimationFrame(loop)}
const go=()=>{text();map();draw();if(run&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
sl.oninput=go;qb.forEach(b=>b.onclick=()=>{q=+b.dataset.q;go()});play.onclick=()=>{run=!run;go()};
$("[data-pulse]").onclick=e=>{rada=!rada;e.currentTarget.setAttribute("aria-pressed",rada);pt.forEach((p,i)=>p.s=rada?0:(i*.618034)%1);run=true;go()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);go();
fetch(el.dataset.src).then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()}).then(b=>{P=new Uint8Array(b);go()}).catch(()=>{play.disabled=true})})();
