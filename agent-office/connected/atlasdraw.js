// Rendering owns only its offscreen contour cache. Zoom, hover and selection live in the workspace.
import { C } from './atlasmodel.js';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const settings={density:100,grid:true,curve:100};
const TAU=2*Math.PI,cos=Math.cos,sin=Math.sin;
const lum=(ink,alpha)=>ink+Math.round(clamp(alpha,0,1)*255).toString(16).padStart(2,'0');
function segment(c,a,b,col,width=1){
 c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke()
}
export function bead(c,x,y,r,fill,rim,weight=1){
 c.beginPath();c.arc(x,y,r,0,TAU);if(fill){c.fillStyle=fill;c.fill()}if(rim){c.strokeStyle=rim;c.lineWidth=weight;c.stroke()}
}
const plateCache=new Map();
function terrainAt(p,scene,pose){
 if(!scene?.areas.length)return null;
 let best=Infinity,result=null;
 const x=(p.x-pose.x)/pose.k,y=(p.y-pose.y)/pose.k;
 for(const area of scene.areas){
  const u=(x-area.x)/area.w,v=(y-area.y)/area.h;
  const r=u*u+v*v;
  if(r>.225||r>=best)continue;
  const graphic=relief(area.seed,area.ink);
  if(!graphic.mask){
    const m=document.createElement('canvas');m.width=96;m.height=78;const g=m.getContext('2d',{willReadFrequently:true});
    g.drawImage(graphic,0,0,96,78);graphic.mask=g.getImageData(0,0,96,78).data;
  }
  const i=(Math.floor((u+.5)*96)+Math.floor((v+.5)*78)*96)*4;
  if(graphic.mask[i+3]>9){result=area.id;best=r}
 }
 return result;
}
export function hitAt(p,scene,pose){return ringAt(p,scene,pose)||terrainAt(p,scene,pose)}

function relief(seed,ink){
 const key=[seed,ink,settings.density,settings.curve].join('.');
 if(plateCache.has(key))return plateCache.get(key);
 const art=document.createElement('canvas');art.width=720;art.height=584;
 const c=art.getContext('2d');c.translate(360,292);c.scale(2,2);
 const ph=(seed+1)*2.323,skew=sin(ph*3)*.42;
 c.rotate(skew);
 const oval=(a,t)=>{
   const u=1-t,k=settings.curve*.01;
   const w=1+k*(.166*sin(3*a+ph+t*2.05)+.116*cos(2*a-ph+t*.85)+.053*sin(5*a-2*ph-t*3.3)+.029*cos(7*a+ph*4+t*2));
   return [t*108*w*cos(a)+u*(29*cos(ph)+18*sin(t*5+ph)),t*82*w*sin(a)+u*(24*sin(ph)+13*cos(t*5+ph))];
 };
 const count=Math.round(30*settings.density*.01);
 for(let j=count+3;j>=1;j--){
   const u=j/count,t=.05+.88*Math.pow(u,.87);
   c.beginPath();for(let i=0;i<=190;i++){const [x,y]=oval(TAU*i/190,t);i?c.lineTo(x,y):c.moveTo(x,y)}c.closePath();
   if(j===count){c.fillStyle=lum(ink,.05);c.fill()}
   if(j%5===0&&j<count){c.fillStyle=lum(ink,.012);c.fill()}
   c.lineWidth=j%5===0?1.06:.60;
   c.strokeStyle=lum(ink,(.18+.17*(1-u)+(j%5===0?.20:0))*(j>count?.43:1));c.stroke();
   if(j>count)continue;
   const n=48+3.8*j;
   for(let i=0;i<n;i++){
     const a=TAU*(i+.1*(j%4))/n,shade=.5+.5*cos(1.9*a+ph+u*3.8);
     if(shade<.3&&j%4!==0)continue;
     const [x,y]=oval(a,t),r=.30+.65*shade+.25*(j%5===0);
     c.fillStyle=lum(ink,(.16+.78*shade)*(.98-.5*u));
     c.fillRect(x-r*.65,y-r*.65,r*1.3,r*1.3);
   }
 }
 // Survey marks follow contours. No random particles or fabricated data.
 for(let i=0;i<96;i++){
   const a=TAU*i/96,p=oval(a,1.06),q=oval(a,i%6===0?1.105:1.077);
   segment(c,{x:p[0],y:p[1]},{x:q[0],y:q[1]},lum(ink,i%6===0?.50:.26),.7)
 }
 if(plateCache.size>14)plateCache.clear();plateCache.set(key,art);return art;
}

