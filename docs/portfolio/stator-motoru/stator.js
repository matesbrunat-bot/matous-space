(()=>{"use strict";
const el=document.querySelector("#kmity");if(!el)return;
const cs=el.dataset.lang==="cs",$=s=>el.querySelector(s),$$=s=>[...el.querySelectorAll(s)];
const M=JSON.parse(el.dataset.tvary),nf=(x,d,z)=>(z&&x>0?"+":"")+x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d}).replace("-","−");
const cv=$("canvas"),gl=cv.getContext("webgl2",{antialias:true}),play=$("[data-play]"),part=$("[data-part]"),pace=$("select"),sl=$("input"),mb=$$("[data-mode]");
if(!gl){$("[data-err]").hidden=false;return}
let mode=0,ph=0,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=false,all=true,ax=.32,ay=.55,nT=0,nS=0,ready=false,id=0,buf=[];
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o};
const P=gl.createProgram();
gl.attachShader(P,sh(gl.VERTEX_SHADER,`#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 u;uniform mat3 R;uniform vec3 s;uniform float a;out vec3 q;out float m;
void main(){vec3 x=R*(p*.01+a*u-vec3(0.,-22.,-15.));q=x;m=length(u)/127.;float d=720.-x.z;gl_Position=vec4(x.x*s.x,x.y*s.y,(d-720.)*.9,d);}`));
gl.attachShader(P,sh(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;in vec3 q;in float m;out vec4 o;
vec3 c(float v){vec3 S[6]=vec3[6](vec3(11,42,60),vec3(20,89,107),vec3(35,149,143),vec3(143,211,164),vec3(244,227,161),vec3(255,179,92));v=clamp(v,0.,1.)*5.;int i=min(4,int(v));return mix(S[i],S[i+1],v-float(i))/255.;}
void main(){vec3 n=normalize(cross(dFdx(q),dFdy(q)));float l=.62+.5*abs(dot(n,normalize(vec3(.35,.55,.75))));o=vec4(c(m)*l+.03,1.);}`));
gl.linkProgram(P);gl.useProgram(P);const U=n=>gl.getUniformLocation(P,n),uR=U("R"),us=U("s"),ua=U("a");
gl.enable(gl.DEPTH_TEST);gl.clearColor(6/255,25/255,37/255,1);
function draw(){if(!ready)return;const q=Math.min(2,devicePixelRatio||1),w=Math.round(cv.clientWidth*q),h=Math.round(cv.clientHeight*q);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 const k=(all?4.4:6.6)*Math.min(1,w/h/1.15),a=Math.cos(ax),b=Math.sin(ax),c=Math.cos(ay),d=Math.sin(ay);
 gl.uniformMatrix3fv(uR,false,[c,b*d,-a*d,0,a,b,d,-b*c,a*c]);gl.uniform3f(us,k*h/w,k,1);gl.uniform1f(ua,+sl.value*Math.cos(ph)/127);
 gl.bindBuffer(gl.ARRAY_BUFFER,buf[mode]);gl.vertexAttribPointer(1,3,gl.BYTE,false,0,0);gl.drawElements(gl.TRIANGLES,all?nT:nS,gl.UNSIGNED_SHORT,0)}
function text(){const x=M[mode];$("[data-f]").textContent=nf(x[0],0)+" Hz";$("[data-m]").textContent=nf(x[1],0)+" Hz";$("[data-v]").textContent=nf(100*(x[0]/x[1]-1),1,1)+(cs?" %":"%");play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play")}
function loop(t){id=0;if(!run||!seen||document.hidden)return;ph+=2*Math.PI*M[mode][0]/+pace.value*Math.min(.05,(t-last)/1000||0);last=t;draw();id=requestAnimationFrame(loop)}
const go=()=>{text();draw();if(run&&ready&&seen&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
async function load(){const r=await fetch(el.dataset.src);if(!r.ok)throw 0;const b=await r.arrayBuffer(),[n,f,m]=new Int32Array(b,0,3);let o=12;const X=new Int16Array(b.slice(o,o+6*n));o+=6*n;const T=new Uint16Array(b.slice(o,o+6*f));o+=6*f;const D=new Uint8Array(b,o,f);o+=f;
 const s=[],h=[];for(let i=0;i<f;i++)(D[i]?h:s).push(T[3*i],T[3*i+1],T[3*i+2]);nS=s.length;nT=nS+h.length;
 const ab=(d,t)=>{const x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,d,gl.STATIC_DRAW);return x};
 ab(X,gl.ARRAY_BUFFER);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,0,0);gl.enableVertexAttribArray(1);
 for(let i=0;i<m;i++)buf.push(ab(new Int8Array(b,o+3*n*i,3*n),gl.ARRAY_BUFFER));ab(new Uint16Array(s.concat(h)),gl.ELEMENT_ARRAY_BUFFER);ready=true;go()}
mb.forEach(b=>b.onclick=()=>{mb.forEach(x=>x.setAttribute("aria-pressed",x===b));mode=+b.dataset.mode;go()});
play.onclick=()=>{run=!run;go()};$("[data-max]").onclick=()=>{run=false;ph=0;go()};part.onclick=()=>{all=!all;part.setAttribute("aria-pressed",!all);draw()};sl.oninput=draw;
let dr=null;cv.onpointerdown=e=>{dr=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};cv.onpointermove=e=>{if(!dr)return;ay+=(e.clientX-dr[0])*.008;ax=Math.max(-1.2,Math.min(1.2,ax+(e.clientY-dr[1])*.008));dr=[e.clientX,e.clientY];draw()};cv.onpointerup=cv.onpointercancel=()=>{dr=null};
cv.onkeydown=e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;e.preventDefault();ay+=k[0]*.12;ax=Math.max(-1.2,Math.min(1.2,ax+k[1]*.12));draw()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);
text();load().catch(()=>{$("[data-err]").hidden=false})})();
