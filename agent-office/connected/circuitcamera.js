import {W,H,clamp,wrap,hex,seedRandom,ice,white,lilac,TAU,stroke,light,fleck,mesh,thread,pulse,spark,layer,projector,track,label,overlay,P} from './circuitdraw.js';

export function nightSurface(canvas){
  const ctx=canvas.getContext('2d',{alpha:false}),rnd=seedRandom(1020);
  const stars=Array.from({length:1350},()=>({x:rnd()*W,y:rnd()*H,z:rnd()*1.14,s:rnd()**4}));
  let gradient,previous;
  return (t,shift,dpr,small)=>{
    const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
    if(w!==canvas.width||h!==canvas.height||!gradient){
      canvas.width=w;canvas.height=h;
      gradient=ctx.createLinearGradient(0,0,0,h);
      gradient.addColorStop(0,'#040911');gradient.addColorStop(.7,'#07121c');gradient.addColorStop(1,'#071b28');
      previous=null;
    }
    const angle=Math.round(shift/7)*7;
    ctx.resetTransform();ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    ctx.setTransform(w/W,0,0,h/H,0,0);
    for(const s of stars){
      const y=wrap(s.y-shift*(.042+.17*s.z),H);
      ctx.fillStyle=hex(white,.018+s.s*.139);ctx.fillRect(s.x,y,(.58+s.s)*(small?2:1),.5+s.s);
    }
    const proj=projector(Math.sin(angle*.0012)*.068,Math.cos(angle*.0016)*.026);
    const ground={index:2,mesh:'#6395b9',ridge:.8,horizon:746};
    if(!previous||previous.angle!==angle){
      const base=layer(w,h),b=base.getContext('2d');
      b.setTransform(w/W,0,0,h/H,0,0);
      mesh(b,ground,proj,2.2+angle*.00025,true);
      previous={angle,base};
    }
    ctx.resetTransform();ctx.drawImage(previous.base,0,0);
    ctx.setTransform(w/W,0,0,h/H,0,0);
    mesh(ctx,ground,proj,t+shift*.0008,false);
  };
}

