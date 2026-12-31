import { test } from 'node:test';
import assert from 'node:assert/strict';
import { follow,progress,resultLines,workspaceName,returnLink } from '../bin/view.mjs';

test('cmux labels the assignment and links back to a fixed local inspection panel',()=>{
  const j={id:'0123456789ab',title:'Untrusted title',project:'Untrusted project',kind:'module',author:'claude',group:{position:2,total:3}};
  assert.equal(workspaceName(j),'Office · M4 step 2 of 3');
  assert.equal(workspaceName({...j,group:null}),'Office · Claude Code');
  assert.equal(workspaceName({...j,kind:'room',group:null}),'Office · Agent Room');
  assert.equal(workspaceName({...j,kind:'constructor',author:'__proto__',group:{position:'1',total:1}}),'Office · Task');
  assert.equal(returnLink(j,'49321'),'http://127.0.0.1:49321/office?evidence='+j.id);
  assert.equal(returnLink({...j,kind:'room'},'49321'),'http://127.0.0.1:49321/office?ideas='+j.id);
  assert.equal(returnLink({...j,id:'other&action=test'},'49321'),undefined);
  assert.equal(returnLink(j,'49321/path'),undefined);
  assert.equal(returnLink(j,'65536'),undefined);
});

test('cmux includes attributed plan checks and never treats a missing count as zero',()=>{
  const id='aa00bb11cc22';
  const task={id,status:'verified',calls:[{provider:'claude',totalTokens:2335},{provider:'gpt',totalTokens:13058}],
    planChecks:[{checkFor:id,totalTokens:692},{checkFor:'11aa22bb33cc',totalTokens:29000}]};
  const rows=resultLines(task);
  assert(rows.includes('Claude plan check · 692 tokens'));
  assert(rows.includes('Run total · 3 calls · '+(16085).toLocaleString()+' tokens'));
  task.planChecks[0].totalTokens=null;
  assert(resultLines(task).includes('Run total · 3 calls · usage unconfirmed'));
});

test('cmux distinguishes budget and dependency holds, and prints only terminal-safe data',()=>{
  const task={status:'queued',reason:'At local limit',estimate:{nextAt:Date.now()+110000}};
  assert.match(progress(task),/^Budget hold · next check /);
  assert.doesNotMatch(progress(task,task.estimate.nextAt),/Budget hold/);
  assert.match(progress({...task,reason:'Waiting for step 1.'}),/^Queued/);
  const raw='data\x1b[2J\r\n\x07\u2028\u202e';
  const lines=resultLines({status:'verified',review:{verdict:'accept',reason:raw},checks:{match:[true,true]},
    calls:[{provider:'claude',model:raw,totalTokens:0},{provider:'gpt',totalTokens:null}],
    files:[{name:raw,intact:true,bytes:7}],field:{observation:raw}});
  assert.ok(lines.every(line=>!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(line)));
  assert.ok(lines.some(line=>line.includes('2 of 2 examples')));
  assert.ok(lines.some(line=>line.includes('0 tokens')));
  assert.ok(lines.some(line=>line.includes('unconfirmed')));
  assert.ok(lines.some(line=>line.includes('Device check')));
  assert.deepEqual(resultLines({integrity:false,status:'verified',field:{observation:'Invalid claim'}}),[]);
  assert.match(resultLines({status:'reported'})[0],/Report only/);
  assert.match(resultLines({status:'awaiting_test'})[0],/independent examples/);
});
test('live task view resumes after disconnect, never submits work and prints each event once',async()=>{
  const lines=[],events=[{seq:1,at:0,actor:'GPT review',note:'First saved event'}];
  let count=0;
  await follow({events,status:'reviewing'},async()=>{
    if(count++<2)throw Error('Disconnected');
    return {events:[...events,{seq:2,at:10,actor:'Sandbox',note:'Final event'}],status:'verified',checks:{match:[true]}};
  },s=>lines.push(s),async()=>{});
  for(const word of ['First saved event','Connection lost','Reconnected','Final event','1 of 1','No device check'])
    assert.equal(lines.filter(line=>line.includes(word)).length,1,word);
  assert.equal(count,3);
});
test('draft, paused and changed tasks do not poll forever and an unavailable service has bounded retries',async()=>{
  const output=[];
  for(const task of [{status:'draft'},{status:'paused'},{integrity:false,status:'writing'}])
    await follow({...task,events:[]},()=>assert.fail('unexpected read'),msg=>output.push(msg));
  assert.ok(output.some(x=>x.includes('Evidence changed')));
  let count=0;
  await assert.rejects(follow({status:'queued',events:[]},async()=>{count++;throw Error('offline')},()=>{},async()=>{}),/offline/);
  assert.equal(count,30);
});