function paintEdge(c,e,pulse,hover){
 const {a,b,col,style}=e,dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy)||1;
 const hit=hover&&(hover===a.id||hover===b.id),off=hover&&!hit;
 const arrow=['route','return','arc','tree','spine'].includes(style),dashes=style==='share'||style==='return'||e.muted;
 const points=[],p=(x,y)=>points.push({x,y});
 c.save();c.beginPath();c.moveTo(a.x,a.y);
 if(style==='tree'){
  const y=a.y+dy*.50,sgn=Math.sign(dx),r=Math.min(19,Math.abs(dx)*.49,Math.abs(dy)*.3);
  c.lineTo(a.x,y-r);c.quadraticCurveTo(a.x,y,a.x+r*sgn,y);c.lineTo(b.x-r*sgn,y);c.quadraticCurveTo(b.x,y,b.x,y+r);c.lineTo(b.x,b.y);
  if(arrow)points.push({x:b.x,y:b.y-34},{x:b.x,y:b.y-29});
 }else if(style==='return'){
   const y=a.y-e.lift;c.lineTo(a.x,y+16);c.quadraticCurveTo(a.x,y,a.x-16,y);c.lineTo(b.x+16,y);c.quadraticCurveTo(b.x,y,b.x,y+16);c.lineTo(b.x,b.y);p(b.x,b.y-37);p(b.x,b.y-32);
 }else if(style==='branch'){
   const edge=a.x+Math.sign(dx)*Math.max(Math.abs(dx)*.14,12);
   c.bezierCurveTo(edge,a.y+50,edge,b.y,b.x,b.y);
 }else{
   const bend=(e.bend||0)*Math.min(62,dist*.22);
   const bx=(a.x+b.x)/2-bend*dy/dist,by=(a.y+b.y)/2+bend*dx/dist;
   c.quadraticCurveTo(bx,by,b.x,b.y);
   const sample=t=>p((1-t)**2*a.x+2*(1-t)*t*bx+t*t*b.x,(1-t)**2*a.y+2*(1-t)*t*by+t*t*b.y);
   const t=pulse>0&&pulse<1?.31+.38*pulse:.52;sample(t-.02);sample(t);
 }
 c.lineCap='round';c.lineJoin='round';c.lineWidth=style==='route'?3:hit?2:1.45;
 if(dashes)c.setLineDash(style==='share'?[2,5]:[5,5]);
 c.strokeStyle=lum(col,off?.28:hit?.99:style==='share'?.56:style==='route'?.84:.76);c.stroke();c.setLineDash([]);
 if(arrow&&points.length>1&&dist>50){
   const [s,v]=points,theta=Math.atan2(v.y-s.y,v.x-s.x);
   c.translate(v.x,v.y);c.rotate(theta);c.beginPath();c.moveTo(-4,-3);c.lineTo(.2,0);c.lineTo(-4,3);
   c.strokeStyle=lum(col,off?.3:1);c.lineWidth=1.6;c.stroke()
 }
 c.restore();
}
export function paint(c,S,zoom,dx,dy,hover,alpha=1,pulse=0){
 c.save();c.globalAlpha=alpha;c.translate(dx,dy);c.scale(zoom,zoom);
 for(const area of S.areas){
   const art=relief(area.seed,area.ink);c.globalAlpha=alpha*(hover&&area.id!==hover?.64:1);
   c.drawImage(art,area.x-area.w/2,area.y-area.h/2,area.w,area.h);
 }
 c.globalAlpha=alpha;
 if(S.dial)proofRing(c,S,hover);
 if(S.detailDial){
  const d=S.detailDial;
  for(let i=0;i<60;i++){const t=i*TAU/60;segment(c,{x:d.x+d.r*cos(t)*.88,y:d.y+d.r*sin(t)*.88},{x:d.x+d.r*cos(t),y:d.y+d.r*sin(t)},lum(S.ink,.65),1.3)}
 }
 for(const e of S.edges)paintEdge(c,e,pulse,hover);
 c.textBaseline='middle';
 for(const m of S.words){
   c.font='400 '+m.size+'px "Funnel Sans", sans-serif';c.textAlign=m.align;
   const w=c.measureText(m.txt).width;c.fillStyle='#101012';c.fillRect(m.x-w/2-8,m.y-10,w+16,20);c.fillStyle=m.col;c.fillText(m.txt,m.x,m.y);
 }
 c.restore()
}
export function ground(ctx,dpr,W,H,pose){
 const c=ctx;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#101012';c.fillRect(0,0,W,H);
 if(!settings.grid)return;
 let gap=17*pose.k;while(gap<13)gap*=2;while(gap>28)gap*=.5;
 const x0=pose.x%gap,y0=pose.y%gap;c.fillStyle='#28292b';c.beginPath();
 for(let i=x0;i<=W;i+=gap)for(let j=y0;j<=H;j+=gap){c.moveTo(i+1,j);c.arc(i,j,.86,0,TAU)}
 c.fill();
}

