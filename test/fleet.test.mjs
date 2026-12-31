import test from 'node:test';
import assert from 'node:assert/strict';
import { readFleet } from '../src/fleet.mjs';
import { inboxKey } from '../src/space.mjs';
import { lab } from './lab.mjs';

test('fleet reads one overview without exposing briefs, approval data or repeated goal links',async t=>{
  const {complete,draft,op,db}=lab(t);
  const room=await complete({kind:'room',title:'Discuss options'});
  const job=await complete({reference:'private reference'});
  const pending=await draft({goal:'private goal'});
  const goal={project:'Lab',title:'Calculator',objective:'private objective',success:'private criteria',
    taskIds:[room.id,job.id],roomId:room.id,requiresDevice:true};
  const first=await op('goal',{goal:{...goal,nonce:'first'}});
  await op('goal',{goal:{...goal,nonce:'second',requiresDevice:false}});
  await op('rule',{rule:{scope:'global',text:'private rule'}});
  const before=[db.jobs(),db.calls(),db.events()];
  const requests=[];
  const snapshot=await readFleet(async q=>{
    requests.push(q);
    return {...await op(q.op,q),client:{cmux:'installed',selected:'private pointer'}};
  });
  assert.deepEqual(requests,[{op:'status'}]);
  assert.deepEqual([db.jobs(),db.calls(),db.events()],before);
  assert.equal(snapshot.jobs.length,3);
  assert.equal(snapshot.cmux,true);
  const row=snapshot.jobs.find(j=>j.id===job.id);
  assert.equal(row.inbox,inboxKey(job.id));
  assert.equal(row.status,'device_pending');
  assert.equal(row.goals.length,2);
  assert.deepEqual(row.goals.find(g=>g.id===first.id),{id:first.id,title:goal.title});
  assert.equal(snapshot.jobs.find(j=>j.id===room.id).goals.length,2);
  assert.equal(snapshot.jobs.find(j=>j.id===room.id).provider,'Agent Room');
  assert.equal(snapshot.jobs.find(j=>j.id===pending.id).status,'draft');
  assert.doesNotMatch(JSON.stringify(snapshot),/private |approval|forecast|nonce/);
});

test('fleet resolves the current worker even for an assignment outside the recent list',async t=>{
  const {draft,op,db}=lab(t);
  const job=await draft();
  db.change(job.id,{status:'reviewing',group:{position:1,total:2,claudeBudget:20000}},'Office','Reviewing');
  const s=await op('status');
  s.jobs=[];s.running={id:job.id,started:123};
  s.devices.disabled=['qwen'];
  s.devices.providers={claude:'air',review:'host',qwen:null,gemini:null};
  const requests=[];
  const dispatch=q=>{
    requests.push(q);
    return q.op==='status'?s:op(q.op,q);
  };
  const snapshot=await readFleet(dispatch);
  assert.deepEqual(requests,[{op:'status'},{op:'task',id:job.id}]);
  assert.deepEqual(snapshot.workers.map(w=>w.state),['ready','working','offline','paused']);
  assert.equal(snapshot.jobs[0].provider,'GPT review');
  assert.deepEqual(snapshot.jobs[0].group,{position:1,total:2});
  assert.equal(snapshot.jobs[0].started,123);
  assert.equal(snapshot.jobs[0].latest.note,'Reviewing');
  s.jobs=[{...job,status:'checking'}];
  assert.equal((await readFleet(dispatch)).jobs[0].provider,'Sandbox');
  s.jobs=[{...job,kind:'room',status:'discussing'}];
  s.calls=[{job:job.id,status:'pending',provider:'gemini'}];
  assert.equal((await readFleet(dispatch)).jobs[0].provider,'Gemini');
  s.calls=[{job:job.id,status:'pending',provider:'gpt'}];
  assert.equal((await readFleet(dispatch)).jobs[0].provider,'GPT synthesis');
  s.jobs=[{...job,status:'verified',integrity:false}];
  assert.equal((await readFleet(dispatch)).jobs[0].status,'blocked');
});

test('fleet detail validates the id, preserves unknown usage and only exposes scoped receipts and events',async t=>{
  const {complete,db,op}=lab(t);
  const job=await complete({reference:'private reference'});
  db.call(null,'claude',{checkFor:job.id,inputTokens:1,outputTokens:3});
  db.call(null,'claude',{checkFor:'0123456789ab',inputTokens:1000,outputTokens:50});
  db.call(job.id,'gpt',{inputTokens:null,outputTokens:null,model:'unknown'});
  db.event(job.id,'Office','Line\x1b[2J\nwith control codes');
  const requests=[];
  const dispatch=async q=>{
    requests.push(q);
    const task=await op(q.op,q);
    task.events.push({job:null,note:'private event'});
    task.calls.push({job:'0123456789ab',model:'private model'});
    task.planChecks.push({checkFor:'0123456789ab',totalTokens:5});
    return task;
  };
  for(const id of [null,0,'','../file',job.id+'&op=start',{id:job.id},[job.id]]){
    await assert.rejects(readFleet(dispatch,id),/valid task/);
  }
  assert.deepEqual(requests,[]);
  const detail=await readFleet(dispatch,job.id);
  assert.deepEqual(requests,[{op:'task',id:job.id}]);
  assert.equal(detail.calls.length,4);
  assert.equal(detail.calls.find(c=>c.provider==='Claude plan check').totalTokens,4);
  assert.equal(detail.calls.find(c=>c.model==='unknown').totalTokens,null);
  assert.match(detail.events.at(-1).note,/^Line .* with control codes$/);
  assert.doesNotMatch(JSON.stringify(detail),/private |forecast|approval|\\u001b/);
  await assert.rejects(readFleet(()=>job,'bootstrap-scope'),/Unexpected task/);
});
