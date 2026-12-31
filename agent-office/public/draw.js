'use strict';
// Drawing. WebGL 2, no library.
const $=i=>document.getElementById(i),Q=new URLSearchParams(location.search);
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const THEMES=[
 {name:'Black',panel:'#0a0b0c',acc:'#dfe6e8',top:'#010101',low:'#0b0d0e',glow:'#5d6a70',veil:'#6f7d84',floor:'#020303',mesh:'#8b9aa1',face:'#1a1d1f',sheen:'#33393c',edge:'#8d999e',hero:'#e3eaec',line:'#cfd8db'},
 {name:'Dark gray',panel:'#191b1e',acc:'#dce6ea',top:'#101113',low:'#1b1e21',glow:'#7f8c93',veil:'#8a979e',floor:'#121416',mesh:'#9fadb4',face:'#2a2e32',sheen:'#474e54',edge:'#98a5ab',hero:'#eaf1f3',line:'#d5dee1'},
 {name:'Dark blue',panel:'#04131a',acc:'#7fe3ee',top:'#010508',low:'#041a21',glow:'#1b97a4',veil:'#1fa3a8',floor:'#01080b',mesh:'#2fb6c4',face:'#0a1a21',sheen:'#1c4049',edge:'#5f929d',hero:'#a4eaf2',line:'#a9f0f7'}];
