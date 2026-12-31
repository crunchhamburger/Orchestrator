// Valley and trail shaders adapted from the owner’s Agent Office renderer.
const mod=(a,n)=>((a%n)+n)%n,mix=(a,b,t)=>a+(b-a)*t,clamp=(a,b,c)=>Math.min(c,Math.max(b,a)),sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)},mix3=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const STEP=64,BEAT=5,PERIOD=STEP*BEAT,FLOOR=-5.35,SIDEWAYS=[0,-5,1,-6,3];   // the ground repeats after five sessions
const centre=z=>{const q=-z/STEP,i=Math.floor(q);return mix(SIDEWAYS[mod(i,BEAT)],SIDEWAYS[mod(i+1,BEAT)],sm(0,1,q-i))};
const $=i=>document.getElementById(i),Q=new URLSearchParams(location.search);
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const THEMES=[
 {name:'Black',panel:'#0a0b0c',acc:'#dfe6e8',top:'#010101',low:'#0b0d0e',glow:'#5d6a70',veil:'#6f7d84',floor:'#020303',mesh:'#8b9aa1',face:'#1a1d1f',sheen:'#33393c',edge:'#8d999e',hero:'#e3eaec',line:'#cfd8db'},
 {name:'Dark gray',panel:'#191b1e',acc:'#dce6ea',top:'#101113',low:'#1b1e21',glow:'#7f8c93',veil:'#8a979e',floor:'#121416',mesh:'#9fadb4',face:'#2a2e32',sheen:'#474e54',edge:'#98a5ab',hero:'#eaf1f3',line:'#d5dee1'},
 {name:'Dark blue',panel:'#04131a',acc:'#7fe3ee',top:'#010508',low:'#041a21',glow:'#1b97a4',veil:'#1fa3a8',floor:'#01080b',mesh:'#2fb6c4',face:'#0a1a21',sheen:'#1c4049',edge:'#5f929d',hero:'#a4eaf2',line:'#a9f0f7'}];
let th=THEMES[2];try{const name=document.documentElement.dataset.look||localStorage.getItem('look');th=THEMES.find(t=>t.name===name)||th}catch{}
const cv=$('c');let gl=Q.has('nogl')?null:cv.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'low-power'});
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
 /* ---- stars and the texture for the veil ---- */
 let seed=77;const rnd=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const stars=(()=>{const d=[];for(let i=0;i<1500;i++){const a=rnd()*2*Math.PI,e=.015+rnd()**1.25*.95,c=Math.cos(e),m=rnd()**7;d.push(Math.sin(a)*c,Math.sin(e),Math.cos(a)*c,1.1+m*1.7,(.13+.75*m+.2*rnd())*sm(.01,.16,e))}return buf(new Float32Array(d),[[0,4,0],[1,1,4]],5)})();
 const cloud=gl.createTexture();{const n=256,d=new Uint8Array(n*n);for(let i=0;i<d.length;i++)d[i]=rnd()*256;gl.bindTexture(gl.TEXTURE_2D,cloud);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,n,n,0,gl.RED,gl.UNSIGNED_BYTE,d);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)}
return {sky,star,land,line,none,ground,path,stars,cloud,height,COL,ROW}}
const rot=(y,p)=>{const c=Math.cos(y),s=Math.sin(y),d=Math.cos(p),e=Math.sin(p);return[c,0,-s,s*e,d,c*e,s*d,-e,c*d]}; // columns: right, up, back
const mul=(m,v)=>[m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];
const TV=.43,YAW=.37,PITCH=-.158;
const lens=()=>[H/W/TV,1/TV,side/W,0];
const camera=(f,D,yaw,pitch)=>{const m=rot(yaw,pitch);return{f,D,yaw,pitch,m,eye:add(f,mul(m,[0,0,D])),P:lens()}};
const DROP=.00042,wide=-1,wideAt=0,view={spread:0};
const memo={},rgb=h=>memo[h]||(memo[h]=hex(h)),I3=[1,0,0,0,1,0,0,0,1];
function use(p,cam){gl.useProgram(p.p);const u=p.u;if(u.V)gl.uniformMatrix3fv(u.V,false,cam.m);if(u.eye)gl.uniform3fv(u.eye,cam.eye);if(u.P)gl.uniform4fv(u.P,cam.P);if(u.drop)gl.uniform1f(u.drop,DROP*(1-cam.far));if(u.haze)gl.uniform4fv(u.haze,cam.haze);
 if(u.top){gl.uniform3fv(u.top,rgb(th.top));gl.uniform3fv(u.low,rgb(th.low));gl.uniform3fv(u.glow,rgb(th.glow))}return u}
