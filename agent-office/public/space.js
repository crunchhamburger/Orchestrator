'use strict';
// Moving, opening and coming back.
let M=null;
const view={t:0,goal:0,map:0,mapOn:false,spread:0,wideOn:false,orbitOn:false,open:null,o:0,hover:null,sel:null,cam:null};
const pan=[0,0],panTo=[0,0],turn=[0,0],turnTo=[0,0],speed={t:0,map:0,spread:0,px:0,py:0,yaw:0,pitch:0};
let before=null,waiting=null,fronts=[],playing=null,sinceNear=0,settling=false,anchor=0,quality=1,drawn=1,moving=false,mouse=null,seen=[],mapCam=null,used=false,stops=[],frames=0;
let away=false,strip=0,low=0; // the window cannot be seen; the height of the white line at the top; what the bar takes at the bottom beyond its one row
const unseen=()=>away||document.hidden;
// A session has an index in the list and a place on the road. In a loop every session comes back after a full round.
const total=()=>M.S.length,firstStop=()=>M.loop?-Infinity:M.base,lastStop=()=>M.loop?Infinity:M.base+total()-1;
const indexOf=i=>M.loop?mod(i,total()):i>=M.base&&i<M.base+total()?i-M.base:-1;
const here=()=>{const i=Math.round(view.goal);return M.loop?mod(i,total()):clamp(i-M.base,0,total()-1)};
// The place of session g, the nearest one in a loop
const stationFor=g=>M.loop?Math.round((view.t-g)/total())*total()+g:g+M.base;
// In the Map every group turns to face you and grows, so that it can still be told apart
const LIFT=9; // and stands clear of the ground
const grown=()=>1+2*(view.cam?view.cam.far:0),upright=c=>rot(c.yaw*c.far,c.pitch*.75*c.far);
const worldOf=(b,i)=>{const p=local(M.S[b.g],b,view.spread),far=view.cam?view.cam.far:0;return add(station(i),far>0?add(mul(upright(view.cam),p.map(v=>v*grown())),[0,LIFT*far,0]):p)};
const pulledOut=b=>b.st==='Check failed'||!!b.failed||!!b.pulled&&b.st!=='Proved'; // a retried check stays outside until it has passed
function ranks(){for(const g of M.S){const taken=new Set(g.helpers.filter(b=>b.pulled&&pulledOut(b)).map(b=>b.rank));for(const b of g.helpers){const now=pulledOut(b);if(now&&!b.pulled){let r=0;while(taken.has(r))r++;taken.add(r);b.rank=r}b.pulled=now}}}
/* ---------- where the camera stands ---------- */
function pixels(q){drawn=q;dpr=Math.min(devicePixelRatio||1,2)*q;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr)} // empties the picture, so always draw after it
function refit(){W=innerWidth;H=innerHeight;side=W>860?clamp(W*.185,256,308):0;pixels(quality);notice();for(const g of M.S){fitOf(g);g.view=g.fit;g.wideSeen=g.wideView}mapCam=mapSlide=null;paint()}
function fitOf(g){const A=W-side,up=strip+(globalThis.officeDesk?.headroom()??(side?0:58)), // the buttons at the top lie over the picture in a small window
  team=g.boxes.filter(b=>!b.alone&&!b.slot),pts=team.flatMap(b=>cornersOf(b.p,b.s));
  if(g.crowd){const last=g.helpers.at(-1).slot,z=[g.helpers[0].slot,last],mid=z[0].map((v,k)=>k?(v+z[1][k])/2:0),size=[g.span[0],g.span[1],g.span[2]];pts.push(...cornersOf(mid,size));
   // Once there was room for some that failed, it stays until the last of them is back
   const out=g.helpers.filter(b=>b.pulled),n=g.room=out.length?Math.max(g.room||0,...out.map(b=>b.rank+1)):0,all=[...pts];for(let k=0;k<n;k++)all.push(...cornersOf(shelf(g,k),[.72,.72,.72]));
   const roomy=A>820;g.fit=frameFor(all,YAW,PITCH,[side+(roomy?.12:.04)*A,Math.max(H*.066,up),W-(roomy?.21:.05)*A,H*(roomy?.86:.74)]);
   g.wideView=frameFor([...team.flatMap(b=>cornersOf(b.p,b.s)),...g.helpers.flatMap(b=>cornersOf(b.flat,b.s))],.15,-.13,[side+.05*A,Math.max(H*.07,up),W-.05*A,H-130])}
  else g.fit=frameFor(pts,YAW,PITCH,[side+.055*A,Math.max(H*.085,up),W-.055*A,H-104]);g.fit.D=Math.max(9.5,g.fit.D)} // one or two boxes do not need the whole window
// The camera of a session that has changed steps back or closer, without a cut
const nearer=(v,t,k)=>Math.abs(v.D-t.D)+Math.hypot(...v.f.map((x,j)=>x-t.f[j]))<.004?t:{...t,D:mix(v.D,t.D,k),f:mix3(v.f,t.f,k)};
function easeIn(dt){let busy=false;const k=1-Math.exp(-dt*6);for(const g of M.S){if(g.view!==g.fit){busy=true;g.view=still()?g.fit:nearer(g.view,g.fit,k)}
  if(g.wideView&&g.wideSeen!==g.wideView){if(!g.wideSeen||still()||!view.spread)g.wideSeen=g.wideView;else{busy=true;g.wideSeen=nearer(g.wideSeen,g.wideView,k)}}}
 if(mapSlide){busy=true;const s=Math.exp(-dt*6);mapSlide=still()||!view.map||Math.abs(mapSlide.D)+Math.hypot(...mapSlide.f)<.05?null:{D:mapSlide.D*s,f:mapSlide.f.map(v=>v*s)}}return busy}
// Up to seven sessions are all in sight. A longer list slides along with you.
let ring=0;
function mapMiddle(){const n=total();if(n>7)return M.loop?view.t:clamp(view.t,M.base+3,M.base+n-4);if(M.loop&&(view.map===0||view.map===1))ring=Math.floor(Math.round(view.goal)/n)*n;return(M.loop?ring:M.base)+(n-1)/2} // the round changes only where nobody can see it: far away it looks the same
function mapRange(){const n=total(),c=mapMiddle(),h=(Math.min(n,7)-1)/2;return[Math.ceil(c-h-.999),Math.floor(c+h+.999)].map(i=>M.loop&&n>7?i:n>7?clamp(i,M.base,M.base+n-1):Math.round(clamp(i,c-h,c+h)))}
const inMap=i=>clamp(1+(Math.min(total(),7)-1)/2-Math.abs(i-mapMiddle()),0,1);
// The room that the group at place i takes on the Map, where it faces you and is three times as large. With only a few sessions a wide one would else run out of the window.
function mapBlock(i){const g=M.S[indexOf(i)];if(!g)return[];const l=g.boxes.filter(b=>!b.alone).flatMap(b=>[[b.slot||b.p,b.s],...(b.pulled?[[shelf(g,b.rank||0),b.s]]:[])]),end=(f,d)=>[0,1,2].map(k=>l.reduce((v,[p,s])=>f(v,p[k]+d*s[k]/2),-d*1e9)),lo=end(Math.min,-1),hi=end(Math.max,1),m=rot(MAPYAW,MAPPITCH*.75);
 return cornersOf(mix3(lo,hi,.5),hi.map((v,k)=>v-lo[k])).map(p=>add(add(station(i),[0,LIFT,0]),mul(m,p.map(v=>v*3))))}