const WARM='#ff9226',BAD='#ff7d6e',GOOD='#74dcb4',NEED='#f3f8fa',INK='#f3f8fa',MUTE='#b4c5cb';
const toneOf=st=>({'Working':'#ffab4a','Check failed':'#ff8d7f','Proved':GOOD,'Needs you':NEED,'Not proved':'#e7d3a1','Waiting':'#8fa3ab'}[st]||'#c3d3d9');
// The background you chose last. The Mac app keeps no storage of a page, so there the app remembers the name and writes it on the page.
let th=THEMES[2];try{const name=document.documentElement.dataset.look||localStorage.getItem('look');th=THEMES.find(t=>t.name===name)||th}catch{}
const cv=$('c');let gl=Q.has('nogl')?null:cv.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
const calm=matchMedia('(prefers-reduced-motion: reduce)');const still=()=>calm.matches||Q.has('calm');
let W=1,H=1,dpr=1,side=0;
const R=gl&&(()=>{try{return tools()}catch(e){console.error(e);gl=null;return null}})();
function tools(){
 const prog=(v,f)=>{const p=gl.createProgram();for(const [t,s] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o)+s.slice(0,300));gl.attachShader(p,o)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}return{p,u}};
 // the same sky colour is used behind everything and for what fades into the distance
 const SKY=`uniform vec3 top,low,glow;vec3 heaven(vec3 d){float e=max(d.y,0.),a=max(dot(normalize(d.xz+vec2(1e-5)),vec2(0.,-1.)),0.);
  return mix(mix(low,top,.45*smoothstep(0.,-.45,d.y)),top,smoothstep(0.,.22,e))+glow*(pow(a,46.)*exp(-e*26.)*.52+pow(a,7.)*exp(-e*15.)*.13)*(1.-.8*smoothstep(0.,-.4,d.y));}`;
 const VIEW=`uniform mat3 V;uniform vec3 eye;uniform vec4 P;vec3 see(vec3 w){return transpose(V)*(w-eye);}vec4 clip(vec3 c){return vec4(c.x*P.x-c.z*P.z,c.y*P.y-c.z*P.w,-c.z*1.0006-.5,-c.z);}`;
 const BEND=`uniform float drop;vec3 bend(vec3 w){float d=max(length(w.xz-eye.xz)-14.,0.);w.y-=drop*d*d;return w;}`;
 const sky=prog(`out vec2 n;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;n=p;gl_Position=vec4(p,1.,1.);}`,
 SKY+`in vec2 n;uniform mat3 V;uniform vec4 P;uniform vec3 veil;uniform float amount;uniform sampler2D noise;out vec4 o;
  float f(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*texture(noise,p).r;p=mat2(1.63,1.19,-1.19,1.63)*p+.37;a*=.53;}return s;}
  void main(){vec3 d=normalize(V*vec3((n.x-P.z)/P.x,(n.y-P.w)/P.y,-1.));vec3 c=heaven(d);
   if(d.y>0.){vec2 q=vec2(atan(d.x,-d.z),d.y);float w=f(q*.021+3.1)-.5,g=f(q*vec2(.034,.05)+w*.03),h=f(q.yx*.09+7.7);
    float k=q.y-.2-(q.x-.12)*.62-w*.5,b=exp(-k*k*70.),k2=q.y-.3+(q.x+.72)*.5-w*.4,b2=exp(-k2*k2*60.)*.4;
    float t=smoothstep(.42,.86,g)*(.35+1.3*smoothstep(.38,.75,h))*(b+b2)*smoothstep(.02,.16,d.y);c+=veil*t*amount*.5;}
   float r=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);o=vec4(c+(r-.5)/255.,1.);}`);
 const star=prog(`layout(location=0) in vec4 s;layout(location=1) in float b;uniform mat3 V;uniform vec4 P;uniform float px;out float a;void main(){vec3 c=transpose(V)*s.xyz;gl_Position=vec4(c.x*P.x-c.z*P.z,c.y*P.y-c.z*P.w,-c.z*.99999,-c.z);gl_PointSize=s.w*px;a=b;}`,
 `in float a;uniform vec3 col;uniform float amount;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(col,a*amount*(1.-smoothstep(.25,1.,r)));}`);
 const land=prog(`layout(location=0) in vec4 p;layout(location=1) in vec3 q;uniform float off;uniform vec2 sink;`+VIEW+BEND+`out vec3 w;out vec2 g;out vec3 nr;out float ht;void main(){w=vec3(p.x,p.y,p.z+off);g=vec2(p.w,p.z);float k=sink.y*exp(-pow((w.z-sink.x)/17.,2.))*(1.-smoothstep(12.,21.,abs(p.w)));w.y=mix(w.y,min(w.y,-5.7),k);ht=q.z*(1.-k);nr=vec3(-q.x*(1.-k),1.,-q.y*(1.-k));w=bend(w);gl_Position=clip(see(w));}`,
 SKY+`in vec3 w,nr;in vec2 g;in float ht;uniform vec3 eye,mesh,ground;uniform vec4 haze;uniform vec2 ends;uniform float px,flatmap;out vec4 o;
  vec2 grid(vec2 s,float t){vec2 f=max(fwidth(s),vec2(1e-5)),d=abs(fract(s-.5)-.5)/f;vec2 l=1.-smoothstep(vec2(t*.5-.35),vec2(t*.5+.65),d);return l*(1.-smoothstep(vec2(.22),vec2(.55),f))+t*f*.9*smoothstep(vec2(.22),vec2(.55),f)*vec2(.55);}
  void main(){vec3 N=normalize(nr),v=w-eye;float D=length(v);vec3 E=-v/D;
   vec2 s=g*vec2(4.6,4.2),a=grid(s,px),b=grid(s*.25,px);
   float far=smoothstep(26.,80.,D);float line=mix(max(a.x,a.y),max(b.x,b.y)*.9+max(a.x,a.y)*.25,far*.6);
   float cross_=a.x*a.y;
   float zs=abs(fract(g.y/64.+.5)-.5)*64.,calmly=exp(-(g.x*g.x/34.+zs*zs/70.));
   float back=clamp(.32+.68*dot(N,normalize(vec3(.12,.5,-.86))),0.,1.),rim=pow(1.-max(dot(N,E),0.),2.4);
   float e=(.21+.30*ht+.24*rim)*(.34+.8*back)*(1.-.74*calmly);
   vec3 c=ground+mesh*mix(1.,.72,flatmap)*(line*e*1.05+cross_*e*.55+.028*ht+.05*rim*back);
   vec3 h=heaven(normalize(vec3(v.x,0.,v.z)));
   float fog=smoothstep(haze.x,haze.y,D);c=mix(c,h,fog*(1.-flatmap*.6));
   float edge=1.-smoothstep(38.,66.,abs(g.x));float z=smoothstep(ends.x-26.,ends.x+4.,w.z)*(1.-smoothstep(ends.y-4.,ends.y+26.,w.z));
   o=vec4(c,mix(1.,edge*z,flatmap));}`);
 const line=prog(`layout(location=0) in vec3 a;layout(location=1) in vec3 b;layout(location=2) in vec2 l;uniform vec3 at;uniform vec2 view;uniform float wide,lift;`+VIEW+BEND+`out float len,D,across;void main(){
   float e=float(gl_VertexID&1),s=float((gl_VertexID>>1)&1)*2.-1.;vec3 p=see(bend(a+at)),q=see(bend(b+at));float n=.4;
   if(-p.z<n&&-q.z<n){gl_Position=vec4(2.,2.,2.,1.);return;}float ta=0.,tb=1.;if(-p.z<n)ta=(-n-p.z)/(q.z-p.z);if(-q.z<n)tb=(-n-p.z)/(q.z-p.z);
   vec3 p1=mix(p,q,ta),q1=mix(p,q,tb);vec4 A=clip(p1),B=clip(q1);vec2 d=(B.xy/B.w-A.xy/A.w)*view;d=length(d)<1e-4?vec2(1.,0.):normalize(d);vec4 c=e<.5?A:B;
   c.xy+=(vec2(-d.y,d.x)*s+d*(e*2.-1.)*.5)*(wide+1.)/view*c.w;c.z-=lift*c.w;gl_Position=c;across=s*(wide+1.);len=mix(l.x,l.y,e<.5?ta:tb);D=c.w;}`,
 `in float len,D,across;uniform vec4 col;uniform float dash,wide;uniform vec4 haze;out vec4 o;void main(){if(dash>0.&&fract(len*dash)>.55)discard;float a=1.-smoothstep(wide-.6,wide+.8,abs(across));o=vec4(col.rgb,col.a*a*(1.-smoothstep(haze.z,haze.w,D))*smoothstep(3.,6.,D));}`);
 const spot=prog(`uniform vec3 at;uniform vec2 size;uniform float px,flat_;`+VIEW+BEND+`out vec2 u;out float D;void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 w=bend(at);if(flat_>.5)w+=vec3(u.x*size.x,0.,u.y*size.y);vec3 c=see(w);if(flat_<.5)c.xy+=u*max(size,vec2(-c.z*px));gl_Position=clip(c);D=-c.z;}`,
 `in vec2 u;in float D;uniform vec4 col;uniform float hard;uniform vec4 haze;out vec4 o;void main(){float r=length(u);float a=hard>1.5?smoothstep(.62,.7,r)*(1.-smoothstep(.9,1.,r)):hard>.5?1.-smoothstep(.62,1.,r):exp(-r*r*3.4)*(1.-smoothstep(.8,1.,r));o=vec4(col.rgb,col.a*a*(1.-smoothstep(haze.z,haze.w,D)*.6));}`);
 const dim=prog(`void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0.,1.);}`,`uniform vec4 col;out vec4 o;void main(){o=col;}`);
 const solid=prog(`layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec4 f;layout(location=3) in vec2 k;uniform mat3 M;uniform vec3 at,size;uniform float sc;`+VIEW+`out vec3 vn,vp;out vec4 vf;out vec2 vk,uv;out float ty;
  void main(){vec3 w=M*(p*sc)+at;vn=M*n;vp=w;vf=f;vk=k;uv=vec2(p.x/size.x+.5,.5-p.y/size.y);ty=p.y/size.y*2.;gl_Position=clip(see(w));}`,
 SKY+`in vec3 vn,vp;in vec4 vf;in vec2 vk,uv;in float ty;uniform sampler2D tex;uniform vec3 eye,face,sheen,edge;uniform vec4 haze,num,look;uniform float alpha,text,numA,hot,ghost,ew,rad;out vec4 o;
  void main(){vec3 N=normalize(vn),v=vp-eye;float D=length(v);vec3 E=-v/D;float lit=look.x;
   vec2 q=abs(vf.xy)-vf.zw+rad;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-rad,px=max(fwidth(d),1e-5);
   float wd=min(ew,.05/px),l=vk.y>1.5?0.:1.-smoothstep(wd*.5-.2,wd*.5+.9,abs(d+(rad>.04?rad*.45:0.))/px);float cyl=vk.y>1.5?smoothstep(.35,.95,vk.y-2.):0.;l=max(l,cyl);
   float up=max(N.y,0.),fr=pow(1.-max(dot(N,E),0.),3.);vec3 r=reflect(-E,N);
   float diag=clamp(.5+.36*(uv.x-.5)*2.+.3*(.5-uv.y)*2.,0.,1.);
   vec3 g=mix(face*.34,mix(face,sheen,.42),diag*diag*(.4+.6*max(N.z,0.)));g=mix(g,sheen,up*.42+.62*abs(N.x)*(.55+.45*smoothstep(-1.,1.,ty)));g+=glow*(exp(-abs(r.y)*7.)*.05+fr*.10)*(1.-.75*max(N.x,0.));
   vec3 A=face*(.50+.44*max(N.z,0.)+.52*up+.1*max(N.x,0.)+.11*ty);A+=vec3(.09,.075,.03)*smoothstep(.1,1.,ty)*max(N.z,0.);
   vec3 c=mix(g,A,lit);float br=(.8+.2*smoothstep(-1.,1.,ty+N.y));vec3 ec=mix(edge*br,mix(face,mix(vec3(1.),vec3(1.,.93,.78),clamp((face.r-face.b)*2.,0.,1.)),.72),lit);
   float inner=look.y*exp(d*7.)*.34+exp(d*34.)*.10*(1.-lit)*(vk.y>1.5?0.:1.);c+=edge*inner;
   c=mix(c,ec,clamp(l,0.,1.)*mix(.92,.75,lit));c*=1.+hot*.28;c+=edge*hot*.05;
   if(text>.01&&vk.x>.5){vec4 t=texture(tex,uv)*text;c=c*(1.-t.a)+t.rgb;}
   if(numA>.01&&vk.x>.5){vec2 z=(uv-.5)/.86+.5;if(z.x>0.&&z.x<1.&&z.y>0.&&z.y<1.){float t=texture(tex,num.xy+z*num.zw).a;c=mix(c,mix(edge*1.15,vec3(.16,.06,0.),lit),t*numA);}}
   float fog=smoothstep(haze.x,haze.y,D)*look.z;c=mix(c,heaven(normalize(vec3(v.x,0.02,v.z))),fog);
   o=vec4(c,mix(alpha,alpha*(l*.75+.05),ghost));}`);
 const buf=(data,parts,stride,div)=>{const o=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(o);gl.bindBuffer(gl.ARRAY_BUFFER,b);if(data)gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);parts.forEach(([l,n,f])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,stride*4,f*4);if(div)gl.vertexAttribDivisor(l,1)});gl.bindVertexArray(null);return{o,b}};
 const none=gl.createVertexArray();
 /* ---- ground: one stretch of valley that joins its own beginning ---- */
 const hash=(x,z)=>{let h=Math.imul(x,374761393)+Math.imul(z,668265263);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/2147483648-1};
 const noise=(x,z,f)=>{x=x*f/PERIOD+61.25;z=mod(z,PERIOD)*f/PERIOD;const a=Math.floor(x),b=Math.floor(z),r=sm(0,1,x-a),t=sm(0,1,z-b),lo=b%f,hi=(b+1)%f;return mix(mix(hash(a,lo+f*991),hash(a+1,lo+f*991),r),mix(hash(a,hi+f*991),hash(a+1,hi+f*991),r),t)};
 function height(u,z){const roll=noise(u,z,17),bend=noise(u,z,31),peak=noise(u,z,57);const wall=sm(7,24,Math.abs(u)+3.2*roll+1.4*bend);
  const zs=mod(z+STEP/2,STEP)-STEP/2,m=(x,y,a,b,h)=>h*Math.exp(-((u-x)**2/a+(zs-y)**2/b));
  return FLOOR+wall*(5.7+2.3*roll+1.6*bend+.9*peak+.42*noise(u,z,131)+.2*noise(u,z,257))+(.12+.5*sm(4,10,Math.abs(u)))*(noise(u,z,41)+.45*noise(u,z,83))+m(-11,-3,18,40,1.9)+m(14,-4,18,34,2)+m(-7.5,6.5,24,14,2.7)+m(10.6,3.6,15,20,3.1)}
 const COL=201,ROW=500,ground=(()=>{const v=new Float32Array((ROW+1)*COL*7),us=[...Array(COL)].map((_,i)=>{const k=i-(COL-1)/2;return k*.34+k*k*k*.000036}),hs=new Float32Array((ROW+1)*COL);
  for(let j=0;j<=ROW;j++)for(let i=0;i<COL;i++)hs[j*COL+i]=height(us[i],-j*PERIOD/ROW);
  for(let j=0;j<=ROW;j++){const z=-j*PERIOD/ROW,cx=centre(z);for(let i=0;i<COL;i++){const k=j*COL+i,o=k*7,i0=Math.max(0,i-1),i1=Math.min(COL-1,i+1),j0=mod(j-1,ROW),j1=(j+1)%ROW;
   v[o]=us[i]+cx;v[o+1]=hs[k];v[o+2]=z;v[o+3]=us[i];v[o+4]=(hs[j*COL+i1]-hs[j*COL+i0])/(us[i1]-us[i0]);v[o+5]=(hs[j0*COL+i]-hs[j1*COL+i])/(2*PERIOD/ROW);v[o+6]=sm(FLOOR-.2,FLOOR+9,hs[k])}}
  const ix=new Uint32Array(ROW*(COL-1)*6);let n=0;for(let j=0;j<ROW;j++)for(let i=0;i<COL-1;i++){const q=j*COL+i;ix.set([q,q+1,q+COL,q+1,q+COL+1,q+COL],n);n+=6}
  const g=buf(v,[[0,4,0],[1,3,4]],7);gl.bindVertexArray(g.o);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);gl.bindVertexArray(null);return g})();
 const trail=z=>{const a=-z/STEP*2*Math.PI,u=-7.6*Math.cos(a)+2.2*Math.sin(2*a);return[u+centre(z),height(u,z)+.09,z]};
 const segs=(list)=>{const d=[];for(const w of list)for(let k=1;k<w.q.length;k++)d.push(...w.q[k-1],...w.q[k],w.n[k-1],w.n[k]);const b=buf(new Float32Array(d),[[0,3,0],[1,3,3],[2,2,6]],8,true);b.n=d.length/8;return b};
 const path=(()=>{const q=[],n=[];for(let k=0;k<=400;k++){q.push(trail(-k*PERIOD/400));n.push(k)}return segs([{q,n}])})();
 const loose=buf(null,[[0,3,0],[1,3,3],[2,2,6]],8,true);
 /* ---- stars and the texture for the veil ---- */
 let seed=77;const rnd=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const stars=(()=>{const d=[];for(let i=0;i<1500;i++){const a=rnd()*2*Math.PI,e=.015+rnd()**1.25*.95,c=Math.cos(e),m=rnd()**7;d.push(Math.sin(a)*c,Math.sin(e),Math.cos(a)*c,1.1+m*1.7,(.13+.75*m+.2*rnd())*sm(.01,.16,e))}return buf(new Float32Array(d),[[0,4,0],[1,1,4]],5)})();
 const cloud=gl.createTexture();{const n=256,d=new Uint8Array(n*n);for(let i=0;i<d.length;i++)d[i]=rnd()*256;gl.bindTexture(gl.TEXTURE_2D,cloud);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,n,n,0,gl.RED,gl.UNSIGNED_BYTE,d);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)}
 /* ---- boxes ---- */
 const geos={},radius=b=>b.shape==='cyl'?.03:b.s[0]<1?Math.min(.03,b.s[0]*.045):Math.min(.075,b.s[2]*.4);
 function geo(b){const key=b.shape+b.s;if(geos[key])return geos[key];const v=[],ix=[],[w,h,d]=b.s,N=12;
  if(b.shape!=='cyl'){const r=radius(b),Hs=[w/2,h/2,d/2],K=3;
   for(let a=0;a<3;a++)for(const s of[-1,1]){const u=(a+1)%3,t=(a+2)%3,L=q=>{const o=[];for(let i=0;i<=K;i++)o.push(-Hs[q]+r*i/K);for(let i=0;i<=K;i++)o.push(Hs[q]-r+r*i/K);return o},U=L(u),Z=L(t),st=v.length/N,m=U.length;
    for(const x of U)for(const y of Z){const p=[0,0,0];p[a]=s*Hs[a];p[u]=x;p[t]=y;const c=p.map((q,i)=>clamp(q,r-Hs[i],Hs[i]-r)),n=p.map((q,i)=>q-c[i]),l=Math.hypot(...n);n.forEach((q,i)=>n[i]=q/l);
     v.push(...c.map((q,i)=>q+n[i]*r),...n,x,y,Hs[u],Hs[t],a===2&&s===1?1:0,0)}
    for(let i=0;i<m-1;i++)for(let j=0;j<m-1;j++){const q=st+i*m+j;ix.push(q,q+1,q+m,q+1,q+m+1,q+m)}}}
  else{const Rr=w/2,r=.05,S=72,pr=[[0,h/2,0,1,0],[Rr-r,h/2,0,1,0]];for(let i=1;i<=4;i++){const a=i/4*Math.PI/2;pr.push([Rr-r+Math.sin(a)*r,h/2-r+Math.cos(a)*r,Math.sin(a),Math.cos(a),Math.sin(2*a)])}
   for(const q of [...pr].reverse())pr.push([q[0],-q[1],q[2],-q[3],q[4]]);const m=pr.length;
   for(let i=0;i<=S;i++){const a=i/S*2*Math.PI,x=Math.sin(a),z=Math.cos(a);for(const q of pr)v.push(q[0]*x,q[1],q[0]*z,q[2]*x,q[3],q[2]*z,0,0,9,9,q[2]>.9&&z>.1?1:0,2+q[4])}
   for(let i=0;i<S;i++)for(let j=0;j<m-1;j++){const q=i*m+j;ix.push(q,q+1,q+m,q+1,q+m+1,q+m)}}
  const g=buf(new Float32Array(v),[[0,3,0],[1,3,3],[2,4,6],[3,2,10]],N);gl.bindVertexArray(g.o);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);gl.bindVertexArray(null);return geos[key]={o:g.o,n:ix.length}}
 const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
 function upload(c){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8);return t}
 const free=l=>{gl.deleteVertexArray(l.o);gl.deleteBuffer(l.b)};
 return{sky,star,land,line,spot,dim,solid,none,ground,path,segs,free,loose,stars,cloud,geo,radius,upload,trail,height,COL,ROW}}
