import { digest,id,active } from './ledger.mjs';
import { forecast } from './planner.mjs';
import { allowance,cap,paceTime } from './tasks.mjs';
import { invariant } from './paths.mjs';
import { tokens } from './models.mjs';

const minute=60000;
const gates=['claude','review'];
const local=control=>control.role==='host'&&gates.every(who=>control.workers.route(who)==='host');
const actionable=job=>job.status==='draft'&&job.kind==='module'&&job.author==='claude'&&job.attempt===0&&job.integrity!==false;
export const runOps=['runPreview','runOnce','pauseRun'];

// The next check for an empty prompt can be much earlier than the check
// for the last real step. Forecast the cumulative spend before approval.
// These are pacing bounds. All preceding work still needs to finish first.
function pacingBounds(steps,budget,now){
  let committed=budget.spent+budget.reserved,reading=budget.quota?.observedAt;
  const reset=budget.quota?.windows?.five_hour?.resetsAt;
  const projected=()=>Math.max(now,budget.nextAt||0,reset>now&&reset-now<=300*minute?paceTime(reset,committed)||0:0);
  return steps.map(({estimates},index)=>{
    committed+=estimates.claude;
    const refresh=(index===0&&budget.stale)||projected()-reading>15*minute;
    const check=refresh?budget.readingCost:0;
    committed+=check;
    reading=projected();
    return {position:index+1,notBefore:reading>now?reading:null,check};
  });
}

// An owner may approve the next consecutive testable steps together. Their
// briefs stay independent. An earlier answer is never used as an instruction.
export function runPreview(control,input){
  const {db}=control;
  const {goalId,taskIds,until,claudeBudget}=input;
  const now=Date.now();
  invariant(Number.isSafeInteger(until)&&until>now&&until<=now+300*minute,
    'Choose a future end time within five hours.');
  invariant(Number.isSafeInteger(claudeBudget)&&claudeBudget>0&&claudeBudget<=cap,
    'Choose a Claude budget from 1 to '+cap+' tokens.');
  const goal=(db.get('goals')||[]).find(g=>g.id===goalId);
  invariant(goal&&Array.isArray(taskIds)&&taskIds.length&&taskIds.length<=24,'Select one goal and 1–24 of its next steps.');
  const offset=goal.taskIds.indexOf(taskIds[0]);
  invariant(offset>=0&&taskIds.every((key,i)=>key===goal.taskIds[i+offset]),'Choose consecutive steps in their recorded order.');
  const prior=goal.taskIds.slice(0,offset);
  invariant(prior.every(key=>{
    const j=db.checked(db.job(key));return j.integrity!==false&&['reported','verified'].includes(j.status);
  }),'Resolve the previous step before approving this group.');
  const budget=allowance(db);
  const reset=budget.quota?.windows?.five_hour?.resetsAt;
  const cutoff=reset>now?Math.min(until,reset-15*minute):until;
  const steps=taskIds.map(key=>{
    const job=db.checked(db.job(key));
    invariant(actionable(job),'Group runs use fresh Claude module drafts with independent examples. Review a retry or other task separately.');
    const plan=forecast(db,job);
    return {id:key,title:job.title,goal:job.goal,acceptance:job.acceptance,constraint:job.constraint,
      examples:job.cases.length,sourceCharacters:(job.reference?.length||0)+(job.baseline?.length||0),
      instructions:plan.instructions,estimates:plan.estimates,approval:plan.approval};
  });
  const sum=key=>steps.reduce((n,step)=>n+step.estimates[key],0);
  const pacing=pacingBounds(steps,budget,now);
  const estimates={claude:sum('claude'),gpt:sum('gpt'),probe:pacing.reduce((n,b)=>n+b.check,0)};
  const late=pacing.find(b=>b.notBefore>=cutoff);
  const available=Math.max(0,Math.min(claudeBudget,cap-budget.spent-budget.reserved));
  const reason=!local(control)?'Claude and GPT review must both be available on the M4.':
    control.sandbox?.pass===false?'Recheck the M4 sandbox before approving this group.':
    control.checkingSandbox||control.engine.running||control.engine.probing||db.jobs('queued').length?'Wait for the current queue to finish.':
    db.get('paused')?'Dispatch is paused.':cutoff<=now?'The verification reserve has begun.':
    estimates.claude+estimates.probe>available?'Choose fewer steps. This group exceeds the remaining Claude budget.':
    late?'The estimated budget check for step '+late.position+' falls outside this window. Choose fewer steps or a later start deadline.':null;
  const plan={goalId,title:goal.title,project:goal.project,taskIds,until,cutoff,claudeBudget,estimates,steps,
    target:'M4 desktop',author:'Claude Code',reviewer:'GPT review',attemptsPerStep:1,
    stop:'A failed step, changed instructions, missing evidence or usage, or lost M4 worker holds the remaining steps.'};
  const approval=digest(JSON.stringify({plan,prior,updated:goal.updated}));
  return {...plan,steps:steps.map(({approval,...step})=>step),pacing,available,ready:!reason,reason,approval:reason?undefined:approval};
}