const MAPYAW=1.24,MAPPITCH=-.6;
function mapView(){const c=mapMiddle(),[a,b]=mapRange();if(total()>7){if(!mapCam){const A=W-side,pts=[];for(let i=-3;i<=3;i++)for(const x of[-6,3])pts.push(...cornersOf([x,0,-i*STEP],[12,9,10]));mapCam=frameFor(pts,MAPYAW,MAPPITCH,[side+.07*A,H*.2,W-.07*A,H*.8],220)}return{...mapCam,a,b,lo:c-3,hi:c+3,f:add(mapCam.f,[0,0,-c*STEP])}}
 if(mapCam&&mapCam.a===a&&mapCam.b===b)return mapCam;const A=W-side,pts=[];for(let i=a;i<=b;i++)pts.push(...cornersOf(station(i),[12,9,10]),...mapBlock(i));if(a===b)pts.push([0,0,-(a+.6)*STEP],[0,0,-(a-.6)*STEP]);
 return mapCam={a,b,lo:a,hi:b,...frameFor(pts,MAPYAW,MAPPITCH,[side+.07*A,H*.2,W-.07*A,H*.8],220)}}
// When sessions come or go while the Map is open, it glides from where it stood to its new place. This is what is left of the way.
let mapSlide=null;const mapSeen=()=>{const q=mapView();return mapSlide?{...q,D:q.D+mapSlide.D,f:add(q.f,mapSlide.f)}:q};
const standing=i=>{const k=indexOf(i),g=M.S[k<0?clamp(i-M.base,0,total()-1):k];return{f:add(station(i),g.view.f),D:g.view.D,g}};
function look(){const i=Math.floor(view.t),f=view.t-i,a=standing(i),b=standing(i+1),s=sm(0,1,f),arc=Math.sin(Math.PI*f);
 let at=[mix(a.f[0],b.f[0],s)+arc*6.5,mix(a.f[1],b.f[1],s)+arc*4.2,mix(a.f[2],b.f[2],f)],D=mix(a.D,b.D,s),yaw=YAW,pitch=PITCH-arc*.03;
 if(view.spread>0&&wide>=0){const w=M.S[wide].wideSeen||M.S[wide].wideView,k=view.spread;at=mix3(at,add(station(wideAt),w.f),k);D=mix(D,w.D,k);yaw=mix(yaw,w.yaw,k);pitch=mix(pitch,w.pitch,k)}
 yaw+=turn[0];pitch=clamp(pitch+turn[1],-1.25,.12);const m=rot(yaw,pitch);at=add(at,mul(m,[pan[0],pan[1],0]));
 // the eye stays above the hills, and so does the first part of the way it looks
 let up=0;for(const [k,free] of[[1,1.7],[.88,1.1],[.75,.6]]){const p=add(at,mul(m,[0,0,D*k])),ground=R?Math.max(FLOOR,R.height(p[0]-centre(p[2]),p[2])):FLOOR;up=Math.max(up,ground+free-p[1])}at[1]+=up;
 let far=0;if(view.map>0){const q=mapSeen(),k=sm(0,1,view.map),d=Math.exp(mix(Math.log(D),Math.log(q.D),k));far=(d-D)/(q.D-D);at=mix3(at,q.f,far);D=d;yaw=mix(yaw,q.yaw,k);pitch=mix(pitch,q.pitch,k)}
 return{...camera(at,D,yaw,pitch),far}}
/* ---------- time ---------- */
function spring(x,v,to,w,dt){const d=x-to,e=Math.exp(-w*dt),k=(v+w*d)*dt;return[to+(d+k)*e,(v-w*k)*e]}
function toward(key,x,to,w,dt,eps=.0004){if(still())return speed[key]=0,to;const [n,v]=spring(x,speed[key],to,w,dt);if(Math.abs(n-to)<eps&&Math.abs(v)<eps*12){speed[key]=0;return to}speed[key]=v;return n}
function advance(dt){let busy=false;const go1=(key,x,to,w,eps)=>{const n=toward(key,x,to,w,dt,eps);if(n!==x)busy=true;return n};
 moving=!!grab&&grab.far>5;const was=[view.t,view.map,view.spread,...pan,...turn];view.t=go1('t',view.t,view.goal,settling?6:11,.0003);view.map=go1('map',view.map,+view.mapOn,5.6);view.spread=go1('spread',view.spread,+view.wideOn,8);
 pan[0]=go1('px',pan[0],panTo[0],10,.001);pan[1]=go1('py',pan[1],panTo[1],10,.001);turn[0]=go1('yaw',turn[0],turnTo[0],10);turn[1]=go1('pitch',turn[1],turnTo[1],10);
 if([view.t,view.map,view.spread,...pan,...turn].some((v,k)=>v!==was[k])){moving=true;view.hover=null} // what was under the pointer is not there any more
 busy=easeIn(dt)||busy;if(!view.spread&&!view.wideOn){wide=-1;if(later){const g=later;later=null;if(M.S[here()]===g&&!view.open&&!waiting&&!view.mapOn&&!reads()){const orbit=view.orbitOn,pan=[...panTo],turn=[...turnTo];setWide(true);if(orbit){view.orbitOn=true;panTo.splice(0,2,...pan);turnTo.splice(0,2,...turn);controls()}busy=true}}}
 // the exceptions leave the crowd when you arrive, one after another
 const at=Math.round(view.t),near=Math.abs(view.t-at)<.2&&Math.abs(view.goal-at)<.5,k=indexOf(at);sinceNear=near?sinceNear+dt:0;
 for(const g of M.S)if(g.crowd)for(const b of g.helpers){const to=b.pulled&&near&&g.i===k&&(still()||sinceNear>.28+b.rank*.13)?1:0;if(b.pulled&&near&&g.i===k&&!to)busy=true;
  if(b.out===to&&!b.vel)continue;if(still()||!to&&g.i!==k&&Math.abs(view.t-at)<.2){b.out=to;b.vel=0;continue}const [x,v]=spring(b.out,b.vel||0,to,7.5,dt);if(Math.abs(x-to)<.0008&&Math.abs(v)<.01){b.out=to;b.vel=0}else{b.out=x;b.vel=v}busy=true}
 // what has moved glides to its new place, and what is new comes in
 for(const g of M.S)if(g.wired<1){g.wired=still()?1:Math.min(1,g.wired+dt*2.2);busy=true}
 for(const b of M.all){if(b.go<1){b.go=still()?1:Math.min(1,b.go+dt*1.6);busy=true}if(b.age<1){b.age=still()?1:Math.min(1,b.age+dt*2.2);busy=true}
  const to=b===view.hover||b===view.sel?1:0;if(b.hot!==to){b.hot=still()||Math.abs(b.hot-to)<.02?to:mix(b.hot,to,1-Math.exp(-dt*18));busy=true}}
 for(const f of fronts){if(f.o===f.to&&!f.v)continue;if(still()){f.o=f.to;f.v=0}else{const [x,v]=spring(f.o,f.v,f.to,f.to?9.5:f.quick?17:11,dt);if(Math.abs(x-f.to)<.0012&&Math.abs(v)<.02){f.o=f.to;f.v=0}else{f.o=x;f.v=v}}busy=true}
 fronts=fronts.filter(f=>{const stay=f.to||f.o>0;if(!stay)f.free();return stay});view.o=Math.max(0,...fronts.map(f=>f.o));
 if(waiting&&Math.abs(view.t-view.goal)<.03&&view.map<.03){const b=waiting;waiting=null;unfold(b);busy=true}else if(waiting)busy=true;
 if(playing)busy=playOn(dt)||busy;
 // Far down the road the numbers grow. The ground repeats, so you can be put back to its beginning without a difference.
 if(Math.abs(view.t)>200&&view.t===view.goal){const n=M.loop?total():BEAT,k=Math.round(view.t/n)*n;view.t-=k;view.goal-=k;anchor-=k;wideAt-=k;if(!M.loop)M.base-=k;if(before)before.goal-=k;if(playing){playing.i-=k;if(playing.p)playing.p[2]+=k*STEP}for(const f of fronts)if(f.home)f.home[2]+=k*STEP;mapCam=null}
 return busy}