/* ---------- words on the boxes ---------- */
const FONT='-apple-system,"SF Pro Text",system-ui,sans-serif';
const PIECES=/ ?(?:[⺀-〿぀-ヿ㐀-鿿豈-﫿＀-￯][、。，．！？：；」』）】》”’]*|[^ ⺀-〿぀-ヿ㐀-鿿豈-﫿＀-￯]+[、。，．！？：；」』）】》”’]*)| /gu;
let paper=null; // one canvas for all words: every picture of them goes to the graphics card at once
// One row after the other. Chinese and Japanese may end a row after any character, but not before a comma or a full stop.
// A single word that is wider than the row, such as a long path, goes on in the next one. Nothing is ever squeezed.
function wrapped(x,s,max){const out=[],fits=t=>x.measureText(t).width<=max;for(const part of String(s).split('\n')){let row='';for(let word of part.match(PIECES)||[]){if(!row)word=word.trimStart();if(row&&!fits(row+word)){out.push(row);row='';word=word.trimStart()}
  if(!row&&!fits(word)){let l=[...word];while(l.length>1&&!fits(l.join(''))){let n=1;while(n<l.length&&fits(l.slice(0,n+1).join('')))n++;out.push(l.splice(0,n).join(''))}word=l.join('')}row+=word}out.push(row)}return out}
