'use strict';
// The HTML on top of the picture: the review control, the tip, the names of the layers, the pins of the Map.
// Places only: numbers in, numbers out, nothing from the page. A rect is [left, top, right, bottom].
const PLACE=(()=>{
 const E=.01,grow=(r,a)=>[r[0]-a,r[1]-a,r[2]+a,r[3]+a],hits=(a,b)=>a[0]+E<b[2]&&b[0]+E<a[2]&&a[1]+E<b[3]&&b[1]+E<a[3],inside=(r,a)=>r[0]>=a[0]-E&&r[1]>=a[1]-E&&r[2]<=a[2]+E&&r[3]<=a[3]+E;
 const at=(x,y,[w,h])=>[x,y,x+w,y+h],hold=(v,a,b)=>Math.max(a,Math.min(b,v));
 const crosses=([a,b,c,d],r)=>{let lo=0,hi=1;for(const [p,q,s,e] of [[a,c-a,r[0],r[2]],[b,d-b,r[1],r[3]]]){if(Math.abs(q)<1e-9){if(p<=s||p>=e)return false;continue}const u=(s-p)/q,v=(e-p)/q;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))}return lo<hi};
 // The free place nearest to the wanted one. It always lies on an edge of something, so only the edges are tried.
 function fit(want,size,area,blocks,gap,price){const [w,h]=size,B=blocks.map(b=>grow(b,gap)),xs=[want[0],area[0],area[2]-w],ys=[want[1],area[1],area[3]-h];for(const b of B){xs.push(b[0]-w,b[2]);ys.push(b[1]-h,b[3])}
  let best=null,low=1/0;for(const x of xs)for(const y of ys){let c=Math.abs(x-want[0])+Math.abs(y-want[1]);if(c>=low)continue;const r=at(x,y,size);if(!inside(r,area)||B.some(b=>hits(b,r)))continue;if(price)c+=price(r);if(c<low){low=c;best=[x,y]}}
  return best}
 // Left edges for a row, in order, each as near as possible to its wish and none on top of another. Null when they do not fit.
 function row(wish,wide,gap,lo,hi){const pre=[];let sum=0;for(const w of wide){pre.push(sum);sum+=w+gap}if(sum-gap>hi-lo+E)return null;
  const runs=[];wish.forEach((x,k)=>{let r={v:x-pre[k],n:1};while(runs.length&&runs.at(-1).v>=r.v){const q=runs.pop();r={v:(q.v*q.n+r.v*r.n)/(q.n+r.n),n:q.n+r.n}}runs.push(r)});
  return runs.flatMap(r=>Array(r.n).fill(hold(r.v,lo,hi-(sum-gap)))).map((v,k)=>v+pre[k])}
 // From a pin to the top or the bottom of its group
 const leg=(r,a)=>{const e=r[1]+r[3]<a.r[1]+a.r[3]?a.top:a.low,beside=e[1]>r[1]&&e[1]<r[3],i=beside?0:12;return[hold(e[0],r[0]+i,r[2]-i),hold(e[1],r[1],r[3]),e[0],e[1]]};
 // Pins above and below in turn. groups: {r, top:[x,y], low:[x,y]}, from left to right. Gives {x, y, line, ok} for each.
 function pins(groups,sizes,area,holes=[]){const G=10,LEG=20,n=groups.length,want=[],out=Array(n).fill(null),boxes=groups.map(g=>g.r);
  for(const up of [true,false]){const ks=groups.map((_,k)=>k).filter(k=>(k%2===0)===up),wish=ks.map(k=>(boxes[k][0]+boxes[k][2]-sizes[k][0])/2),xs=row(wish,ks.map(k=>sizes[k][0]),G,area[0],area[2])||wish;
   ks.forEach((k,j)=>{const [w,h]=sizes[k],x=xs[j],s=up?1:3,own=boxes[k][s];let y=own;
    // A neighbour that is taller pushes the pin away little by little, so that nothing jumps while the Map moves
    for(const b of boxes){const near=hold((Math.min(b[2],x+w)-Math.max(b[0],x)+G+24)/24,0,1),e=own+(b[s]-own)*near;y=up?Math.min(y,e):Math.max(y,e)}
    want[k]=[x,up?y-LEG-h:y+LEG]})}
  const free=(r,gap)=>inside(r,area)&&![...boxes,...holes].some(b=>hits(grow(b,6),r))&&!out.some(o=>o&&hits(grow(o,gap),r));
  want.forEach((p,k)=>{const r=at(...p,sizes[k]);if(free(r,G))out[k]=r});
  // Whatever did not fit takes the nearest free place, on either side, away from the lines of the others when it can
  want.forEach((p,k)=>{if(out[k])return;const others=out.filter(Boolean),lines=out.flatMap((o,j)=>o?[leg(o,groups[j])]:[]);
   const price=r=>{const l=leg(r,groups[k]);let c=0;for(const o of others)c+=crosses(l,o)?90:0;boxes.forEach((b,j)=>{if(j!==k&&crosses(l,b))c+=90});for(const q of lines)c+=crosses(q,r)?90:0;return c};
   let q=null;for(const gap of [G,4,0])if(q=fit(p,sizes[k],area,[...boxes,...holes,...others],gap,price))break;
   out[k]=at(...(q||[hold(p[0],area[0],Math.max(area[0],area[2]-sizes[k][0])),hold(p[1],area[1],Math.max(area[1],area[3]-sizes[k][1]))]),sizes[k]);out[k].bad=!q});
  return out.map((r,k)=>({x:r[0],y:r[1],line:leg(r,groups[k]),ok:!r.bad}))}
 // Up and to the right of the last cube. `tip` is the middle of its top. The slabs and the lattice are avoided too when that costs little.
 function review(size,tip,cubes,area,holes=[],soft=[]){const want=[tip[0]+34,tip[1]-46-size[1]],hard=[...cubes,...holes],far=p=>Math.abs(p[0]-want[0])+Math.abs(p[1]-want[1]);
  const base=fit(want,size,area,hard,10)||fit(want,size,area,hard,0);if(!base)return null;const kind=fit(want,size,area,[...hard,...soft],10),p=kind&&far(kind)<far(base)+150?kind:base,r=at(...p,size),side=tip[1]>r[1]&&tip[1]<r[3];
  return{x:p[0],y:p[1],line:[side?(tip[0]<r[0]?r[0]:r[2]):hold(tip[0],r[0]+9,r[2]-9),side?hold(tip[1],r[1]+9,r[3]-9):hold(tip[1],r[1],r[3]),tip[0],tip[1]]}}
 // Below the pointer, or above it near the bottom. Never level with it, so it can slide sideways freely.
 function tip([px,py],[w,h],[W,H]){const low=py+22+h<=H-8||py<H/2;return[hold(px+12,8,Math.max(8,W-8-w)),low?py+22:py-14-h]}
 const pages=ns=>{const s=[...ns].sort((a,b)=>a-b),a=s[0],b=s.at(-1);return s.length<2?'Page '+a:s.length===2&&b-a>1?'Pages '+a+' and '+b:b-a===s.length-1?'Pages '+a+' to '+b:s.length+' pages from '+a+' to '+b};
 return{grow,hits,inside,crosses,fit,row,pins,review,tip,pages}})();
