'use strict';
// Where everything stands, worked out from the records only.
const mod=(a,n)=>((a%n)+n)%n,mix=(a,b,t)=>a+(b-a)*t,clamp=(a,b,c)=>Math.min(c,Math.max(b,a)),sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)},mix3=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const STEP=64,BEAT=5,PERIOD=STEP*BEAT,FLOOR=-5.35,SIDEWAYS=[0,-5,1,-6,3];   // the ground repeats after five sessions
const GAP=[.96,.87,1.02],TOPROW=-1.55;                                     // the lattice of helpers
const station=i=>[SIDEWAYS[mod(i,BEAT)],0,-i*STEP];
const centre=z=>{const q=-z/STEP,i=Math.floor(q);return mix(SIDEWAYS[mod(i,BEAT)],SIDEWAYS[mod(i+1,BEAT)],sm(0,1,q-i))};
function arrange(g){
 if(g.crowd){const [C,R,L]=g.crowd,per=C*R;g.helpers.forEach((b,k)=>{const c=k%C,r=(k/C|0)%R,l=k/per|0;b.slot=[(c-(C-1)/2)*GAP[0],TOPROW-r*GAP[1],.95-l*GAP[2]];
   b.sheet=l;b.flat=[(l-(L-1)/2)*(C*GAP[0]+.75)+(c-(C-1)/2)*GAP[0],TOPROW-.25-r*GAP[1],.95]});
  g.span=[C*GAP[0],R*GAP[1],L*GAP[2]]}
 // agents on their own stand beside the line of sight to the next session, never in front of it
 {const dx=SIDEWAYS[mod(g.i+1,BEAT)]-SIDEWAYS[mod(g.i,BEAT)],eye=[4.4,11.5],beside=(z,off)=>eye[0]+(dx-eye[0])*(eye[1]-z)/(eye[1]+STEP)+off;g.boxes.forEach(b=>{if(b.alone)b.p=b.alone===1?[beside(-27,6.9),-2,-27]:[beside(-38,12.2),3,-38]})}
 // Connectors, always at right angles and flat: they run at the depth of the box that stands further back,
 // and begin just behind the edge of the one in front. A dot marks each end that can be seen.
 g.wires=(g.links||[]).map(([i,j,kind])=>{const a=g.by[i],b=g.by[j],[ax,ay,az]=a.p,[bx,by,bz]=b.p,z=Math.min(az,bz),ia=az>z+.01?.22:0,ib=bz>z+.01?.22:0;let q;
  if(kind==='side'){const s=Math.sign(bx-ax),x1=ax+s*(a.s[0]/2-ia),x2=bx-s*(b.s[0]/2-ib),xm=(ax+s*a.s[0]/2+bx-s*b.s[0]/2)/2;q=[[x1,ay,z],[xm,ay,z],[xm,by,z],[x2,by,z]]}
  else if(kind==='back'){const o=Math.max(ax+a.s[0]/2,bx+b.s[0]/2)+.5,y=by-.45;q=[[ax+a.s[0]/2-ia*2.4,ay,z],[o,ay,z],[o,y,z],[bx+b.s[0]/2-ib*2.4,y,z]]}
  else{const y1=ay-a.s[1]/2,y2=by+b.s[1]/2,ym=y1-Math.min(.34,(y1-y2)*.5);q=[[ax,y1+ia,z],[ax,ym,z],[bx,ym,z],[bx,y2-ib,z]];
   // A row stands in the way: go down beside it, then along the top of the next row. All lines to that row share this way.
   const flat=g.boxes.filter(c=>c.p&&!c.slot&&!c.alone&&c!==a&&c!==b),block=flat.find(c=>Math.abs(c.p[0]-bx)<c.s[0]/2&&c.p[1]<ym&&c.p[1]>y2);
   if(block){const row=flat.filter(c=>Math.abs(c.p[1]-block.p[1])<.2),xs=Math.min(...row.map(c=>c.p[0]-c.s[0]/2))-.34,y3=y2+.34;q=[[ax,y1+ia,z],[ax,ym,z],[xs,ym,z],[xs,y3,z],[bx,y3,z],[bx,y2-ib,z]]}}
  q=q.filter((p,k)=>!k||Math.hypot(...p.map((v,m)=>v-q[k-1][m]))>.004);return{q,from:a,to:b,back:kind==='back',dots:[!ia,!ib]}});
 if(g.crowd){const a=g.by.o,top=TOPROW+.36,z=a.p[2];g.wires.push({q:[[0,a.p[1]-a.s[1]/2,z],[0,top-.02,z]],from:a,to:null,back:false,dots:[true,false]})}
 for(const w of g.wires){w.n=[0];for(let k=1;k<w.q.length;k++)w.n.push(w.n[k-1]+Math.hypot(...w.q[k].map((v,m)=>v-w.q[k-1][m])))}}
// Those that need a look stand in a short diagonal row beside the lattice: five side by side, more on top, and after five rows the next stack
const shelf=(g,k)=>{const c=k%5+(k/25|0)*5.5,r=(k%25)/5|0;return[g.span[0]/2+1.75+c*.72,TOPROW-1.5+c*.16+r*.9,1.35-c*.72]};
const settled=(g,b,spread)=>{if(!b.slot)return b.p;const p=b.out>.0005?mix3(b.slot,shelf(g,b.rank||0),b.out):b.slot;return spread>.0005&&g.i===wide?mix3(p,b.flat,spread):p};
// A box whose place has changed glides there from where it stood
const local=(g,b,spread)=>b.go<1?mix3(b.from,settled(g,b,spread),sm(0,1,b.go)):settled(g,b,spread);
let wide=-1,wideAt=0; // the session whose layers are pulled apart, and where on the road it stands
