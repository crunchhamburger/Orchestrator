import test from 'node:test';
import assert from 'node:assert/strict';
import { lab,usage,nowQuota,minute,request,accepted,author,idle } from './lab.mjs';
import { groupOperation,groupGuard } from '../src/runs.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { localServer } from '../src/rpc.mjs';
import { environment,run } from '../src/process.mjs';
import { node,root } from '../src/paths.mjs';

async function setup(t,adapters={},count=3){
  const state=lab(t,adapters);
  state.control.role='host';
  const steps=Array.from({length:count},(_,i)=>({
    title:'Sum '+i,kind:'module',goal:'Return a sum. Step '+i,acceptance:'The sum is five.',
    constraint:'Step '+i+' only.',cases:request().cases
  }));
  const goal=await state.op('goal',{goal:{project:'Lab',nonce:'group',title:'Three steps',objective:'Exercise one approval.',success:'All steps pass.',steps}});
  const input={goalId:goal.id,taskIds:goal.taskIds,until:Date.now()+60*minute,claudeBudget:25000};
  const send=(op,options={})=>state.control.dispatch({...input,...options,op},'peer');
  const preview=(extras={})=>send('runPreview',extras);
  const start=async(extras={})=>send('runOnce',{approval:(await preview(extras)).approval,...extras});
  const finish=async()=>{
    await idle(()=>state.control.engine.running||state.control.engine.probing);
    return Promise.all(input.taskIds.map(state.task));
  };
  return {...state,input,taskIds:input.taskIds,send,preview,start,finish};
}

test('one explicit preview bound to one ordered group runs one attempt per step and charges no idle calls',async t=>{
  const trace=[];
  const {db,input,preview,taskIds,send,finish,control,op}=await setup(t,{
    claude:async s=>{trace.push('write'+s.match(/Step (\d+) only/)[1]);return author()},
    review:async()=>{trace.push('review');return accepted()}
  });
  const plan=await preview();
  assert.equal(plan.ready,true);assert.equal(plan.steps.length,3);
  assert.ok(plan.estimates.claude>0&&plan.estimates.gpt>0);
  assert.equal(plan.cutoff,input.until);
  assert.equal(plan.steps[0].examples,1);assert.equal(db.calls().length,0);
  await assert.rejects(send('runOnce',{approval:plan.approval,until:input.until-1}),/matches/);
  await assert.rejects(send('runOnce',{approval:plan.approval,claudeBudget:24000}),/matches/);
  await assert.rejects(send('runOnce',{approval:plan.approval,taskIds:taskIds.slice(0,2)}),/matches/);
  await assert.rejects(send('runOnce',{approval:'0'.repeat(64)}),/matches/);
  assert.ok(db.jobs().every(j=>j.status==='draft'));
  const r=await send('runOnce',{approval:plan.approval});
  const tasks=await finish();
  assert.deepEqual(tasks.map(j=>j.status),['verified','verified','verified']);
  assert.equal(r.id,tasks[1].group.id);assert.equal(tasks[2].group.position,3);
  assert.deepEqual(trace,['write0','review','write1','review','write2','review']);
  assert.equal((await op('status')).goals[0].verified,3);
  await assert.rejects(send('runOnce',{approval:plan.approval}));
  await control.tick();await control.tick();
  assert.equal(db.calls().length,6);
});

