// Agent Office · Return Circuit. World coordinates stay fixed as the camera moves.
// The neutral camera projects the graph onto a 1600 × 960 composition.
const W=1600,H=960,X=W/2,Y=H/2,F=2050,PI=Math.PI,TAU=2*PI;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t,wrap=(n,m)=>(n%m+m)%m;
const hex=(col,a)=>col+Math.round(clamp(a,0,1)*255).toString(16).padStart(2,'0');
const seedRandom=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const swatches={
  ice:'#89dbff',white:'#eeffff',jade:'#6dffcf',green:'#b6f7a6',orange:'#ffb15b',gold:'#ffe08b',
  pink:'#ff95ca',red:'#ff7772',lilac:'#c9adff',indigo:'#8b93ff',slate:'#8590a1',muted:'#a5b3c4',coral:'#ff9777'
};
const {ice,white,jade,green,orange,gold,pink,red,lilac,indigo,slate,coral}=swatches;
const typography='Inter, system-ui, sans-serif';
const mono='ui-monospace, "SF Mono", Menlo, monospace';
const P=(x,y,z=0)=>({x,y,z});
// World-space orbit. Depth is preserved while the chart rotates around its own origin.
function projector(yaw,pitch,zoom=1,panX=0,panY=0){
  const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
  return ({x,y,z=0})=>{
    const x0=(x-X)*(F-z)/F,y0=(y-Y)*(F-z)/F,z1=a*z-b*x0;
    const z2=c*z1+d*y0,k=F/(F-z2);
    return {x:X+(a*x0+b*z)*k*zoom+panX,y:Y+(c*y0-d*z1)*k*zoom+panY,z:z2,k};
  };
}
const along=(a,b,t)=>P(lerp(a.x,b.x,t),lerp(a.y,b.y,t),lerp(a.z||0,b.z||0,t));
const cubic=(a,b,c,d,t)=>along(along(along(a,b,t),along(b,c,t),t),along(along(b,c,t),along(c,d,t),t),t);
function curve(edge){
  const {a,b,shape,mid=.5}=edge;
  const dx=b.x-a.x,dy=b.y-a.y,dz=(b.z||0)-(a.z||0);
  const side=shape==='across',bend=edge.lift??0;
  if(Array.isArray(shape)){
    const stops=[a,...shape.map(row=>P(...row)),b];
    return t=>{
      const u=t*(stops.length-1),i=Math.min(stops.length-2,Math.floor(u));
      const p=stops[i],q=stops[i+1],v=stops[i-1]||p,w=stops[i+2]||q;
      return cubic(p,P(p.x+(q.x-v.x)/6,p.y+(q.y-v.y)/6,p.z+(q.z-v.z)/6),
        P(q.x-(w.x-p.x)/6,q.y-(w.y-p.y)/6,q.z-(w.z-p.z)/6),q,u-i);
    };
  }
  if(typeof shape==='function')return t=>shape(t,a,b);
  if(shape==='corner'){
    const y=a.y+dy*mid,r=Math.min(16,Math.abs(dx)*.4,Math.abs(dy)*.18);
    const sx=Math.sign(dx),sy=Math.sign(dy);
    const points=[a,P(a.x,y-r*sy,a.z),P(a.x+r*sx,y,a.z),P(b.x-r*sx,y,b.z),P(b.x,y+r*sy,b.z),b];
    return t=>{
      const i=Math.floor(t*5),u=t*5-i;
      if(i===5)return b;
      if(i===1||i===3){
        const v=i===1?P(a.x,y,a.z):P(b.x,y,b.z);
        return along(along(points[i],v,u),along(v,points[i+1],u),u);
      }
      return along(points[i],points[i+1],u);
    };
  }
  if(shape==='line')return t=>along(a,b,t);
  const p=side?P(a.x+dx*.56,a.y+bend,a.z+dz*.12):P(a.x+bend,a.y+dy*.56,a.z+dz*.12);
  const q=side?P(b.x-dx*.56,b.y+bend,b.z-dz*.12):P(b.x+bend,b.y-dy*.56,b.z-dz*.12);
  return t=>cubic(a,p,q,b,t);
}
function track(edge,project){
  const position=curve(edge);
  const pts=Array.from({length:121},(_,i)=>project(position(i/120)));
  let length=0;pts[0].s=0;
  for(let i=1;i<pts.length;i++){const p=pts[i],q=pts[i-1];length+=Math.hypot(p.x-q.x,p.y-q.y);p.s=length}
  function at(t){
    let a=1,b=pts.length-1;const s=length*clamp(t,0,1);
    while(a<b){const k=(a+b)>>1;if(pts[k].s<s)a=k+1;else b=k}
    const p=pts[a-1],q=pts[a],dx=q.x-p.x,dy=q.y-p.y,ds=q.s-p.s||.001;
    return {x:p.x+(s-p.s)*dx/ds,y:p.y+(s-p.s)*dy/ds,dx:dx/ds,dy:dy/ds,z:p.z};
  }
  return {...edge,pts,at,length};
}
function stroke(ctx,pts,col,width=1,dashes=[]){
  if(!pts.length)return;
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);
  ctx.strokeStyle=col;ctx.lineWidth=width;
  if(dashes.length)ctx.setLineDash(dashes);ctx.stroke();if(dashes.length)ctx.setLineDash([]);
}
function ellipse(ctx,x,y,rx,ry,rot,color,width=1,fill=false){
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,TAU);
  if(fill){ctx.fillStyle=color;ctx.fill()}else{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
}
function light(ctx,x,y,r,color,alpha,rx=1,angle=0){
  ctx.save();ctx.translate(x,y);if(angle)ctx.rotate(angle);if(rx!==1)ctx.scale(rx,1);
  const grad=ctx.createRadialGradient(0,0,0,0,0,r);
  for(const [stop,v] of [[0,1],[.11,.74],[.32,.33],[.65,.088],[1,0]])grad.addColorStop(stop,hex(color,v*alpha));
  ctx.fillStyle=grad;ctx.fillRect(-r,-r,r*2,r*2);ctx.restore();
}
function fleck(ctx,p,color,r=2){
  const {x,y}=p;
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
}
function mesh(ctx,design,project,tm,still){
  const index=design.index;
  const bands=still?39:12,columns=still?86:72;
  const hue=design.mesh;
  let previous=[];
  const wave=(u,v)=>{
    const px=u*3.9+index*.9,ph=v*2.1,shift=tm*.37;
    return 26*Math.cos(px+ph*1.5+shift)+16*Math.sin(1.83*px-ph+shift*.85)
      +8*Math.sin(px*3.44+ph*3-shift*.61)+15*Math.cos(u*1.31-1+ph*1.7);
  };
  const height=(u,v)=>{
    const amp=design.ridge||1;
    const depth=-620+v*1150;
    const y=(design.horizon||747)+338*v**1.72;
    const scale=(.74+.76*v);
    const x=800+u*(1090+600*v);
    return project(P(x,y+wave(u,v)*scale*amp+Math.sin(4.3*u+v*4.9+index)*amp*18,depth));
  };
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(let j=0;j<=bands;j++){
    const v=(j+.5)/bands,pts=[];
    for(let x=0;x<=columns;x++)pts.push(height(x/columns*2-1,v));
    const alpha=(still ? .26:.14)*(.35+.65*Math.sin(Math.min(1,v)*Math.PI))*(.52+.48*Math.min(1,v*8));
    stroke(ctx,pts,hex(hue,alpha),still ? .75:.85);
    if(still&&previous.length){
      ctx.beginPath();
      for(let n=0;n<pts.length;n++){
        const a=pts[n],b=previous[n];ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
        if((j+n)%2===0&&n<pts.length-1){ctx.moveTo(b.x,b.y);ctx.lineTo(pts[n+1].x,pts[n+1].y)}
      }
      ctx.strokeStyle=hex(hue,alpha*.58);ctx.lineWidth=.63;ctx.stroke();
      if(j%3===0)for(let i=0;i<pts.length;i+=3)fleck(ctx,pts[i],hex(hue,alpha*2),.97);
    }
    previous=pts;
  }
  ctx.restore();
}
function thread(ctx,t,design,rng){
  const {a,b,pts,at,color,kind,weight=1}=t;
  const faint=kind==='off',loop=kind==='loop',waiting=kind==='pending',dash=faint?[3,8]:loop?[5,5]:waiting?[3,5]:[];
  ctx.save();ctx.globalCompositeOperation='lighter';
  const op=faint ? .54:waiting ? .72:loop ? .85:.78;
  if(!faint&&!loop){
    stroke(ctx,pts,hex(color,.026),12*weight);
    stroke(ctx,pts,hex(color,.065),4.5*weight);
  }
  if(design.ribbons&&!faint&&!loop&&!waiting){
    const density=design.ribbons;
    for(let i=0;i<density;i++){
      const offset=(rng()-.5)*(design.spread||30)*weight,phase=rng()*TAU;
      const wave=[];
      for(let j=0;j<=66;j++){
        const u=j/66,p=at(u);
        const m=offset*Math.sin(PI*u)**.82*(.66+.34*Math.sin(u*TAU*1.5+phase))+.5*Math.cos(u*TAU*2+phase);
        wave.push(P(p.x-p.dy*m,p.y+p.dx*m));
      }
      stroke(ctx,wave,hex(color,.035+rng()*.14),.48+rng()*.56);
    }
  }
  stroke(ctx,pts,hex(color,op),faint?1.05:1.26*weight,dash);
  if(!faint&&t.length>95){
    const p=at(t.pointer?? .69),r=6;
    const x=p.x-p.dx*r,y=p.y-p.dy*r;
    stroke(ctx,[P(x-p.dy*3,y+p.dx*3),p,P(x+p.dy*3,y-p.dx*3)],hex(color,.91),1.33);
  }
  ctx.restore();
}
function pulse(ctx,track,t,seed,design){
  if(track.kind==='off'||track.kind==='pending'||track.kind==='loop'||track.kind==='blocked')return;
  const n=design.ribbons>10?Math.min(6,Math.ceil(track.length/98)):Math.max(1,Math.floor(track.length/260));
  for(let i=0;i<n;i++){
    const speed=54+(seed*19%29)+i*2.4;
    const f=wrap(t*speed/Math.max(140,track.length)+(i/n)+seed*.2388,1);
    const p=track.at(f),a=Math.min(1,f*16,(1-f)*16);
    const tint=track.color,head=i%3===0;
    const dx=p.x,dy=p.y;
    if(head){
      const tail=track.at(f-22/track.length);
      const g=ctx.createLinearGradient(tail.x,tail.y,p.x,p.y);
      g.addColorStop(0,hex(tint,0));g.addColorStop(1,hex(tint,a*.86));
      stroke(ctx,[tail,p],g,1.9);
    }
    light(ctx,dx,dy,head?10:6,tint,a*.7);
    fleck(ctx,p,hex(white,a),head?1.88:1.02);
  }
}