function strokes(u,geo,at,color,alpha,w,dash=0,lift=.0006){gl.uniform3fv(u.at,at);gl.uniform4f(u.col,...rgb(color),alpha);gl.uniform1f(u.wide,w*Math.max(1,dpr));gl.uniform1f(u.dash,dash);gl.uniform1f(u.lift,lift);gl.bindVertexArray(geo.o);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,geo.n)}
function scene(){const cam=view.cam,far=0,mc=null,big=0;cam.haze=[mix(24,big*1.15,far),mix(190,big*2.6,far),mix(95,big*1.6,far),mix(215,big*3.2,far)];
 gl.viewport(0,0,cv.width,cv.height);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
 let u=use(R.sky,cam);gl.uniform3fv(u.veil,rgb(th.veil));gl.uniform1f(u.amount,.9);gl.bindTexture(gl.TEXTURE_2D,R.cloud);gl.bindVertexArray(R.none);gl.drawArrays(gl.TRIANGLES,0,3);
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);u=use(R.star,cam);gl.uniform1f(u.px,dpr);gl.uniform3fv(u.col,[.82,.94,.97]);gl.uniform1f(u.amount,1-.6*far);gl.bindVertexArray(R.stars.o);gl.drawArrays(gl.POINTS,0,1500);
 gl.enable(gl.DEPTH_TEST);u=use(R.land,cam);const [ma,mb]=mc?[mc.a,mc.b]:[0,0];gl.uniform3fv(u.mesh,rgb(th.mesh));gl.uniform3fv(u.ground,rgb(th.floor));gl.uniform1f(u.px,Math.max(1,dpr)*1.05);gl.uniform1f(u.flatmap,far);gl.uniform2f(u.sink,-(wide<0?0:wideAt)*STEP,view.spread);gl.uniform2f(u.ends,-((mc?mc.hi:0)+.45)*STEP,-((mc?mc.lo:0)-.45)*STEP);
 const front=Math.max(cam.eye[2]+20+70*Math.abs(Math.sin(cam.yaw-YAW)),mc?mix(-1e9,-(ma-1)*STEP,far>0?1:0):-1e9),end=Math.min(cam.eye[2]-265,mc?-(mb+1)*STEP:1e9),span=PERIOD/10,q=R.ROW/10*(R.COL-1)*6;
 gl.bindVertexArray(R.ground.o);for(let c=Math.floor(-front/span);c<=Math.floor(-end/span);c++){gl.uniform1f(u.off,-Math.floor(c/10)*PERIOD);gl.drawElements(gl.TRIANGLES,q,gl.UNSIGNED_INT,mod(c,10)*q*4)}
 gl.depthMask(false);
 // the road between sessions
 u=use(R.line,cam);gl.uniform2f(u.view,cv.width,cv.height);for(let k=Math.floor(-front/PERIOD);k<=Math.floor(-end/PERIOD);k++)strokes(u,R.path,[0,0,-k*PERIOD],th.line,mix(.5,.85,far),mix(1.4,2,far),0,.0012);
}

let station=0,frame=0,dx=0;
function paint(){
  if(!gl||!R||document.hidden||!cv.clientWidth||!cv.clientHeight)return;
  W=cv.clientWidth;H=cv.clientHeight;dpr=Math.min(2,devicePixelRatio||1);
  const w=Math.round(W*dpr),h=Math.round(H*dpr);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  const z=-station*STEP;
  view.cam={...camera([centre(z)+dx,-.25,z],14,.16+dx*.034,-.105),far:0};
  scene();
}
export function fly(index,immediate=false){
  if(station===index)return;
  const start=performance.now(),from=station;
  cancelAnimationFrame(frame);
  if(!R||still()||immediate||document.hidden){station=index;paint();return}
  const loop=t=>{
    const r=clamp((t-start)/530,0,1);
    station=mix(from,index,1-(1-r)**4);
    paint();
    if(r<1&&!document.hidden)frame=requestAnimationFrame(loop);
    else station=index;
  };
  frame=requestAnimationFrame(loop);
}
export function pan(offset){dx=clamp(offset,-3,3);paint()}
export function theme(name){
  th=THEMES.find(t=>t.name===name)||THEMES[2];
  try{localStorage.setItem('look',th.name)}catch{}
  document.documentElement.dataset.look=th.name;
  paint();
}
cv.addEventListener('webglcontextlost',event=>{event.preventDefault();cv.hidden=true});
cv.addEventListener('webglcontextrestored',()=>{cv.hidden=false;location.reload()});
new ResizeObserver(paint).observe(cv);
document.addEventListener('visibilitychange',paint);
theme(th.name);
