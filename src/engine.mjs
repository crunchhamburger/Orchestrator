import { digest, active } from './ledger.mjs';
import { invariant, clean, text } from './paths.mjs';
import { allowance, spec, brief, instruction, estimatePrompt, ownerRule, labels, previousEvidence, failures, sources, resumeStage } from './tasks.mjs';
import { writeWithClaude, reviewWithGPT, reviewPrompt, decideWithGPT, tokens } from './models.mjs';
import { reviewEstimate } from './reviewer.mjs';
import { checkSource, verifyRelease } from './verify.mjs';
import { askGemini, askQwen, brainstorm } from './specialists.mjs';
import { reviewPassed,matched,acceptedProposal,proposalSource,proposalReceipt,proposalResults } from './evidence.mjs';
import { proposalCases,suggestedCases } from './proposals.mjs';
import { isDeepStrictEqual } from 'node:util';
import { confirmBase,repositoryTask,verifyRepository } from './repository.mjs';
import { repoProof,splitCandidate } from './repoProof.mjs';

function estimate(db,job) {
  const rules=db.context(job);
  const packet=brief(job,rules);
  const prompt=instruction(job,packet);
  const {allowed,reason,tokens:forecast,durationMs,pace,nextAt,probeEstimate}=allowance(db,estimatePrompt(job,prompt));
  return {packet,prompt,estimate:{allowed,reason,tokens:forecast,durationMs,pace,nextAt,probeEstimate}};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const terminal=['verified','reported','stopped','superseded','needs_brief'];

export class Engine {
  constructor(db,adapters={}) {
    this.db=db;
    this.io={claude:writeWithClaude,review:reviewWithGPT,decision:decideWithGPT,gemini:askGemini,qwen:askQwen,room:brainstorm,check:checkSource,replay:verifyRelease,...adapters};
    this.running=null;this.probing=null;this.closed=false;this.error=()=>{};
  }
  create(input) {
    const job=spec(input?.kind==='repository'?repositoryTask(this.db,input):input);
    return this.db.atomic(()=>{
      const old=job.nonce?this.db.byNonce(job.nonce):null;
      if (old) {
        // Proposal examples belong to later evidence, not to the draft nonce.
        for (const field of ['title','goal','kind','roomLead','author','project','phase','reference','constraint','acceptance','baseline','url','repository',...(job.kind==='module'?['cases']:[])])
          invariant(same(old[field],job[field]),'That request ID belongs to a different task.');
        return old;
      }
      if(job.author==='claude')job.estimate=estimate(this.db,job).estimate;
      this.db.insert(job);
      this.db.event(job.id,'ChatGPT','Draft prepared for '+labels[job.author]+' · '+job.kind);
      return job;
    });
  }
  receive(input){
    const {source}=input;
    invariant(sources.includes(source),'Select a source for this handoff.');
    const title=text(input.title,'Handoff name',110);
    const content=text(input.content,'Source text',24000);
    const project=text(input.project||'Orchestrator','Project',70);
    const key=digest(JSON.stringify([source,title,project,content]));
    return this.db.atomic(()=>{
      const nonce='report-'+key;
      const existing=this.db.byNonce(nonce);
      if(existing)return existing;
      const job=spec({title,goal:'Review the handoff from '+source+'.',project,phase:'handoff',kind:'research',nonce});
      Object.assign(job,{kind:'handoff',source,author:'external',status:'reported',reason:'Shared as reference material. No agent ran and no instruction was adopted.'});
      this.db.insert(job);
      this.db.save(job.id,'source.txt',content);
      this.db.event(job.id,'Office','Handoff saved · source labeled '+source+' · '+digest(content).slice(0,12));
      return job;
    });
  }
  rule(request) {
    const r=ownerRule(request);
    if(r.scope==='task')invariant(this.db.job(r.task).project===r.project,'Task belongs to another project.');
    this.db.setRule(r);return r;
  }
  revoke(id){
    const rule=this.db.rules().find(r=>r.id===id);
    invariant(rule&&!rule.revoked,'No active rule found.');
    this.db.setRule({...rule,revoked:true});
  }
  action(task,action,value,group) {
    const db=this.db,job=db.job(task);
    invariant(!terminal.includes(job.status),'This task has finished. Create a new brief.');
    invariant(job.status!=='awaiting_test'||action==='stop','This candidate needs separate verification.');
    if(action==='pause'||action==='stop'){
      if(this.running?.id===task)this.running.ctrl.abort();
      const msg=action==='pause'?'Paused by owner. Work is saved.':'Stopped by owner.';
      return db.change(task,{status:action==='pause'?'paused':'stopped',reason:msg},'Owner',msg);
    }
    invariant(!active.includes(job.status)&&job.status!=='queued','Pause the active task first.');
    if(action==='reassign'){
      invariant(['code','module'].includes(job.kind)&&['qwen','claude'].includes(value),'This assignment cannot be moved.');
      return db.change(task,{author:value,status:'draft',estimate:null,reassigned:true,resumeFrom:null,group:null,reason:'Reassigned. Review before starting.'},'Owner','Reassigned to '+labels[value]);
    }
    invariant(action==='start','Unknown task action.');
    invariant(job.attempt<2,'Two attempts used. Test the shared assumption and write a revised brief before retrying.');
    const resumeFrom=resumeStage(db,job);
    let resumeTest;
    if(job.attempt) {
      const nextTest=text(value,'What will you test differently?',600);
      if(resumeFrom)resumeTest=nextTest;
      else job.retryNote=previousEvidence(db,job,nextTest);
    }
    const {packet,estimate:info}=estimate(db,job);
    const stamp=digest(JSON.stringify(packet));
    const updated=db.change(task,{status:'queued',approvedAt:Date.now(),stamp,retryNote:job.retryNote,resumeFrom,resumeTest,group,
      reason:group?.previous.length?'Waiting for the preceding step.':'Approved for one attempt',estimate:!resumeFrom&&job.author==='claude'?info:null},'Owner','One attempt approved · '+stamp.slice(0,10));
    queueMicrotask(()=>this.pump().catch(this.error));
    return updated;
  }
  proposal(job){
    const text=acceptedProposal(job,name=>this.db.file(job.id,name),this.db.calls(job.assignedAt));
    const p=proposalSource(text);
    return {...p,cases:job.cases||suggestedCases(p)};
  }
  async testProposal(id,sha,input){
    invariant(!this.checkingSandbox?.(),'Finish the sandbox check before testing a proposal.');
    invariant(this.sandboxAvailable?.()!==false,'The host sandbox check failed. Recheck it in Team before testing.');
    const db=this.db;
    invariant(!this.closed&&!this.running&&!this.probing,'A worker is busy. Wait before testing this proposal.');
    const job=db.checked(db.job(id));
    invariant(job.kind==='code'&&job.status==='awaiting_test'&&job.integrity!==false,'Select an accepted proposal awaiting a test.');
    invariant(typeof sha==='string'&&sha===job.sha,'Proposal changed. Review the current revision before testing.');
    const p=this.proposal(job);
    const cases=proposalCases(input,p.fn);
    invariant(!job.checks?.match||!isDeepStrictEqual(cases,job.cases),'Change the failing examples before testing again.');
    const rules=db.context(job);
    const run=(job.proposalRuns||0)+1;
    const ctrl=new AbortController();
    // Keep awaiting_test until a complete receipt commits. A crash, shutdown
    // or cancellation must never turn this operation into a paid retry.
    db.event(id,'Owner','Approved local test '+run+' of '+p.fn+' · proposal '+sha.slice(0,12)+' · examples '+digest(JSON.stringify(cases)).slice(0,12));
    this.running={id,started:Date.now(),ctrl};
    try{
      const checks=await this.io.check(p.source,'proposal',cases,ctrl.signal);
      ctrl.signal.throwIfAborted();
      invariant(proposalResults(cases,checks,p.sourceSha),
        'The sandbox did not return consistent evidence for this function.');
      return db.atomic(()=>{
        invariant(isDeepStrictEqual(db.checked(db.job(id)),job)&&isDeepStrictEqual(db.context(job),rules),
          'The proposal, review or instruction scope changed during testing. Inspect the task before retrying.');
        invariant(db.save(id,job.attempt+'-proposal-source.mjs',p.source)===p.sourceSha,'The tested source changed.');
        const receipt=proposalReceipt(job,p,run,cases,checks);
        db.save(id,job.attempt+'-proposal-test-'+run+'.json',receipt);
        const reason=p.fn+' · '+checks.note;
        const next=db.change(id,{proposalRuns:run,cases,checks,status:checks.pass?'verified':'awaiting_test',reason},
          'Sandbox','Local test '+run+' · '+reason+' · source '+p.sourceSha.slice(0,12)+' · no model calls');
        invariant(db.checked(next).integrity!==false,'Could not verify the saved test evidence.');
        return next;
      });
    }catch(e){
      if(!ctrl.signal.aborted)db.event(id,'Sandbox','Local test '+run+' did not finish. '+clean(e.message,240));
      throw e;
    }finally{this.running=null}
  }
  async invoke(task,who,...args) {
    if(task){
      const {group,kind,roomLead}=this.db.job(task);
      if(roomLead==='gpt')invariant(this.groupRoute?.(who==='decision'?'review':who),'The Agent Room needs all three M4 workers. No fallback was used.');
      if(kind==='repository')invariant(this.groupRoute?.(who),'The M4 worker route changed. No fallback was used.');
      if(group)invariant(this.groupRoute?.(who)&&Date.now()<group.cutoff,
        'The approved group window or M4 worker route changed. Review the saved work.');
    }
    const provider=['review','decision'].includes(who)?'gpt':who;
    const estimate=who==='claude'?allowance(this.db,args[0]).tokens:
      provider==='gpt'?reviewEstimate(this.db,Buffer.byteLength(args[0])):undefined;
    const at=Date.now();
    const key=this.db.beginCall(task,provider,estimate,this.probeFor);
    let receipt;
    try{
      const result=await this.io[who](...args);
      receipt=result.usage;
      return result;
    }catch(e){
      receipt=e.usage;
      throw e;
    }finally{
      this.db.finishCall(key,{durationMs:Date.now()-at,...receipt});
    }
  }
  async refresh(forTask=null) {
    invariant(!this.running&&!this.probing,'A worker is busy.');
    const q=this.db.get('quota');
    const now=Date.now();
    const reset=q?.windows?.five_hour?.resetsAt;
    const week=q?.windows?.seven_day;
    invariant(!week||week.resetsAt<=now||week.utilization<0.9,'Weekly usage reserve reached.');
    invariant(!reset||reset<=now||reset-now>15*60_000,'No new Claude requests during the final 15 minutes.');
    invariant(!reset||reset<=now||q.windows.five_hour.utilization<0.8,'Session usage reserve reached.');
    invariant(now-(this.db.get('lastProbe')||0)>5*60_000,'The last quota check was under five minutes ago.');
    this.db.put('lastProbe',now);
    this.probing=new AbortController();
    this.probeFor=forTask;
    try {
      const {usage}=await this.invoke(null,'claude','Reply with READY only.',this.probing.signal);
      invariant(usage.windows,'Usage data unavailable. Jobs remain on hold.');
      this.db.event(null,'Claude Code','Usage refreshed · '+(tokens(usage)==null?'token count unknown':tokens(usage)+' tokens'));
      return allowance(this.db);
    }finally{this.probing=null;this.probeFor=null}
  }
  async pump() {
    if(this.closed||this.running||this.probing||this.checkingSandbox?.()||this.db.get('paused'))return;
    const {db}=this;
    for(const job of db.jobs('queued')){
      if(this.sandboxAvailable?.()===false&&['module','replay','repository'].includes(job.kind)){
        db.change(job.id,{status:'paused',reason:'The host sandbox check failed. Recheck it in Team before resuming.'},'Sandbox','Paused before worker dispatch.');
        continue;
      }
      const current=estimate(db,job);
      if(job.kind==='repository'){
        try{confirmBase(db,job)}catch{
          db.change(job.id,{status:'paused',reason:'The repository has changed or is missing. Check the M4 copy.'},'Office','Stopped before authoring.');
          continue;
        }
      }
      if(job.group){
        invariant(this.groupGuard,'The group scheduler is unavailable.');
        const guard=this.groupGuard(job,current.estimate);
        if(guard){
          if(guard.stop||guard.reason!==job.reason)db.change(job.id,{status:guard.stop?'paused':'queued',reason:guard.reason},'Scheduler',guard.reason);
          continue;
        }
      }
      if(digest(JSON.stringify(current.packet))!==job.stamp || Date.now()-job.approvedAt>24*3600000) {
        db.change(job.id,{status:'paused',reason:'The approved context changed or expired. Review before resuming.'},'Office','Approval no longer matches current context.');
        continue;
      }
      if(job.baseline&&!job.baselineCheck){
        const ctrl=new AbortController();
        this.running={id:job.id,started:Date.now(),ctrl};
        try{await this.reproduce(job,ctrl.signal)}
        catch(e){if(!ctrl.signal.aborted)db.change(job.id,{status:'needs_brief',reason:'Original example did not run. '+clean(e.message,160)},'Sandbox','Could not reproduce. No worker started.')}
        finally{this.running=null}
        queueMicrotask(()=>this.pump().catch(this.error));
        return;
      }
      const offline=this.unavailable?.(job);
      if(offline){
        if(job.reason!==offline)db.change(job.id,{reason:offline},'Scheduler',offline);
        continue;
      }
      if(!job.resumeFrom&&job.author==='claude'&&!current.estimate.allowed){
        if(job.reason!==current.estimate.reason||job.estimate?.nextAt!==current.estimate.nextAt||job.estimate?.tokens!==current.estimate.tokens)db.change(job.id,{estimate:current.estimate,reason:current.estimate.reason},'Scheduler',current.estimate.reason);
        continue;
      }
      const ctrl=new AbortController();
      this.running={id:job.id,started:Date.now(),ctrl};
      try {await this.execute(job,current,ctrl.signal)}
      catch(e) {
        if (!ctrl.signal.aborted) {
          const reason=e.code==='ENOENT'?'A required local file is missing. Check the installed release.':clean(e.message||e);
          db.change(job.id,{status:'blocked',reason},'Office',reason);
        }
      }finally{this.running=null}
      queueMicrotask(()=>this.pump().catch(this.error));
      break;
    }
  }
  async reproduce(job,signal) {
    const db=this.db;
    db.change(job.id,{status:'checking',reason:'Reproducing the issue on the original code.'},'Sandbox','Checking the original module before model dispatch.');
    const sha=db.save(job.id,'original.mjs',job.baseline);
    const check=await this.io.check(job.baseline,'module',job.cases,signal);
    signal.throwIfAborted();
    invariant(check.sha===sha&&digest(db.file(job.id,'original.mjs'))===sha,'Original code changed during the check.');
    db.save(job.id,'baseline.json',check);
    const valid=Array.isArray(check.match)&&check.match.length===job.cases.length;
    const failed=valid?check.match.filter(v=>v===false).length:0;
    const reason=!valid?'Original code could not run. Check the original module and examples.':
      !failed?'The original passes every example. Add a failing example to demonstrate the issue.':
      'Reproduced '+failed+' failing example'+(failed===1?'':'s')+' on the original module.';
    db.change(job.id,{baselineCheck:check,status:failed?'queued':'needs_brief',reason},'Sandbox',reason);
  }
  async execute(job,prepared,signal) {
    const db=this.db,io={...this.io};
    const attempt=job.attempt+1;
    const task=job.id;
    for(const who of ['claude','review','gemini','qwen','decision'])io[who]=(...args)=>this.invoke(task,who,...args);
    const {packet,prompt,estimate:info}=prepared;
    const move=(status,actor,reason,extra={})=>{
      signal.throwIfAborted();
      return db.change(task,{status,reason,...extra},actor,reason);
    };
    const save=(name,data)=>{
      signal.throwIfAborted();
      const sha=db.save(task,attempt+'-'+name,data);
      if(job.kind==='room'&&name==='idea.txt')move('discussing','Gemini','Initial idea saved. Claude is assessing the tradeoffs.');
      if(job.kind==='room'&&name==='counterpoint.txt')move('discussing','Claude Code',job.roomLead==='gpt'?'Critique saved. GPT is weighing the two proposals.':'Critique saved. Gemini is revising the direction.');
      return sha;
    };
    const protect=()=>{
      signal.throwIfAborted();
      invariant(same(db.context(job),packet.ownerInstructions),'The instruction scope changed. Re-evaluate before continuing.');
    };
    const firstStatus=job.resumeFrom||(job.kind==='replay'?'checking':job.kind==='room'?'discussing':['research','video','advice'].includes(job.kind)?'researching':'writing');
    const entry=job.resumeFrom?'Resuming '+job.resumeFrom+' · saved source '+job.sha.slice(0,12):'Assigned to '+labels[job.author];
    move(firstStatus,'Office',entry+' · attempt '+attempt,{attempt,reassigned:false,estimate:!job.resumeFrom&&job.author==='claude'?info:null,
      review:null,reviewSha:null,checks:null,sha:null,sourceName:null,assignedAt:Date.now()});
    save('brief.json',packet);
    if(failures(job.baselineCheck))save('original-failures.json',failures(job.baselineCheck));
    if(job.kind==='replay'){
      const checks=await io.replay(signal);protect();
      save('replay.json',checks);
      invariant(checks.length===2&&checks.every((c,i)=>c.name===['scope','pacing'][i]&&c.pass===true),'At least one regression suite failed.');
      for(const check of checks) {
        const original=db.byNonce('bootstrap-'+check.name);
        invariant(original?.kind===check.name&&db.checked(original).status==='verified'&&original.sha===check.sha&&reviewPassed(original.review)&&original.reviewSha===check.sha,'This revision needs independent review.');
        db.file(original.id,original.sourceName);
      }
      return move('verified','Sandbox','All 28 checks passed on the independently reviewed revisions.',{checks});
    }
    const onQuota=windows=>db.put('quota',{observedAt:Date.now(),windows});
    const progress=note=>{if(!signal.aborted)db.change(task,{},labels[job.author],note)};
    if(job.kind==='room'){
      const guard=request=>{const plan=allowance(db,request);invariant(plan.allowed,plan.reason)};
      const result=await io.room(prompt,{save,protect,signal,onQuota,progress,io,guard,roomLead:job.roomLead});
      protect();save('discussion.txt',result);
      return move('reported','Agent Room','Two perspectives exchanged. Awaiting your product decision.');
    }
    let code;
    if(job.resumeFrom){
      code=db.file(task,job.sourceName).toString();
      invariant(digest(code)===job.sha,'The saved candidate changed. Recreate the task.');
      save('resume.json',{sha:job.sha,stage:job.resumeFrom,test:job.resumeTest});
    }else{
      const response=await io[job.author](prompt,signal,onQuota,progress);
      protect();
      invariant(typeof response.answer==='string'&&response.answer.trim(),'No response was received.');
      if(['research','video','advice'].includes(job.kind)) {
        save('findings.txt',response.answer);
        return move('reported',labels[job.author],'Findings returned for review. No independent verification claimed.');
      }
      code=job.kind==='module'?response.answer.trim().replace(/^```(?:js|javascript|mjs)?\s*\n/i,'').replace(/\n```$/,'')+'\n':response.answer;
    }
    const file=job.kind==='module'?'source.mjs':job.kind==='repository'?'patch.txt':'proposal.txt';
    const sha=save(file,code);
    const sourceName=attempt+'-'+file;
    if(job.kind==='repository'){
      try{splitCandidate(code)}
      catch(e){return move('blocked','Office',e.message,{sha,sourceName})}
    }
    let verdict;
    if(job.resumeFrom==='checking'){
      const prior=JSON.parse(db.file(task,'1-review.json'));
      invariant(prior.sha===sha&&reviewPassed(prior)&&job.reviewSha===sha,'The prior review no longer matches.');
      verdict=job.review;
      move('checking','Office','Reusing the accepted review on identical code.',{sha,sourceName});
    }else{
      move('reviewing','Office','Candidate received. Fresh GPT review in progress.',{sha,sourceName});
      const result=await io.review(reviewPrompt(packet,code),signal,undefined,note=>{if(!signal.aborted)db.change(task,{},'GPT review',note)});
      protect();verdict=result.verdict;
    }
    save('review.json',{...verdict,sha});
    if(!reviewPassed(verdict)){
      const reason=(attempt>=2?'Reassess the shared assumption. ':'')+verdict.reason;
      return move('blocked','GPT review',reason,{review:verdict,reviewSha:sha});
    }
    const judged={review:verdict,reviewSha:sha};
    if(job.kind==='repository'){
      move('checking','GPT review','Review passed. Verifying the patch against the checked-out repository.',judged);
      const checks=await verifyRepository(db,job,code,signal,save,note=>move('checking','Sandbox',note));
      protect();
      invariant(checks.sha===sha&&digest(db.file(task,sourceName))===sha,'The reviewed patch changed.');
      save('sandbox.json',checks);
      invariant(!checks.pass||repoProof({...job,sha},checks,code,digest),'Incomplete repository evidence.');
      return move(checks.pass?'verified':'blocked','Sandbox',checks.note,{checks});
    }
    if(job.kind!=='module')
      return move('awaiting_test','GPT review','Review passed. Awaiting project-specific runtime evidence.',judged);
    move('checking','GPT review','Review passed. Running the supplied examples in isolation.',judged);
    const check=await io.check(db.file(task,sourceName).toString(),job.kind,job.cases,signal);
    protect();
    save('sandbox.json',check);
    invariant(check.sha===sha && digest(db.file(task,sourceName))===sha,'Candidate changed during testing.');
    invariant(!check.pass||check.pass===true&&matched(job.cases,check),'Sandbox receipt does not contain matching results for all examples.');
    return move(check.pass===true?'verified':'blocked','Sandbox',check.note,{checks:check});
  }
  shutdown(){this.closed=true;this.probing?.abort();this.running?.ctrl.abort()}
}