// What waits for you stands whole on its open box, which grows by whole rows for it
const tallFor=(s,w,px)=>{const x=(paper||(paper=document.createElement('canvas'))).getContext('2d');x.font=`400 ${.205*px}px ${FONT}`;return 1.41+(clamp(wrapped(x,s,(w-.48)*px).length,2,13)-1)*.25625};
function sheet(w,h,px,draw){const c=paper||(paper=document.createElement('canvas'));c.width=Math.round(w*px);c.height=Math.round(h*px);const x=c.getContext('2d');x.textBaseline='alphabetic';const T={x,px,w,h,
  wrap:(s,max)=>wrapped(x,s,max*px),
  // words: text, left, first baseline, widest, size, weight, colour. Gives back the next baseline.
  say(s,l,y,max,size,weight,color,gap=1.3,align='left'){x.font=`${weight} ${size*px}px ${FONT}`;x.fillStyle=color;x.textAlign=align;y*=px;for(const row of T.wrap(s,max)){x.fillText(row,l*px,y,max*px*1.02);y+=size*px*gap}return y/px},
  // the largest size at which it stays on one line, measured at that very size, because letters change their width with it
  oneLine(s,max,size,low,weight){while(size>low&&T.wide(s,size,weight)>max*.985)size-=.005;return size},
  // as much as fits into so many lines; what is left out shows as three dots, and the open box has all of it
  cut(s,max,size,weight,lines){let t=String(s);if(T.rows(t,max,size,weight)<=lines)return t;while(t&&T.rows(t+'…',max,size,weight)>lines)t=t.replace(/\S{13}$/.test(t)?/.$/u:/\s*\S+$/,'');return t?t.replace(/[,.:;-]$/,'')+'…':String(s)},
  rows(s,max,size,weight){x.font=`${weight} ${size*px}px ${FONT}`;return T.wrap(s,max).length},
  wide(s,size,weight){x.font=`${weight} ${size*px}px ${FONT}`;return x.measureText(s).width/px},
  bar(l,t,w,h,color){x.fillStyle=color;x.fillRect(l*px,t*px,w*px,h*px)},
  pill(l,t,w,h,color,fill,r=h/2,lw=.011){x.beginPath();x.roundRect(l*px,t*px,w*px,h*px,r*px);if(fill){x.fillStyle=fill;x.fill()}if(color){x.strokeStyle=color;x.lineWidth=lw*px;x.stroke()}}};draw(T);return R.upload(c)}
