import test from 'node:test';
import assert from 'node:assert/strict';
import { layout,width,height } from '../web/fleetlayout.js';

function check(nodes,ratio){
  const plan=layout(nodes,ratio),seen=new Set();
  for(const b of plan.boxes){
    assert(b.x>=0&&b.y>=0&&b.x+b.w<=plan.w&&b.y+b.h<=plan.h);
    for(const a of plan.boxes)if(a!==b)assert(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
    for(const {node,x,y} of b.nodes){
      assert(!seen.has(node.id));seen.add(node.id);
      assert.equal(node.project,b.project);
      assert(x>=0&&y>=0&&x+width<=b.w&&y+height<=b.h);
      for(const n of b.nodes)if(n.node!==node)assert(x+width<=n.x||n.x+width<=x||y+height<=n.y||n.y+height<=y);
      if(nodes.some(n=>n.id===node.parent))assert(b.nodes.some(n=>n.node.id===node.parent&&n.y+height<y));
    }
  }
  assert.equal(seen.size,nodes.length);
  return plan;
}

test('nested helpers and multi-row teams remain connected at desktop and phone ratios',()=>{
  const nodes=Array.from({length:291},(_,i)=>{
    const lead=15*Math.floor(i/15);
    const parent=i===lead?null:i%15===2?lead+1:i%15===3?lead+2:lead;
    return {id:i,parent,project:'Group '+(lead%7)};
  }).reverse();
  for(const ratio of [.5,1,1.9])check(nodes,ratio);
});

test('independent assignments and filtered helpers never acquire fictitious parents',()=>{
  const nodes=[{id:1,project:'A'},{id:2,project:'A',parent:0},{id:3,project:'B'}];
  const plan=check(nodes,1.7);
  assert.equal(plan.boxes.length,2);
  assert.equal(plan.boxes.flatMap(b=>b.wires).length,0);
  assert.equal(layout([],1).boxes.length,0);
});
