import { solve as pack } from './batches.mjs';
import { brief, spec, instruction, estimatePrompt, allowance, cap, previousEvidence, resumeStage } from './tasks.mjs';
import { digest } from './ledger.mjs';
import { text, invariant } from './paths.mjs';
import { tokens } from './models.mjs';
import { reviewEstimate } from './reviewer.mjs';

function recentCost(db,provider,defaultValue) {
  const sample=db.calls(Date.now()-7*86400000).filter(c=>c.job&&c.provider===provider&&tokens(c)!=null)
    .slice(0,12).map(tokens).sort((a,b)=>a-b);
  return sample.length?sample[Math.ceil(sample.length*0.75)-1]:defaultValue;
}
export function forecast(db,job) {
  const resumeFrom=resumeStage(db,job);
  const retryNote=job.status==='queued'||resumeFrom?job.retryNote:previousEvidence(db,job,' '.repeat(600));
  const packet=brief({...job,retryNote},db.context(job));
  const prompt=instruction(job,packet);
  const input=Buffer.byteLength(prompt);
  const plan=allowance(db,estimatePrompt(job,prompt));
  const gemini=recentCost(db,'gemini',17000);
  const estimates={};
  if(!resumeFrom&&job.author==='claude')estimates.claude=plan.tokens;
  if(job.author==='gemini'||job.kind==='room')estimates.gemini=(job.kind==='room'&&!job.roomLead?2:1)*(gemini+Math.ceil(input/3));
  if(job.roomLead==='gpt')estimates.gpt=reviewEstimate(db,input+4200);
  if(!resumeFrom&&job.author==='qwen')estimates.qwen=Math.ceil(input/3)+2400;
  if(resumeFrom!=='checking'&&['code','module','repository'].includes(job.kind))estimates.gpt=reviewEstimate(db,input+(job.kind==='repository'?4500:1250));
  return {estimates,resumeFrom,total:Object.values(estimates).reduce((a,b)=>a+b,0),approval:digest(JSON.stringify({id:job.id,packet,author:job.author,kind:job.kind,updated:job.updated,resumeFrom,sha:job.sha})),
    instructions:packet.ownerInstructions,claude:estimates.claude?{allowed:plan.allowed,reason:plan.reason,durationMs:plan.durationMs,nextAt:plan.nextAt,probeEstimate:plan.probeEstimate}:null};
}
export function projectPlan(db,input) {
  const goal=text(input.goal,'Overall goal',1400);
  const project=text(input.project||'Orchestrator','Project',70);
  const capacity=input.capacity??cap;
  invariant(Number.isSafeInteger(capacity)&&capacity>0&&capacity<=cap,'Capacity must be 1 to '+cap+' tokens.');
  invariant(Array.isArray(input.steps)&&input.steps.length>0&&input.steps.length<=24,'Include 1–24 steps.');
  const jobs=input.steps.map((step,i)=>{
    invariant(typeof step==='object'&&step,'Each step needs a brief.');
    invariant(['module','code'].includes(step.kind||'code')&&(!step.author||step.author==='claude'),'Use Claude coding steps for session planning.');
    const reference=['Overall goal · '+goal,step.reference].filter(Boolean).join('\n');
    const job=spec({...step,reference,goal:text(step.goal,'Step '+(i+1),2450),project});
    const {estimates}=forecast(db,job);
    const {title,phase,kind,acceptance,constraint,cases,baseline}=job;
    return {title,goal:job.goal,phase,kind,acceptance,constraint,cases,baseline,reference:job.reference,estimates};
  });
  const costs=jobs.map(j=>j.estimates.claude);
  const over=jobs.flatMap((job,i)=>costs[i]>capacity?[{step:i+1,title:job.title,cost:costs[i]}]:[]);
  const indexes=pack(costs,capacity);
  const batches=(indexes||[]).map(group=>({
    steps:group.map(i=>i+1),
    claude:group.reduce((n,i)=>n+costs[i],0),
    gpt:group.reduce((n,i)=>n+jobs[i].estimates.gpt,0)
  }));
  const current=allowance(db);
  return {project,goal,capacity,jobs,over,batches,claudeRemaining:Math.max(0,cap-current.spent-current.reserved),
    reason:over.length?'Split the oversized steps before approval.':current.reason,
    startsAutomatically:false};
}
