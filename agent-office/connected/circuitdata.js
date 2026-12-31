// The project map is a read-only consumer of the same host receipts as the
// connected Office. A terminal task status alone is never a test result.
import { workflow } from './workflow.js';

const allowed=new Set(['repository','code','module','scope','pacing']);
const ongoing=new Set(['writing','reviewing','checking','queued']);
const time=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const safe=(s,max=110)=>String(s??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,max);
function assignmentName(j){
  const name=safe(j.title,110);
  const fn=name.match(/^Write a standalone JavaScript function ([a-zA-Z_$][\w$]*\([^)]*\))/);
  return fn?fn[1]+' · JavaScript':name;
}
const array=v=>Array.isArray(v)?v:[];
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const revision=v=>hash(v)?v.slice(0,8):'';
export const validCircuitId=k=>typeof k==='string'&&/^(?:[0-9a-f]{12}|bootstrap-(?:pacing|scope))$/.test(k);
export function projectChoices(info){
  const choices=new Map();
  for(const j of array(info?.jobs)){
    if(!j||!validCircuitId(j.id)||!allowed.has(j.kind)||typeof j.project!=='string'||!j.project.trim())continue;
    const name=safe(j.project,140);
    if(!choices.has(name))choices.set(name,[]);
    choices.get(name).push({id:j.id,updated:time(j.updated)||0,active:ongoing.has(j.status),name:assignmentName(j),status:safe(j.status,24)});
  }
  return [...choices].map(([name,tasks])=>({name,tasks:tasks.sort((a,b)=>Number(b.active)-Number(a.active)||b.updated-a.updated)}))
    .sort((a,b)=>Number(b.name==='Agent Office')-Number(a.name==='Agent Office')||b.tasks[0].updated-a.tasks[0].updated);
}
export function selectedRecords(info,selected){
  const menu=projectChoices(info);
  const id=selected||menu[0]?.tasks[0]?.id;
  const job=array(info?.jobs).find(j=>j.id===id&&allowed.has(j.kind));
  if(!job||!validCircuitId(id))return {menu,missing:true};
  const goal=array(info.goals).find(g=>g.project===job.project&&array(g.taskIds).includes(id));
  const rooms=info.jobs.filter(j=>j.kind==='room'&&j.project===job.project&&validCircuitId(j.id));
  const room=goal?.roomId?rooms.find(j=>j.id===goal.roomId):rooms.filter(j=>j.created>=job.created).sort((a,b)=>b.updated-a.updated)[0];
  return {job,goal,room,menu};
}
function count(c){
  if(c.totalTokens!==undefined)return time(c.totalTokens);
  if(time(c.inputTokens)===null||time(c.outputTokens)===null)return null;
  const values=[c.inputTokens,c.outputTokens,c.cacheRead===undefined?0:c.cacheRead,c.cacheWrite===undefined?0:c.cacheWrite];
  return values.every(v=>time(v)!==null)?time(values.reduce((a,b)=>a+b,0)):null;
}
function summarize(records){
  records=[...records].sort((a,b)=>a.at-b.at);
  const rows=records.map(count);
  const known=rows.filter(v=>v!==null);
  const sum=time(known.reduce((a,b)=>a+b,0));
  const duration=records.every(c=>time(c.durationMs)!==null)?time(records.reduce((v,c)=>v+c.durationMs,0)):null;
  return {count:rows.length,tokens:known.length===rows.length&&rows.length?sum:null,duration:duration||null,unknown:rows.length-known.length,
    first:time(records[0]?.at),last:time(records.at(-1)?.at)};
}
const when=(detail,actor,first=false)=>{
  const list=array(detail?.events).filter(e=>e.job===detail.id&&e.actor===actor).sort((a,b)=>a.at-b.at);
  return time(list.at(first?0:-1)?.at);
};
function usage(details,info,provider){
  const all=array(details?.calls).filter(c=>c.job===details.id).sort((a,b)=>a.at-b.at);
  const checks=array(details?.planChecks??info?.calls).filter(c=>!c.job&&c.checkFor===details.id).sort((a,b)=>a.at-b.at);
  const writer=all.filter(c=>c.provider===provider);
  const review=all.filter(c=>c.provider==='gpt');
  return {writer:summarize(writer),review:summarize(review),plan:summarize(checks),total:summarize([...all,...checks]),work:summarize(all)};
}
// Editorial summaries of the three archived messages from this project's design round.
// They apply only to these exact artifacts and confer no authority to dispatch work.
const directionRefs=[
  '1b99d8509e5bf4ca5dbc17c354334129acd72adc0e6074fcebbd0610b71b0cd8',
  '48d8fa129b2036b593a39ad6439ca040036cbfa968c1f95ffc6379bfb4f9c6fb',
  '78f800290e19dd9755cb2458a2a80879c6132a3d5f557b7bc4e0ee11a80f9a75'
];

