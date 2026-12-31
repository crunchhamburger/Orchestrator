import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionNodes } from '../web/fleetsessions.js';

test('a busy helper does not mark its lead as working or change its last event',()=>{
  const log=[{t:30,kind:'check',text:'npm test',result:'pass'},{t:20,kind:'edit',text:'parse.js'},
    {t:20,kind:'ask',text:'Fix parser'}];
  const root={id:'aa0000000000',project:'Parser',kind:'codex',name:'Mochi',task:'Fix parser',
    status:'working',why:'1 helper is working.',first:10,last:60,self:{first:10,last:30,status:'finished'},log,
    helpers:[
      {id:'aa0000000002',up:'aa0000000001',status:'working',first:40,last:60,job:'tester',task:'Check examples',
        doing:{does:{running:true,text:'npm run check'}}},
      {id:'aa0000000001',up:'',job:'builder',status:'quiet',first:25,last:45}
    ]};
  const [lead,child,parent]=sessionNodes({agents:[root]});
  assert.deepEqual(lead,{id:root.id,parent:null,project:'Parser',kind:'codex',provider:'Codex',name:'Mochi',
    title:'Fix parser',status:'finished',started:10,updated:30,reason:'npm test · pass',
    events:[{at:20,actor:'ask',note:'Fix parser'},{at:20,actor:'edit',note:'parse.js'},{at:30,actor:'check',note:'npm test · pass'}]});
  assert.equal(log[0].t,30);
  assert.equal(parent.parent,lead.id);
  assert.equal(child.parent,parent.id);
  assert.equal(child.name,'Tester');
  assert.equal(child.reason,'npm run check');
  assert.equal(child.provider,lead.provider);
  assert.equal(child.project,lead.project);
});

test('inbox mirrors and duplicate nodes are omitted, while outside records stay labelled',()=>{
  const source={id:'b00000000000',kind:'other'};
  const question={id:'c00000000000',kind:'claude',status:'needs',why:'Which file?',log:[{t:11,kind:'run',text:'ls',ok:false}]};
  const mirror={id:'d00000000000',kind:'other',helpers:[{id:'e00000000000'}]};
  const nodes=sessionNodes({agents:[source,mirror,question,source,{id:'bad'},null]},[{inbox:mirror.id}]);
  assert.deepEqual(nodes.map(n=>n.provider),['Inbox','Claude Code']);
  assert.equal(nodes[1].reason,'Which file?');
  assert.equal(nodes[1].events[0].note,'ls · failed');
  assert.deepEqual(sessionNodes({queueOnly:true}),[]);
});

test('cycles, missing links and foreign IDs cannot produce disconnected or cross-team branches',()=>{
  const [id,a,b,c,d,other]=Array.from({length:6},(_,i)=>String(i).padStart(12,'0'));
  const nodes=sessionNodes({agents:[{id,helpers:[{id:a,up:b},{id:b,up:a},{id:c,up:c},{id:d,up:other},
    {id:d},{id:other},{id:'broken'},null]},{id:other}]});
  assert.deepEqual(nodes.map(n=>[n.id,n.parent]),[[id,null],[a,b],[b,id],[c,id],[d,id],[other,null]]);
});
