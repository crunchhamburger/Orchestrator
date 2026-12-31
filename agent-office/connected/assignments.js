import { nextStep } from './decision.js';

// A translation of the host's receipts into Office words. A phase, model name
// or optimistic sentence never counts as proof that a step ran.
export const people={claude:'Claude Code',review:'GPT review',gemini:'Gemini',qwen:'Qwen',local:'Sandbox',external:'External source'};
export const building=j=>['code','module','pacing','scope','repository'].includes(j.kind);
export const running=j=>['writing','reviewing','discussing','researching','checking'].includes(j.status);
export const pacing=j=>j.status==='queued'&&j.estimate?.nextAt>Date.now()&&!j.reason?.startsWith('Waiting for step');
export const needed=j=>{
  if(j.kind==='room')return j.roomLead==='gpt'?['gemini',j.author,'review']:['gemini',j.author];
  if(building(j))return [j.author,'review'];
  return [j.author];
};
export const clean=(s,n=150)=>{
  const raw=String(s??'').replace(/\x1b\[[0-9;]*[a-z]/gi,'').replace(/[\p{Cf}\p{Cc}\p{Zl}\p{Zp}]/gu,' ').replace(/\s+/g,' ').trim();
  return raw.length<=n?raw:raw.slice(0,n-1).trimEnd()+'…';
};
export const title=j=>{
  // Preserve the exact, unabridged assignment in Details.
  const fn=/^Write a standalone JavaScript function ([\w$]+)\s*\(/i.exec(j.title)?.[1];
  if(!fn)return clean(j.title,82);
  const words=fn.replace(/([a-z])([A-Z])/g,(_,a,b)=>a+' '+b.toLowerCase()).replaceAll('_',' ');
  return words.charAt(0).toUpperCase()+clean(words.slice(1),58);
};
export const step=j=>nextStep(j);
export const current=j=>{
  const k=j.status;
  if(j.integrity===false)return 'Check failed';
  if(k==='verified')return 'Proved';
  if(k==='awaiting_test')return j.gates?.sandbox==='failed'?'Check failed':'Not proved';
  if(k==='blocked'||k==='needs_brief')return 'Check failed';
  if(k==='paused'||k==='queued')return 'Waiting';
  if(k==='draft')return 'Needs you';
  if(running(j))return 'Working';
  if(['stopped','superseded'].includes(k))return 'Finished';
  return 'Not proved';
};
export const owner=j=>{
  if(j.integrity===false)return 'ChatGPT';
  if(pacing(j))return 'Scheduler';
  if(j.status==='checking'||j.status==='awaiting_test'||j.kind==='replay')return 'Sandbox';
  if(j.status==='reviewing')return 'GPT review';
  if(j.kind==='room'){
    const room=j.gates?.room;
    if(j.status==='discussing'&&room)return room[0]&&!room[1]?'Claude Code':room[1]&&j.roomLead==='gpt'?'GPT':'Gemini';
    return 'Agent Room';
  }
  if(['draft','paused','needs_brief','blocked'].includes(j.status))return 'ChatGPT';
  return people[j.author]||'ChatGPT';
};
export const outcome=j=>{
  if(j.integrity===false)return 'Evidence changed';
  if(pacing(j))return 'Budget hold';
  if(j.status==='verified')return j.deviceTest?'Device tested':j.kind==='replay'?'Regression passed':'Sandbox passed';
  if(j.status==='reported')return j.kind==='room'?'Discussion ready':'Report only';
  if(j.status==='awaiting_test')return j.gates?.sandbox==='failed'?'Test failed':'Test pending';
  if(j.status==='blocked')return j.gates?.review==='changes'?'Changes requested':'Blocked';
  if(j.status==='stopped')return 'Stopped';
  if(j.status==='superseded')return 'Replaced';
  return step(j).label;
};
export const next=j=>{
  if(j.integrity===false)return 'The saved files no longer match. Inspect the evidence before relying on this result.';
  if(j.status==='reported')return j.kind==='room'?'Compare the ideas and decide the direction with ChatGPT.':'Read the report. Its conclusions have not been independently tested.';
  if(j.status==='verified')return j.deviceTest?'The recorded device test and the automated checks passed.':j.kind==='replay'?'The recorded regression passed. Check the run details for its scope.':'The tested examples passed. A separate device test is still needed for real use.';
  if(j.status==='awaiting_test')return j.gates?.sandbox==='failed'?'Inspect the failed examples with ChatGPT before retrying.':'Run independent examples against the reviewed function. A review alone does not test it.';
  if(j.status==='draft')return 'Decide in ChatGPT whether to approve a single attempt. No worker has started this draft.';
  if(j.status==='blocked'&&j.attempt>=2)return 'Two attempts used. Inspect the failure and revise the goal with ChatGPT.';
  if(j.status==='blocked')return 'Inspect the first failure and change the approach before approving another attempt.';
  if(j.status==='needs_brief')return 'Ask ChatGPT to clarify the expected behavior and original failure.';
  if(j.status==='paused')return 'Resume or change the assignment in ChatGPT.';
  if(pacing(j))return 'The next budget check is at '+new Date(j.estimate.nextAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.';
  return clean(j.reason,170)||step(j).label;
};

export function stages(job) {
  const x=job, k=x.status,gates=x.gates||{},provider=people[x.author]||'Worker';
  const rows=[];
  const add=(id,name,job,line,state,check)=>rows.push({id,name,job,line,state,check});
  const done=k==='reported',verified=k==='verified'&&x.integrity!==false;
  if(x.kind==='room'){
    for(const [id,name,job,n] of [['idea','Gemini','Propose a direction',0],['critique',provider,'Challenge the idea',1],['synthesis',x.roomLead==='gpt'?'GPT':'Gemini',x.roomLead==='gpt'?'Recommend a test':'Revise the direction',2]]){
      const exists=gates.room?.[n]??done;
      const current=(gates.room||[false,false,false]).indexOf(false);
      add(id,name,job,exists?['First idea','Counterpoint','Follow-up'][n]:job,exists?'Finished':k==='discussing'&&current===n?'Working':'Waiting','Read the discussion. Only the chosen direction belongs in a goal.');
    }
  }else if(building(x)){
    const saved=gates.source||gates.review||x.sha;
    const pass=gates.review==='accepted'&&x.integrity!==false;
    const fail=gates.review==='changes';
    const tested=verified||gates.sandbox==='failed';
    add('write',provider,'Write the proposed change',saved?'Revision '+x.attempt+' saved':k==='writing'?'Writing code':'Write code',saved?'Finished':k==='writing'?'Working':'Waiting','Pass the saved change to a different model for review.');
    add('review','GPT review','Independently inspect the change',pass?'Accepted':fail?'Changes requested':k==='reviewing'?'Reading change':'Inspect code',pass?'Finished':fail?'Check failed':k==='reviewing'?'Working':'Waiting','Review checks the code. A sandbox must still run it against independent examples.');
    add('test','Sandbox','Run the independent test cases',tested?clean(gates.checks||x.reason,48):k==='checking'?'Running cases':k==='awaiting_test'?'Ready for examples':'Run examples',verified?'Proved':gates.sandbox==='failed'?'Check failed':k==='checking'?'Working':k==='awaiting_test'?'Not proved':'Waiting',next(x));
    if(x.deviceTest)add('field','Device check','Check the installed version on a real device','Observation recorded','Proved',clean(gates.field,142));
  }else if(x.kind==='replay'){
    add('test','Sandbox','Repeat the recorded regression tests',outcome(x),current(x),next(x));
  }else {
    add('report',provider,x.kind==='video'?'Inspect the video':x.kind==='handoff'?'Read supplied materials':'Gather information',outcome(x),current(x),next(x));
  }
  if(x.integrity===false)for(const row of rows)if(row.state==='Proved'||row.state==='Finished'){row.line='Inspect evidence';row.state='Not proved'}
  return rows;
}
export function groups(queue) {
  const byId=new Map((queue?.jobs||[]).map(j=>[j.id,j]));
  const goals=queue?.goals||[];
  const membership=new Map();
  for(const goal of goals)for(const id of [...goal.taskIds,goal.roomId].filter(Boolean)){
    if(!membership.has(id))membership.set(id,goal);
  }
  // Active and stalled work is never hidden behind the most recent completed task.
  const rank=j=>j.integrity===false?0:running(j)?1:j.status==='awaiting_test'?2:['blocked','needs_brief','queued','paused','draft'].includes(j.status)?3:membership.has(j.id)?4:5;
  const jobs=Array.from(byId.values()).sort((a,b)=>rank(a)-rank(b)||b.updated-a.updated);
  return {jobs,goals,byId,membership};
}