/* ---- the page ---- */
function overlay(){if(view.cam)(overlay.run=overlay.run||overlayParts())()}
function overlayParts(){
 const box=$('review'),word=box.querySelector('span'),leash=$('leash'),tip=$('tip'),pins=$('pins'),NS='http://www.w3.org/2000/svg',legs=document.createElementNS(NS,'g');$('lead').append(legs);
 const make=(tag,...kids)=>{const e=document.createElement(tag);e.append(...kids);return e},half=v=>Math.round(v*2)/2;
 // What each element was last given. Nothing is written twice, and a size is measured once.
 const was=new WeakMap(),sizes=new Map();let win='';
 const news=(e,k,v)=>{let o=was.get(e);if(!o)was.set(e,o={});return o[k]!==v&&(o[k]=v,true)};
 const attr=(e,k,v)=>{if(news(e,k,v))v===null?e.removeAttribute(k):e.setAttribute(k,v)},text=(e,s,owner)=>{if(news(e,'text',s)){e.textContent=s;sizes.delete(owner)}};
 const tone=(e,st)=>{const c=st?toneOf(st):'';if(news(e,'tone',c))c?e.style.setProperty('--t',c):e.style.removeProperty('--t')},clear=(e,a)=>{a=a.toFixed(2);if(news(e,'a',a))e.style.opacity=a};
 const move=(e,x,y)=>{const t=`translate(${half(x)}px,${half(y)}px)`;if(news(e,'move',t))e.style.transform=t},draw=(e,l)=>l.forEach((v,k)=>attr(e,['x1','y1','x2','y2'][k],String(half(v))));
 const sizeOf=e=>{let s=sizes.get(e);if(!s)sizes.set(e,s=[e.offsetWidth,e.offsetHeight]);return s};
 const yield_=e=>{if(e.contains(document.activeElement))cv.focus({preventScroll:true})}; // a control that goes away gives the keyboard back to the picture
 const show=(e,on,fade)=>{if(!news(e,'on',on))return;if(!on)yield_(e);e.toggleAttribute('hidden',!on);if(on&&fade&&!still())e.animate({opacity:[0,1]},{duration:220,easing:'ease-out'})};
 // Where box b at station i is on screen: its rect, or null when it is behind the camera. On the Map a group is turned towards you and grows.
 const rectOf=(o,i)=>{const p=worldOf(o,i),far=view.cam.far>0,s=far?o.s.map(v=>v*grown()):o.s,e=view.cam.eye,m=far&&(o.shape==='cyl'?rot(Math.atan2(e[0]-p[0],e[2]-p[2]),0):upright(view.cam));let a=1/0,b=1/0,c=-1/0,d=-1/0;for(const q of cornersOf([0,0,0],s)){const v=toScreen(add(p,m?mul(m,q):q),view.cam);if(v[2]<.3)return null;a=Math.min(a,v[0]);b=Math.min(b,v[1]);c=Math.max(c,v[0]);d=Math.max(d,v[1])}return[a,b,c,d]};
 const union=rs=>rs.reduce((a,r)=>[Math.min(a[0],r[0]),Math.min(a[1],r[1]),Math.max(a[2],r[2]),Math.max(a[3],r[3])]);
 // The part of the window that is free: right of the sidebar and above the bar and its hint. The buttons in the corners are holes in it.
 let area,holes;const measure=()=>{area=[side+16,16+strip,W-16,H-108];holes=[$('top'),$('menu')].map(e=>e.getBoundingClientRect()).filter(r=>r.width).map(r=>PLACE.grow([r.left,r.top,r.right,r.bottom],6))};

 /* the control beside the row of cubes that failed */
 function review(){const g=M.S[here()],f=g.failed;let on=!!(g.crowd&&f.length&&f[0].out>.9&&Math.abs(view.t-view.goal)<.06&&!view.open&&view.o<.05&&!view.mapOn&&view.map<.05&&!view.wideOn&&view.spread<.05),p=null;
  if(on){text(word,'Review '+plural(f.length,'issue'),box);show(box,true,true);const i=stationFor(g.i),last=f.reduce((a,b)=>(b.rank||0)>(a.rank||0)?b:a),top=toScreen(add(worldOf(last,i),[0,last.s[1]/2,0]),view.cam),cubes=g.helpers.filter(b=>b.out>.1).map(b=>rectOf(b,i));
   if(top[2]>.3&&cubes.every(Boolean)){const mid=g.helpers.filter(b=>b.out<.1).map(b=>toScreen(worldOf(b,i),view.cam)).filter(v=>v[2]>.3).map(v=>{const r=.5*view.cam.P[1]/v[2]*H/2;return[v[0]-r,v[1]-r,v[0]+r,v[1]+r]});
    p=PLACE.review(sizeOf(box),top,cubes,area,holes,[...[g.by.o,g.by.r].map(b=>b&&rectOf(b,i)).filter(Boolean),...(mid.length?[union(mid)]:[])])}}
  show(box,!!p,true);show(leash,!!p,true);if(p){move(box,p.x,p.y);draw(leash,p.line)}}
 box.addEventListener('click',()=>{const f=M.S[here()].failed;if(f.length)visit(f[0],f)});

 /* the tip beside the pointer */
 const name=make('b'),by=document.createTextNode(''),state=make('span'),ptr={x:0,y:0,ok:false};tip.append(name,by,state);
 function hoverTip(){const b=view.hover,on=!!(b&&ptr.ok&&document.body.dataset.drag===undefined&&!view.open&&view.o<.05&&!view.mapOn&&view.map<.3);show(tip,on);if(!on)return;
  text(name,b.n?b.t+', '+b.line:b.t,tip);text(by,b.who?b.who+(b.st?', ':''):'',tip);text(state,b.st||(b.who?'':b.line||''),tip);tone(state,b.st);move(tip,...PLACE.tip([ptr.x,ptr.y],sizeOf(tip),[W,H]))}
 const look=e=>{ptr.x=e.clientX;ptr.y=e.clientY;ptr.ok=e.pointerType!=='touch'&&e.target===cv;hoverTip()},opt={passive:true,capture:true};
 addEventListener('pointermove',look,opt);addEventListener('pointerdown',look,opt);document.documentElement.addEventListener('pointerleave',()=>{ptr.ok=false;hoverTip()},{passive:true});

 /* the names of the layers, once they are apart */
 const tags=[];let ends={};
 function layers(){const g=M.S[wide],a=g&&g.crowd&&here()===wide?sm(.85,1,view.spread)*(1-sm(0,.4,view.o))*(1-sm(0,.3,view.map)):0;
  if(a>.01&&ends.w!==g.wires){ends={w:g.wires,l:[]};for(const b of g.helpers)(ends.l[b.sheet]=ends.l[b.sheet]||[]).push(b);
   ends.l=ends.l.filter(Boolean).map(l=>{const low=Math.min(...l.map(b=>b.flat[1])),r=l.filter(b=>b.flat[1]<low+.01).sort((x,y)=>x.flat[0]-y.flat[0]);return{a:r[0],b:r.at(-1),name:PLACE.pages(l.map(b=>b.n)).replace(/pages?/gi,w=>g.told?(w[0]==='P'?'Helper':'helper')+w.slice(4):w)}});
   while(tags.length<ends.l.length){const e=make('div');e.className='layer';e.setAttribute('aria-hidden','true');pins.before(e);tags.push(e)}}
  const i=a>.01?wideAt:0;
  tags.forEach((e,k)=>{const l=a>.01&&ends.l[k];if(!l){show(e,false);return}
   const foot=(b,s)=>toScreen(add(worldOf(b,i),[s*b.s[0]/2,-b.s[1]/2,b.s[2]/2]),view.cam),p=foot(l.a,-1),q=foot(l.b,1);if(p[2]<.3||q[2]<.3){show(e,false);return}
   text(e,l.name,e);show(e,true);const [w,h]=sizeOf(e),x=(p[0]+q[0]-w)/2,y=(p[1]+q[1])/2+Math.min(1,Math.abs((q[1]-p[1])/(q[0]-p[0]||1)))*w/2+8;
   clear(e,x>=side+4&&x+w<=W-4&&y>0&&y+h<=H-70?a:0);move(e,x,y)})}

 /* the pins of the Map */
 // How far the middle of a box is above the ground. What the ground hides needs no room, and no line should end there.
 const rise=(b,i)=>{const p=worldOf(b,i);return p[1]-R.height(p[0]-centre(p[2]),p[2])};
 const nodes=[];let last='',order='';
 // Each pin belongs to a session, not to a place, so it still leads to the same one when others come or go
 function node(id){const n={id},b=make('b'),note=make('small'),u=make('u','You are here'),e=make('button',b,note,u),line=document.createElementNS(NS,'line');e.type='button';e.className='pin p';e.addEventListener('click',()=>{const k=nodes.indexOf(n);if(k>=0){go(k);cv.focus({preventScroll:true})}});
  b.style.cssText='display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;text-wrap:balance'; // a very long name ends after two lines, its title has the rest
  pins.append(e);legs.append(line);return Object.assign(n,{e,b,note,u,line})}
 function sort(){if(nodes.length===M.S.length&&nodes.every((n,k)=>n.id===M.S[k].id))return;const old=new Map(nodes.map(n=>[n.id,n]));nodes.splice(0,nodes.length,...M.S.map(g=>{const n=old.get(g.id)||node(g.id);old.delete(g.id);return n}));for(const n of old.values()){yield_(n.e);n.e.remove();n.line.remove();sizes.delete(n.e)}last=''}
 function map(){const a=sm(.6,.95,view.map),on=a>0;if(!view.mapOn)yield_(pins);attr(pins,'inert',view.mapOn?null:'');show(pins,on);show(legs,on);if(!on){last='';return}
  clear(pins,a);clear(legs,a);sort();
  const now=here(),c=view.cam;nodes.forEach((n,k)=>{const g=M.S[k];if(!g)return;text(n.b,g.short||g.name,n.e);attr(n.e,'title',g.name);text(n.note,g.note,n.e);tone(n.note,g.st);attr(n.e,'aria-current',k===now?'true':null);if(news(n.u,'on',k===now)){n.u.hidden=k!==now;sizes.delete(n.e)}});
  const glides=M.all.some(b=>b.go<1||b.vel),mark=()=>[...c.eye,...c.m,...c.P,W,H,side,M.v,sizes.size].join();if(!glides&&mark()===last)return; // while a box glides, the pins go with it
  // The groups that the Map draws, seven at most, from left to right. One that is out of the window has no pin.
  const [from,to]=mapRange(),seen=[];
  for(let i=from;i<=to;i++){const k=indexOf(i);if(k<0)continue;const team=M.S[k].boxes.filter(b=>!b.alone),shown=team.filter(b=>rise(b,i)>-b.s[1]*grown()/2),seenOf=shown.length?shown:team,rs=seenOf.map(b=>rectOf(b,i));if(!rs.length||!rs.every(Boolean))continue;const r=union(rs),out=rs.filter((q,j)=>rise(seenOf[j],i)>0);if(!PLACE.hits(r,[side,0,W,H]))continue;
   // The line ends at the box nearest to the middle among the highest, or the lowest, ones
   const m=(r[0]+r[2])/2,t=(r[3]-r[1])*.15,mid=q=>(q[0]+q[2])/2,inner=l=>l.reduce((p,q)=>Math.abs(mid(q)-m)<Math.abs(mid(p)-m)?q:p),foot=Math.max(...(out.length?out:rs).map(q=>q[3])),hi=inner(rs.filter(q=>q[1]<r[1]+t)),lo=inner((out.length?out:rs).filter(q=>q[3]>foot-t));
   seen.push({k,r,top:[mid(hi),hi[1]],low:[mid(lo),lo[3]]})}
  seen.sort((p,q)=>p.r[0]+p.r[2]-q.r[0]-q.r[2]);
  nodes.forEach((n,k)=>{const v=seen.some(s=>s.k===k);show(n.e,v);show(n.line,v)});
  // Tab goes from left to right too, but nothing is moved under the reader's finger
  const o=seen.map(s=>nodes[s.k].id).join();if(o!==order&&!pins.contains(document.activeElement)){order=o;pins.append(...seen.map(s=>nodes[s.k].e))}
  PLACE.pins(seen,seen.map(s=>sizeOf(nodes[s.k].e)),area,holes).forEach((p,j)=>{const n=nodes[seen[j].k];move(n.e,p.x,p.y);draw(n.line,p.line)});
  last=glides?'':mark()}

 return()=>{const w=[W,H,side,strip].join();if(w!==win){win=w;sizes.clear();last='';measure()}review();hoverTip();layers();map()}}
