import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { originalOffice,officeSource } from '../bin/edition.mjs';
import { returnLink } from '../bin/view.mjs';
import { lab,usage } from './lab.mjs';
import { officePath,officeTarget } from '../src/officeLinks.mjs';
import { briefing,linkedGoal } from '../src/brief.mjs';
import { Sessions,browserServer } from '../src/web.mjs';
import { chartIdentity,circuitFiles,circuitObservation,expectedDisplay,deviceViews } from '../src/circuit.mjs';
import { digest } from '../src/ledger.mjs';
import { sourcePath,testPath } from '../src/repoProof.mjs';

test('ChatGPT, cmux and the paired browser return to the same repository assignment',t=>{
  const task={kind:'repository',id:'123456abcdef',status:'verified'};
  const url='/office?circuit='+task.id;
  assert.equal(officePath('circuit',task.id),url);
  assert.deepEqual(officeTarget(url),{type:'circuit',value:task.id});
  assert.equal(officePath('view','circuit'),'/office?view=circuit');
  assert.equal(officePath('circuit',task.id+'&start=true'),undefined);
  assert.equal(officeTarget(url+'&next=approve'),undefined);
  assert.equal(returnLink(task,'49321'),'http://127.0.0.1:49321'+url);
  const g=linkedGoal({id:'321456abcdef',tasks:[task]});
  assert.equal(new URL(g.tasks[0].circuitUrl).search,'?circuit='+task.id);
  assert.equal(new URL(briefing(lab(t).control.status()).views.circuit).search,'?view=circuit');
});
test('the chart uses the paired origin and packages every dependency without changing the legacy route',
  {skip:!existsSync(join(officeSource,'connected','desk.js'))},async t=>{
  const {base,op}=lab(t);
  const data=originalOffice();
  const sessions=new Sessions(base);
  const server=await browserServer(q=>op(q.op,q),sessions,0,{officeDir:officeSource});
  t.after(()=>{server.close();server.closeAllConnections()});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/office?view=circuit';
  assert.equal((await fetch(origin+'/space/circuitview.js')).status,401);
  assert.match(await (await fetch(url)).text(),/id="entry"/);
  const auth=await fetch(origin+'/connect',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(sessions.permit('ticket','check'))});
  const headers={cookie:auth.headers.get('set-cookie').split(';')[0]};
  const r=await fetch(url,{headers}),html=await r.text();
  assert.equal(r.status,200);
  assert.match(html,/id="map"/);assert.doesNotMatch(html,/<aside|<form|<script>/);
  assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);
  assert.equal(await (await fetch(origin+'/office?circuit=0123456789ab',{headers})).text(),html);
  assert.equal((await fetch(origin+'/office?circuit=0123456789ab&run=1',{headers})).status,404);
  assert.match(await (await fetch(origin+'/',{headers})).text(),/src="\/space\/desk.js"/);
  const served={'circuit.html':Buffer.from(html)};
  for(const name of [...circuitFiles,'inter.woff2']){
    if(name==='circuit.html')continue;
    const file=await fetch(origin+(name==='inter.woff2'?'/' : '/space/')+name,{headers});
    assert.equal(file.status,200,name);
    served[name]=Buffer.from(await file.arrayBuffer());
  }
  const shipped=chartIdentity(n=>n==='inter.woff2'?readFileSync(new URL('../web/inter.woff2',import.meta.url)):data['space/connected/'+n],digest);
  assert.deepEqual(chartIdentity(n=>served[n],digest),shipped);
  served['circuitloop.js']=Buffer.from('changed');
  assert.notEqual(chartIdentity(n=>served[n],digest).circuit,shipped.circuit);
});
test('per-task plan checks survive unrelated activity without attributing other calls',async t=>{
  const {db,complete}=lab(t),job=await complete();
  const at=Date.now()-2*86400000;
  db.call(null,'claude',{...usage(),checkFor:job.id},at);
  for(let i=0;i<36;i++)db.call(null,'claude',{...usage(),checkFor:'012345abcdef'},at+1+i);
  const info=db.detail(job.id);
  assert.equal(info.planChecks.length,1);
  assert.deepEqual(info.planChecks[0],{checkFor:job.id,at,durationMs:3000,totalTokens:205});
  assert.equal(info.calls.length,2);
});
test('a device receipt requires matching installed code, review, results, project switch and idle ledger',t=>{
  const {db,control}=lab(t);
  const since=Date.now()-10,id='101234abcdef',other='201234abcdef',sha=digest('patch');
  const a={id,kind:'repository',attempt:1,project:'Agent Office',author:'claude',created:since-500,updated:since-100,
    sha,status:'verified',review:{verdict:'accept'},reviewSha:sha,calls:[{totalTokens:123}],planChecks:[{totalTokens:12}],
    files:['review.json','sandbox.json'].map(name=>({name:'1-'+name,intact:true,sha:digest(name)})),
    checks:{isolation:true,pass:true,contract:[true,true],contributed:{pass:1},regression:{pass:3},
      files:{[sourcePath]:digest('code'),[testPath]:digest('tests')}}};
  db.insert({id:other,project:'Other',created:since-200,status:'draft',kind:'code'});
  db.put('goals',[{id:'deadbeef0123',taskIds:[id],requiresDevice:true,project:a.project}]);
  const host={build:'host',circuit:digest('assets'),workflow:digest('code')};
  control.workers.heartbeat({...host,name:'Air',build:'air'});
  const air=control.workers.snapshot().air;
  assert(air.connected);assert.equal(air.circuit,host.circuit);assert.equal(air.workflow,host.workflow);
  const displayed=expectedDisplay(a);
  assert.equal(displayed.tokens,135);
  const input={id,goalId:'deadbeef0123',circuit:host.circuit,build:'host',airBuild:'air',attempt:1,sha,other,
    visits:[id,other,id],displayed,calls:0,created:0,since,screens:Object.fromEntries(deviceViews.map(n=>[n,digest(n)]))};
  const read=(changes={},device=air)=>circuitObservation(db,a,host,device,{...input,...changes});
  assert.equal(read().displayed.counts.total,6);
  for(const bad of [{other:id},{visits:[id,other]},{attempt:2},{created:1},{calls:1},{airBuild:'old'},
    {screens:{...input.screens,run:input.screens.map}},{displayed:{...displayed,review:digest('wrong')}},
    {displayed:{...displayed,tokens:123}},{displayed:{...displayed,counts:{total:6}}}])assert.throws(()=>read(bad));
  for(const bad of [{connected:false},{workflow:sha},{circuit:sha}])assert.throws(()=>read({},{...air,...bad}));
  db.call(null,'claude',usage(),since+1);
  assert.throws(()=>read(),/without running/);
});
