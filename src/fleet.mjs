import { officePath } from './officeLinks.mjs';
import { invariant } from './paths.mjs';
import { inboxKey } from './space.mjs';
import { labels } from './tasks.mjs';

const line=(value,max=660)=>String(value??'').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').slice(0,max);
const label=(key,room=false)=>key==='gpt'&&room?'GPT synthesis':Object.hasOwn(labels,key)?labels[key]:'Worker';
const event=({at,actor,note})=>({at,actor:line(actor,80),note:line(note)});
const state=job=>job.integrity===false?{status:'blocked',reason:'Evidence changed. Review the saved task.'}:
  {status:job.status,reason:line(job.reason)};

async function task(dispatch,id){
  invariant(officePath('task',id),'Select a valid task.');
  const job=await dispatch({op:'task',id});
  invariant(job.id===id,'Unexpected task returned.');
  return job;
}

function detail(job){
  const {id,updated}=job;
  const events=job.events.filter(e=>e.job===id).map(e=>({seq:e.seq,...event(e)}));
  const calls=job.calls.filter(c=>c.job===id).map(c=>({
    at:c.at,provider:label(c.provider,job.kind==='room'),model:line(c.model,100),
    status:c.status??(c.totalTokens==null?'unconfirmed':'received'),totalTokens:c.totalTokens??null
  }));
  // Usage probes aren't authoring attempts. Only include explicitly attributed checks.
  for(const c of job.planChecks||[])if(c.checkFor===id)calls.push({
    at:c.at,provider:'Claude plan check',model:'',status:c.totalTokens==null?'unconfirmed':'received',
    totalTokens:c.totalTokens??null
  });
  calls.sort((a,b)=>a.at-b.at);
  return {id,updated,...state(job),events,calls};
}

// The author can be idle while a reviewer, a discussion participant or the sandbox runs.
function actor(job,calls){
  if(job.status==='reviewing')return 'gpt';
  if(job.status==='checking'||job.status==='awaiting_test')return 'local';
  if(job.status==='discussing')return calls.find(c=>c.job===job.id&&c.status==='pending')?.provider;
  if(job.status==='writing'||job.status==='researching')return job.author;
}

// Only read existing records. In particular, never forward a browser-supplied operation
// or return the full status/brief, which also carries instructions and approval material.
export async function readFleet(dispatch,id){
  if(id!==undefined)return detail(await task(dispatch,id));
  const s=await dispatch({op:'status'});
  const rows=[...s.jobs];
  // Status is capped by creation time. An old assignment can resume outside that window.
  if(s.running&&!rows.some(j=>j.id===s.running.id))rows.unshift(await task(dispatch,s.running.id));
  const running=rows.find(j=>j.id===s.running?.id&&j.integrity!==false);
  const currentActor=running&&actor(running,s.calls);
  const busy=s.probing?'claude':currentActor;
  const workers=['claude','review','gemini','qwen'].map(id=>{
    const key=id==='review'?'gpt':id;
    const route=s.devices.providers[id]??null;
    const state=key===busy?'working':s.devices.disabled?.includes(id)?'paused':route?'ready':'offline';
    return {id,label:label(key),route,state};
  });
  const latest=new Map();
  for(const e of s.events)if(e.job)latest.set(e.job,e);
  const jobs=rows.map(job=>{
    const {id,kind,group,updated}=job;
    const linked=s.goals.filter(g=>g.taskIds.includes(id)||g.roomId===id);
    const pending=linked.find(g=>g.devicePending&&g.next.id===id);
    const active=job===running&&currentActor;
    const provider=active?label(active,kind==='room'):kind==='room'?'Agent Room':label(job.author);
    const current=state(job);
    if(current.status==='verified'&&pending){
      current.status='device_pending';
      current.reason=line(pending.next.action);
    }else if(current.status==='awaiting_test'&&active){
      current.status='checking';
      current.reason='Testing the approved examples in the sandbox.';
    }
    return {id,inbox:inboxKey(id),project:line(job.project,70),title:line(job.title,110),kind,provider,updated,
      ...current,goals:linked.map(g=>({id:g.id,title:line(g.title,110)})),
      ...(active&&{started:s.running.started}),
      ...(Number.isInteger(group?.position)&&Number.isInteger(group.total)&&group.position>0&&
        group.position<=group.total&&group.total<=24&&{group:{position:group.position,total:group.total}}),
      ...(job.integrity!==false&&latest.has(id)&&{latest:event(latest.get(id))})};
  });
  return {at:s.at,paused:s.paused,cmux:['installed','verified'].includes(s.client?.cmux),workers,jobs};
}