const strong=b=>b.id==='q';
function label(b,px){const [w,h]=b.s;if(b.shape==='cube')return null;const lit=strong(b),ink=lit?'#071015':INK,mute=lit?'#2c3b42':MUTE;
 return sheet(w,h,px,T=>{if(b.shape==='cyl'){T.say(b.t,w/2,h*.5,w,.27,600,INK,1.2,'center');T.say(b.line,w/2,h*.5+.3,w,.185,400,MUTE,1.2,'center');return}
  const p=.24,g=M.S[b.g],crowd=g.crowd&&b.id==='o';
  if(crowd){const k=g.count;T.say(b.t,p,.52,w,.335,600,INK);T.say(plural(k.all,'helper'),p,.88,w,.2,400,'#d9e5e9');who(T,b,w-p,.25,.36,.18);T.bar(p,1.12,w-2*p,.009,'#a7dfea38');
   const tone={finished:INK,working:toneOf('Working'),failed:toneOf('Check failed'),'not proved':toneOf('Not proved'),waiting:toneOf('Waiting')},n=k.parts.length,cw=(w-2*p)/Math.max(3,n);k.parts.forEach(([v,s],i)=>{if(i)T.bar(p+i*cw,1.29,.009,.2,'#a7dfea66');n<2?T.say(v+' '+s,p,1.46,w-2*p,.19,500,tone[s]):T.say(v+' '+s,p+cw*(i+.5),1.46,cw*.94,n>3?.155:.19,500,tone[s],1,'center')});return}
  if(b.alone){T.say(b.t,p,.52,w-2*p,.36,600,INK,1.1);T.say(b.st,p,h-.22,w,.25,600,toneOf(b.st));return}
  const big=w>4,room=b.who&&big&&b.id!=='r'&&!lit?1.15:0,size=T.oneLine(b.t,w-2*p-room,big?.315:.27,.2,600),y=T.say(b.t,p,big?.5:.45,w-2*p-room,size,600,ink,1.12)+(big?.315:.27)*1.12-size*1.12;
  {const z=big?.205:.185,y0=y-(big?0:.02),low=b.st&&h>1.25?h-.42:h-.14;T.say(T.cut(b.line,w-2*p,z,400,Math.max(1,1+Math.floor((low-y0)/(z*1.25)))),p,y0,w-2*p,z,400,big&&!lit?'#d9e5e9':mute,1.25)}
  if(room)who(T,b,w-p,.22,.33,.17);
  if(b.st&&h>1.25)T.say(b.st,p,h-.2,w,.18,600,lit?ink:toneOf(b.st));if(b.who&&!room&&b.id!=='r'&&h>1.25)T.say(b.who,w-p,h-.2,w,.18,400,mute,1,'right')})}
