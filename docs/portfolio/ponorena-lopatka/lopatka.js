(()=>{"use strict";
const el=document.querySelector("#kmity");if(!el)return;
const cs=el.dataset.lang==="cs",$=s=>el.querySelector(s),$$=s=>[...el.querySelectorAll(s)];
const M=JSON.parse(el.dataset.tvary),nf=(x,d,z)=>(z&&x>0?"+":"")+x.toLocaleString(cs?"cs-CZ":"en-GB",{minimumFractionDigits:d,maximumFractionDigits:d}).replace("-","−");
const cv=$("canvas"),gl=cv.getContext("webgl2",{antialias:true}),play=$("[data-play]"),pace=$("select"),rez=$("[data-rez]"),out=$("[data-rezv]"),mb=$$("[data-mode]");
if(!gl){$("[data-err]").hidden=false;return}
let mode=0,t=0,run=!matchMedia("(prefers-reduced-motion:reduce)").matches,last=0,seen=false,ax=.36,ay=-.62,ready=false,id=0,Z=[],nI=0,dis=[],tex=[],nS=0;
const sh=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);return o};
const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}return{p,u}};
const H=`#version 300 es
precision highp float;uniform mat3 R;uniform vec3 s;
vec4 pr(vec3 x){x=R*(x-vec3(50.,0.,78.));float d=640.-x.z;return vec4(x.x*s.x,x.y*s.y+s.z*d,(d-640.)*.9,d);}`;
const A=prog(H+`layout(location=0)in vec3 p;layout(location=1)in vec3 u;uniform float a;out vec3 q;out float m;
void main(){vec3 x=p*.01+a*u;q=R*x;m=abs(u.y)/127.;gl_Position=pr(x);}`,`#version 300 es
precision highp float;in vec3 q;in float m;out vec4 o;
vec3 c(float v){vec3 S[6]=vec3[6](vec3(11,42,60),vec3(20,89,107),vec3(35,149,143),vec3(143,211,164),vec3(244,227,161),vec3(255,179,92));v=clamp(v,0.,1.)*5.;int i=min(4,int(v));return mix(S[i],S[i+1],v-float(i))/255.;}
void main(){vec3 n=normalize(cross(dFdx(q),dFdy(q)));o=vec4(c(m)*(.66+.46*abs(dot(n,normalize(vec3(.3,.75,.5)))))+.03,1.);}`);
const B=prog(H+`layout(location=0)in vec3 g;uniform float z,a;out vec2 w;void main(){w=g.xy;gl_Position=pr(vec3(-60.+220.*g.x,-75.+150.*g.y+a*g.z,z));}`,`#version 300 es
precision highp float;precision highp sampler3D;in vec2 w;uniform sampler3D T;uniform float k,c;out vec4 o;
void main(){float v=(texture(T,vec3((w.x*110.+.5)/111.,(w.y*75.+.5)/76.,k)).r)*c;float b=min(1.,abs(v));vec3 h=v>0.?mix(vec3(.93,.50,.40),vec3(1.,.30,.20),b):mix(vec3(.38,.62,.95),vec3(.12,.50,1.),b);
o=vec4(h,.05+.88*pow(b,.55));}`);
const C=prog(H+`layout(location=0)in vec3 p;void main(){gl_Position=pr(p);}`,`#version 300 es
precision highp float;uniform vec4 c;out vec4 o;void main(){o=c;}`);
gl.enable(gl.DEPTH_TEST);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(6/255,25/255,37/255,1);
const buf=(d,k=gl.ARRAY_BUFFER)=>{const b=gl.createBuffer();gl.bindBuffer(k,b);gl.bufferData(k,d,gl.STATIC_DRAW);return b};
let bX,bI,bQ,bL,nL,nQ,XY,UU=[];const AMP=11,GX=56,GY=31;
// síť řezu: svislý posun profilu v místě řezu odeznívá ke stěnám tunelu, stejně jako u obrázků (jen kresba)
function plocha(){const i=+rez.value,U=UU[mode],nr=65,nz=XY.length/3/nr,z=Z[i]*100;let a=0;while(a<nz-2&&XY[3*(a+1)*nr+2]<z)a++;const z0=XY[3*a*nr+2],z1=XY[3*(a+1)*nr+2],f=(z-z0)/(z1-z0),xs=[],vs=[];
 for(let k=32;k<65;k++){xs.push(XY[3*k]/100);const v=b=>(U[3*(b*nr+k)+1]+U[3*(b*nr+64-k)+1])/254;vs.push((1-f)*v(a)+f*v(a+1))}
 const w=x=>{const q=Math.max(0,Math.min(100,x));let j=0;while(j<31&&xs[j+1]<q)j++;return(vs[j]+(vs[j+1]-vs[j])*(q-xs[j])/(xs[j+1]-xs[j]||1))*Math.exp(-Math.max(0,-x,x-100)/25)};
 const P=(a,b)=>{const x=a/(GX-1),y=b/(GY-1);return[x,y,w(-60+220*x)*(1-Math.abs(2*y-1))]},o=[];for(let b=0;b<GY-1;b++)for(let a=0;a<GX-1;a++)o.push(...P(a,b),...P(a+1,b),...P(a,b+1),...P(a,b+1),...P(a+1,b),...P(a+1,b+1));
 gl.bindBuffer(gl.ARRAY_BUFFER,bQ);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(o),gl.DYNAMIC_DRAW);nQ=o.length/3}
