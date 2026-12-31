import { active, digest, id } from './ledger.mjs';
import { invariant, text } from './paths.mjs';
import { forecast } from './planner.mjs';
import { summarizeCalls } from './summarizeCalls.mjs';
import { solve as tokens } from './usage.mjs';

const details=['title','objective','success','project','roomId','requiresDevice'];
const fields=['kind','author','title','goal','phase','constraint','acceptance','reference','baseline','url','cases','checkout'];
const implementation=new Set(['code','module','scope','pacing','repository']);
const ongoing=new Set([...active,'queued']);
const eligible=new Set(['draft','paused','blocked','queued']);
const isRecord=v=>v&&typeof v==='object'&&!Array.isArray(v);
function allow(v,keys){
  invariant(isRecord(v)&&Object.keys(v).every(k=>keys.includes(k)),'Unexpected goal or step field.');
}
function metadata(input){
  invariant(input.requiresDevice===undefined||typeof input.requiresDevice==='boolean','Choose whether the goal needs a device check.');
  return {title:text(input.title,'Goal title',110),objective:text(input.objective,'Objective',4000),
    success:text(input.success,'Success criteria',1700),project:text(input.project,'Project',70),
    ...(input.requiresDevice!==undefined?{requiresDevice:input.requiresDevice}:{}),
    ...(input.roomId!==undefined?{roomId:text(input.roomId,'Agent Room task',48)}:{})};
}
function links(db,goal){
  if(goal.roomId){
    const room=db.checked(db.job(goal.roomId));
    invariant(room.kind==='room'&&room.status==='reported'&&room.project===goal.project,
      'Choose a reported Agent Room discussion in this project.');
  }
  const seen=new Set();
  for(const key of goal.taskIds){
    invariant(key===text(key,'Task ID',48),'Invalid task ID in goal.');
    invariant(!seen.has(key),'A task can appear only once in a goal.');
    invariant(db.job(key).project===goal.project,'All steps must belong to the goal project.');
    seen.add(key);
  }
}

// Backups contain only group membership and owner intent. Proof is always
// recomputed against the restored tasks, never read from a saved rollup.
export function restoreGoals(db,goals){
  invariant(Array.isArray(goals),'Invalid goal archive.');
  const ids=new Set(),requests=new Set();
  for(const goal of goals){
    allow(goal,[...details,'id','created','updated','taskIds','requests']);
    const meta=metadata(goal);
    invariant(Object.keys(meta).every(k=>meta[k]===goal[k])&&typeof goal.id==='string'&&/^[a-f0-9]{12}$/.test(goal.id)&&!ids.has(goal.id)&&
      Number.isSafeInteger(goal.created)&&Number.isSafeInteger(goal.updated)&&goal.updated>=goal.created&&
      Array.isArray(goal.taskIds)&&goal.taskIds.length&&isRecord(goal.requests)&&Object.keys(goal.requests).length,
      'Invalid goal record.');
    ids.add(goal.id);
    for(const [key,hash] of Object.entries(goal.requests)){
      invariant(/^[a-f0-9]{64}$/.test(key)&&typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&!requests.has(key),
        'Invalid goal request.');
      requests.add(key);
    }
    links(db,goal);
  }
  if(goals.length)db.put('goals',goals);
}