const goalRefs=[
 '0711745d884f68b86efc98afd5a849ff8a53a5c9d26093795ad06dff83872a2a',
 '14c9327badcf3bb26e8a487bc7d8cd3315901e5ca1d1fbbd99610be8e93d7871',
 '09b6f71dcd2e7adb027bff8cdb0eb370e69f8b971873fa0cfae5ae43fae14eb9'
];
export function conversation(room,detail,linked){
  if(!room||!detail||room.id!==detail.id||detail.kind!=='room'||room.project!==detail.project)return null;
  const present=room.attempt===detail.attempt&&room.updated===detail.updated&&room.status===detail.status&&room.integrity!==false&&detail.integrity!==false;
  const calls=array(detail.calls).filter(c=>c.job===room.id).sort((a,b)=>a.at-b.at);
  const steps=['idea','counterpoint','discussion'].map((part,i)=>{
    const f=array(detail.files).find(f=>f.name===room.attempt+'-'+part+'.txt');
    const passed=present&&room.gates?.room?.[i]===true&&f?.intact===true&&hash(f.sha);
    const c=calls.filter(c=>c.status==='received').slice(-3)[i];
    return {passed,at:passed?time(c?.at):null,receipt:passed?revision(f.sha):'',model:i===2&&detail.roomLead==='gpt'?'GPT':i===1?(room.author==='qwen'?'Qwen':'Claude'):'Gemini',tokens:passed&&c?count(c):null};
  });
  const matches=keys=>room.status==='reported'&&steps.every(s=>s.passed)&&['idea','counterpoint','discussion'].every((part,i)=>detail.files.some(f=>f.name===room.attempt+'-'+part+'.txt'&&f.intact===true&&f.sha===keys[i]));
  const designRound=matches(directionRefs),goalRound=matches(goalRefs);
  return {id:room.id,linked,designRound,goalRound,title:safe(room.title),recorded:present&&room.status==='reported'&&steps.every(p=>p.passed),
    steps,usage:summarize(calls),at:time(room.updated),changed:!present};
}
function checkSummary(detail,passed){
  if(!passed)return null;
  const ck=detail.checks;
  const current=name=>array(detail.files).find(f=>f.name===detail.attempt+'-'+name&&f.intact===true);
  const tested=detail.kind==='code'?current('proposal-source.mjs')?.sha:detail.sha;
  const proof=detail.kind==='code'?current('proposal-test-'+detail.proposalRuns+'.json'):current('sandbox.json');
  if(!ck||!proof||!hash(tested)||tested!==ck.sha||ck.pass!==true)return null;
  if(['pacing','scope'].includes(detail.kind))return {total:null,revision:revision(tested)};
  if(detail.kind==='repository'){
    const ind=array(ck.contract);
    const newTests=ck.contributed,original=ck.regression;
    if(!ind.length||!ind.every(n=>n===true)||![newTests,original].every(c=>c?.exit===0&&time(c?.pass)>0&&c.pass===c.total)||ck.isolation!==true)return null;
    if(current('contributed.tap')?.sha!==newTests.log||current('regression.tap')?.sha!==original.log||!current('contract.json')||ck.checkout!==detail.repository?.id||ck.tree!==detail.repository?.tree||ck.commit!==detail.repository?.commit)return null;
    const total=time(ind.length+original.pass+newTests.pass);
    return total&&{total,independent:ind.length,original:original.pass,added:newTests.pass,isolated:true};
  }
  const examples=array(ck.match);
  return examples.length&&examples.every(n=>n===true)?{total:examples.length,revision:revision(tested)}:null;
}
export function circuitModel(info,detail,roomDetail){
  const {job,goal,room}=selectedRecords(info,detail?.id);
  if(!job||!detail||job.id!==detail.id||job.project!==detail.project||job.kind!==detail.kind)throw Error('The selected task is unavailable.');
  if(job.updated!==detail.updated||job.status!==detail.status||job.attempt!==detail.attempt||job.sha!==detail.sha)throw Error('This run changed while loading.');
  const repository=job.kind==='repository';
  const source=array(detail.files).find(f=>f.name===detail.sourceName);
  const verdict=detail.review?.verdict;
  const receiptFiles=array(detail.files).filter(f=>f.name.startsWith(job.attempt+'-'));
  const reviewFile=receiptFiles.find(f=>f.name===job.attempt+'-review.json');
  const intact=job.integrity!==false&&detail.integrity!==false&&!receiptFiles.some(f=>f.intact===false);
  const sourceOK=intact&&job.gates?.source===true&&source?.intact===true&&hash(job.sha)&&source.sha===job.sha;
  const reviewOK=sourceOK&&job.gates?.review==='accepted'&&detail.reviewSha===job.sha&&verdict==='accept'&&reviewFile?.intact===true;
  const checks=checkSummary(detail,reviewOK&&job.gates?.sandbox==='passed');
  const changed=!intact||job.gates?.source===true&&!sourceOK||job.gates?.review==='accepted'&&!reviewOK||job.gates?.sandbox==='passed'&&!checks;
  const last=!!goal&&goal.taskIds.at(-1)===job.id;
  const requires=last&&goal.requiresDevice===true;
  const tested=!!checks&&job.status==='verified'&&job.deviceTest===true&&detail.field?.sha===job.sha&&
      receiptFiles.some(f=>f.name===detail.field.file&&f.intact===true);
  const gate={source:sourceOK,review:reviewOK?'accepted':job.gates?.review==='changes'?'changes':null,
    sandbox:checks?'passed':job.gates?.sandbox==='failed'?'failed':null};
  const path=workflow({...job,integrity:!changed,deviceTest:tested,gates:gate},requires);
  const states=Object.fromEntries(path.stages.map(v=>[v.id,v.state]));
  const talk=conversation(room,roomDetail,!!goal?.roomId);
  const role=job.author==='qwen'?'qwen':'claude';
  const used=usage(detail,info,role);
  const files=repository&&sourceOK&&!changed?array(detail.repository?.paths).map(path=>({
    name:safe(path.split('/').at(-1),40),revision:revision(detail.checks?.files?.[path])})).slice(0,2):[];
  if(!repository&&sourceOK&&!changed){
    files.push({name:job.kind==='code'?'Proposal':'Source',revision:revision(job.sha)});
    if(job.kind==='code'&&checks?.revision)files.push({name:'Tested source',revision:checks.revision});
  }
  const commit=detail.repository?.commit;
  const checkout=repository&&array(info.checkouts).find(v=>v.id===detail.repository?.id&&v.commit===commit);
  
  // Names, sizes and short identifiers only. The graph never loads file bodies.
  const receipts=receiptFiles.map(f=>({
    name:safe(f.name,91),bytes:time(f.bytes),revision:revision(f.sha),intact:f.intact===true&&hash(f.sha),
    activeDevice:f.name===detail.field?.file
  }));
  const complete=!changed&&!!checks&&job.status==='verified'&&(!requires||tested);
  return {id:job.id,project:safe(job.project,140),status:safe(job.status,24),title:assignmentName(job),goal:safe(goal?.title||assignmentName(job)),
    requires,complete,changed,states,next:path.next,role,author:role==='claude'?'Claude Code':'Qwen',room:talk,repository,
    report:complete&&(!goal||goal.status==='verified'),attempt:time(job.attempt),files,usage:used,checks:changed?null:checks,
    source:sourceOK&&!changed?revision(job.sha):'',review:reviewOK&&!changed?revision(reviewFile.sha):'',
    repoCount:repository?time(detail.repository?.count):null,commit:repository&&/^[a-f0-9]{40}$/.test(commit)?commit.slice(0,7):'',
    commits:time(checkout?.commits),records:receipts.filter(f=>f.intact).length,receipts,
    at:time(job.updated),approved:time(detail.approvedAt),started:time(detail.assignedAt),
    lastSandbox:when(detail,'Sandbox'),firstSandbox:when(detail,'Sandbox',true),
    estimate:time(detail.estimate?.tokens),host:info.role==='host'?'M4':'This Mac',writerRoute:safe(info.devices?.providers?.[role],30),
    reviewRoute:safe(info.devices?.providers?.review,30),desktop:!!info.devices?.desktop,
    reason:changed?'Check the saved evidence':safe(job.reason,130),device:tested&&!changed?safe(detail.field.observation,320):''};
}
