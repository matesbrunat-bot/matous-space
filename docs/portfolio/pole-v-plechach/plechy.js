(()=>{"use strict";
const el=document.querySelector("#pole");if(!el)return;
const cs=el.dataset.lang==="cs",$=s=>el.querySelector(s),D=JSON.parse(el.dataset.mista);
const nf=(x,d)=>x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d});
const cv=$("canvas"),gl=cv.getContext("webgl2",{antialias:true}),play=$("[data-play]"),pace=$("select"),pr=$("[data-proud]"),mi=$("[data-misto]"),red=matchMedia("(prefers-reduced-motion:reduce)").matches;
let I=1000,run=false,done=red,last=0,seen=false,ax=.42,ay=-.5,ready=false,id=0,VAL=null,L=[],nT=0,nC=0,nP=0,V=null,bV,bX,bC,bP,nE=0,bE;
const mean=(k,i)=>{const p=Math.max(0,Math.min(8.9999,i/100-1)),a=Math.floor(p);return D.b[a][k]+(D.b[a+1][k]-D.b[a][k])*(p-a)};
/* graf 25 míst */
const G=$("svg.g25"),NS="http://www.w3.org/2000/svg",mk=(t,a,p=G)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);p.append(e);return e};
const X=k=>70+(k+(k>6?1:0)+(k>17?1:0))*34,Y=b=>250-b*150;
for(const b of[0,.5,1,1.5]){mk("path",{d:`M50 ${Y(b)}H1000`,class:"os"});mk("text",{x:42,y:Y(b)+7,"text-anchor":"end"}).textContent=nf(b,1)}
const mark=mk("rect",{y:22,width:30,height:230,class:"vyb"}),cary=[[0,7],[7,18],[18,25]].map(()=>mk("polyline",{class:"vyp"})),mer=mk("g",{class:"mer"}),body=D.m.map(()=>mk("circle",{r:5.5,class:"bv"}));
D.m.forEach((m,k)=>{mk("rect",{x:X(k)-5.5,y:Y(m)-5.5,width:11,height:11},mer);if(k%2===0||k===24)mk("text",{x:X(k),y:278,"text-anchor":"middle"}).textContent=k+1});
D.useky.forEach((t,i)=>mk("text",{x:(X([0,7,18][i])+X([6,17,24][i]))/2,y:312,"text-anchor":"middle",class:"us"}).textContent=t);
G.addEventListener("click",e=>{const r=G.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*1010;let b=0;for(let k=0;k<25;k++)if(Math.abs(X(k)-x)<Math.abs(X(b)-x))b=k;mi.value=b+1;ukaz()});
function graf(){[[0,7],[7,18],[18,25]].forEach(([a,b],i)=>cary[i].setAttribute("points",Array.from({length:b-a},(_,k)=>`${X(a+k)},${Y(mean(a+k,I))}`).join(" ")));
 body.forEach((c,k)=>{c.setAttribute("cx",X(k));c.setAttribute("cy",Y(mean(k,I)))});mer.style.display=I>999.5?"":"none";mark.setAttribute("x",X(+mi.value-1)-15)}
