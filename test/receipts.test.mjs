import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, statSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { lab, usage, temporary } from './lab.mjs';
import { tokens, claudeResult, reviewResult } from '../src/models.mjs';
import { tokens as screen } from '../web/ui.js';
import { allowance, cap } from '../src/tasks.mjs';
import { digest } from '../src/ledger.mjs';
import { exportModule } from '../src/export.mjs';

test('inspector, planner and host share the same checked receipt logic',()=>{
  assert.equal(tokens,screen);
  const good=Object.freeze({inputTokens:0,outputTokens:0});
  assert.equal(tokens(good),0);
  assert.equal(tokens(usage()),205);
  assert.equal(tokens(Object.create(good)),null);
  const max=Number.MAX_SAFE_INTEGER;
  assert.equal(tokens({...good,cacheRead:max}),max);
  assert.equal(tokens({...good,cacheRead:max,cacheWrite:1}),null);
  for(const field of ['inputTokens','outputTokens','cacheRead','cacheWrite']){
    for(const v of [null,undefined,false,'0',[],{},1.5,-5,NaN,Infinity,max+1])
      assert.equal(tokens({...good,[field]:v}),null);
  }
  for(const v of [null,undefined,false,0,[],{},''])assert.equal(tokens(v),null);
});
test('incomplete or coerced provider fields remain unknown and reserve only once',t=>{
  const {db,control}=lab(t);
  const message={type:'item.completed',item:{type:'agent_message',text:JSON.stringify({verdict:'accept',reason:'Correct',critical:[]})}};
  const result=receipt=>[message,{type:'turn.completed',usage:receipt}].map(e=>JSON.stringify(e)).join('\n');
  const claude=receipt=>claudeResult(JSON.stringify({type:'result',subtype:'success',result:'OK',num_turns:1,usage:receipt})).usage;
  for(const r of [undefined,{input_tokens:'20',output_tokens:2},{input_tokens:5,output_tokens:0,cached_input_tokens:6}]){
    assert.equal(tokens(reviewResult(result(r)).usage),null);
  }
  assert.equal(tokens(claude({input_tokens:0,output_tokens:0})),0);
  for(const r of [undefined,{input_tokens:30,output_tokens:1,cache_creation_input_tokens:null}]){
    const u=claude(r);
    assert.equal(tokens(u),null);
    db.finishCall(db.beginCall(null,'claude',155),u);
  }
  db.call(null,'claude',usage());
  const s=control.status();
  assert.equal(s.budget.uncertain,310);
  assert.equal(s.budget.reserved,310);
  assert.equal(s.budget.spent,205);
  assert.deepEqual(s.totals.claude,{calls:3,output:50,tokens:205,unknown:2});
  db.call(null,'claude',{inputTokens:'0',outputTokens:1});
  assert.equal(allowance(db).reserved,cap+310);
  assert.equal(allowance(db).allowed,false);
});
test('saving exact reviewed bytes is repeatable and never overwrites an edited file',async t=>{
  const {control,complete,base,db}=lab(t);
  const read=q=>control.dispatch(q);
  const j=await complete();
  assert.equal(j.status,'verified');
  const save=()=>exportModule(read,j.id,j.sha,base);
  const f=await save();
  assert.equal(digest(readFileSync(f.path)),j.sha);
  assert.equal(statSync(f.path).mode&0o077,0);
  assert.deepEqual(await save(),f);
  await assert.rejects(exportModule(read,j.id,'0'.repeat(64),base),/revision/);
  writeFileSync(f.path,'local edits');
  await assert.rejects(save(),/modified/);
  assert.equal(readFileSync(f.path,'utf8'),'local edits');
  assert.equal(db.calls().length,2);
});
test('an unverified proposal, a mismatched receipt or redirected destination cannot be exported',async t=>{
  const {control,complete,base}=lab(t);
  const read=q=>control.dispatch(q);
  const proposal=await complete({kind:'code'});
  assert.equal(proposal.status,'awaiting_test');
  await assert.rejects(exportModule(read,proposal.id,proposal.sha,base),/verified module/);
  const j=await complete();
  const changed=async q=>{
    const r=await read(q);
    if(q.name==='1-sandbox.json')r.text='{}';
    return r;
  };
  await assert.rejects(exportModule(changed,j.id,j.sha,base),/Evidence changed/);
  const other=temporary(t);
  mkdirSync(join(base,'exports'),{mode:0o700});
  symlinkSync(other,join(base,'exports',j.id));
  await assert.rejects(exportModule(read,j.id,j.sha,base),/owner-only/);
});
