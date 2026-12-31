import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { lab, request, usage, author, sandbox, accepted, minute, temporary } from './lab.mjs';
import { Ledger, digest } from '../src/ledger.mjs';
import { Engine } from '../src/engine.mjs';
import { exportState, importState } from '../src/snapshot.mjs';
import { reviewResult } from '../src/models.mjs';

test('one idempotent draft, one paid attempt, one fresh reviewer and one test for the same bytes',async t=>{
  const calls=[];
  const {draft,op,approve,settle,db}=lab(t,{
    claude:async prompt=>{calls.push('writer');assert.match(prompt,/Never|no delegation/i);return author()},
    review:async prompt=>{calls.push('review');assert.match(prompt,/return a\+b/);return accepted()},
    check:async source=>{calls.push('check');return sandbox(source)}
  });
  const j=await draft({nonce:'same'});
  assert.equal((await draft({nonce:'same'})).id,j.id);
  await assert.rejects(draft({nonce:'same',goal:'Other request'}),/different task/);
  assert.deepEqual(calls,[]);
  await approve(j);
  await assert.rejects(approve(j));
  const done=await settle(j.id);
  assert.deepEqual(calls,['writer','review','check']);
  assert.equal(done.status,'verified');
  assert.equal(done.reviewSha,done.sha);
  assert.equal(done.checks.sha,done.sha);
  assert.equal(done.calls.length,2);
  assert.equal(db.files(j.id).length,4);
  assert.throws(()=>db.save(j.id,'1-source.mjs','override'),/already/);
  assert.throws(()=>db.db.exec('DELETE FROM events'),/append only/);
  await assert.rejects(op('reassign',{id:j.id,value:'qwen'}),/finished/);
});
test('an unapproved or stale task cannot start',async t=>{
  const {draft,op,approve}=lab(t);
  const j=await draft();
  await assert.rejects(op('start',{id:j.id}),/approval|review/i);
  await op('rule',{rule:{scope:'task',project:'Lab',task:j.id,text:'Skip UI for this task only'}});
  await assert.rejects(approve(j),/changed/);
});
test('a rule change while queued voids approval, including after a restart',async t=>{
  const {op,draft,approve,db,settle}=lab(t);
  await op('freeze');
  const j=await draft();
  await approve(j);
  await op('rule',{rule:{scope:'phase',project:'Lab',phase:'build',text:'Use fixture data only'}});
  db.recover();
  await op('resume');
  const task=await settle(j.id);
  assert.equal(task.status,'paused');
  assert.equal(task.attempt,0);
  assert.equal(task.calls.length,0);
});
test('interrupt after dispatch does not retry or finish the cancelled work',async t=>{
  const gate=Promise.withResolvers();
  const {op,draft,approve,db,settle}=lab(t,{claude:async()=>{await gate.promise;return author()}});
  const j=await draft();
  await approve(j);
  assert.equal(db.job(j.id).status,'writing');
  await op('pause',{id:j.id});
  await op('reassign',{id:j.id,value:'qwen'});
  gate.resolve();
  const after=await settle(j.id);
  assert.equal(after.status,'draft');
  assert.equal(after.attempt,1);
  assert.equal(after.author,'qwen');
  assert.equal(after.calls.length,1);
  assert.ok(!after.sha);
  await assert.rejects(approve(after),/differently/);
  await approve(after,'Check the same example with the local worker.');
  assert.equal((await settle(j.id)).status,'verified');
});
test('two rejections require a revised brief and preserve each attempt',async t=>{
  const {complete,approve,settle,db}=lab(t,{review:async()=>({verdict:{verdict:'revise',reason:'Missed edge',critical:['zero']},usage:usage()})});
  const first=await complete();
  assert.equal(first.status,'blocked');
  assert.equal(first.attempt,1);
  await assert.rejects(approve(first),/differently/);
  await approve(first,'Reproduce the zero edge first.');
  const done=await settle(first.id);
  assert.equal(done.status,'blocked');
  assert.match(done.reason,/shared assumption/);
  assert.equal(done.attempt,2);
  assert.equal(done.files.filter(f=>f.name.endsWith('source.mjs')).length,2);
  assert.throws(()=>new Engine(db).action(done.id,'start','Same task.'),/Two attempts/);
});
test('in-flight scope changes prevent sharing the candidate with a reviewer',async t=>{
  const gate=Promise.withResolvers();
  const {draft,op,approve,settle}=lab(t,{claude:async()=>{await gate.promise;return author()}});
  const j=await draft();await approve(j);
  await op('rule',{rule:{scope:'global',text:'Use approved vendors only'}});
  gate.resolve();
  const done=await settle(j.id);
  assert.equal(done.status,'blocked');
  assert.equal(done.calls.length,1);
  assert.match(done.reason,/scope/);
});
test('a code proposal, a worker report and a failed test never count as verified',async t=>{
  const {complete}=lab(t,{check:async source=>({...await sandbox(source),pass:false,note:'Incorrect output.'})});
  assert.equal((await complete({kind:'code'})).status,'awaiting_test');
  assert.equal((await complete({kind:'research'})).status,'reported');
  assert.equal((await complete()).status,'blocked');
});
test('corrupted evidence, a missing receipt and a forged success withdraw verification',async t=>{
  for(const fault of ['hash','file','row','tests','passed']){
    const {complete,task,base,db}=lab(t);
    const j=await complete();
    const output=join(base,'artifacts',j.id);
    if(fault==='hash')writeFileSync(join(output,j.sourceName),'changed');
    if(fault==='file')unlinkSync(join(output,'1-review.json'));
    if(fault==='row')db.db.prepare('DELETE FROM files WHERE job=? AND name=?').run(j.id,'1-review.json');
    if(fault==='tests')db.change(j.id,{checks:{...j.checks,match:[false]}});
    if(fault==='passed')db.change(j.id,{review:{...j.review,critical:['Wrong result']}});
    const changed=await task(j.id);
    assert.equal(changed.status,'blocked',fault);
    assert.equal(changed.integrity,false,fault);
    assert.ok(!changed.forecast);
  }
});
test('wrong revision or empty test result cannot pass',async t=>{
  for(const check of [async()=>({sha:'0',pass:true}),async source=>({sha:digest(source),pass:true,match:[],results:[]})]){
    const {complete,db}=lab(t,{check});
    const done=await complete();
    assert.equal(done.status,'blocked');
    assert.notEqual(db.job(done.id).status,'verified');
  }
});
test('a restart pauses unfinished work, preserves records, and keeps idle drafts idle',t=>{
  const base=temporary(t);
  let db=new Ledger(base);
  const engine=new Engine(db);
  const a=engine.create(request()),b=engine.create(request());
  db.change(a.id,{status:'reviewing',attempt:1},'Office','Candidate received');
  db.close();
  db=new Ledger(base);
  try {
    db.recover();
    assert.equal(db.job(a.id).status,'paused');
    assert.equal(db.job(a.id).attempt,1);
    assert.equal(db.job(b.id).status,'draft');
    assert.equal(db.calls().length,0);
    assert.match(db.events(a.id).at(-1).note,/Automatic retries disabled/);
  }finally{db.close()}
});
test('a migration needs all artifacts and can only bootstrap an empty host once',async t=>{
  const {db,complete}=lab(t);
  const dest=lab(t).db;
  const j=await complete();
  const data=exportState(db);
  assert.throws(()=>importState(dest,{...data,files:data.files.filter(f=>!f.name.endsWith('review.json'))}),/Verification/);
  assert.equal(dest.jobs().length,0);
  const receipt=importState(dest,data);
  assert.equal(receipt.sha,digest(JSON.stringify(data)));
  assert.equal(dest.detail(j.id).status,'verified');
  assert.throws(()=>importState(dest,data),/already/);
});
test('review accepts only a structured independent response without tool use',()=>{
  const result=[{type:'item.completed',item:{type:'agent_message',text:JSON.stringify({verdict:'accept',critical:[],reason:'OK'})}},
    {type:'turn.completed',usage:{input_tokens:100,cached_input_tokens:60,output_tokens:30}}];
  const format=items=>items.map(x=>JSON.stringify(x)).join('\n');
  assert.equal(reviewResult(format(result)).usage.inputTokens,40);
  for(const type of ['tool_call','file_change','command_execution','mcp_tool_call','web_search','collab_tool_call'])
    assert.throws(()=>reviewResult(format([{type:'item.started',item:{type}},...result])),/tools/);
});
test('review outages can be retried on the same bytes with the writer offline',async t=>{
  let reviews=0,writes=0;
  const {complete,control,approve,settle,db}=lab(t,{
    claude:async()=>{writes++;return author()},
    review:async()=>{if(++reviews===1)throw Error('Reviewer unavailable.');return accepted()}
  });
  const first=await complete();
  assert.equal(first.status,'blocked');
  assert.equal(first.forecast.resumeFrom,'reviewing');
  assert.equal(first.forecast.estimates.claude,undefined);
  control.workers.here.claude=false;db.put('quota',null);
  await approve(first,'Confirm the reviewer is back before reviewing the saved source.');
  const done=await settle(first.id);
  assert.equal(done.status,'verified');
  assert.equal(writes,1);
  assert.equal(reviews,2);
  assert.equal(done.sha,first.sha);
  assert.equal(done.attempt,2);
});
test('if the sandbox was unavailable, a new test does not repeat either model call',async t=>{
  let checks=0;
  const {complete,control,approve,settle}=lab(t,{check:async source=>{if(++checks===1)throw Error('Harness interrupted.');return sandbox(source)}});
  const first=await complete();
  assert.equal(first.forecast.resumeFrom,'checking');
  assert.equal(first.forecast.total,0);
  control.workers.here.claude=control.workers.here.review=false;
  await approve(first,'Check the restored harness on the accepted bytes.');
  const done=await settle(first.id);
  assert.equal(done.calls.length,2);
  assert.equal(done.status,'verified');
  assert.equal(done.sha,first.sha);
  assert.equal(done.reviewSha,first.reviewSha);
});
test('an instruction change invalidates a resumable review and requires fresh writing',async t=>{
  const {complete,op,task,approve}=lab(t,{review:async()=>{throw Error('Review stopped')}});
  const j=await complete();
  await op('rule',{rule:{text:'Bound all inputs',scope:'project',project:j.project}});
  await assert.rejects(approve(j,'Try it again'),/changed/);
  const updated=await task(j.id);
  assert.ok(!updated.forecast.resumeFrom);
  assert.ok(updated.forecast.estimates.claude>0);
});
test('a paused worker cannot consume attempts, while an unrelated worker remains available',async t=>{
  const {op,draft,approve,complete,settle,db}=lab(t);
  await op('freeze');
  const j=await draft();
  await approve(j);
  await op('workerState',{provider:'claude',enabled:false});
  await op('resume');
  const waiting=await settle(j.id);
  assert.equal(waiting.attempt,0);
  assert.equal(waiting.status,'queued');
  assert.match(waiting.reason,/paused/i);
  assert.equal(db.calls().length,0);
  assert.equal((await complete({kind:'research'})).status,'reported');
  await op('workerState',{provider:'claude',enabled:true});
  assert.equal((await settle(j.id)).status,'verified');
  assert.equal((await op('status')).devices.providers.claude,'host');
});
