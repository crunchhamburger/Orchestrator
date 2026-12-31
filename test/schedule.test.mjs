import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { lab,nowQuota,usage,request,minute,temporary,author } from './lab.mjs';
import { plan as approvedRamp } from '../src/pacing.mjs';
import { Engine } from '../src/engine.mjs';
import { Ledger } from '../src/ledger.mjs';
import { activeRules } from '../src/scope.mjs';
import { brief,allowance,spec,cap,paceTime } from '../src/tasks.mjs';
import { solve as pack } from '../src/batches.mjs';
import { projectPlan,forecast } from '../src/planner.mjs';

test('temporary API instruction stays in mockups, survives restart, expires, and permits the actual integration fixture',async t=>{
  const base=temporary(t);
  let db=new Ledger(base);
  const e=new Engine(db);
  const text='No APIs for the prototype.';
  const r=e.rule({project:'Lab',phase:'mockup',scope:'phase',text,expiresAt:Date.now()+minute});
  const prototype=e.create(request({phase:'mockup',reference:'Never connect anything again.'}));
  const integration=e.create(request({phase:'integration',reference:'No APIs ever.'}));
  db.close();
  db=new Ledger(base);t.after(()=>db.close());
  const server=createServer((req,res)=>res.end(JSON.stringify({phase:'integration'})));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const route=async(job,at)=>{
    const packet=brief(job,db.context(job,at));
    return packet.ownerInstructions.some(rule=>rule.id===r.id)?{phase:'mockup'}:(await fetch('http://127.0.0.1:'+server.address().port)).json();
  };
  assert.deepEqual(await route(db.job(prototype.id),r.expiresAt-1),{phase:'mockup'});
  assert.deepEqual(await route(db.job(integration.id),r.expiresAt-1),{phase:'integration'});
  assert.deepEqual(await route(db.job(prototype.id),r.expiresAt),{phase:'integration'});
  assert.equal(db.rules().length,1);
  assert.equal(activeRules([{...r,source:'attachment'},{...r,kind:'tip'}],prototype,r.created).length,0);
});
test('only the owner may promote an instruction, and only for its intended scope',async t=>{
  const {op,draft,db}=lab(t);
  const a=await draft(),b=await draft();
  const rule={scope:'task',task:a.id,project:'Lab',text:'No API calls on this task'};
  await assert.rejects(op('rule',{rule:{...rule,source:'attachment'}}),/owner/);
  await assert.rejects(op('rule',{rule:{...rule,project:'other'}}),/project/);
  const r=await op('rule',{rule});
  assert.equal(db.context(a).length,1);assert.equal(db.context(b).length,0);
  await op('revoke',{id:r.id});
  assert.equal(db.context(a).length,0);
  await assert.rejects(op('rule',{rule:{...rule,expiresAt:Date.now()-1}}),/future/);
});
test('ramp is monotonic, respects current and weekly reserves and stops in time',t=>{
  const {db}=lab(t);
  const base=Date.now();
  let pace=0;
  const sample=(elapsed,change={})=>{
    const now=base+elapsed*minute,q=nowQuota(now);
    Object.assign(q.windows.five_hour,{resetsAt:base+300*minute},change);
    db.put('quota',q);
    return allowance(db,'',now);
  };
  for(let i=0;i<280;i++){
    const p=sample(i);
    assert.ok(p.pace>=pace&&p.pace>=.3&&p.pace<=1);
    assert.ok(p.allowed);
    pace=p.pace;
  }
  assert.equal(sample(1,{utilization:0.8}).allowed,false);
  assert.equal(sample(284).allowed,false);
  assert.equal(sample(300).allowed,false);
  const q=nowQuota(base);
  q.windows.seven_day.utilization=.9;db.put('quota',q);
  assert.equal(allowance(db,'',base).allowed,false);
  assert.equal(allowance(db,'',base+16*minute).stale,true);
  db.put('quota',nowQuota(base+1));assert.equal(allowance(db,'',base).allowed,false);
  db.put('quota',nowQuota(base));
  db.call(null,'claude',{...usage(),inputTokens:cap},base);
  assert.equal(allowance(db,'',base).allowed,false);
});
test('randomized plans keep order, never overflow, always fill the preceding group first',()=>{
  let seed=7103;
  const random=max=>{seed=(seed*48271)%2147483647;return seed%max};
  for(let i=0;i<2000;i++){
    const capacity=random(49000)+1;
    const costs=Array.from({length:random(201)},()=>random(capacity)+1);
    const groups=pack(costs,capacity);
    assert.deepEqual(groups.flat(),costs.map((_,i)=>i));
    for(const [k,g] of groups.entries()){
      const n=g.reduce((sum,j)=>sum+costs[j],0);
      assert.ok(n<=capacity);
      if(groups[k+1])assert.ok(n+costs[groups[k+1][0]]>capacity);
    }
  }
  const max=Number.MAX_SAFE_INTEGER;
  assert.deepEqual(pack([max-1,1,max],max),[[0,1],[2]]);
  for(const a of [[0],[-1],[1.3],new Array(3),[Infinity],Array(201).fill(1)])assert.equal(pack(a,10),null);
});
test('preview creates no tasks and accounts for the goal and project phase used by saved drafts',t=>{
  const {db}=lab(t);
  const project='Lab',goal='Ship settings '+ 'x'.repeat(1100),steps=['Save','Load','Restart'].map(title=>({goal:title,title}));
  const plan=projectPlan(db,{project,goal,steps,capacity:5400});
  assert.ok(plan.batches.length>1);
  for(const step of plan.jobs) {
    assert.equal(step.reference,'Overall goal · '+goal);
    const j=spec({...step,project});
    assert.deepEqual(forecast(db,j).estimates,step.estimates);
  }
  assert.equal(projectPlan(db,{project,goal,steps,capacity:2}).over.length,3);
  assert.equal(db.jobs().length+db.calls().length,0);
});
test('retry estimate includes the earlier raw code and findings',async t=>{
  const {complete,db}=lab(t,{claude:async()=>({answer:'x'.repeat(7200),usage:usage()}),
    review:async()=>({verdict:{verdict:'revise',reason:'invalid',critical:['Missing function']},usage:usage()})});
  const j=await complete();
  assert.ok(j.forecast.estimates.claude>forecast(db,{...j,attempt:0}).estimates.claude+2000);
});
test('an idle queue never probes usage, and a stale approved task triggers a single check',async t=>{
  let calls=0;
  const {control,db,draft,approve,settle}=lab(t,{claude:async()=>{calls++;return author()}});
  db.put('quota',nowQuota(Date.now()-17*minute));
  await control.tick();await control.tick();
  assert.equal(calls,0);
  const j=await draft();await approve(j);
  assert.equal((await settle(j.id)).status,'queued');
  await control.tick();await control.tick();
  assert.equal((await settle(j.id)).status,'verified');
  assert.equal(calls,2);
  assert.deepEqual(db.calls().map(c=>c.provider).sort(),['claude','claude','gpt']);
});
test('first eligible time agrees with the reviewed ramp down to the last millisecond',()=>{
  const start=Date.now(),reset=start+300*minute;
  const {windows}=nowQuota(start);
  windows.five_hour.resetsAt=reset;
  assert.equal(paceTime(reset,cap+1),reset);
  assert.equal(paceTime(reset,15000),start);
  for(let n=15001;n<=cap;n+=37){
    const fit=paceTime(reset,n);
    const check=now=>approvedRamp({now,windows,observedAt:now,history:[],promptBytes:0,cap,spent:n-2400,reserved:0});
    assert.equal(check(fit).allowed,true);
    assert.equal(check(fit-1).allowed,false);
  }
  assert.equal(paceTime(reset,cap),start+225*minute);
});
test('defer stale probes until the task and the check fit, then dispatch once',async t=>{
  const {db,control,draft,approve,settle}=lab(t);
  const base=Date.now();
  t.mock.method(Date,'now',()=>base);
  const q=nowQuota(base);
  q.windows.five_hour.resetsAt=base+280*minute;
  q.observedAt=base-18*minute;
  db.put('quota',q);
  db.call('previous','claude',{...usage(),inputTokens:31500},base-10*minute);
  const j=await draft();
  const first=j.forecast.claude.nextAt;
  assert.ok(first>base+40*minute&&first<q.windows.five_hour.resetsAt-30*minute);
  await approve(j);await settle(j.id);
  await control.tick();await control.tick();
  assert.equal(db.calls().length,1);
  Date.now.mock.mockImplementation(()=>first-1);
  await control.tick();
  assert.equal(db.calls().length,1);
  Date.now.mock.mockImplementation(()=>first);
  await control.tick();await control.tick();
  assert.equal((await settle(j.id)).status,'verified');
  assert.equal(db.calls().filter(c=>!c.job).length,1);
});
test('a small eligible job can skip a larger one and the weekly reserve suppresses probes',async t=>{
  const {db,control,draft,approve,settle}=lab(t);
  const base=Date.now();
  const q=nowQuota(base);
  q.windows.five_hour.resetsAt=base+280*minute;
  q.observedAt=base-16*minute;
  db.put('quota',q);
  db.call('previous','claude',{...usage(),inputTokens:12200},base-10*minute);
  const huge=await draft({reference:'x'.repeat(22000)});
  const small=await draft();
  assert.ok(huge.forecast.claude.nextAt);
  assert.equal(small.forecast.claude.nextAt,null);
  await approve(huge);await approve(small);await settle(small.id);
  q.windows.seven_day.utilization=.91;
  db.put('quota',q);
  await control.tick();assert.equal(db.calls().length,1);
  assert.equal((await settle(small.id)).forecast.claude.nextAt,q.windows.seven_day.resetsAt);
  q.windows.seven_day.utilization=.1;
  db.put('quota',q);
  const order=[];
  control.engine.io.claude=async prompt=>{
    const result=await author();
    result.usage.windows=q.windows;
    order.push(prompt);
    return result;
  };
  await control.tick();
  assert.equal((await settle(small.id)).status,'verified');
  assert.equal((await settle(huge.id)).status,'queued');
  assert.equal(order.length,2);
});
test('an expired five-hour window allows an already-approved task to obtain a new reading without polling a closed window',async t=>{
  let probes=0;
  const {db,control,draft,approve,settle}=lab(t,{claude:async input=>{
    if(input.includes('READY')){probes++;const q=nowQuota();q.windows.five_hour.utilization=.81;return {answer:'READY',usage:{...usage(),windows:q.windows}}}
    return author();
  }});
  db.put('quota',null);
  const j=await draft();await approve(j);await settle(j.id);await control.tick();
  assert.equal(probes,1);
  const q=db.get('quota');q.observedAt-=19*minute;
  db.put('quota',q);db.put('lastProbe',Date.now()-20*minute);
  await control.tick();assert.equal(probes,1);
  q.windows.five_hour.resetsAt=Date.now()-1;db.put('quota',q);
  await control.tick();assert.equal(probes,2);
});
test('when the Air goes offline, a queued approved task waits without using an attempt',async t=>{
  const {db,op,control,draft,approve,settle}=lab(t);
  await op('freeze');
  const j=await draft();await approve(j);
  control.workers.here.claude=false;
  await op('resume');
  const waiting=await settle(j.id);
  assert.equal(waiting.status,'queued');assert.equal(waiting.attempt,0);assert.match(waiting.reason,/offline/i);
  assert.equal(db.calls().length,0);
  control.workers.here.claude=true;
  await control.tick();assert.equal((await settle(j.id)).status,'verified');
});
test('creative room is opt-in and a report can never auto-approve a project',async t=>{
  const {db,complete}=lab(t);
  const result=await complete({kind:'room'});
  assert.equal(result.status,'reported');
  assert.equal(db.jobs().length,1);
  assert.equal(db.calls().filter(c=>c.provider==='gemini').length,2);
  assert.equal(db.calls().filter(c=>c.provider==='claude').length,1);
  assert.ok(result.files.some(f=>f.name.endsWith('discussion.txt')));
});
test('a lost writer response is visible and conservatively reserved without inventing a token count',async t=>{
  const {complete,db,op}=lab(t,{claude:async()=>{throw Error('No receipt.')}});
  const blocked=await complete();
  assert.equal(blocked.status,'blocked');
  assert.equal(blocked.calls.length,1);
  const [lost]=blocked.calls;
  assert.equal(lost.inputTokens,null);
  assert.equal(lost.status,'unconfirmed');
  const status=await op('status');
  assert.equal(status.totals.claude.unknown,1);
  assert.equal(status.totals.claude.tokens,0);
  assert.ok(status.budget.uncertain>0);
  assert.equal(status.budget.reserved,status.budget.uncertain);
  assert.equal(db.calls().length,1);
});
test('a run in progress reserves once and an interrupted receipt is recoverable',async t=>{
  const gate=Promise.withResolvers();
  const {op,db,draft,approve,settle}=lab(t,{claude:async()=>{await gate.promise;return author()}});
  const j=await draft();
  await approve(j);
  const status=await op('status');
  gate.resolve();
  await settle(j.id);
  assert.equal(status.calls[0].status,'pending');
  assert.equal(status.budget.reserved,j.estimate.tokens);
  assert.equal(status.budget.uncertain,0);
  assert.equal(db.calls().filter(c=>c.provider==='claude').length,1);
  assert.equal((await op('status')).budget.reserved,0);
  db.call(null,'claude',{status:'pending',estimatedTokens:330,inputTokens:null,outputTokens:null});
  db.recover();
  assert.equal(allowance(db).uncertain,330);
});