let raf=0,prev=0,slow=[],lost=false;
const paint=()=>{if(!raf&&!unseen()&&!lost&&M)raf=requestAnimationFrame(frame)};
function frame(now){raf=0;const gap=prev?now-prev:16;const busy=advance(clamp(gap/1000,.001,.05));prev=now;if(moving){pace(gap);if(drawn!==quality)pixels(quality)}show();if(busy)paint();else{prev=0;slow=[];rest()}}
// A slow computer gets fewer pixels while the picture moves, never fewer words. After a while of smooth flying they come back,
// each time a little later if that turns out to be too much. A picture that stands still is always sharp.
let good=0,patience=3,raised=false;
function pace(ms){slow.push(ms);if(slow.length<45)return;slow.sort((a,b)=>a-b);const m=slow[22];slow=[];if(m>26){good=0;if(quality>.6){if(raised)patience=Math.min(24,patience*2);raised=false;quality*=.8}}else if(quality<1&&m<18&&++good>=patience){good=0;raised=true;quality=Math.min(1,quality/.8+1e-9)}}
function show(){view.cam=look();if(gl){for(const e of [...fronts])if(e.old)renew(e);scene();overlay()}frames++;sidebar()}
// When nothing moves: draw the words of this session and its neighbours sharp, and let go of those that are far behind
let resting=0;function rest(){clearTimeout(resting);if(!gl)return;resting=setTimeout(()=>{if(raf||unseen()||lost)return;if(drawn<1&&!moving){pixels(1);return paint()}point();const at=Math.round(view.t);
 for(const g of M.S){const d=Math.abs(stationFor(g.i)-at);if(d>1)for(const b of g.boxes){if(d>2)drop(b,'big');if(d>8&&!view.mapOn)drop(b,'small')}}
 for(const d of[0,1,-1]){const k=indexOf(at+d);if(k<0)continue;for(const b of M.S[k].boxes)if((!b.big||b.stale)&&b.shape!=='cube'){words(b,true);return rest()}}},60)}
/* ---------- one picture ---------- */
const memo={},rgb=h=>memo[h]||(memo[h]=hex(h)),I3=[1,0,0,0,1,0,0,0,1];
function looks(b){const s=b.st;if(b.packet)return{face:th.hero,sheen:th.hero,edge:'#ffffff',lit:1,inner:0,ew:1};
 if(b.shape==='cube'||b.cube){if(s==='Working')return{face:WARM,sheen:WARM,edge:WARM,lit:1,inner:0,ew:1.1};if(s==='Check failed')return{face:'#1c1518',sheen:'#4a2c2e',edge:BAD,lit:0,inner:1,ew:2.1};if(s==='Proved')return{face:th.face,sheen:th.sheen,edge:GOOD,lit:0,inner:.45,ew:1.7};return{face:th.face,sheen:th.sheen,edge:th.edge,lit:0,inner:0,ew:1}}
 if(strong(b))return{face:NEED,sheen:NEED,edge:NEED,lit:1,inner:0,ew:1.4};
 const e=s==='Check failed'?BAD:s==='Proved'?GOOD:b.id==='o'||b.id==='r'||b.id==='s'?th.hero:s==='Working'?'#ffab4a':th.edge;return{face:th.face,sheen:th.sheen,edge:e,lit:0,inner:s==='Check failed'?.7:.1,ew:b.id==='o'||b.id==='r'?1.7:1.35}}
function use(p,cam){gl.useProgram(p.p);const u=p.u;if(u.V)gl.uniformMatrix3fv(u.V,false,cam.m);if(u.eye)gl.uniform3fv(u.eye,cam.eye);if(u.P)gl.uniform4fv(u.P,cam.P);if(u.drop)gl.uniform1f(u.drop,DROP*(1-cam.far));if(u.haze)gl.uniform4fv(u.haze,cam.haze);
 if(u.top){gl.uniform3fv(u.top,rgb(th.top));gl.uniform3fv(u.low,rgb(th.low));gl.uniform3fv(u.glow,rgb(th.glow))}return u}
function box(u,b,at,m,sc,o={}){const l=looks(b),g=R.geo(b),t=o.tex===undefined?o.words===0||b.shape==='cube'?null:words(b,o.near&&(b.big||o.budget.n-->0)):o.tex;gl.uniformMatrix3fv(u.M,false,m);gl.uniform3fv(u.at,at);gl.uniform1f(u.sc,sc);gl.uniform3fv(u.size,b.s);gl.uniform1f(u.rad,R.radius(b));
 gl.uniform3fv(u.face,rgb(l.face));gl.uniform3fv(u.sheen,rgb(l.sheen));gl.uniform3fv(u.edge,rgb(o.edge||l.edge));gl.uniform4f(u.look,l.lit,l.inner,o.fog??1,0);gl.uniform1f(u.ew,l.ew*Math.max(1,dpr));gl.uniform1f(u.alpha,o.alpha??1);gl.uniform1f(u.ghost,o.ghost||0);gl.uniform1f(u.hot,b.hot||0);
 const n=b.shape==='cube'&&b.n&&b.n<=NUMBERS?o.num||0:0;gl.uniform1f(u.numA,n);gl.uniform1f(u.text,t?o.words??1:0);if(n){gl.uniform4f(u.num,((b.n-1)%CELL[0])/CELL[0],((b.n-1)/CELL[0]|0)/CELL[1],1/CELL[0],1/CELL[1]);gl.bindTexture(gl.TEXTURE_2D,atlas)}else if(t)gl.bindTexture(gl.TEXTURE_2D,t);
 gl.bindVertexArray(g.o);gl.drawElements(gl.TRIANGLES,g.n,gl.UNSIGNED_SHORT,0)}
