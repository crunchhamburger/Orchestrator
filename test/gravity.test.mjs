import assert from 'node:assert/strict';
import test from 'node:test';
import { gravityObservation } from '../src/gravity.mjs';
import { reviewProfile } from '../src/reviewer.mjs';
test('only the exact installed code, known review profile and real desk workflow can close the device gate',()=>{
  const sha='1'.repeat(64),db={get:()=>[{id:'goal',taskIds:['slot'],requiresDevice:true}]};
  const job={id:'slot',sha,reviewSha:sha,project:'Gravity Desk',kind:'module',author:'claude',status:'verified',assignedAt:10,
    checks:{sha,pass:true,match:Array(22).fill(true),results:Array(22).fill({ok:true,value:10})},
    cases:Array(22).fill({fn:'gravitySlot',expected:10}),
    review:{verdict:'accept',reason:'Sound.',critical:[]},
    calls:[{at:10,provider:'claude',status:'received'},{at:11,provider:'gpt',status:'received',reviewProfile}]};
  const input={sha,goalId:'goal',build:'h',airBuild:'a',calls:0,created:0,
    installed:{module:sha,bridge:'2'.repeat(64),desk:'3'.repeat(64)},
    observed:{before:[[570,660]],preview:[540,570],saved:[[540,570],[570,660]],undone:[[570,660]],office:job.id},
    screens:['4','5','6'].map(c=>c.repeat(64)),results:Array(22).fill(10)};
  const check=(i={},j={})=>gravityObservation(db,{...job,...j},{build:'h'},{build:'a'},{...input,...i});
  assert.equal(check().sha,sha);
  for(const i of [{results:[]},{calls:1},{installed:{}},{screens:[sha,sha,sha]},{observed:{...input.observed,undone:[]}},
    {sha:'9'.repeat(64)},{airBuild:'old'},{observed:{...input.observed,office:'other'}}])assert.throws(()=>check(i));
  for(const j of [{reviewSha:'bad'},{status:'reported'},{integrity:false},{calls:[]},{assignedAt:15},{kind:'code'}])assert.throws(()=>check({},j));
});