function spark(ctx,entry,project,style){
  const p=project(entry),{x,y,k}=p;
  const {color,style:kind,size}=entry;
  const r=(size*6.2)*clamp(k,.77,1.16),quiet=kind==='off',held=kind==='pending'||kind==='blocked',core=kind==='hub';
  ctx.save();ctx.globalCompositeOperation='lighter';
  if(!quiet){
    light(ctx,x,y,r*6.8,color,held ? .27:.47);
    light(ctx,x,y,r*2.95,color,held ? .37:.74);
    light(ctx,x,y,r*.3,color,.44,20);
    if(core||style.flare)light(ctx,x,y,r*.15,white,.44,33,PI/2);
  }
  if(core){
    ellipse(ctx,x,y,r*1.72,r*1.72,0,hex(color,.44),1.2);
    ellipse(ctx,x,y,r*2.24,r*2.24,0,hex(color,.21),.84);
    for(let j=0;j<18;j++){
      const a=j*TAU/18;
      fleck(ctx,P(x+Math.cos(a)*r*2.24,y+Math.sin(a)*r*2.24),hex(color,.7),j%3 ? .7:1.25);
    }
  }
  if(held||quiet){
    ctx.globalCompositeOperation='source-over';
    ellipse(ctx,x,y,r*1.1,r*1.1,0,'#080f18',0,true);
    ellipse(ctx,x,y,r*1.1,r*1.1,0,color,1.75);
    if(kind==='blocked'){for(const d of [-1,1])stroke(ctx,[P(x-3,y-d*3),P(x+3,y+d*3)],color,1.6)}
    else if(held)for(const d of [-1.9,1.9])stroke(ctx,[P(x+d,y-3),P(x+d,y+3)],color,1.6);
    else stroke(ctx,[P(x-r*.6,y+r*.6),P(x+r*.6,y-r*.6)],color,1.28);
  }else{
    ellipse(ctx,x,y,r*1.4,r*1.4,0,hex(color,.52),.8);
    fleck(ctx,p,hex(color,.9),r*.98);
    fleck(ctx,p,white,r*.66);
    fleck(ctx,P(x-r*.14,y-r*.14),'#ffffff',r*.37);
  }
  ctx.restore();
}
function write(ctx,str,x,y,align,font,col,outline=true,space=0){
  ctx.font=font;ctx.textAlign=align;ctx.textBaseline='middle';ctx.lineJoin='round';
  ctx.letterSpacing=space+'px';
  if(outline){
    ctx.lineWidth=4.25;
    ctx.strokeStyle='#040810ed';ctx.strokeText(str,x,y);
  }
  ctx.fillStyle=col;ctx.fillText(str,x,y);
}
function label(ctx,n,project,measure,design){
  const {name,sub,layout,size,color,style}=n;
  if(!name)return;
  const p=project(n),big=style==='hub',major=big||size>=1.25,quiet=style==='off';
  const side=layout==='left'||layout==='right',s=side?layout==='right'?1:-1:0;
  const align=s===1?'left':s===-1?'right':'center';
  let x=p.x+(big?43:major?27:19)*s,y=p.y;
  const h=design.pocket?(big?28:major?24:23):(big?24:major?21:18.5);
  if(!side)y+=(layout==='above'?-1:1)*(big?47:major?34:28);
  y-=sub?(layout==='above'?(design.pocket?29:22):side?(design.pocket?13:11):0):0;
  const col=quiet?'#a2b0c0':big?'#fff':major?'#f4f8ff':'#ecf2f9';
  const title=(major?610:550)+' '+h+'px '+typography;
  const caption='450 '+(design.pocket?20.2:major?16:15.65)+'px '+typography;
  ctx.font=title;
  let width=ctx.measureText(name).width;
  ctx.font=caption;
  if(sub)width=Math.max(width,ctx.measureText(sub).width);
  const l=x-(s===1?0:s===-1?width:width*.5),height=sub?h+25:h+2;
  const dy=design.pocket?27:major?24:22;
  const box={id:n.key,x:l,w:width,y:y-h*.53,h:height+(design.pocket&&sub?5:0)};
  if(measure)measure.push(box);
  write(ctx,name,x,y,align,title,col,true,-.22);
  if(sub)write(ctx,sub,x,y+dy,align,caption,
    ['pending','blocked','active','done'].includes(style)?color:quiet?'#98a7b9':style==='hub'?color:'#b6c5d8',true,-.08);
}
function overlay(ctx,env,design,project,measure){
  for(const c of env.captions){
    const u=project(c);
    write(ctx,c.name,u.x,u.y,c.align,'500 '+c.size+'px '+mono,c.color,true,.42);
  }
  for(const n of env.list)label(ctx,n,project,measure,design);
}
function layer(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;return c;
}

export {W,H,P,X,Y,clamp,lerp,wrap,hex,seedRandom,swatches,ice,white,jade,orange,lilac,slate,coral,red,PI,TAU,typography,mono,projector,track,stroke,ellipse,light,fleck,mesh,thread,pulse,spark,write,label,overlay,layer};