function strokes(u,geo,at,color,alpha,w,dash=0,lift=.0006){gl.uniform3fv(u.at,at);gl.uniform4f(u.col,...rgb(color),alpha);gl.uniform1f(u.wide,w*Math.max(1,dpr));gl.uniform1f(u.dash,dash);gl.uniform1f(u.lift,lift);gl.bindVertexArray(geo.o);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,geo.n)}
function dot(u,at,size,color,alpha,hard=1,flat=0,px=0){gl.uniform3fv(u.at,at);gl.uniform2fv(u.size,size);gl.uniform4f(u.col,...rgb(color),alpha);gl.uniform1f(u.hard,hard);gl.uniform1f(u.flat_,flat);gl.uniform1f(u.px,px*2*TV/H);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
function scene(){const cam=view.cam,far=cam.far,mc=far>0?mapSeen():null,big=mc?mc.D:0;cam.haze=[mix(24,big*1.15,far),mix(190,big*2.6,far),mix(95,big*1.6,far),mix(215,big*3.2,far)];
 gl.viewport(0,0,cv.width,cv.height);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
 let u=use(R.sky,cam);gl.uniform3fv(u.veil,rgb(th.veil));gl.uniform1f(u.amount,.9);gl.bindTexture(gl.TEXTURE_2D,R.cloud);gl.bindVertexArray(R.none);gl.drawArrays(gl.TRIANGLES,0,3);
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);u=use(R.star,cam);gl.uniform1f(u.px,dpr);gl.uniform3fv(u.col,[.82,.94,.97]);gl.uniform1f(u.amount,1-.6*far);gl.bindVertexArray(R.stars.o);gl.drawArrays(gl.POINTS,0,1500);
 gl.enable(gl.DEPTH_TEST);u=use(R.land,cam);const [ma,mb]=mc?[mc.a,mc.b]:[0,0];gl.uniform3fv(u.mesh,rgb(th.mesh));gl.uniform3fv(u.ground,rgb(th.floor));gl.uniform1f(u.px,Math.max(1,dpr)*1.05);gl.uniform1f(u.flatmap,far);gl.uniform2f(u.sink,-(wide<0?0:wideAt)*STEP,view.spread);gl.uniform2f(u.ends,-((mc?mc.hi:0)+.45)*STEP,-((mc?mc.lo:0)-.45)*STEP);
 const front=Math.max(cam.eye[2]+20+70*Math.abs(Math.sin(cam.yaw-YAW)),mc?mix(-1e9,-(ma-1)*STEP,far>0?1:0):-1e9),end=Math.min(cam.eye[2]-265,mc?-(mb+1)*STEP:1e9),span=PERIOD/10,q=R.ROW/10*(R.COL-1)*6;
 gl.bindVertexArray(R.ground.o);for(let c=Math.floor(-front/span);c<=Math.floor(-end/span);c++){gl.uniform1f(u.off,-Math.floor(c/10)*PERIOD);gl.drawElements(gl.TRIANGLES,q,gl.UNSIGNED_INT,mod(c,10)*q*4)}
 gl.depthMask(false);
 // the road between sessions
 u=use(R.line,cam);gl.uniform2f(u.view,cv.width,cv.height);for(let k=Math.floor(-front/PERIOD);k<=Math.floor(-end/PERIOD);k++)strokes(u,R.path,[0,0,-k*PERIOD],th.line,mix(.5,.85,far),mix(1.4,2,far),0,.0012);
 // what is in sight
 const s0=Math.min(Math.floor(view.t)-1,mc?ma:1e9),s1=Math.max(Math.floor(view.t)+3,mc?mb:-1e9),list=[],held=new Set(fronts.map(f=>f.b));stops=[];
 for(let i=s0;i<=s1;i++){const k=indexOf(i);if(k<0)continue;const g=M.S[k],ahead=i-view.t,show=mix((1-sm(2.05,2.7,ahead))*(1-sm(.12,.34,-ahead)),mc?inMap(i):0,sm(.02,.35,far));if(show<.01)continue;stops.push(i);
  for(const b of g.boxes){const at=bent(worldOf(b,i),cam),d=-inv(cam.m,at.map((v,j)=>v-cam.eye[j]))[2];if(d<.6||d>lerpFar(far,big))continue;const a=show*sm(1.6,4.6,d-b.s[2]/2)*mix(1-sm(170,215,d),1,far)*(b.age<1?sm(0,1,b.age):1);if(a>.01)list.push({b,at,d,a:b.alone?a*(1-sm(.1,.5,far)):a,i,w:Math.max(far,b.alone?1-sm(.45,.95,ahead):1-sm(.5,.92,ahead)),near:Math.abs(ahead)<.95&&far<.5})}}
 u=use(R.spot,cam);gl.bindVertexArray(R.none);gl.disable(gl.DEPTH_TEST);
 for(const i of stops){const k=indexOf(i),g=M.S[k],s=station(i),d=Math.abs(i-view.t);
  if(g.crowd&&d<1.2&&far<.6){const a=(1-sm(.5,1.2,d))*(1-far);dot(u,add(s,[0,FLOOR+.06,0]),[4.6,3.6],'#000000',.62*a,0,1);const low=TOPROW-(g.crowd[1]-1)*GAP[1];
   for(const b of g.helpers){const up=(local(g,b,view.spread)[1]-low)/GAP[1];if(held.has(b))continue;const lit=b.st==='Working'?.42:b.pulled&&b.out>.02?.7*b.out:0;if(!lit||up>1.9)continue;const p=worldOf(b,i);dot(u,[p[0],b.st==='Working'?2*(FLOOR+.42)-p[1]:p[1]-1.95,p[2]],[.7,1.15],b.st==='Working'?WARM:BAD,.72*lit*a*Math.max(0,1-up*.5),0)}}}
 gl.enable(gl.DEPTH_TEST);
 for(const i of stops){const z=-i*STEP,p=R.trail(z-0);const cur=Math.abs(i-view.goal)<.5,seenDot=mix(sm(.35,.8,Math.abs(i-view.t)),1,far);if(seenDot>.02)dot(u,p,[.13,.13],th.hero,.95*seenDot,1,0,mix(2.6,4.5,far));if(cur&&far>.02)dot(u,p,[.1,.1],th.hero,far,2,0,11);for(const b of M.S[indexOf(i)].boxes)if(b.alone&&far<.6)dot(u,R.trail(z+b.p[2]),[.09,.09],th.hero,.8*(1-far),1,0,2)}
 gl.depthMask(true);
 u=use(R.solid,cam);gl.uniform1i(u.tex,0);list.sort((a,b)=>a.d-b.d);seen=list;const stand=far>0?upright(cam):I3,big1=grown(),facing=(b,at)=>b.shape==='cyl'?rot(Math.atan2(cam.eye[0]-at[0],cam.eye[2]-at[2]),0):stand,budget={n:still()?99:2};
 for(const e of list)if(e.a>.995&&!held.has(e.b))box(u,e.b,e.at,facing(e.b,e.at),big1,{near:e.near,words:e.w,budget,fog:.8,num:e.b.pulled&&e.b.st!=='Working'?Math.max(e.b.out*.95,view.spread):e.i===wideAt?view.spread:0});
 // connectors, gaps and tethers
 gl.depthMask(false);u=use(R.line,cam);gl.uniform2f(u.view,cv.width,cv.height);const ends=[];
 for(const i of stops){const g=M.S[indexOf(i)],s=station(i),d=Math.abs(i-view.t);if(d>.95&&far<.02)continue;g.lines||(g.lines=[R.segs(g.wires.filter(w=>!w.back)),g.wires.some(w=>w.back)?R.segs(g.wires.filter(w=>w.back)):null]);const a=.92*(1-far)*(1-sm(.45,.95,i-view.t))*(1-sm(.12,.34,view.t-i))*(g.wired<1?sm(.3,1,g.wired):1);if(a<.02)continue;
  const thin=mix(1,.42,sm(.35,1,d));strokes(u,g.lines[0],s,th.line,a*mix(1,.6,sm(.35,1,d)),1.6*thin);if(g.lines[1])strokes(u,g.lines[1],s,th.line,a*.8*thin,1.4*thin,3.1);if(d<.9)for(const w of g.wires){if(w.dots[0])ends.push([add(s,w.q[0]),a]);if(w.dots[1])ends.push([add(s,w.q.at(-1)),a])}
  if(g.crowd&&d<1){const out=g.helpers.filter(b=>b.out>.01&&view.spread<.98);if(out.length){const v=[];for(const b of out){const p=mix3(b.slot,b.flat,view.spread),q=local(g,b,view.spread);v.push(...p,q[0]-.36,q[1],q[2],0,1)}gl.bindVertexArray(R.loose.o);gl.bindBuffer(gl.ARRAY_BUFFER,R.loose.b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.DYNAMIC_DRAW);const o=out[0].out*(1-view.spread)*(1-far);R.loose.n=out.length;
    strokes(u,R.loose,s,'#ffd8d2',.85*o,1.15)}}}
 u=use(R.spot,cam);gl.bindVertexArray(R.none);for(const [p,a] of ends)dot(u,p,[.052,.052],th.hero,a,1,0,2);
 gl.depthMask(true);u=use(R.solid,cam);
 for(const {b,i,d,a} of list)if(b.slot&&b.out>.02&&view.spread<.98){gl.depthMask(false);box(u,b,add(station(i),b.slot),I3,1,{ghost:1,alpha:a*.42*b.out*(1-view.spread),fog:.8,edge:BAD});gl.depthMask(true)}
 for(const e of [...list].reverse())if(e.a<=.995&&!held.has(e.b))box(u,e.b,e.at,facing(e.b,e.at),big1,{near:e.near,words:e.w,budget,alpha:e.a,fog:.8,num:e.i===wideAt?view.spread:0});
 if(budget.n<0)paint();
 if(playing&&playing.p&&far<.3){box(u,PACKET,playing.p,rot(.6+playing.s*2,.4),1,{tex:null,fog:.5});u=use(R.spot,cam);gl.bindVertexArray(R.none);gl.depthMask(false);dot(u,playing.p,[.34,.34],th.hero,.35,0);gl.depthMask(true)}
 if(fronts.length)unfolded(cam)}