function view(o,x,y,w,h,water){gl.viewport(x,y,w,h);const k=4.15*Math.min(1,w/h/1.12),a=Math.cos(ax),b=Math.sin(ax),c=Math.cos(ay),d=Math.sin(ay),m=[c,b*d,-a*d,0,a,b,d,-b*c,a*c],s=[k*h/w,k,0];
 const use=P=>{gl.useProgram(P.p);gl.uniformMatrix3fv(P.u.R,false,m);gl.uniform3fv(P.u.s,s)};
 const f=M[mode][water?2:0],ph=Math.cos(2*Math.PI*f*t);
 use(A);gl.uniform1f(A.u.a,AMP*ph/127);gl.bindBuffer(gl.ARRAY_BUFFER,bX);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,0,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,dis[mode+(water?3:0)]);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,bI);gl.drawElements(gl.TRIANGLES,nI,gl.UNSIGNED_SHORT,0);gl.disableVertexAttribArray(1);
 use(C);gl.uniform4f(C.u.c,.42,.62,.70,1);gl.bindBuffer(gl.ARRAY_BUFFER,bL);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.LINES,0,nL);
 if(water){use(B);const i=+rez.value;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_3D,tex[mode]);gl.uniform1i(B.u.T,0);gl.uniform1f(B.u.k,(i+.5)/nS);gl.uniform1f(B.u.z,Z[i]);gl.uniform1f(B.u.c,ph);gl.uniform1f(B.u.a,AMP*ph);gl.enable(gl.BLEND);gl.depthMask(false);gl.bindBuffer(gl.ARRAY_BUFFER,bQ);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,nQ);gl.depthMask(true);gl.disable(gl.BLEND)}}
function draw(){if(!ready)return;const q=Math.min(2,devicePixelRatio||1),w=Math.round(cv.clientWidth*q),h=Math.round(cv.clientHeight*q);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 if(w>h*1.1){const v=w>>1;view(0,0,0,v,h,false);view(0,v,0,w-v,h,true)}else{const v=h>>1;view(0,0,v,w,h-v,false);view(0,0,0,w,v,true)}
 $("[data-t]").textContent=nf(t*1000,1)+" ms"}
function text(){const x=M[mode],pc=(a,b)=>nf(100*(1-a/b),0)+(cs?" %":"%");$("[data-fa]").textContent=nf(x[0],0)+" Hz";$("[data-fw]").textContent=nf(x[2],0)+" Hz";$("[data-ma]").textContent=nf(x[1],0)+" Hz";$("[data-mw]").textContent=nf(x[3],0)+" Hz";$("[data-pc]").textContent=pc(x[2],x[0]);$("[data-pm]").textContent=pc(x[3],x[1]);
 $("[data-pmax]").textContent=$("[data-pmax2]").textContent=nf(x[4],x[4]<10?1:0);out.textContent=(cs?"":"")+Math.round(Z[+rez.value]||0)+" mm";play.textContent=run?(cs?"Pozastavit":"Pause"):(cs?"Přehrát":"Play")}
function loop(n){id=0;if(!run||!seen||document.hidden)return;t+=Math.min(.05,(n-last)/1000||0)/+pace.value;last=n;draw();id=requestAnimationFrame(loop)}
const go=()=>{text();draw();if(run&&ready&&seen&&!id){last=performance.now();id=requestAnimationFrame(loop)}};
async function load(){const r=await fetch(el.dataset.src);if(!r.ok)throw 0;const b=await r.arrayBuffer(),[n,f,s,nx,ny]=new Int32Array(b,0,5);let o=20;Z=[...new Float32Array(b,o,s)];nS=s;o+=4*s;
 XY=new Int16Array(b.slice(o,o+6*n));bX=buf(XY);o+=6*n;bI=buf(new Uint16Array(b.slice(o,o+6*f)),gl.ELEMENT_ARRAY_BUFFER);nI=3*f;o+=6*f;
 for(let i=0;i<6;i++){const d=new Int8Array(b.slice(o,o+3*n));if(i>2)UU.push(d);dis.push(buf(d));o+=3*n}
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);for(let i=0;i<3;i++){const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_3D,x);gl.texImage3D(gl.TEXTURE_3D,0,gl.R8_SNORM,nx,ny,s,0,gl.RED,gl.BYTE,new Int8Array(b.slice(o,o+nx*ny*s)));for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_R,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_3D,k,v);tex.push(x);o+=nx*ny*s}
 bQ=gl.createBuffer();plocha();const X=[-60,160],Y=[-75,75],W=[0,150],l=[];for(const y of Y)for(const z of W)l.push(X[0],y,z,X[1],y,z);for(const x of X)for(const z of W)l.push(x,Y[0],z,x,Y[1],z);for(const x of X)for(const y of Y)l.push(x,y,W[0],x,y,W[1]);
 bL=buf(new Float32Array(l));nL=l.length/3;ready=true;go()}
mb.forEach(b=>b.onclick=()=>{mb.forEach(x=>x.setAttribute("aria-pressed",x===b));mode=+b.dataset.mode;t=0;if(ready)plocha();pace.value=["200","1000","1000"][mode];go()});
play.onclick=()=>{run=!run;go()};$("[data-zac]").onclick=()=>{run=false;t=0;go()};rez.oninput=()=>{if(ready)plocha();text();draw()};
let dr=null;cv.onpointerdown=e=>{dr=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};cv.onpointermove=e=>{if(!dr)return;ay+=(e.clientX-dr[0])*.008;ax=Math.max(-1.2,Math.min(1.2,ax+(e.clientY-dr[1])*.008));dr=[e.clientX,e.clientY];draw()};cv.onpointerup=cv.onpointercancel=()=>{dr=null};
cv.onkeydown=e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;e.preventDefault();ay+=k[0]*.12;ax=Math.max(-1.2,Math.min(1.2,ax+k[1]*.12));draw()};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)go()}).observe(el);document.addEventListener("visibilitychange",go);new ResizeObserver(draw).observe(cv);
text();load().catch(()=>{$("[data-err]").hidden=false})})();