/* 3D */
let A,B;const H=`#version 300 es
precision highp float;uniform mat3 R;uniform vec3 s;vec4 pr(vec3 x){x=R*x;float d=620.-x.z;return vec4(x.x*s.x,x.y*s.y,(d-620.)*.9,d);}`;
if(gl){const sh=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);return o},prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}return{p,u}};
A=prog(H+`layout(location=0)in vec3 p;layout(location=1)in float b;out float v;out vec3 q;void main(){v=b;q=R*p;gl_Position=pr(p);}`,`#version 300 es
precision highp float;in float v;in vec3 q;out vec4 o;vec3 c(float v){vec3 S[6]=vec3[6](vec3(11,42,60),vec3(20,89,107),vec3(35,149,143),vec3(143,211,164),vec3(244,227,161),vec3(255,179,92));v=clamp(v,0.,1.)*5.;int i=min(4,int(v));return mix(S[i],S[i+1],v-float(i))/255.;}
void main(){vec3 n=normalize(cross(dFdx(q),dFdy(q)));o=vec4(c(v)*(.8+.24*abs(dot(n,normalize(vec3(.3,.6,.7)))))+.02,1.);}`);
B=prog(H+`layout(location=0)in vec3 p;out vec3 q;void main(){q=R*p;gl_Position=pr(p);}`,`#version 300 es
precision highp float;in vec3 q;uniform vec4 c;uniform float l;out vec4 o;void main(){float d=l>.5?.6+.5*abs(dot(normalize(cross(dFdx(q),dFdy(q))),normalize(vec3(.3,.6,.7)))):1.;o=vec4(c.rgb*d,c.a);}`);
gl.enable(gl.DEPTH_TEST);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(6/255,25/255,37/255,1)}else $("[data-err]").hidden=false;
const buf=(d,u=gl.STATIC_DRAW)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,u);return b},G0=.52,SX=.02;
/* souřadnice modelu (x,y,z) -> obraz (x, z nahoru, -y) */
function sit(){const P=[],K=[],C=(f,g)=>{for(const[a,b,k]of f){P.push(...g(a));K.push(k)}},T=1.6;
 const pl=(n1,n2,o,fn)=>{const at=(i,j,s)=>[fn(i/(n1-1),j/(n2-1),s*T),o+j*n1+i],q=(a,b,c,d)=>{for(const v of[a,b,c,c,b,d]){P.push(...v[0]);K.push(v[1])}};
  for(const s of[-1,1])for(let j=0;j<n2-1;j++)for(let i=0;i<n1-1;i++)q(at(i,j,s),at(i+1,j,s),at(i,j+1,s),at(i+1,j+1,s));
  for(const j of[0,n2-1])for(let i=0;i<n1-1;i++)q(at(i,j,-1),at(i+1,j,-1),at(i,j,1),at(i+1,j,1));for(const i of[0,n1-1])for(let j=0;j<n2-1;j++)q(at(i,j,-1),at(i,j+1,-1),at(i,j,1),at(i,j+1,1))};
 const w=(x,y,z)=>[x,z,-y];for(const m of[1,-1]){pl(26,33,0,(u,v,t)=>w(t,-25+50*u,m*63.2*v));for(const r of[1,-1]){pl(64,26,858,(u,v,t)=>w(r*Math.min(122.1,1.6+G0+(123.7-1.6-G0+1.62)*u),r*(15+50*v),m*(61.6+t)));pl(26,33,858+1664,(u,v,t)=>w(r*(123.72+t),r*(15+50*u),m*63.2*v))}}
 bX=buf(new Float32Array(P));V=new Uint16Array(K);nT=K.length;VAL=new Float32Array(nT);bV=buf(VAL,gl.DYNAMIC_DRAW);
 const ob=(h,r)=>{const o=[];for(const[cx,cy,a0]of[[50,50,0],[-50,50,1],[-50,-50,2],[50,-50,3]])for(let i=0;i<=10;i++){const a=(a0+i/10)*Math.PI/2;o.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])}return o},O=ob(0,50),N=ob(0,25),c=[],t=(...v)=>{for(const x of v)c.push(...w(...x))};
 for(let i=0;i<O.length;i++){const j=(i+1)%O.length;for(const Q of[O,N])t([...Q[i],-50],[...Q[j],-50],[...Q[i],50],[...Q[i],50],[...Q[j],-50],[...Q[j],50]);for(const z of[-50,50])t([...O[i],z],[...O[j],z],[...N[i],z],[...N[i],z],[...O[j],z],[...N[j],z])}
 bC=buf(new Float32Array(c));nC=c.length/3;const e=[];for(let i=0;i<O.length;i++){const j=(i+1)%O.length;for(const Q of[O,N])for(const z of[-50,50])e.push(...w(...Q[i],z),...w(...Q[j],z))}bE=buf(new Float32Array(e));nE=e.length/3;bP=gl.createBuffer()}
function rezb(){const k=+mi.value-1,p=D.p[k],e=.5,w=(x,y,z)=>[x,z,-y];let b;if(k<7)b=[[-1.6-e,-25-e,p],[1.6+e,-25-e,p],[1.6+e,25+e,p],[-1.6-e,25+e,p]];else if(k<18)b=[[p+SX,15-e,60-e],[p+SX,65+e,60-e],[p+SX,65+e,63.2+e],[p+SX,15-e,63.2+e]];else b=[[122.12-e,15-e,p],[125.32+e,15-e,p],[125.32+e,65+e,p],[122.12-e,65+e,p]];
 /* silná páska kolem řezu */const o=[],n=k>6&&k<18?[1.1,0,0]:[0,0,1.1];for(let i=0;i<4;i++){const a=b[i],c=b[(i+1)%4],v=(q,s)=>w(q[0]+s*n[0],q[1]+s*n[1],q[2]+s*n[2]);o.push(...v(a,-1),...v(c,-1),...v(a,1),...v(a,1),...v(c,-1),...v(c,1))}
 gl.bindBuffer(gl.ARRAY_BUFFER,bP);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(o),gl.DYNAMIC_DRAW);nP=o.length/3}