function home(){return {yaw:0,pitch:0,zoom:1,dx:0,dy:0}}
export function mapCamera(surface,env,index,jump,redraw){
  const canvas=surface.querySelector('canvas'),ctx=canvas.getContext('2d');
  const small=env.small,style={index,flare:false,ribbons:({run:12,files:4,room:8,proof:6})[env.name]||3,spread:({run:20,files:8,room:14,proof:13})[env.name]||9,pocket:small};
  const camera=home();
  const events=new AbortController(),{signal}=events;
  const resizeButton=surface.closest('section').querySelector('.reset');
  const button=surface.closest('section').querySelector('.turn strong');
  const shortH=small?1060:960,shortW=small?700:1600;
  const height=small?1060:960;
  let arrive=0,highlight=null;
  let base,position,measure=[],lines=[],transform,points=[],pick,drag,last='',unit,focus=null;

  function setup(c){
    c.setTransform(...transform);
    c.lineJoin='round';c.lineCap='round';
  }
  function rebuild(dpr){
    const w=canvas.width,h=canvas.height;
    const safeArea=small?261:0;
    unit=Math.min(w/shortW,(h-safeArea*dpr)/shortH);
    const offset=(small?-17:0)*dpr;
    transform=[unit,0,0,unit,(w-shortW*unit)/2,(h-height*unit)/2+offset];
    const view=projector(camera.yaw,camera.pitch,camera.zoom,camera.dx,camera.dy);
    position=p=>{
      if(!small)return view(p);
      const q=view(P(p.x+450,p.y-50,(p.z||0)*.55));
      return {...q,x:q.x-450,y:q.y+50};
    };
    if(!base||base.width!==w||base.height!==h)base=layer(w,h);
    const b=base.getContext('2d');
    b.resetTransform();b.clearRect(0,0,w,h);setup(b);
    const rng=seedRandom(2146+index);
    lines=env.edges.map(e=>track(e,position));
    for(const line of lines)thread(b,line,style,rng);
    const sorted=env.list.slice().sort((a,b)=>a.z-b.z);
    for(const n of sorted)spark(b,n,position,style);
    measure=[];
    const probe=layer(1,1).getContext('2d');
    for(const n of env.list)label(probe,n,position,measure,style);
    b.save();b.globalCompositeOperation='destination-out';b.fillStyle='#000';b.shadowColor='#000';b.shadowBlur=4*unit;
    for(const r of measure)b.fillRect(r.x-2,r.y,r.w+4,r.h);
    b.restore();
    overlay(b,env,style,position,null);
    points=env.list.map(n=>({node:n,p:position(n),rect:measure.find(r=>r.id===n.key)}));
    resizeButton.textContent=Math.round(camera.zoom*100)+'%';
    if(button)button.textContent=camera.zoom>1?'Drag to pan':'Drag to turn';
  }
  function render(t,dpr,freeze,flow){
    const width=Math.round(canvas.clientWidth*dpr),height=Math.round(canvas.clientHeight*dpr);
    if(width<2||height<2)return;
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;last=''}
    const key=[width,height,...Object.values(camera)].join(':');
    if(key!==last){last=key;rebuild(dpr)}
    ctx.resetTransform();ctx.clearRect(0,0,width,height);ctx.drawImage(base,0,0);
    const glow=performance.now()<arrive;
    if(freeze&&!focus&&!glow)return;
    ctx.save();setup(ctx);ctx.beginPath();ctx.rect(-8000,-7000,16000,14000);
    for(const r of measure)ctx.rect(r.x-3,r.y-1,r.w+6,r.h+2);
    ctx.clip('evenodd');ctx.globalCompositeOperation='lighter';
    for(const [i,l] of lines.entries()){
      const lit=focus&&(l.a===focus||l.b===focus||focus.branch!=='base'&&l.branch===focus.branch);
      if(lit||glow&&l.branch===highlight){
        stroke(ctx,l.pts,hex(l.color,.09),4.6);
        stroke(ctx,l.pts,hex(l.color,.35),1.3,l.kind?[3,5]:[]);
      }
      if(!freeze&&flow)pulse(ctx,l,t,i,style);
    }
    if(focus){
      const p=position(focus);light(ctx,p.x,p.y,52,focus.color,.23);
    }
    ctx.restore();
  }
  function hit(e){
    if(!transform)return;
    const box=canvas.getBoundingClientRect(),x=((e.clientX-box.x)*canvas.width/box.width-transform[4])/unit,y=((e.clientY-box.y)*canvas.height/box.height-transform[5])/unit;
    return points.find(({p,rect:r})=>Math.hypot(x-p.x,y-p.y)<(small?31:21)||
      r&&x>r.x-6&&x<r.x+r.w+6&&y>r.y-6&&y<r.y+r.h+5)?.node;
  }
  function rest(){focus=null;surface.removeAttribute('data-target');redraw()}
  function reset(){Object.assign(camera,home());surface.classList.remove('zoomed');rest()}
  function zoom(by){
    const old=camera.zoom;
    camera.zoom=clamp(Math.round((old+by*.25)*100)/100,.75,2.5);
    camera.dx*=camera.zoom/old;camera.dy*=camera.zoom/old;
    if(camera.zoom<=1)camera.dx=camera.dy=0;
    surface.classList.toggle('zoomed',camera.zoom>1);rest();
  }
  function move(e){
    if(!drag){
      if(e.pointerType!=='mouse')return;
      const n=hit(e);
      if(focus!==n){
        focus=n;if(n?.destination!=null)surface.dataset.target=String(n.destination);else surface.removeAttribute('data-target');
        redraw();
      }
      return;
    }
    if(e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag.moved=true;focus=null;
    if(camera.zoom>1||e.shiftKey){
      const maxX=(camera.zoom-.72)*shortW/2,maxY=(camera.zoom-.72)*shortH/2;
      camera.dx=clamp(drag.dx+dx*drag.factor,-maxX,maxX);
      camera.dy=clamp(drag.dy+dy*drag.factor,-maxY,maxY);
    }else{
      const cap=small ? .082 : .133;
      camera.yaw=clamp(drag.yaw+dx*.00086,-cap,cap);
      camera.pitch=clamp(drag.pitch-dy*.00079,-cap,cap);
    }
    redraw();
  }
  function begin(e){
    if(!e.isPrimary||e.button!==0||!unit)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,start:hit(e),factor:canvas.width/canvas.clientWidth/unit,...camera};
    surface.setPointerCapture(e.pointerId);surface.classList.add('drag');
  }
  function end(e){
    if(!drag||e.pointerId!==drag.id)return;
    const was=drag;
    drag=null;surface.classList.remove('drag');rest();
    if(e.type==='pointerup'&&!was.moved&&was.start?.destination!=null&&was.start===hit(e))jump(was.start.destination,false,was.start.branch);
  }
  surface.addEventListener('pointerdown',begin,{signal});
  surface.addEventListener('pointermove',move,{signal});
  surface.addEventListener('pointerleave',rest,{signal});
  for(const k of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(k,end,{signal});
  surface.addEventListener('dblclick',e=>{if(!hit(e))reset()},{signal});
  return {render,zoom,reset,
    trace(branch){highlight=branch;arrive=performance.now()+1900;redraw()},
    get boxes(){return measure},
    get projected(){return points},
    get matrix(){return transform},
    dispose(){events.abort();base=null;lines=[];points=[];surface.classList.remove('drag','zoomed');surface.removeAttribute('data-target');canvas.width=canvas.height=1}
  };
}
