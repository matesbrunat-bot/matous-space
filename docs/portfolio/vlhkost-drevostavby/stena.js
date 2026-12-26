(()=>{"use strict";
const el=document.querySelector("#stena");if(!el)return;const $=s=>el.querySelector(s),cs=el.dataset.lang==="cs";
const nf=(x,d)=>x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d}).replace("-","\u2212"),pj=(x,q)=>q?nf(x,0)+(cs?" %":"%"):nf(x,1)+" °C";
const NX=39,NY=67,HF=2,HC=4,NC=585,R=[[-10, 25], [15, 80]],COL=["#ffb35c","#8fe0cf","#ff9d8a"],NAZ=cs?["1 u fólie","2 u desky","3 nad trámkem"]:["1 at the foil","2 at the board","3 above the beam"];
const cv=$("canvas"),c=cv.getContext("2d"),sl=$("input"),play=$("[data-play]"),pace=$("select"),qb=[...el.querySelectorAll("[data-q]")];
const S=[[11,42,60],[20,89,107],[35,149,143],[143,211,164],[244,227,161],[255,179,92]],LUT=new Uint8ClampedArray(768);
for(let i=0;i<256;i++){const v=i/255*5,k=Math.min(4,v|0),t=v-k;for(let j=0;j<3;j++)LUT[i*3+j]=S[k][j]+(S[k+1][j]-S[k][j])*t}
// vrstvy: [sloupce od, do, x od, x do] v mm; každá se vyhlazuje zvlášť, aby skok na fólii zůstal ostrý
const VR=[[0,3,0,13],[3,33,13,186],[33,39,186,211]],off=VR.map(v=>{const o=document.createElement("canvas");o.width=v[1]-v[0];o.height=NY;return o});
let F=null,G=null,q=1,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=true,pos=+sl.value;
const val=(k,i)=>{const a=Math.min(NC-1,i/HC*HF),j=Math.min(NC-2,a|0),t=a-j,o=k*NC;return(G[o+j]*(1-t)+G[o+j+1]*t)/100-20};
function map(){if(!F)return;const b=(Math.round(pos)*2+q)*NX*NY;VR.forEach((v,n)=>{const w=v[1]-v[0],x=off[n].getContext("2d"),im=x.createImageData(w,NY);for(let r=0;r<NY;r++)for(let k=0;k<w;k++){const i=F[b+(NY-1-r)*NX+v[0]+k]*3,o=(r*w+k)*4;im.data[o]=LUT[i];im.data[o+1]=LUT[i+1];im.data[o+2]=LUT[i+2];im.data[o+3]=255}x.putImageData(im,0,0)})}
function draw(){const d=Math.min(2,devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w)return;if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
 c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);const st=w<h,fs=st?14:Math.max(13,Math.min(17,w*.0145)),pw=st?w:w*.33,ph=st?h*.52:h;
 // řez stěnou: x 0..211 mm, z -360..42 mm
 const s=Math.min((pw-fs*3)/211,(ph-fs*4.4)/402),ox=(pw-211*s)/2,oy=fs*2.6,X=x=>ox+x*s,Y=z=>oy+(42-z)*s;
 if(F){c.imageSmoothingEnabled=true;VR.forEach((v,n)=>c.drawImage(off[n],X(v[2]),Y(42),(v[3]-v[2])*s,402*s))}else{c.fillStyle="#0f2e3f";c.fillRect(X(0),Y(42),211*s,402*s)}
 c.strokeStyle="rgba(4,20,30,.75)";c.lineWidth=1.4;c.strokeRect(X(0),Y(42),211*s,402*s);for(const x of[186]){c.beginPath();c.moveTo(X(x),Y(42));c.lineTo(X(x),Y(-360));c.stroke()}
 c.strokeRect(X(13),Y(-271),173*s,47*s);c.beginPath();c.moveTo(X(13),Y(-271));c.lineTo(X(186),Y(-318));c.moveTo(X(186),Y(-271));c.lineTo(X(13),Y(-318));c.lineWidth=.8;c.stroke();
 c.strokeStyle="#fff";c.lineWidth=2.4;c.beginPath();c.moveTo(X(13),Y(42));c.lineTo(X(13),Y(-360));c.stroke();
 c.font="600 "+fs+"px system-ui,sans-serif";c.textBaseline="middle";c.fillStyle="#e3f1f4";c.textAlign="left";c.fillText(cs?"Pokoj":"Room",X(0),fs*1.2);c.textAlign="right";c.fillText(cs?"Venku":"Outside",X(211),fs*1.2);
 [[21,0],[180,0],[180,-246]].forEach((p,i)=>{c.fillStyle=COL[i];c.strokeStyle="#061925";c.lineWidth=2;c.beginPath();c.arc(X(p[0]),Y(p[1]),fs*.62,0,7);c.fill();c.stroke();c.fillStyle="#06242e";c.textAlign="center";c.font="700 "+fs*.85+"px system-ui,sans-serif";c.fillText(i+1,X(p[0]),Y(p[1])+.5)});
 c.font="600 "+fs*.9+"px system-ui,sans-serif";c.fillStyle="#fff";c.strokeStyle="rgba(4,20,30,.8)";c.lineWidth=3;c.textAlign="center";const tr=cs?"dřevěný trámek":"timber beam";c.strokeText(tr,X(99.5),Y(-294.5));c.fillText(tr,X(99.5),Y(-294.5));
 // časový graf
 const gx=st?fs*2.6:pw+fs*3.2,gy=(st?ph:0)+fs*2.4,gw=w-gx-fs*1.2,gh=h-gy-fs*3.4,[lo,hi,dk]=q?[0,100,20]:[-10,25,5],D=(293-1)*HC/24,GX=t=>gx+t/D*gw,GY=v=>gy+gh-(v-lo)/(hi-lo)*gh;
 c.font=fs*.92+"px system-ui,sans-serif";c.lineWidth=1;c.textAlign="right";for(let v=lo;v<=hi;v+=dk){c.strokeStyle="rgba(170,205,215,.2)";c.beginPath();c.moveTo(gx,GY(v));c.lineTo(gx+gw,GY(v));c.stroke();c.fillStyle="#b9d3db";c.fillText(nf(v,0),gx-6,GY(v))}
 c.textAlign="center";for(let t=0;t<=D;t+=st?14:7)c.fillText(nf(t,0),GX(t),gy+gh+fs*1.1);c.fillText(cs?"Čas (dny)":"Time (days)",gx+gw/2,gy+gh+fs*2.5);c.textAlign="left";c.fillStyle="#e3f1f4";c.fillText(q?(cs?"Relativní vlhkost (%)":"Relative humidity (%)"):(cs?"Teplota (°C)":"Temperature (°C)"),gx,gy-fs*1.2);
 if(G){c.lineJoin="round";for(let k=0;k<3;k++)for(let m=1;m>=0;m--){c.strokeStyle=COL[k];c.globalAlpha=m?.62:1;c.setLineDash(m?[5,4]:[]);c.lineWidth=m?1.8:2.4;c.beginPath();for(let i=0;i<NC;i++){const v=G[(m*6+(q?3:0)+k)*NC+i]/100-20,x=GX(i*HC/HF/24*1),y=GY(v);i?c.lineTo(x,y):c.moveTo(x,y)}c.stroke()}c.globalAlpha=1;c.setLineDash([]);
  const x=GX(pos*HC/24);c.strokeStyle="#fff";c.lineWidth=1.4;c.beginPath();c.moveTo(x,gy);c.lineTo(x,gy+gh);c.stroke();for(let k=0;k<3;k++){c.fillStyle=COL[k];c.strokeStyle="#061925";c.beginPath();c.arc(x,GY(val((q?3:0)+k,pos*HC)),5,0,7);c.fill();c.stroke()}}
}
function text(){const u=pos*HC,t=nf(u/24,1)+(cs?" dne":" days");$("[data-k]").textContent=t;sl.setAttribute("aria-valuetext",t);
 $("[data-n]").textContent=q?(cs?"Relativní vlhkost (%)":"Relative humidity (%)"):(cs?"Teplota (°C)":"Temperature (°C)");$("[data-lo]").textContent=nf(R[q][0],0);$("[data-hi]").textContent=nf(R[q][1],0);
 qb.forEach(b=>b.setAttribute("aria-pressed",+b.dataset.q===q));play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play");
 if(G)[..."abc"].forEach((n,k)=>{$("[data-"+n+"]").innerHTML=pj(val((q?3:0)+k,u),q)+" <small>("+pj(val(6+(q?3:0)+k,u),q)+")</small>"})}
let id=0,mf=-1,tp=0;const kresli=()=>{const f=Math.round(pos);if(f!==mf){map();mf=f;sl.value=f}draw()};
function loop(t){id=0;if(!run||!seen||document.hidden)return;const dt=Math.min(.05,(t-last)/1000||0);last=t;pos+=dt*+pace.value*24/HC;if(pos>+sl.max)pos=0;kresli();if(t-tp>120){tp=t;text()}id=requestAnimationFrame(loop)}
const go=()=>{mf=-1;text();kresli();if(run&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
sl.oninput=()=>{pos=+sl.value;go()};qb.forEach(b=>b.onclick=()=>{q=+b.dataset.q;go()});play.onclick=()=>{run=!run;go()};$("[data-znovu]").onclick=()=>{pos=0;run=true;go()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);go();
const B=u=>fetch(u).then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer()});
Promise.all([B(el.dataset.src),B(el.dataset.cid)]).then(([a,b])=>{F=new Uint8Array(a,8);G=new Uint16Array(b);go()}).catch(()=>{play.disabled=true})})();