const lerpFar=(far,big)=>mix(215,big*4,far);
/* ---------- a box that is open: it comes to the front and its four plates fold out ---------- */
function forward(b){const small=b.s[0]<1,px=Math.min(330,170*Math.max(1,dpr)),f=small?{...b,cube:true,shape:'slab',s:[2.35,2.35,1.1],hot:0}:b.whole?{...b,hot:0,line:b.whole,s:[4.9,Math.max(b.s[1],tallFor(b.whole,4.9,px)),b.s[2]]}:{...b,hot:0,s:[...b.s]};
 f.big=small?sheet(2.35,2.35,px,T=>{const lit=b.st==='Working',ink=lit?'#1d0c00':INK;const y=T.say(b.t,.24,.52,1.9,.31,600,ink);T.say(b.page||b.line,.24,y+.02,1.9,.215,500,ink,1.25);T.say(b.st,.24,2.12,2,.185,600,lit?ink:toneOf(b.st));T.say(b.who,2.11,2.12,1,.185,400,lit?ink:MUTE,1,'right')}):label(f,px);
 const plates=HEADS.map((_,i)=>({shape:'slab',s:[PW,PH,.14],st:'',id:'plate'+i,tex:plate(b,i,px),edge:i===1&&b.st?toneOf(b.st):i===3?th.acc:th.edge}));
 const e={b,f,plates,o:0,v:0,to:1};e.free=()=>{gl.deleteTexture(f.big);plates.forEach(p=>gl.deleteTexture(p.tex))};return e}
