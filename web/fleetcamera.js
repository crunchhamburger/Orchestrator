const distance=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y);
const average=([a,b])=>b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a;
export function camera(view,scene){
  let x=0,y=0,z=1,bounds,fit=true,gesture=false,start;
  const pointers=new Map();
  const out=document.getElementById('out'),inside=document.getElementById('in');
  const zoom=document.getElementById('zoom');
  const size=()=>({w:view.clientWidth,h:Math.max(80,view.clientHeight-55)});
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function draw(smooth){
    const {w,h}=size();
    x=clamp(x,Math.min(w*.5,80)-bounds.w*z,w-Math.min(80,w*.5));
    y=clamp(y,Math.min(h*.5,70)-bounds.h*z,h-Math.min(70,h*.5));
    scene.classList.toggle('glide',!!smooth);
    scene.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
    scene.classList.toggle('small',z<.74);
    scene.classList.toggle('tiny',z<.42);
    zoom.textContent=Math.round(z*100)+'%';
    out.disabled=z<=.05;inside.disabled=z>=2;
  }
  function center(box,smooth=true){
    if(!bounds)return;
    const {w,h}=size();
    fit=!box;
    const target=box||bounds;
    z=Math.min((w-34)/target.w,(h-28)/target.h,box?1.2:1);
    x=(w-target.w*z)/2-(target.x||0)*z;
    y=(h-target.h*z)/2-(target.y||0)*z;
    draw(smooth);
  }
  function scale(factor,at,move,smooth=true){
    if(!bounds)return;
    const {w,h}=size();
    at=at||{x:w/2,y:h/2};
    const next=clamp(z*factor,.05,2);
    x=(move||at).x+(x-at.x)*next/z;
    y=(move||at).y+(y-at.y)*next/z;
    z=next;fit=false;draw(smooth);
  }
  const actions={out:()=>scale(1/1.25),in:()=>scale(1.25),fit:()=>center(),zoom:()=>scale(1/z)};
  for(const [id,f] of Object.entries(actions))document.getElementById(id).onclick=f;
  const point=e=>{
    const rect=view.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  };
  view.addEventListener('wheel',e=>{
    if(!bounds)return;
    e.preventDefault();
    const speed=e.ctrlKey ? .011 : e.deltaMode ? .065 : .002;
    scale(Math.exp(clamp(-e.deltaY*speed,-.5,.5)),point(e),null,false);
  },{passive:false});
  view.onpointerdown=e=>{
    if(!bounds||e.button!==0||pointers.size>=2)return;
    if(!pointers.size){gesture=false;start=point(e)}
    pointers.set(e.pointerId,point(e));
    // Capture on the pressed element. A stationary tap must still reach its button.
    e.target.setPointerCapture(e.pointerId);
  };
  view.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;
    const before=[...pointers.values()],p=point(e);
    if(!gesture&&pointers.size===1&&distance([start,p])<5)return;
    pointers.set(e.pointerId,p);
    const after=[...pointers.values()];
    gesture=true;view.classList.add('moving');
    const ratio=before.length===2?distance(after)/Math.max(1,distance(before)):1;
    scale(ratio,average(before),average(after),false);
  };
  view.onlostpointercapture=view.onpointercancel=view.onpointerup=e=>{
    pointers.delete(e.pointerId);
    if(!pointers.size)view.classList.remove('moving');
  };
  view.addEventListener('click',e=>{
    if(e.detail&&gesture){e.preventDefault();e.stopPropagation()}
  },true);
  // A tabbed-to terminal should never be stranded off screen.
  view.addEventListener('focusin',e=>{
    if(!bounds||!e.target.matches('button:focus-visible'))return;
    const b=e.target.getBoundingClientRect(),v=view.getBoundingClientRect();
    if(b.left<v.left||b.right>v.right||b.top<v.top||b.bottom>v.bottom-58){
      x+=(v.left+v.right-b.left-b.right)/2;
      y+=(v.top+v.bottom-b.top-b.bottom-58)/2;
      fit=false;draw(false);
    }
  });
  return {actions,center,moving:()=>pointers.size!==0,
    set(next,reset){
      bounds=next;
      if(!bounds?.w)return;
      if(fit||reset)center(null,false);else draw(false);
    }};
}
