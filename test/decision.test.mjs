import test from 'node:test';
import assert from 'node:assert/strict';
import { lab,usage } from './lab.mjs';
import { reviewResult,decisionResult } from '../src/models.mjs';
const brief={kind:'room',roomLead:'gpt',title:'Choose a time slot',goal:'Decide when to work.'};
const format=obj=>[{type:'item.completed',item:{type:'agent_message',text:JSON.stringify(obj)}},
  {type:'turn.completed',usage:{input_tokens:206,output_tokens:35}}].map(e=>JSON.stringify(e)).join('\n');
const decision={recommendation:'Prefer the first gap.',tradeoff:'It can break up the morning.',experiment:'Compare two schedules.'};
test('a recommendation and a review cannot be substituted for each other',()=>{
  assert.throws(()=>reviewResult(format(decision)));
  assert.throws(()=>decisionResult(format({verdict:'accept',reason:'Fine.',critical:[]})));
  assert.throws(()=>decisionResult(format({...decision,experiment:''})));
  assert.deepEqual(decisionResult(format(decision)).decision,decision);
});
test('one opt-in discussion runs on the host in order and cannot verify work',async t=>{
  const log=[];
  const {complete,control,db,draft}=lab(t,{
    gemini:async()=>{log.push('proposal');return {answer:'Find the earliest opening.',usage:usage()}},
    claude:async input=>{assert.match(input,/earliest opening/);log.push('critique');return {answer:'Mornings matter.',usage:usage()}},
    decision:async input=>{assert.equal(JSON.parse(input).objection,'Mornings matter.');log.push('decision');return decisionResult(format(decision))}
  });
  control.role='host';
  const key='test-room';
  const j=await complete({...brief,nonce:key});
  assert.deepEqual(log,['proposal','critique','decision']);
  assert.equal(j.status,'reported');
  assert.equal(j.review,null);
  assert.deepEqual(JSON.parse(db.file(j.id,'1-decision.json')),decision);
  assert.match(db.file(j.id,'1-discussion.txt').toString(),/Smallest test/);
  assert.equal(j.calls.filter(c=>c.provider==='gpt').length,1);
  await assert.rejects(draft({...brief,nonce:key,roomLead:undefined}),/different task/);
  await assert.rejects(draft({roomLead:'gpt'}),/discussion/);
});
test('no live host, missing worker or shifted assignment means no discussion charge',async t=>{
  const {draft,approve,control,db}=lab(t);
  const j=await draft(brief);
  assert.ok(j.forecast.estimates.gpt>0&&j.forecast.estimates.claude>0&&j.forecast.estimates.gemini>0);
  await assert.rejects(approve(j),/M4/);
  control.role='host';control.workers.disabled.add('review');
  await assert.rejects(approve(j),/M4/);
  assert.equal(db.calls().length,0);
});