// The same open box with its new facts. It stays where it is.
function renew(e){e.old=false;if(!e.to)return;const n=forward(e.b);e.free();e.f=n.f;e.plates=n.plates;e.free=n.free}
let reading=null; // the part of the window that the open box covers
function unfolded(cam){gl.disable(gl.DEPTH_TEST);let u=use(R.dim,cam);gl.uniform4f(u.col,...rgb(th.top),.84*sm(0,1,view.o));gl.bindVertexArray(R.none);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);
 u=use(R.solid,cam);
 // An open box stands beside the activity when there is room for both. One that closes keeps the layout that it had, although the activity is gone.
 for(const e of [...fronts].sort((a,b)=>a.o-b.o)){if(e.to){e.room=logOn&&W-side>740?396:0;e.low=low}const room=e.room||0,low_=e.low||0,A=W-side-room,narrow=A<760,reserve=e.b.assigned?(side?52:55):0,aside=-room*TV*5/H,{b,f,plates,o}=e,bw=f.s[0],gap=.5,D=5,plan=cols=>{const rows=4/cols,tw=cols*PW+(cols-1)*PG,th_=rows*PH+(rows-1)*PG,wide_=narrow?Math.max(bw,tw):bw+gap+tw,tall=narrow?f.s[1]+gap+th_:Math.max(th_,f.s[1]);return{cols,th_,wide_,tall,s:1/Math.max(wide_/(2*TV*D*A/H*.92),tall/(2*TV*D*Math.max(120,H-150-low_-strip-reserve)/H*.98))}},one=plan(1),two=plan(2),{cols,th_,wide_,tall,s}=narrow&&one.s>two.s?one:two, // whatever makes the words larger
   lift=(.055+(low_-strip-reserve)/2/H)*2*TV*D;
  const put=(x,y,z=0)=>add(cam.eye,mul(cam.m,[x*s+aside,y*s+lift,-D+z*s])),home=e.home||worldOf(b,stationFor(b.g)),k0=b.s[0]/bw,m=rot(cam.yaw*o,cam.pitch*o),x0=narrow?0:-wide_/2+bw/2,y0=narrow?tall/2-f.s[1]/2:0,at=mix3(home,put(x0,y0,-f.s[2]/2),o),now=mix(k0,s,o),part=k=>{const s=.4+k*.045;return clamp((o-s)/(1-s),0,1)}; // the box sets off first, then the plates slide out from behind it and travel with it
  const px=H/(2*TV*D)*s,cx=(W-room+side)/2,cy=H/2-lift*H/(2*TV*D);if(e.to)reading=[cx-wide_/2*px-8,cy-tall/2*px-8,cx+wide_/2*px+8,cy+tall/2*px+8];
  plates.forEach((p,i)=>{const t=part(i+1);if(t<.02)return;const c=i%cols,r=i/cols|0,x=narrow?(c-(cols-1)/2)*(PW+PG):x0+bw/2+gap+PW/2+c*(PW+PG),y=(narrow?tall/2-f.s[1]-gap-PH/2:th_/2-PH/2)-r*(PH+PG);const q=add(at,mul(m,[(x-x0)*t*now,(y-y0)*t*now,(f.s[2]/2-(f.s[2]+.4)*(1-t))*now]));gl.depthMask(true);box(u,p,q,mulM(m,flip((1-t)*(narrow?0:.7))),now*mix(.55,1,t),{tex:p.tex,edge:p.edge,alpha:sm(.05,.55,t)*(e.quick&&!e.to?o:1),fog:0})});
  // a box that grew taller for its words starts at the height that it has in the picture
  const up=mix(b.s[1]/(f.s[1]*k0),1,o),stand=f.shape==='cyl'?rot(mix(Math.atan2(cam.eye[0]-home[0],cam.eye[2]-home[2]),cam.yaw,o),cam.pitch*o):m;
  box(u,f,at,up===1?stand:stand.map((v,j)=>j>2&&j<6?v*up:v),now,{tex:f.big,fog:0,alpha:e.quick&&!e.to?sm(.0,.5,o):1})}}
const flip=a=>rot(-a,0),mulM=(a,b)=>[0,3,6].flatMap(c=>mul(a,[b[c],b[c+1],b[c+2]]));
/* ---------- choosing, opening, closing ---------- */
const say=s=>{$('say').textContent=s},snapshot=()=>({goal:Math.round(view.goal),pan:[...panTo],turn:[...turnTo],wideOn:view.wideOn,wide:M.S[wide]||null,orbitOn:view.orbitOn,mapOn:view.mapOn,sel:view.sel});
const nameOf=b=>b.page?b.t+', '+b.page:b.t,inOrder=g=>[...g.boxes.filter(b=>!b.alone),...g.boxes.filter(b=>b.alone)];
// The boxes that Previous and Next go through, and whether these are all boxes or all helpers of a session, so that new ones join in
let steps=[],whole='',tour=[]; // tour: the sessions of the round through what needs a look
// The narrow sidebar goes away. If the keyboard was in it, the picture gets it back.
function putAway(){const l=document.body.classList;if(!l.contains('menu'))return;const had=!side&&document.activeElement?.closest('aside');l.remove('menu');if(had)cv.focus({preventScroll:true})}
// Spoken parts, each with one stop at its end
const spoken=(...l)=>l.filter(Boolean).map(s=>/[.?!…。？！]”?$/.test(s)?s:s+'.').join(' ');
const tell=b=>say(spoken(nameOf(b),b.who,b.st,...HEADS.map((h,i)=>headOf(b,i)+': '+(i===2&&b.steps?b.steps.steps.map((s,k)=>'step '+(k+1)+', '+s+(k===b.steps.bad?' (wrong step)':'')).join('; '):b.d[i].replaceAll('\n',' ')))));
function unfold(b){pushed=0;const quick=fronts.some(f=>f.to);for(const f of fronts)if(f.to){f.to=0;f.quick=quick}view.open=b;view.hover=null;if(gl){const e=forward(b);if(quick)e.o=.12;fronts.push(e)}
 tell(b);controls();paint()}
const reads=()=>!$('text').hidden; // the text view is open, so choices lead to the text
// A choice ends the scrolling that came just before it
function halt(){if(!quiet)return;clearTimeout(quiet);quiet=0;view.goal=anchor=clamp(Math.round(view.goal),firstStop(),lastStop());settling=true}
function visit(b,list){if(!b||M.blank)return;putAway();if(reads())return textTo(b.g,b);halt();stopPlay();if(view.open===b&&!list)return;before||(before=snapshot());if(list!==steps)whole=!list?'all':list===M.S[b.g].helpers?'crowd':'';steps=list||inOrder(M.S[b.g]);
 const there=stationFor(b.g);if(Math.round(view.goal)!==there||view.mapOn||view.map>.03){fold();view.mapOn=false;view.goal=there;settling=true;panTo.fill(0);turnTo.fill(0);view.wideOn=false;view.orbitOn=false;waiting=b;controls();paint()}else unfold(b)}
function fold(){for(const f of fronts){f.to=0;f.quick=false}view.open=null;waiting=null}
function shut(words='Closed'){if(!view.open&&!waiting&&!before)return;fold();const s=before;before=null;if(s){view.goal=anchor=M.loop?s.goal+Math.round((view.t-s.goal)/total())*total():s.goal;settling=true;panTo.splice(0,2,...s.pan);turnTo.splice(0,2,...s.turn);view.wideOn=s.wideOn;if(s.wideOn){wide=s.wide.i;wideAt=view.goal}view.orbitOn=s.orbitOn;view.mapOn=s.mapOn;view.sel=s.sel}say(words);controls();paint()}
function step(d){const b=view.open||waiting;if(!b||steps.length<2)return;let k=steps.indexOf(b)+d;
 // In the round of what needs a look, a session that you have dealt with is left out as soon as you go on
 if(whole==='look'){const best=new Map(toCheck().map(b=>[M.S[b.g].id,b])),from=M.S[b.g].id,l=tour.filter(id=>best.has(id)||id===from),to=l[mod(l.indexOf(from)+d,l.length)];if(to===from)return;tour=l.filter(id=>best.has(id));steps=tour.map(id=>best.get(id));k=tour.indexOf(to)}
 visit(steps[mod(k,steps.length)],steps)}
