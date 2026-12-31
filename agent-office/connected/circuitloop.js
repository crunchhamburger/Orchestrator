// A single set of accessible sections. Move the offscreen first/last section to
// cover the viewport past either end, then recenter at the identical frame.
// Native touch, wheel, keyboard scrolling and browser pinch zoom are preserved.
export function continuousMap(container){
  let height=0,pages=[],first,last,span=0,end=0,armed=false,where='';
  const place=(side)=>{
    if(side===where)return;
    where=side;
    first.style.top=side==='after'?span+'px':'';
    last.style.top=side==='before'?-span+'px':'';
  };
  const shift=y=>{
    if(!height||!armed)return;
    if(y<.55){
      place('after');
      window.scrollTo({top:span,behavior:'instant'});
      return;
    }
    if(y>end-.55){
      place('before');
      window.scrollTo({top:height+Math.max(0,y-end),behavior:'instant'});
      return;
    }
    place(y<height*1.5?'before':y>span-height*.5?'after':'center');
  };
  function align(next,keep=0){
    const size=next[0]?.getBoundingClientRect().height;
    if(!size)return;
    if(size===height&&armed&&pages.length===next.length&&next.every((el,i)=>el===pages[i]))return;
    if(first)first.style.top='';
    if(last)last.style.top='';
    pages=[...next];first=pages[0];last=pages.at(-1);
    height=size;span=height*pages.length;end=span+height;where='';
    container.style.setProperty('--loop-space',height+'px');
    const target=height*(Math.max(0,Math.min(keep,pages.length-1))+1);
    armed=true;shift(target);window.scrollTo({top:target,behavior:'instant'});
  }
  function reset(){
    armed=false;where='';height=0;
    if(first)first.style.top='';
    if(last)last.style.top='';
    container.style.removeProperty('--loop-space');
  }
  window.addEventListener('scroll',()=>shift(scrollY),{passive:true});
  return {align,reset,background(){
    return span?Math.sin(2*Math.PI*(scrollY-height)/span)*span/(2*Math.PI):0;
  }};
}