function who(T,b,right,top,h,size){const w=T.wide(b.who,size,500)+.34;T.pill(right-w,top,w,h,'#9fd3dc80');T.say(b.who,right-w/2,top+h*.5+size*.36,w,size,500,INK,1,'center')}
const HEADS=['Its job','Right now','How it got there','Best next test'],chooses=b=>/^You can choose/.test(b.d[3]),headOf=(b,i)=>i===3&&b.assigned?'Next step':i===3&&chooses(b)?'Your choices':i===3&&strong(b)&&!/^Nothing/.test(b.d[3])?'What your answer does':HEADS[i],PW=3.2,PH=1.78,PG=.16;
function plate(b,i,px){return sheet(PW,PH,px,T=>{const p=.24,c=i===1&&b.st?toneOf(b.st):i===3?th.acc:MUTE;T.say(headOf(b,i),p,.38,PW,.165,600,c);
 if(i===2&&b.steps){const s=b.steps.steps;T.say('Help page '+b.n,PW-p,.38,PW,.15,400,MUTE,1,'right');s.forEach((t,k)=>{const y=.6+k*.35,bad=k===b.steps.bad;if(bad)T.pill(p-.1,y-.02,PW-2*p+.2,.33,BAD,'#ff7d6e1f',.07);T.say(String(k+1),p,y+.215,1,.185,500,bad?toneOf('Check failed'):MUTE);T.say(t,p+.24,y+.215,PW-1.3,.19,bad?600:400,INK);if(bad)T.say('Wrong step',PW-p,y+.21,1,.15,600,toneOf('Check failed'),1,'right')});return}
 const foot=i===3&&!b.assigned&&b.d[3]!==NONE&&!/^Nothing/.test(b.d[3]),room=(foot?PH-.42:PH-.16)-.75;let text=b.short&&b.short[0]===i?b.short[1]:b.d[i],size=.2;while(size>.108&&(T.rows(text,PW-2*p,size,500)-1)*size*1.36>room)size-=.01;
 const most=1+Math.floor(room/(size*1.36)+.001);if(T.rows(text,PW-2*p,size,500)>most)text=T.cut(text,PW-2*p,size,500,most); // never out of the panel. The list has all of it
 T.say(text,p,.75-(.2-size)*.8,PW-2*p,size,i===2?400:500,INK,1.36);
 if(foot)T.say(strong(b)||chooses(b)?'Answer it in the session. This view only reads.':'This view only reads. No test runs from here.',p,PH-.2,PW,.145,400,MUTE)})}