test('the group separates plan checks from worker calls, bounds older records, and keeps unknown usage visible',async t=>{
  const {db,start,finish,control,taskIds}=await setup(t,{},2);
  db.put('quota',nowQuota(Date.now()-16*minute));
  await start();
  await control.tick();
  const tasks=await finish();
  assert.deepEqual(tasks.map(t=>t.status),['verified','verified']);
  const check=db.calls().find(c=>c.job==null);
  assert.equal(check.checkFor,taskIds[0]);
  const fresh=control.status().goals[0];
  assert.deepEqual(fresh.usage.map(c=>[c.provider,c.calls]),[['claude',2],['gpt',2]]);
  const one=fresh.groups[0];
  assert.deepEqual(one.checks,{calls:1,knownTokens:205,unknown:0});
  assert.equal(one.byTime,0);
  assert.equal(one.claude.knownTokens,615);
  assert.equal(one.total.knownTokens,1025);
  assert.equal(one.total.calls,5);
  // No check may drift from another task or a subsequent manual inspection.
  db.call(null,'claude',{...usage(),checkFor:'some-other-task'},check.at);
  db.call(null,'claude',{...usage(),checkFor:null},check.at);
  db.call(null,'claude',usage(),one.first-1);
  db.call(null,'claude',usage(),Date.now()+1000);
  assert.deepEqual(control.status().goals[0].groups[0],one);
  db.call(null,'claude',usage(),check.at);
  db.call(null,'claude',{checkFor:taskIds[0],inputTokens:null,outputTokens:null},check.at);
  const mixed=control.status().goals[0].groups[0];
  assert.equal(mixed.byTime,1);
  assert.deepEqual(mixed.checks,{calls:3,knownTokens:410,unknown:1});
  assert.deepEqual(mixed.total,{calls:7,knownTokens:1230,unknown:1});
  assert.deepEqual(control.status().goals[0].usage,fresh.usage);
});
test('the first review rejection stops the rest without a retry',async t=>{
  const {start,finish,db}=await setup(t,{review:async()=>({verdict:{verdict:'revise',reason:'Wrong input policy.',critical:['Update type checks.']},usage:usage()})});
  await start();
  const a=await finish();
  assert.deepEqual(a.map(j=>j.status),['blocked','paused','paused']);
  assert.equal(a[0].attempt,1);assert.equal(a[1].attempt,0);assert.equal(a[2].attempt,0);
  assert.equal(db.calls().length,2);
  assert.match(a[1].reason,/Step 1/);
});
test('a failed sandbox blocks remaining work after an accepted review',async t=>{
  const {start,finish,db}=await setup(t,{check:async()=>{throw Error('Bad example')}});
  await start();
  const a=await finish();
  assert.deepEqual(a.map(j=>j.status),['blocked','paused','paused']);
  assert.equal(db.calls().length,2);
});
test('one group approval cannot skip a pending step or survive new instructions',async t=>{
  const {db,preview,input,taskIds,send,op}=await setup(t);
  const {approval}=await preview();
  await assert.rejects(preview({taskIds:taskIds.slice(1)}),/previous step/);
  await assert.rejects(preview({taskIds:taskIds.toReversed()}),/consecutive/);
  await assert.rejects(preview({taskIds:[taskIds[0],taskIds[0]]}),/consecutive/);
  await assert.rejects(preview({until:Date.now()-1}),/future/);
  await assert.rejects(preview({until:Date.now()+6*60*minute}),/five hours/);
  await assert.rejects(preview({claudeBudget:0}),/budget/);
  assert.equal((await preview({claudeBudget:1})).approval,undefined);
  await op('rule',{rule:{scope:'task',project:'Lab',task:taskIds[2],text:'Additional instruction.'}});
  await assert.rejects(send('runOnce',{approval}),/matches/);
  await assert.rejects(op('runOnce',{...input,approval}),/Unsupported/);
  assert.equal(db.calls().length,0);
});
test('the preview reserves stale readings and checks when later steps fit before starting the first one',async t=>{
  const {db,preview,send,taskIds}=await setup(t);
  const now=Date.now(),quota=nowQuota(now);
  quota.windows.five_hour.resetsAt=now+300*minute-3000;
  db.put('quota',quota);
  db.call('previous-work','claude',{inputTokens:10600,outputTokens:1300,durationMs:4000});
  const plan=await preview({until:now+120*minute});
  assert.ok(plan.ready,plan.reason);
  const [a,b,c]=plan.pacing;
  assert.equal(a.notBefore,null);
  assert.ok(b.notBefore>now&&c.notBefore>b.notBefore);
  assert.equal(c.check,800);
  assert.equal(plan.estimates.probe,a.check+b.check+c.check);
  const narrowed={until:b.notBefore};
  const narrow=await preview(narrowed);
  assert.ok(!narrow.ready&&!narrow.approval);
  assert.match(narrow.reason,/step 2/);
  await assert.rejects(send('runOnce',{...narrowed,approval:plan.approval}),/step 2/);
  assert.equal((await preview({...narrowed,taskIds:taskIds.slice(0,1)})).ready,true);
  assert.ok(db.jobs().every(j=>j.status==='draft'));
  assert.equal(db.calls().length,1);
});
test('a lost reviewer never falls back to the Air after group approval',async t=>{
  const fixture=await setup(t,{claude:async()=>{
    fixture.control.workers.here.review=false;
    fixture.control.workers.heartbeat({name:'Air',review:true});
    return author();
  }});
  await fixture.start();
  const tasks=await fixture.finish();
  assert.match(tasks[0].reason,/M4 worker/);assert.equal(tasks[1].status,'paused');
  assert.equal(fixture.db.calls().length,1);
});
test('a missing usage receipt or actual spending above the next admission estimate holds the group',async t=>{
  for(const unusual of [{...usage(),inputTokens:29900},{...usage(),inputTokens:null}]){
    const fx=await setup(t,{claude:async()=>({...await author(),usage:unusual})});
    await fx.start();
    const jobs=await fx.finish();
    assert.equal(jobs[0].status,'verified');assert.equal(jobs[1].status,'paused');
    assert.match(jobs[1].reason,/usage|budget/);
    assert.equal(fx.db.calls().length,2);
  }
});
test('pause aborts the active step and holds all later steps',async t=>{
  let began;
  const ready=new Promise(resolve=>{began=resolve});
  const {start,finish,op,db}=await setup(t,{claude:async(s,signal)=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true});began();
  })});
  const {id}=await start();await ready;
  assert.equal((await op('pauseRun',{id})).paused.length,3);
  assert.ok((await finish()).every(j=>j.status==='paused'));
  assert.equal(db.calls().length,1);
  await assert.rejects(op('pauseRun',{id}));
});
test('a queued group stops for altered evidence and never outlives the verification reserve',async t=>{
  const {control,taskIds,preview,start,finish,db}=await setup(t);
  const q=nowQuota();db.put('quota',q);
  const p=await preview({until:Date.now()+250*minute});
  assert.equal(p.cutoff,q.windows.five_hour.resetsAt-15*minute);
  await start();const jobs=await finish();
  const last=db.job(taskIds[2]);
  const cost={tokens:500};
  assert.ok(!groupGuard(control,last,cost));
  assert.ok(groupGuard(control,{...last,group:{...last.group,cutoff:Date.now()-1}},cost).stop);
  writeFileSync(join(db.dir(jobs[0].id),jobs[0].sourceName),'changed');
  const g=groupGuard(control,last,cost);
  assert.ok(g.stop);assert.match(g.reason,/changed/);
});
test('an owner can approve a group through the conversation connector and an intake source cannot',async t=>{
  const {base,control,input,db,finish}=await setup(t);
  const socket=await localServer(q=>groupOperation(control,q),join(base,'control.sock'));
  t.after(()=>socket.close());
  const ask=async(method,args,source)=>{
    const messages=[{method:'initialize',params:{}},{method:'tools/call',params:{name:'office_'+method,arguments:args}}]
      .map((m,id)=>JSON.stringify({jsonrpc:'2.0',id,...m})+'\n').join('');
    const res=await run(node,[join(root,'bin/mcp.mjs'),...(source?[source]:[])],{input:messages,env:{...environment(),OFFICE_HOME:base}});
    const item=JSON.parse(res.output.trim().split('\n').at(-1)).result;
    return item.isError?null:JSON.parse(item.content[0].text);
  };
  const plan=await ask('preview_group',input);
  assert.equal(plan.ready,true);
  assert.equal(await ask('start_group',{...input,approval:plan.approval},'Muse'),null);
  assert.equal(await ask('start_group',input),null);
  assert.equal(db.calls().length,0);
  assert.equal((await ask('start_group',{...input,approval:plan.approval})).status,'queued');
  assert.ok((await finish()).every(j=>j.status==='verified'));
});