function leave(){halt();fold();before=null;stopPlay()}
function go(i){leave();view.goal=stationFor(M.loop?mod(i,total()):clamp(i,0,total()-1));anchor=view.goal;settling=true;view.mapOn=false;home();used=true;hint('');const g=M.S[here()];say(spoken(g.name,g.note));putAway();controls();paint()}
function home(){later=null;panTo.fill(0);turnTo.fill(0);view.wideOn=false;view.orbitOn=false;view.sel=null}
function recenter(){if(view.mapOn)return;leave();home();controls();paint()}
function setMap(on){if(view.mapOn===on||M.blank)return;leave();home();view.mapOn=on;view.goal=Math.round(view.goal);anchor=view.goal;settling=true;hint(on?'Pick a session to fly there':'');say(on?'Map of all sessions':M.S[here()].name);controls();paint()}
// While another crowd still closes, this one waits for it: both at once would share one state, and the picture would jump
let later=null;
function setWide(on){const g=M.S[here()];if(reads())return textTo(g.i);if(on&&!g.crowd)return;leave();later=null;if(on&&view.spread>0&&wide>=0&&wide!==g.i){later=g;view.wideOn=view.mapOn=false;hint('');controls();paint();return}view.mapOn=false;panTo.fill(0);turnTo.fill(0);view.orbitOn=false;view.wideOn=on;if(on){wide=g.i;wideAt=Math.round(view.goal)}hint(on?'Every helper has its number. Click one to open it':'');controls();paint()}
function setOrbit(on){if(view.mapOn||M.blank)return;leave();view.orbitOn=on;hint(on?'Drag to look around this session':'');controls();paint()}
let hinting=0;function hint(s,ms=4200){const h=$('hint');clearTimeout(hinting);if(s){h.textContent=s;h.style.opacity=1;hinting=setTimeout(()=>h.style.opacity=0,ms)}else h.style.opacity=0}
// What needs a look: each session once, with the box that matters most in it. A scheduled job has nobody who waits for its proof,
// so its unproved work is not counted here.
function toCheck(){const rank={'Needs you':0,'Check failed':1,'Not proved':2},best=new Map;for(const b of M.all)if(b.st in rank&&!M.S[b.g].reportOnly&&(b.st!=='Needs you'||calls(b)||b.assigned)&&!(b.st==='Not proved'&&M.S[b.g].daily)){const a=best.get(b.g);if(!a||rank[b.st]<rank[a.st])best.set(b.g,b)}return[...best.values()].sort((a,b)=>rank[a.st]-rank[b.st]||a.g-b.g)}
/* ---------- a simulated handoff, only when asked for ---------- */
const PACKET={shape:'cube',s:[.2,.2,.2],packet:true,st:''};
function play(){if(playing)return stopPlay();if(view.mapOn)setMap(false);leave();const g=M.S[here()],turnOf=w=>w.to&&w.to.id==='p'?2:w.back?1:0,w=[...g.wires].sort((a,b)=>turnOf(a)-turnOf(b));if(!w.length)return hint('Nothing is handed over in this session');playing={g,i:Math.round(view.goal),w,k:-1,s:0,len:0,p:null};controls();paint()}
function stopPlay(){if(!playing)return;playing=null;hint('');controls()}
function playOn(dt){const q=playing;if(Math.round(view.goal)!==q.i)return stopPlay(),true;if(q.k<0||q.s>=q.len+.35){q.k++;q.s=0;if(q.k>=q.w.length){playing=null;hint('End of the simulation');controls();return true}const w=q.w[q.k];q.len=clamp(w.n.at(-1)/5.5,.5,1.3);hint('Simulation: '+w.from.t+' to '+(w.to?w.to.t:'the helpers'),9e3)}
 q.s+=dt;const w=q.w[q.k],x=sm(0,1,q.s/q.len)*w.n.at(-1);let j=0;while(j<w.n.length-2&&w.n[j+1]<x)j++;q.p=still()?add(station(q.i),w.q.at(-1)):add(station(q.i),mix3(w.q[j],w.q[j+1],(x-w.n[j])/(w.n[j+1]-w.n[j]||1)));return true}
/* ---------- pointer, wheel and keys ---------- */
function hit(x,y){const c=view.cam;if(!c||view.open||M.blank)return null;const d=mul(c.m,[((x/W*2-1)-c.P[2])/c.P[0],(1-y/H*2)/c.P[1],-1]);let best=null,far=1e9;for(const e of seen){if(e.a<.5)continue;let a=0,z=1e9;for(let k=0;k<3;k++){const h=e.b.s[k]/2,p=(e.at[k]-h-c.eye[k])/d[k],q=(e.at[k]+h-c.eye[k])/d[k];a=Math.max(a,Math.min(p,q));z=Math.min(z,Math.max(p,q))}if(a<=z&&a<far){far=a;best=e}}return best}
// On the Map the boxes face you, so a flat test is enough. Beside them, the place on the road counts too.
function mapHit(x,y){const c=view.cam;if(!c)return-1;for(const e of seen){if(e.a<.5)continue;const p=toScreen(e.at,c),k=grown()*H/(4*TV*p[2]);if(p[2]>0&&Math.abs(x-p[0])<=e.b.s[0]*k&&Math.abs(y-p[1])<=e.b.s[1]*k)return e.b.g}
 let best=-1,near=70;for(const i of stops){const p=toScreen(station(i),view.cam),d=Math.hypot(p[0]-x,p[1]-y);if(d<near){near=d;best=i}}return best<0?-1:indexOf(best)}
let grab=null,acted=-1e9; // when a click last opened something: the second half of a double-click must not close it again
cv.onpointerdown=e=>{if(e.button||e.ctrlKey||grab)return; // Control and a click ask for a menu
 const over=!$('looks').hidden||!side&&document.body.classList.contains('menu');menu(false);putAway();if(over)return; // this click only puts a menu away
 grab={id:e.pointerId,x:e.clientX,y:e.clientY,far:0,pan:[...panTo],turn:[...turnTo],spin:view.orbitOn||e.shiftKey};cv.setPointerCapture(e.pointerId)};