let atlas=null;const CELL=[16,16],NUMBERS=CELL[0]*CELL[1];
function numbers(){const c=document.createElement('canvas'),s=96;c.width=CELL[0]*s;c.height=CELL[1]*s;const x=c.getContext('2d');x.textAlign='center';x.textBaseline='middle';x.fillStyle='#fff';for(let n=1;n<=NUMBERS;n++){x.font=`600 ${n>99?37:46}px ${FONT}`;x.fillText(String(n).padStart(2,'0'),((n-1)%CELL[0]+.5)*s,((n-1)/CELL[0]|0)*s+s/2+2)}atlas=R.upload(c)}
// Words are drawn once and kept: sharp for the session in front of you, small for the ones far away
function words(b,near){if(b.shape==='cube')return null;const k=near?'big':'small';if(b.stale){forget(b);b.stale=false}return b[k]||(b[k]=label(b,near?Math.min(300,150*dpr):64))}
const drop=(b,k)=>{if(b[k]&&gl)gl.deleteTexture(b[k]);b[k]=null},forget=b=>{drop(b,'big');drop(b,'small')};
// Everything that the words on a box are made of. When this changes, they are drawn again.
const faceOf=b=>{const g=M.S[b.g];return JSON.stringify([b.t,b.line,b.st,b.who,b.s,b.shape,g.crowd&&b.id==='o'?g.count:0])};
/* ---------- camera ---------- */
const rot=(y,p)=>{const c=Math.cos(y),s=Math.sin(y),d=Math.cos(p),e=Math.sin(p);return[c,0,-s,s*e,d,c*e,s*d,-e,c*d]}; // columns: right, up, back
const mul=(m,v)=>[m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];
const inv=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
// The ground curves away in the distance, and what stands on it goes with it
const DROP=.00042,bent=(p,c)=>{const d=Math.max(0,Math.hypot(p[0]-c.eye[0],p[2]-c.eye[2])-14);return d&&c.far<1?[p[0],p[1]-DROP*(1-c.far)*d*d,p[2]]:p};
const TV=.43,YAW=.37,PITCH=-.158;
const lens=()=>[H/W/TV,1/TV,side/W,0];
function toScreen(p,c){const v=inv(c.m,[p[0]-c.eye[0],p[1]-c.eye[1],p[2]-c.eye[2]]),d=-v[2];return[(v[0]*c.P[0]/d+c.P[2]+1)/2*W,(1-(v[1]*c.P[1]/d+c.P[3]))/2*H,d]}
const camera=(f,D,yaw,pitch)=>{const m=rot(yaw,pitch);return{f,D,yaw,pitch,m,eye:add(f,mul(m,[0,0,D])),P:lens()}};
// Stand so that all these points fill the given part of the window
function frameFor(pts,yaw,pitch,rect,D=12){let f=pts.reduce((a,p)=>add(a,p),[0,0,0]).map(v=>v/pts.length);for(let k=0;k<30;k++){const c=camera(f,D,yaw,pitch),s=pts.map(p=>toScreen(p,c)),xs=s.map(p=>p[0]),ys=s.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  D=clamp(D*mix(1,Math.max((x1-x0)/(rect[2]-rect[0]),(y1-y0)/(rect[3]-rect[1])),.8),4,900);const u=2*TV*D/H;f=add(f,mul(c.m,[((x0+x1)-(rect[0]+rect[2]))/2*u,-((y0+y1)-(rect[1]+rect[3]))/2*u,0]))}return{f,D,yaw,pitch}}
const cornersOf=(p,s)=>[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>[p[0]+x*s[0]/2,p[1]+y*s[1]/2,p[2]+z*s[2]/2])));