export function startRun(control,input){
  const {db,engine}=control;
  return db.atomic(()=>{
    const plan=runPreview(control,input);
    invariant(plan.ready,plan.reason);
    invariant(input.approval&&plan.approval===input.approval,'The approved group no longer matches. Preview the current steps again.');
    const {goalId,taskIds,cutoff,claudeBudget,estimates}=plan;
    const runId=id(),first=Date.now();
    const goal=db.get('goals').find(g=>g.id===goalId);
    const earlier=goal.taskIds.slice(0,goal.taskIds.indexOf(taskIds[0]));
    for(const [i,key] of taskIds.entries()){
      const group={id:runId,goalId,position:i+1,total:taskIds.length,cutoff,claudeBudget,first,earlier,
        estimates,previous:taskIds.slice(0,i)};
      engine.action(key,'start',undefined,group);
      db.event(key,'ChatGPT','Approved on the M4 · step '+(i+1)+' of '+taskIds.length+' · one attempt.');
    }
    return {id:runId,goalId,taskIds,cutoff,claudeBudget,estimates,status:'queued'};
  });
}
export function pauseRun(control,runId){
  invariant(typeof runId==='string'&&/^[0-9a-f]{12}$/.test(runId),'Select a running group.');
  const tasks=[...new Set([...active,'queued'])].flatMap(status=>control.db.jobs(status)).filter(j=>j.group?.id===runId);
  invariant(tasks.length,'No active steps remain in this group.');
  for(const j of tasks)control.engine.action(j.id,'pause');
  return {id:runId,status:'paused',paused:tasks.map(j=>j.id)};
}

export function groupGuard(control,job,estimate){
  const g=job.group;
  if(!g)return;
  const stop=reason=>({stop:true,reason});
  if(Date.now()>=g.cutoff)return stop('The approved group window ended. Review remaining work.');
  if(!local(control))return stop('The M4 worker route changed. Check the group before resuming.');
  const {db}=control;
  for(const key of g.earlier){
    const previous=db.checked(db.job(key));
    if(previous.integrity===false||!['verified','reported'].includes(previous.status))return stop('Earlier evidence changed. Check the goal.');
  }
  for(const key of g.previous){
    const prior=db.checked(db.job(key));
    if(prior.integrity===false||prior.group?.id!==g.id)return stop('An earlier step changed. Review this group.');
    if(prior.status==='queued'||active.includes(prior.status))return {stop:false,reason:'Waiting for step '+prior.group.position+' to pass review and tests.'};
    if(prior.status!=='verified'||prior.attempt!==1)return stop('Step '+prior.group.position+' did not pass. Check its evidence before continuing.');
  }
  let used=0;
  for(const c of db.calls(g.first)){
    if(!g.previous.includes(c.job)&&!(c.job==null&&c.provider==='claude'))continue;
    const n=tokens(c);
    if(n==null)return stop('An earlier call has no confirmed usage. Check the group before continuing.');
    if(c.provider==='claude')used+=n;
  }
  if(used+estimate.tokens+(estimate.probeEstimate||0)>g.claudeBudget)
    return stop('The next Claude estimate exceeds the group budget. Review remaining work.');
  if(estimate.nextAt>=g.cutoff)return stop('The next usage window is outside the approved group.');
}

export function groupOperation(control,input){
  if(input.op==='runPreview')return runPreview(control,input);
  if(input.op==='runOnce')return startRun(control,input);
  if(input.op==='pauseRun')return pauseRun(control,input.id);
  throw Error('Unsupported group operation.');
}