function action(job){
  if(job.integrity===false)return 'Inspect the missing or changed evidence.';
  if(ongoing.has(job.status))return 'Check progress on this step before starting another.';
  if(job.status==='awaiting_test')return 'Read the reviewed proposal and choose independent examples for a local test.';
  if(job.status==='needs_brief'||job.attempt>=2)return 'Review the evidence and prepare a revised brief.';
  if(job.status==='stopped'||job.status==='superseded')return 'Review the replacement for this step.';
  if(job.attempt)return 'Inspect the last attempt and choose a different test before retrying.';
  return 'Review the scoped brief and estimates before approving one attempt.';
}
function resolver(db){
  const cache=new Map(),usage=new Map(),checks=[];
  for(const call of db.calls()){
    const entry={provider:call.provider,at:call.at,totalTokens:tokens(call)};
    if(call.job==null&&call.provider==='claude')checks.push({...entry,checkFor:call.checkFor});
    if(!call.job)continue;
    if(!usage.has(call.job))usage.set(call.job,[]);
    usage.get(call.job).push(entry);
  }
  return key=>{
    if(!cache.has(key)){
      const job=db.checked(db.job(key));
      const plan=eligible.has(job.status)&&job.integrity!==false&&job.attempt<2?forecast(db,job):null;
      cache.set(key,{job,plan,calls:usage.get(key)||[],checks});
    }
    return cache.get(key);
  };
}
function counts(calls){
  const row=summarizeCalls(calls.map(c=>({provider:'other',totalTokens:c.totalTokens})))[0];
  return {calls:calls.length,knownTokens:row?row.knownTokens:0,unknown:row?.unknown??0};
}
// Never fold account-wide probes into attributed worker usage. Older releases
// recorded only time, so label any checks inside the observed interval separately.
function groupUsage(goal,resolve){
  const sets=new Map();
  for(const key of goal.taskIds){
    const row=resolve(key),g=row.job.group;
    if(!g||g.goalId!==goal.id)continue;
    if(!sets.has(g.id))sets.set(g.id,[]);
    sets.get(g.id).push(row);
  }
  const out=[];
  for(const rows of sets.values()){
    const g=rows[0].job.group;
    // A reassigned step can leave its old group. Do not present a partial sum
    // as the total for the original approval.
    if(rows.length!==g.total||rows.some(({job},i)=>job.group.position!==i+1))continue;
    const jobs=new Set(rows.map(r=>r.job.id));
    const calls=rows.flatMap(r=>r.calls).filter(c=>c.at>=g.first);
    const last=calls.reduce((end,c)=>Math.max(end,c.at),g.first);
    const checks=rows[0].checks.filter(c=>c.at>=g.first&&c.at<=g.cutoff&&
      (c.checkFor===undefined?c.at<=last:jobs.has(c.checkFor)));
    const all=[...calls,...checks];
    out.push({id:g.id,first:g.first,steps:g.total,claudeBudget:g.claudeBudget,
      checks:counts(checks),byTime:checks.filter(c=>c.checkFor===undefined).length,
      claude:counts(all.filter(c=>c.provider==='claude')),total:counts(all)});
  }
  return out;
}
function describe({requests,...goal},resolve,noncePrefix){
  const estimates={};
  let verified=0,total=0,deviceTested=0,updated=goal.updated,pending,working,lastBuild;
  const tasks=goal.taskIds.map(key=>{
    const {job,plan}=resolve(key);
    const {id,title,author,phase,kind,status}=job;
    updated=Math.max(updated,job.updated);
    if(implementation.has(kind)){
      lastBuild=job;
      total++;
      if(status==='verified'){
        verified++;
        if(job.field)deviceTested++;
      }
    }
    if(ongoing.has(status))working??=job;
    else if(status!=='verified'&&status!=='reported')pending??=job;
    for(const [who,tokens] of Object.entries(plan?.estimates||{}))estimates[who]=(estimates[who]||0)+tokens;
    const fresh=noncePrefix&&job.nonce?.startsWith(noncePrefix)&&status==='draft'&&plan;
    return {id,title,kind,author,phase,status,...(plan?{estimates:plan.estimates}:{}),
      ...(status==='queued'?{reason:job.reason,nextAt:job.estimate?.nextAt}:{}),
      ...(fresh?{goal:job.goal,constraint:job.constraint,acceptance:job.acceptance,updated:job.updated,forecast:plan}:{})};
  });
  const current=working||pending;
  const devicePending=!current&&total>0&&verified===total&&!!goal.requiresDevice&&!lastBuild.field;
  const complete=!current&&total>0&&verified===total&&!devicePending;
  const status=complete?'verified':working?'active':'attention';
  const next=current?{id:current.id,action:action(current),
    ...(current.status==='queued'?{reason:current.reason,nextAt:current.estimate?.nextAt}:{} )}:devicePending?
    {id:lastBuild.id,action:'The sandbox passed. Check the installed final step on a real device before closing this goal.'}:{action:
    complete?deviceTested?'Review the device observation against the success criteria.':
    'Review the sandbox evidence. There is no device result for this goal.':'Add a testable implementation step.'};
  // Charge a linked discussion once, even when it also appears in taskIds.
  // Only plan checks explicitly attributed to a linked task belong in this total.
  // Older time-matched probes remain in the separately labelled group accounting.
  const linked=[...new Set([...goal.taskIds,goal.roomId].filter(Boolean))];
  const work=linked.flatMap(key=>resolve(key).calls);
  const probes=resolve(linked[0]).checks.filter(c=>linked.includes(c.checkFor));
  const accounting={plan:counts(probes),total:counts([...work,...probes])};
  const usage=summarizeCalls(work);
  const groups=groupUsage(goal,resolve);
  return {...goal,updated,tasks,status,verified,total,deviceTested,devicePending,usage,accounting,estimates,next,...(groups.length?{groups}:{})};
}
export function goalSummaries(db){
  const resolve=resolver(db);
  return (db.get('goals')||[]).map(goal=>describe(goal,resolve)).sort((a,b)=>b.updated-a.updated);
}