function proofRing(c,S,hover){
 const groups=S.dial.groups;
 const {cx,cy,rr:r}=S.dial,active=groups.some(g=>g.id===S.selected)?S.selected:'';
 const focus=groups.some(g=>g.id===hover)?hover:active;
 c.save();c.translate(cx,cy);
 const ring=(rad,a,b,col,w=1)=>{c.beginPath();c.arc(0,0,rad,a,b);c.lineWidth=w;c.strokeStyle=col;c.stroke()};
 for(const m of [.401,.46,.652,.824,1.035])ring(m*r,0,TAU,'#303337',.85);
 for(let j=0;j<72;j++){
   const a=j*TAU/72,u=r*1.055,v=u+(j%6===0?6:2.2);
   segment(c,{x:u*cos(a),y:u*sin(a)},{x:v*cos(a),y:v*sin(a)},j%6===0?'#85868b':'#414449',.9)
 }
 for(let i=0;i<groups.length;i++){
   const g=groups[i],activeLine=focus===g.id,ink=g.ink;
   const weight=focus&&!activeLine?.32:1;
   const u=r*g.inner,v=r*g.outer;
   const start=g.theta+(TAU-g.turn)/2;
   ring((u+v)/2,start,start+g.turn,lum(ink,.055*weight),v-u);
   ring(u-.02*r,start,start+g.turn,lum(ink,.64*weight),1);
   for(let j=0;j<g.nr;j++){
    const t=start+(j+.5)*g.turn/g.nr;
    if(groups.length===1){
     const half=g.turn/g.nr*.41,color=g.results[j]?ink:C.reject;
     ring((u+v)/2,t-half,t+half,lum(color,.16*weight),v-u);
     ring(v-.028*r,t-half,t+half,lum(color,.95*weight),Math.max(2.3,r*.045));
     segment(c,{x:u*cos(t),y:u*sin(t)},{x:(u+.043*r)*cos(t),y:(u+.043*r)*sin(t)},lum(color,.9*weight),1.2);
    }else if(i===0){
     const out=v-(j%10===0?0:r*.028);
     segment(c,{x:u*cos(t),y:u*sin(t)},{x:out*cos(t),y:out*sin(t)},lum(ink,weight*(j%10===0||activeLine?1:.76)),clamp(r/172,.67,1.6))
    }else{
     const half=g.turn/g.nr*.415;
     ring((u+v)/2,t-half,t+half,lum(ink,weight*(activeLine?.19:.12)),v-u);
     ring((u+v)/2,t-half,t+half,lum(ink,weight*.91),Math.max(2.3,r*.022));
     for(const a of [t-half,t+half]){
       segment(c,{x:u*cos(a),y:u*sin(a)},{x:v*cos(a),y:v*sin(a)},lum(ink,.66*weight),.7)
     }
    }
   }
   if(!S.small){
     const dest=S.nodes.find(n=>n.id===g.id),sx=(u+v)*.5*cos(g.theta),sy=(u+v)*.5*sin(g.theta);
     const x=dest.x-cx-3,y=dest.y-cy;
     c.beginPath();c.moveTo(sx,sy);c.bezierCurveTo(sx+(x-sx)*.5,sy,x-(x-sx)*.5,y,x,y);c.lineWidth=1.15;c.strokeStyle=lum(ink,weight*.78);c.stroke();
     bead(c,sx,sy,3.4,ink,'#101012',1.2);
   }
 }
 c.restore()
}
function ringAt(p,scene,pose){
 if(!scene?.dial)return null;
 const {cx,cy,rr}=scene.dial;
 const r=Math.hypot((p.x-pose.x)/pose.k-cx,(p.y-pose.y)/pose.k-cy)/rr;
 return scene.dial.groups.find(g=>r>=g.inner-.032&&r<=g.outer+.036)?.id
}