// What is under the pointer, also when the picture moved and the pointer did not
function point(){if(!mouse||grab)return;const h=view.mapOn||view.open?null:hit(...mouse)?.b||null;cv.classList.toggle('over',!!h||view.mapOn&&mapHit(...mouse)>=0);if(h!==view.hover){view.hover=h;paint()}}
cv.onpointermove=e=>{mouse=[e.clientX,e.clientY];if(!grab)return point();
 if(e.pointerId!==grab.id)return;const x=e.clientX-grab.x,y=e.clientY-grab.y;grab.far=Math.max(grab.far,Math.hypot(x,y));if(grab.far<=5||view.open||view.mapOn)return;document.body.dataset.drag=1;cv.classList.add('drag');view.hover=null;
 if(grab.spin){turnTo[0]=turn[0]=clamp(grab.turn[0]-x*.0055,-1.35,1.2);turnTo[1]=turn[1]=clamp(grab.turn[1]-y*.0045,-.95,.3)}else{const k=2*TV*view.cam.D/H;panTo[0]=pan[0]=clamp(grab.pan[0]-x*k,-13,13);panTo[1]=pan[1]=clamp(grab.pan[1]+y*k,-7,7)}paint()};
function drop_(){grab=null;paint();cv.classList.remove('drag');delete document.body.dataset.drag}
cv.onpointerup=e=>{const g=grab;if(!g||e.pointerId!==g.id)return;drop_();if(g.far>5||e.timeStamp-acted<400)return;const x=e.clientX,y=e.clientY;
 if(view.open){const r=reading;if(!r||x<r[0]||x>r[2]||y<r[1]||y>r[3])shut();return}if(view.mapOn){const k=mapHit(x,y);if(k>=0){acted=e.timeStamp;go(k)}return}
 const h=hit(x,y);if(!h)return;acted=e.timeStamp;if(h.i!==Math.round(view.goal))return go(h.b.g);visit(h.b,h.b.pulled?M.S[h.b.g].helpers.filter(b=>b.pulled):h.b.slot?M.S[h.b.g].helpers:undefined)};
cv.onpointercancel=drop_;cv.onpointerleave=()=>{mouse=null;if(view.hover&&!grab){view.hover=null;paint()}};
let quiet=0,pushed=0,push=0,pinch=0;
function travel(px){if(settling||!quiet)anchor=Math.round(view.goal);settling=false;view.goal=clamp(view.goal+clamp(px/640,-.6,.6),firstStop()-.1,lastStop()+.1);
 clearTimeout(quiet);quiet=setTimeout(()=>{quiet=0;const d=view.goal-anchor;view.goal=clamp(Math.abs(d)<.13?anchor:d>0?Math.max(anchor+1,Math.round(view.goal)):Math.min(anchor-1,Math.round(view.goal)),firstStop(),lastStop());anchor=view.goal;settling=true;const g=M.S[here()];say(spoken(g.name,g.note));controls();paint()},130)}
addEventListener('wheel',e=>{if(reads()||e.target.closest?.('#text,#looks,#log')||e.target.closest?.('nav')&&$('list').scrollHeight>$('list').clientHeight+1)return;e.preventDefault();const u=e.deltaMode===1?17:e.deltaMode===2?H:1,dx=e.deltaX*u,dy=e.deltaY*u;
 if(e.ctrlKey){pinch+=dy;if(pinch>26){setMap(true);pinch=0}else if(pinch<-26){setMap(false);pinch=0}return}  // pinch out for the Map, pinch in to land
 if(view.open||waiting){pushed+=Math.abs(dy);clearTimeout(push);push=setTimeout(()=>pushed=0,200);if(pushed<90)return;leave()}pushed=0;
 if(Math.abs(dx)>Math.abs(dy)*1.3){if(!view.mapOn){panTo[0]=clamp(panTo[0]+dx*2*TV*view.cam.D/H,-13,13);paint()}return}
 if(!used){used=true;hint('')}if(playing)stopPlay();if(view.wideOn||view.orbitOn||panTo[0]||panTo[1]||turnTo[0]||turnTo[1])home();travel(dy);controls();paint()},{passive:false});
addEventListener('gesturestart',e=>e.preventDefault());addEventListener('gesturechange',e=>{e.preventDefault();if(reads())return;if(e.scale<.8)setMap(true);else if(e.scale>1.25)setMap(false)});
function walk(d){if(M.blank)return;const l=inOrder(M.S[here()]);view.sel=l[mod(view.sel&&view.sel.g===here()?l.indexOf(view.sel)+d:d>0?0:-1,l.length)];say([nameOf(view.sel),view.sel.who,view.sel.st].filter(Boolean).join(', ')+'. Press Enter to open.');paint()}
function move(d){const to=Math.round(view.goal)+d;if(to<firstStop()||to>lastStop())return say(d<0?'This is the newest session':'This is the oldest session');const m=view.mapOn;leave();home();view.goal=anchor=to;settling=true;view.mapOn=m;const g=M.S[here()];say(spoken(g.name,g.note));used=true;hint('');controls();paint()}
addEventListener('keydown',e=>{if(e.altKey||e.metaKey||e.ctrlKey||!$('text').hidden)return;const k=e.key,on=document.activeElement,button=on&&on.tagName==='BUTTON';
 if(on&&on.closest('#log')&&/^(Arrow|Page|Home|End)/.test(k))return; // the activity scrolls by itself
 // while a box still closes, a second Escape has nothing more to do
 if(k==='Escape'&&$('looks').hidden&&(side||!document.body.classList.contains('menu'))&&(e.repeat||fronts.length&&!view.open&&!waiting)){e.preventDefault();return}
 if(button&&/^(Arrow|Page)/.test(k)&&$('looks').hidden&&!view.open&&!waiting)cv.focus({preventScroll:true}); // so that Enter opens what the arrows chose
 if(k==='Escape'){if(!$('looks').hidden){menu(false);$('look').focus()}else if(!side&&document.body.classList.contains('menu')){putAway();$('menu').focus()}else if(!$('log').hidden)activity(false);else if(view.open||waiting)shut();else if(view.mapOn)setMap(false);else if(playing)stopPlay();else recenter()}
 else if(!$('looks').hidden&&(k==='ArrowDown'||k==='ArrowUp')){const l=[...$('looks').children];l[mod(l.indexOf(on)+(k==='ArrowDown'?1:-1),l.length)].focus()}
 else if(k==='ArrowDown'||k==='PageDown')move(1);else if(k==='ArrowUp'||k==='PageUp')move(-1);
 else if(k==='ArrowRight'||k==='ArrowLeft'){const d=k==='ArrowRight'?1:-1;view.open||waiting?step(d):view.mapOn?move(d):walk(d)}
 else if(k==='Enter'&&!button&&view.mapOn)setMap(false);else if(k==='Enter'&&!button&&view.sel&&!view.open)visit(view.sel);
 else if(k==='m')setMap(!view.mapOn);else if(k==='o')setOrbit(!view.orbitOn);else if(k==='e')setWide(!view.wideOn);else if(k==='r')recenter();else if(k==='n')$('todo').click();else if(k==='l')textView(true);else return;e.preventDefault()});
addEventListener('resize',()=>{if(M){refit();controls()}});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>paint());
