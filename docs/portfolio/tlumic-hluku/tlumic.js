(()=>{"use strict";
const F=[300, 600, 900, 1200, 1500, 1730, 2000, 2300, 2600, 2900, 3200, 3450, 3700, 4000, 4300, 4600],TL=[[10.3, 14.7, 15.7, 14.1, 8.4, 0.0, 9.8, 14.8, 16.1, 14.7, 9.6, 0.0, 9.6, 15.2, 16.9, 15.9], [10.2, 15.8, 19.1, 21.2, 22.5, 21.7, 26.0, 26.3, 26.6, 26.7, 26.1, 34.5, 29.6, 28.2, 27.3, 25.9]],NZ=171,NX=26;
const el=document.querySelector("#zvuk");if(!el)return;const $=s=>el.querySelector(s),cs=el.dataset.lang==="cs";
const nf=(x,d)=>x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d});
const cv=$("canvas"),c=cv.getContext("2d"),sl=$("input"),play=$("[data-play]"),pace=$("select"),fb=[...el.querySelectorAll("[data-f]")];
const S=[[63,182,232],[23,99,127],[10,34,48],[138,63,34],[255,154,92]],LUT=new Uint8ClampedArray(256*3);
for(let i=0;i<256;i++){const v=i/255*4,k=Math.min(3,v|0),t=v-k;for(let j=0;j<3;j++)LUT[i*3+j]=S[k][j]+(S[k+1][j]-S[k][j])*t}
const off=[0,1].map(()=>{const o=document.createElement("canvas");o.width=NZ;o.height=2*NX-1;return o});
let P=null,ph=0,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=true;
function pole(v){const o=off[v],x=o.getContext("2d"),im=x.createImageData(NZ,2*NX-1),d=im.data,C=Math.cos(ph)/60,Q=-Math.sin(ph)/60,b=(v*F.length+ +sl.value)*NZ*NX*2;
 for(let z=0;z<NZ;z++)for(let r=0;r<NX;r++){const k=b+(z*NX+r)*2,p=P[k]*C+P[k+1]*Q,i=Math.max(0,Math.min(255,Math.round((p+2)/4*255)))*3;for(const y of[NX-1-r,NX-1+r]){const q=(y*NZ+z)*4;d[q]=LUT[i];d[q+1]=LUT[i+1];d[q+2]=LUT[i+2];d[q+3]=255}}x.putImageData(im,0,0)}
function draw(){const q=Math.min(2,devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w)return;if(cv.width!==Math.round(w*q)||cv.height!==Math.round(h*q)){cv.width=Math.round(w*q);cv.height=Math.round(h*q)}
 c.setTransform(q,0,0,q,0,0);c.clearRect(0,0,w,h);const fs=Math.max(13,Math.min(17,w*.018)),s=Math.min(w/172,(h/2-fs*2.2)/52),x0=(w-170*s)/2;
 [0,1].forEach(v=>{const top=v*h/2,yc=top+fs*2+25.5*s,X=z=>x0+(z+35)*s;c.fillStyle="#e3f1f4";c.font="600 "+fs+"px system-ui,sans-serif";c.textBaseline="top";c.fillText(v?(cs?"Trubky zasunuté o 44 a 20 mm":"Tubes extended by 44 and 20 mm"):(cs?"Prázdná komora":"Empty chamber"),x0,top+fs*.3);
  c.save();c.beginPath();c.rect(X(-35),yc-8.1*s,170*s,16.2*s);c.rect(X(0),yc-25*s,100*s,50*s);c.clip();if(P){pole(v);c.imageSmoothingEnabled=true;c.drawImage(off[v],X(-35.5),yc-25.5*s,171*s,51*s)}c.restore();
  c.strokeStyle="#d5e6ea";c.lineWidth=2;c.lineJoin="round";for(const g of[-1,1]){c.beginPath();c.moveTo(X(-35),yc+g*8.1*s);c.lineTo(X(0),yc+g*8.1*s);c.lineTo(X(0),yc+g*25*s);c.lineTo(X(100),yc+g*25*s);c.lineTo(X(100),yc+g*8.1*s);c.lineTo(X(135),yc+g*8.1*s);c.stroke();if(v){c.fillStyle="#d5e6ea";const y=yc+(g>0?8.1*s:-9.1*s);c.fillRect(X(0),y,44*s,s);c.fillRect(X(80),y,20*s,s)}}});
}
function text(){const i=+sl.value,t=nf(F[i],0)+" Hz";$("[data-k]").textContent=t;sl.setAttribute("aria-valuetext",t);$("[data-a]").textContent=nf(TL[0][i],1)+" dB";$("[data-b]").textContent=nf(TL[1][i],1)+" dB";fb.forEach(b=>b.setAttribute("aria-pressed",b.dataset.f===sl.value));play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play")}
let id=0;function loop(t){id=0;if(!run||!seen||document.hidden)return;const dt=Math.min(.05,(t-last)/1000||0);last=t;ph=(ph+2*Math.PI*F[+sl.value]/+pace.value*dt)%(2*Math.PI);draw();id=requestAnimationFrame(loop)}
const go=()=>{text();draw();if(run&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
sl.oninput=go;fb.forEach(b=>b.onclick=()=>{sl.value=b.dataset.f;go()});play.onclick=()=>{run=!run;go()};$("[data-max]").onclick=()=>{run=false;ph=0;go()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);go();
fetch(el.dataset.src).then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()}).then(b=>{P=new Int8Array(b);go()}).catch(()=>{play.disabled=true})})();