function draw(){if(!ready)return;const q=Math.min(2,devicePixelRatio||1),W=Math.round(cv.clientWidth*q),h=Math.round(cv.clientHeight*q);if(cv.width!==W||cv.height!==h){cv.width=W;cv.height=h}
 const p=Math.max(0,Math.min(8.9999,I/100-1)),a=Math.floor(p),f=p-a,U=L[a],T=L[a+1];for(let i=0;i<nT;i++){const k=V[i];VAL[i]=(U[k]+(T[k]-U[k])*f)/255}gl.bindBuffer(gl.ARRAY_BUFFER,bV);gl.bufferSubData(gl.ARRAY_BUFFER,0,VAL);
 gl.viewport(0,0,W,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);const k=4.3*Math.min(1,W/h/1.28),c=Math.cos(ax),b=Math.sin(ax),e=Math.cos(ay),d=Math.sin(ay),m=[e,b*d,-c*d,0,c,b,d,-b*e,c*e],s=[k*h/W,k,0],use=P=>{gl.useProgram(P.p);gl.uniformMatrix3fv(P.u.R,false,m);gl.uniform3fv(P.u.s,s)},at=(b,l,n)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,0,0)};
 use(A);at(bX,0,3);at(bV,1,1);gl.drawArrays(gl.TRIANGLES,0,nT);gl.disableVertexAttribArray(1);
 use(B);gl.uniform4f(B.u.c,.80,.50,.36,1);gl.uniform1f(B.u.l,0);at(bE,0,3);gl.drawArrays(gl.LINES,0,nE);
 gl.enable(gl.BLEND);gl.depthMask(false);gl.uniform4f(B.u.c,.86,.45,.27,.2);gl.uniform1f(B.u.l,1);at(bC,0,3);gl.drawArrays(gl.TRIANGLES,0,nC);gl.depthMask(true);gl.disable(gl.BLEND);
 gl.disable(gl.DEPTH_TEST);gl.uniform4f(B.u.c,1,1,1,1);gl.uniform1f(B.u.l,0);at(bP,0,3);gl.drawArrays(gl.TRIANGLES,0,nP);gl.enable(gl.DEPTH_TEST)}
function text(){const k=+mi.value-1,ir=Math.round(I);$("[data-proudv]").textContent=nf(ir,0)+" A";$("[data-mistov]").textContent=(k+1)+" · "+D.t[k<7?0:k<18?1:2]+" "+nf(D.q[k],D.q[k]%1?1:0)+" mm";$("[data-b]").textContent=nf(mean(k,I),3)+" T";$("[data-bm]").textContent=I>999.5?nf(D.m[k],3)+" T":(cs?"jen pro 1 000 A":"only at 1,000 A");$("[data-od]").textContent=I>999.5?((x=>(x>0?"+":x<0?"−":"")+nf(Math.abs(x),1))(100*(mean(k,1000)/D.m[k]-1))+(cs?" %":"%")):"–";play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play");pr.value=ir}
const ukaz=()=>{text();graf();if(ready)rezb();draw()};
function loop(n){id=0;if(!run)return;if(!seen||document.hidden)return;I+=Math.min(.05,(n-last)/1000||0)*130*pace.value;last=n;if(I>=1000){I=1000;run=false;done=true}ukaz();if(run)id=requestAnimationFrame(loop)}
const go=()=>{if(run&&seen&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
play.onclick=()=>{run=!run;done=true;if(run&&I>=999.5)I=100;ukaz();go()};$("[data-zac]").onclick=()=>{run=false;done=true;I=100;ukaz()};
pr.oninput=()=>{run=false;done=true;I=+pr.value;ukaz()};mi.oninput=ukaz;
let dr=null;cv.onpointerdown=e=>{dr=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};cv.onpointermove=e=>{if(!dr)return;ay+=(e.clientX-dr[0])*.008;ax=Math.max(-1.5,Math.min(1.5,ax+(e.clientY-dr[1])*.008));dr=[e.clientX,e.clientY];draw()};cv.onpointerup=cv.onpointercancel=()=>{dr=null};
cv.onkeydown=e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;e.preventDefault();ay+=k[0]*.12;ax=Math.max(-1.5,Math.min(1.5,ax+k[1]*.12));draw()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen&&!done){done=true;I=100;run=true;ukaz()}go()},{threshold:.3}).observe(cv);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);ukaz();
if(gl)(async()=>{const r=await fetch(el.dataset.src);if(!r.ok)throw 0;const b=new Uint8Array(await r.arrayBuffer()),n=858+1664+858;for(let i=0;i<10;i++)L.push(b.subarray(i*n,(i+1)*n));sit();ready=true;ukaz()})().catch(()=>{$("[data-err]").hidden=false})})();