// The room stays a link. Neither room text nor a group's metadata automatically
// enters a worker brief. Each draft goes through the ordinary approval path.
export function createGoal(engine,input){
  const db=engine.db;
  const append=input?.goalId!==undefined;
  allow(input,['nonce','taskIds','steps',...(append?['goalId']:details)]);
  const key=digest(text(input.nonce,'Request ID',100));
  const prefix='goal-'+key+'-';
  const {steps=[],taskIds=[]}=input;
  invariant(Array.isArray(steps)&&Array.isArray(taskIds)&&steps.length+taskIds.length>0&&steps.length+taskIds.length<=24,
    'Include 1–24 existing task IDs or draft steps per request.');
  const signature=digest(JSON.stringify(input,(_,v)=>isRecord(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
  return db.atomic(()=>{
    const goals=db.get('goals')||[];
    const previous=goals.find(g=>Object.hasOwn(g.requests,key));
    if(previous){
      invariant(previous.requests[key]===signature,'That request ID belongs to a different goal or step list.');
      return describe(previous,resolver(db),prefix);
    }
    const now=Date.now();
    const goal=append?goals.find(g=>g.id===input.goalId):
      {id:id(),...metadata(input),created:now,taskIds:[],requests:{}};
    invariant(goal,'Goal not found.');
    goal.taskIds.push(...taskIds.map(v=>text(v,'Task ID',48)));
    links(db,goal);
    for(const [i,step] of steps.entries()){
      allow(step,fields);
      invariant(typeof step.kind==='string'&&step.kind,'Choose a kind for each draft step.');
      invariant(step.cases===undefined||step.kind==='module','Use examples only for a module draft.');
      invariant(step.url===undefined||step.kind==='video','Use a video URL only for a video draft.');
      if(Array.isArray(step.cases))for(const c of step.cases)allow(c,['fn','args','expected']);
      const nonce=prefix+i;
      invariant(!db.byNonce(nonce),'That draft request ID is already in use.');
      const job=engine.create({...step,project:goal.project,nonce});
      invariant(step.author===undefined||step.author===job.author,'This task kind has a different assigned worker.');
      goal.taskIds.push(job.id);
    }
    goal.updated=now;
    goal.requests[key]=signature;
    if(!append)goals.push(goal);
    db.put('goals',goals);
    db.event(null,'ChatGPT',(append?'Extended':'Saved')+' goal '+goal.id+' · '+goal.taskIds.length+' steps.');
    return describe(goal,resolver(db),prefix);
  });
}
