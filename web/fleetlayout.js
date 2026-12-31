// Place connected subtrees as units. A second row is fed by a rail outside
// the row above it, so no connector cuts through another terminal.
export const width=238, height=120;
const gap=16, pad=20, head=51, branch=38;
const center=(cell)=>cell.x+cell.w/2;
const extent=(items,key)=>Math.max(...items.map(i=>i[key]));
function arrange(items,limit){
  const rows=[];
  for(const item of items){
    let row=rows.at(-1);
    if(!row||row.w+gap+item.w>limit){
      row={items:[],w:0,h:0};rows.push(row);
    }
    item.x=row.w?row.w+gap:0;
    row.items.push(item);
    row.w=item.x+item.w;
    row.h=Math.max(row.h,item.h);
  }
  return rows;
}
function subtree(node,children,columns){
  const kids=children.get(node.id);
  const base={node,w:width,h:height,children:[],wires:[]};
  if(!kids)return base;
  const parts=kids.map(child=>subtree(child,children,columns));
  const across=parts.length>columns?Math.ceil(parts.length/Math.ceil(parts.length/columns)):columns;
  const rows=arrange(parts,across*(width+gap)-gap);
  base.w=extent(rows,'w')+(rows.length>1?gap:0);
  const mid=base.w/2;
  let lastY;
  for(const row of rows){
    const y=base.h+branch, elbow=y-branch/2;
    let x=(base.w-row.w)/2+(rows.length>1?gap/2:0);
    for(const part of row.items){part.x+=x;part.y=y;base.children.push(part)}
    const lo=center(row.items[0]),hi=center(row.items.at(-1));
    if(lastY){
      base.wires.push('M0 '+lastY+' V'+(elbow-6)+' q0 6 6 6 H'+hi);
    }else{
      base.wires.push('M'+mid+' '+height+' V'+elbow+' M'+(rows.length>1?6:Math.min(lo,mid))+' '+elbow+' H'+Math.max(mid,hi));
      if(rows.length>1)base.wires.push('M6 '+elbow+' q-6 0 -6 6');
    }
    for(const child of row.items)base.wires.push('M'+center(child)+' '+elbow+' V'+y);
    lastY=elbow+6;
    base.h=y+row.h;
  }
  return base;
}

function makePanel(group,children,columns){
  const roots=group.roots.map(n=>subtree(n,children,columns));
  const across=roots.length>columns?Math.ceil(roots.length/Math.ceil(roots.length/columns)):columns;
  const rows=arrange(roots,across*(width+gap)-gap);
  const w=extent(rows,'w')+pad*2;
  const nodes=[],wires=[];
  function add(item,x,y){
    nodes.push({node:item.node,x:x+(item.w-width)/2,y});
    if(item.wires.length)wires.push({x,y,path:item.wires.join(' ')});
    for(const part of item.children)add(part,x+part.x,y+part.y);
  }
  let y=head;
  for(const row of rows){
    for(const part of row.items)add(part,pad+part.x,y);
    y+=row.h+gap;
  }
  return {project:group.project,w,h:y+pad-gap,nodes,wires};
}

function pack(panels,limit){
  const boxes=[],space=24;
  // Candidate left edges come from already placed boxes. Pick the lowest
  // available shelf so that smaller groups can use space next to a tall team.
  for(const panel of panels){
    let x=0,y=Infinity;
    for(const left of [0,...boxes.map(b=>b.x+b.w+space)]){
      if(left+panel.w>limit)continue;
      let top=0;
      for(const b of boxes){
        if(b.x<left+panel.w+space&&b.x+b.w+space>left)top=Math.max(top,b.y+b.h+space);
      }
      if(top<y||top===y&&left<x){x=left;y=top}
    }
    boxes.push({...panel,x,y});
  }
  return {boxes,w:Math.max(...boxes.map(b=>b.x+b.w)),h:Math.max(...boxes.map(b=>b.y+b.h))};
}

// One bounded panel per lead with helpers. Independent sessions and assignments
// share project space, but get no invented parent links.
export function layout(nodes,ratio){
  if(!nodes.length)return {boxes:[],w:0,h:0};
  const ids=new Set(nodes.map(n=>n.id));
  const children=new Map(),loose=new Map(),groups=[];
  for(const n of nodes){
    if(!ids.has(n.parent))continue;
    if(!children.has(n.parent))children.set(n.parent,[]);
    children.get(n.parent).push(n);
  }
  for(const node of nodes){
    if(ids.has(node.parent))continue;
    const {project}=node;
    if(children.has(node.id)){groups.push({project,roots:[node]});continue}
    if(!loose.has(project)){
      const group={project,roots:[]};
      groups.push(group);loose.set(project,group);
    }
    loose.get(project).roots.push(node);
  }
  let best,score=Infinity;
  for(let cols=2;cols<=6;cols++){
    const panels=groups.map(g=>makePanel(g,children,cols)).sort((a,b)=>b.h-a.h||b.w-a.w);
    const max=extent(panels,'w'),area=panels.reduce((s,p)=>s+p.w*p.h,0);
    const ideal=Math.sqrt(area*ratio);
    for(let step=0;step<=10;step++){
      const attempt=pack(panels,Math.max(max,ideal*(.85+step*.055)));
      const cost=Math.max(attempt.w/ratio,attempt.h);
      if(cost<score){best=attempt;score=cost}
    }
  }
  return best;
}
