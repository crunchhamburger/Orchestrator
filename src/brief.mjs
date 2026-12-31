import { clean, invariant, origin } from './paths.mjs';
import { officePath } from './officeLinks.mjs';

export function officeUrl(type,key){
  const path=officePath(type,key);
  return path?origin+path:undefined;
}
export function taskUrl(j){
  if(j.kind==='room'&&j.integrity!==false)return officeUrl('ideas',j.id);
  const proof=['verified','awaiting_test','reported','blocked'].includes(j.status)||j.integrity===false;
  return officeUrl(proof?'evidence':'task',j.id);
}
export const taskLinks=task=>({
  officeUrl:taskUrl(task),
  ...(['repository','module','code','scope','pacing'].includes(task.kind)?{
    atlasUrl:officeUrl('atlas',task.id),circuitUrl:officeUrl('circuit',task.id)
  }:{})
});
export const linkedGoal=g=>({...g,officeUrl:officeUrl('goal',g.id),usageUrl:officeUrl('usage',g.id),discussionUrl:officeUrl('ideas',g.roomId),
  tasks:g.tasks.map(t=>({...t,...taskLinks(t)}))});

// A discussion is a temporary reference on this Mac. Resolve one explicit
// selection and discard titles, reports and other supplied content.
export async function discussionTarget(input,read){
  const keys=['id','project','goalId','view'].filter(k=>Object.hasOwn(input,k));
  invariant(keys.length<=1,'Choose one Office item to discuss.');
  if(!keys.length)return;
  const key=keys[0],value=input[key];
  invariant(typeof value==='string'&&value.trim(),'Choose a current Office item.');
  if(key==='view')invariant(officePath('view',value),'Choose an Office panel.');
  if(key==='id'){
    const task=await read({op:'task',id:value});
    invariant(task.id===value,'Choose a current task.');
  }
  if(key==='goalId')invariant((await read({op:'status'})).goals.some(g=>g.id===value),'Choose a current goal.');
  if(key==='project'){
    const current=(await read({op:'status'})).projects?.find(p=>p.project===value);
    invariant(current,'Choose a current staged project.');
    return {project:value,revision:current.revision,at:Date.now()};
  }
  return {[key]:value,at:Date.now()};
}

const names={claude:'Claude Code',review:'GPT review',gemini:'Gemini',qwen:'Qwen'};
const human={air:'MacBook Air',host:'M4 desktop',windows:'Windows PC'};
const attention=new Set(['blocked','paused','needs_brief','awaiting_test','draft']);
const ongoing=new Set(['writing','reviewing','checking','researching','discussing','queued']);
const item=j=>({id:j.id,project:clean(j.project,70),title:clean(j.title,110),status:j.status,...taskLinks(j),
  ...(j.status==='queued'&&j.estimate?.nextAt?{nextAt:j.estimate.nextAt}:{}),
  ...(j.group?{group:j.group}:{}),
  ...(j.status==='verified'&&j.integrity!==false?{proof:j.kind==='replay'?'local replay of reviewed code':j.deviceTest?'review, sandbox and device':'review and sandbox'}:{}),
  ...(attention.has(j.status)||ongoing.has(j.status)?{reason:clean(j.reason,160)}:{})});
const tally=(n,s,p=s+'s')=>n+' '+(n===1?s:p);
export const goalItem=({id,title,project,roomId,status,verified,total,deviceTested,devicePending,requiresDevice,usage,accounting,groups,estimates,next,updated})=>({
  id,title:clean(title,110),project:clean(project,70),officeUrl:officeUrl('goal',id),usageUrl:officeUrl('usage',id),roomId,discussionUrl:officeUrl('ideas',roomId),
  status,verified,total,deviceTested,devicePending,requiresDevice,usage,accounting,groups,estimates,next,updated
});

