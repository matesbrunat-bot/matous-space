(()=>{"use strict";
const F=[500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000],W=[[176, 145], [120, 115], [95, 92], [74, 69], [55, 52], [45, 47], [49, 48], [47, 46], [40, 41]],NZ=261,NR=131,K=0.007331;
const el=document.querySelector("#zvuk");if(!el)return;const $=s=>el.querySelector(s),cs=el.dataset.lang==="cs";
const nf=x=>x.toLocaleString(cs?"cs-CZ":"en-GB");
const cv=$("canvas"),c=cv.getContext("2d"),sl=$("input"),play=$("[data-play]"),pace=$("select"),fb=[...el.querySelectorAll("[data-f]")];
const S=[[63,182,232],[23,99,127],[10,34,48],[138,63,34],[255,154,92]],LUT=new Uint8ClampedArray(256*3);
for(let i=0;i<256;i++){const v=i/255*4,k=Math.min(3,v|0),t=v-k;for(let j=0;j<3;j++)LUT[i*3+j]=S[k][j]+(S[k+1][j]-S[k][j])*t}
const off=document.createElement("canvas");off.width=NZ;off.height=2*NR-1;const ox=off.getContext("2d"),im=ox.createImageData(NZ,2*NR-1);
let P=null,ph=0,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=true;
function pole(){const d=im.data,C=Math.cos(ph)/80,Q=-Math.sin(ph)/80,b=+sl.value*NZ*NR*2;
 for(let z=0;z<NZ;z++)for(let r=0;r<NR;r++){const k=b+(z*NR+r)*2,p=P[k]*C+P[k+1]*Q,i=Math.max(0,Math.min(255,Math.round((p+1)*127.5)))*3;for(const y of[NR-1-r,NR-1+r]){const q=(y*NZ+z)*4;d[q]=LUT[i];d[q+1]=LUT[i+1];d[q+2]=LUT[i+2];d[q+3]=255}}ox.putImageData(im,0,0)}
function draw(){const q=Math.min(2,devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w)return;if(cv.width!==Math.round(w*q)||cv.height!==Math.round(h*q)){cv.width=Math.round(w*q);cv.height=Math.round(h*q)}
 c.setTransform(q,0,0,q,0,0);c.fillStyle="#061925";c.fillRect(0,0,w,h);const s=w/780,X=z=>(z+300)*s,yc=h/2;
 if(P){pole();c.imageSmoothingEnabled=true;c.drawImage(off,X(-301.5),yc-391.5*s,783*s,783*s)}
 c.fillStyle="#d5e6ea";for(const g of[-1,1]){c.beginPath();for(let z=-235;z<=0;z+=5){const r=25*Math.exp(K*(z+235));z===-235?c.moveTo(X(z),yc+g*r*s):c.lineTo(X(z),yc+g*r*s)}c.lineTo(X(0),yc+g*165*s);c.lineTo(X(-5),yc+g*165*s);c.lineTo(X(-5),yc+g*144*s);for(let z=-10;z>=-235;z-=5){const r=25*Math.exp(K*(z+235)),k=K*r,n=Math.hypot(1,k);c.lineTo(X(z-5*k/n),yc+g*(r+5/n)*s)}c.closePath();c.fill()}
 c.fillRect(X(-295),yc-85*s,60*s,170*s);
 const a=W[+sl.value][0]/2*Math.PI/180,R=900*s;c.save();c.beginPath();c.rect(0,0,w,h);c.clip();c.strokeStyle="#fff";c.lineWidth=2;c.setLineDash([9,7]);for(const g of[-1,1]){c.beginPath();c.moveTo(X(0)+150*s*Math.cos(a),yc+g*150*s*Math.sin(a));c.lineTo(X(0)+R*Math.cos(a),yc+g*R*Math.sin(a));c.stroke()}c.restore()}
function text(){const i=+sl.value,t=nf(F[i])+" Hz";$("[data-k]").textContent=t;sl.setAttribute("aria-valuetext",t);$("[data-a]").textContent=W[i][0]+"°";$("[data-b]").textContent=W[i][1]+"°";fb.forEach(b=>b.setAttribute("aria-pressed",b.dataset.f===sl.value));play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play")}
let id=0;function loop(t){id=0;if(!run||!seen||document.hidden)return;const dt=Math.min(.05,(t-last)/1000||0);last=t;ph=(ph+2*Math.PI*F[+sl.value]/+pace.value*dt)%(2*Math.PI);draw();id=requestAnimationFrame(loop)}
const go=()=>{text();draw();if(run&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
sl.oninput=go;fb.forEach(b=>b.onclick=()=>{sl.value=b.dataset.f;go()});play.onclick=()=>{run=!run;go()};$("[data-max]").onclick=()=>{run=false;ph=0;go()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);go();
fetch(el.dataset.src).then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()}).then(b=>{P=new Int8Array(b);go()}).catch(()=>{play.disabled=true})})();