// Spoken totals use fixed phrases only. Titles and reports remain separate, untrusted reference data.
export function briefing(s,{project,since=0}={}){
  invariant(Number.isSafeInteger(since)&&since>=0&&since<=s.at,'Use an earlier timestamp in milliseconds.');
  invariant(project===undefined||typeof project==='string'&&project.trim()&&project.length<=70,'Choose an existing project name.');
  const jobs=s.jobs.filter(j=>!project||j.project===project.trim()).sort((a,b)=>b.updated-a.updated);
  const goals=(s.goals||[]).filter(g=>!project||g.project===project.trim())
    .sort((a,b)=>Number(a.status==='verified')-Number(b.status==='verified')||b.updated-a.updated);
  const goalCounts={verified:0,active:0,attention:0};
  for(const goal of goals)goalCounts[goal.status]++;
  const changed=jobs.filter(j=>j.updated>since);
  const pending=jobs.filter(j=>attention.has(j.status));
  const active=jobs.filter(j=>ongoing.has(j.status));
  const verified=changed.filter(j=>j.status==='verified'&&j.integrity!==false);
  const reports=changed.filter(j=>j.status==='reported');
  const device=verified.filter(j=>j.deviceTest);
  const projects=(s.projects||[]).filter(p=>!project||p.project===project.trim());
  const preview=s.client?.preview;
  const pointer=s.client?.selected;
  const chosen=pointer&&s.at>=pointer.at-60000&&s.at-pointer.at<=30*60000?pointer:undefined;
  const selected=chosen?.id&&jobs.find(j=>j.id===chosen.id);
  const matches=selected?goals.filter(g=>g.roomId===selected.id||g.taskIds.includes(selected.id)):[];
  const selectedGoal=chosen?.goalId?goals.find(g=>g.id===chosen.goalId):matches.length===1?matches[0]:undefined;
  const selectedView=!project&&officeUrl('view',chosen?.view);
  const selectedProject=chosen?.project&&
    projects.find(p=>p.project===chosen.project&&p.revision===chosen.revision);
  const routes=Object.fromEntries(Object.entries(names).map(([k,label])=>{
    const via=s.devices.providers[k];
    return [label,s.devices.disabled?.includes(k)?'paused':!via?'offline':via==='host'&&s.role!=='host'?'This Mac':human[via]||'unknown'];
  }));
  const offline=Object.entries(routes).filter(([,v])=>v==='offline').map(([k])=>k);
  const paused=Object.entries(routes).filter(([,v])=>v==='paused').map(([k])=>k);
  const running=active.filter(j=>j.status!=='queued').length,queued=active.length-running;
  const pacing=active.filter(j=>j.status==='queued'&&j.estimate?.nextAt>s.at&&!j.reason?.startsWith('Waiting for step'));
  const focus=active.length?[running?tally(running,'task')+' running.':'',queued?tally(queued,'task')+' queued.':'',
    pacing.length?tally(pacing.length,'task')+' waiting for the usage window.':''].filter(Boolean).join(' '):'No work is running or queued.';
  const summary=[
    s.paused?'New assignments are paused.':'',
    s.sandbox?.pass===false?'The host sandbox needs attention. New testable builds are on hold.':'',
    focus,
    goals.length?tally(goals.length,'goal')+' tracked. '+goalCounts.verified+' verified, '+goalCounts.active+' in progress, '+goalCounts.attention+' awaiting a decision.':'',
    pending.length?tally(pending.length,'task')+(pending.length===1?' needs':' need')+' your attention.':'',
    projects.length?tally(projects.length,'project')+' staged on the M4.':'',
    changed.length? (since?'Since your last check, ':'')+tally(verified.length,'verified task')+', '+tally(device.length,'device check')+' and '+tally(reports.length,'unverified report')+'.':since?'No tasks changed.':'No recent tasks in this selection.',
    offline.length?offline.join(' and ')+(offline.length===1?' is':' are')+' offline.':'',
    paused.length?'Paused workers include '+paused.join(' and ')+'.':''
  ].filter(Boolean).join(' ');
  return {at:s.at,summary,routes,sandbox:s.sandbox,goals:goals.slice(0,4).map(goalItem),goalCounts,projects:projects.slice(0,4),
    checkouts:(s.checkouts||[]).filter(c=>!project||c.repo===project.trim().toLowerCase().replaceAll(' ','-')).slice(0,6),
    views:Object.fromEntries(['atlas','space','circuit','goals','room','team','settings','sandbox','qwen'].map(view=>[view,officeUrl('view',view)])),
    ...(preview&&preview.expires>s.at&&(!project||preview.project===project.trim())?
      {transferPreview:{project:preview.project,at:preview.at,expires:preview.expires,action:preview.action,counts:preview.counts,message:preview.message}}:{}),
    ...(s.budget?{claudeUsage:{spent:s.budget.spent,cap:s.budget.cap,unreported:s.budget.uncertain,checks:s.budget.checks,
      stale:s.budget.stale,observedAt:s.budget.quota?.observedAt}}:{}),
    ...(selected?{selectedInOffice:{...item(selected),selectedAt:chosen.at,kind:selected.kind,author:selected.author,
      review:selected.gates?.review,sandbox:selected.gates?.sandbox,deviceTest:!!selected.deviceTest&&selected.integrity!==false}}:{}),
    ...(selectedGoal?{selectedGoal:{...goalItem(selectedGoal),selectedAt:chosen.at}}:{}),
    ...(matches.length>1?{relatedGoals:matches.map(g=>({id:g.id,officeUrl:officeUrl('goal',g.id)}))}:{}),
    ...(selectedView?{selectedView:{view:chosen.view,officeUrl:selectedView,selectedAt:chosen.at}}:{}),
    ...(selectedProject?{selectedProject:{...selectedProject,selectedAt:chosen.at}}:{}),
    active:active.sort((a,b)=>Number(a.status==='queued')-Number(b.status==='queued')||(a.group?.position||0)-(b.group?.position||0)).slice(0,3).map(item),needsYou:pending.slice(0,4).map(item),
    latestVerified:verified.slice(0,2).map(item),reports:reports.slice(0,2).map(item),
    counts:{active:active.length,needsYou:pending.length,verified:verified.length,withDeviceEvidence:device.length,reports:reports.length},
    ...(s.jobs.length===100?{scope:'Most recent 100 tasks. Use office_status with a query for earlier work.'}:{})};
}
