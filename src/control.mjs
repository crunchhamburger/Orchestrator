import { active } from './ledger.mjs';
import { allowance, summarize, labels,resumeStage } from './tasks.mjs';
import { invariant, text } from './paths.mjs';
import { tokens } from './models.mjs';
import { Engine } from './engine.mjs';
import { Workers, inspect } from './workers.mjs';
import { importState, exportState } from './snapshot.mjs';
import { forecast, projectPlan } from './planner.mjs';
import { recordField } from './field.mjs';
import { createGoal, goalSummaries } from './goals.mjs';
import { onProject,projectOps,projectSummaries } from './projects.mjs';
import { groupGuard,groupOperation,runOps,pauseRun } from './runs.mjs';
import { sandboxHealth } from './verify.mjs';
import { checkouts,checkoutOps,checkoutRequest } from './checkouts.mjs';

export const operations=['ping','status','task','file','draft','start','pause','stop','reassign','rule','revoke','refresh','connections','freeze','resume','history','find','plan','pairDesktop','unpairDesktop','supersede','handoff','workerState','testProposal','goal','checkStaged'];
const count=(n,max=100)=>Number.isInteger(n)&&n>0?Math.min(n,max):max;
const select=(job,db)=>{
  const files=db.files(job.id);
  return summarize(db.checked(job,files),files);
};
const readingKey=(job,windows,now=Date.now())=>[job.stamp,...['five_hour','seven_day'].map(k=>windows?.[k]?.resetsAt>now?windows[k].resetsAt:0)].join('-');
export class Control {
  constructor(db,info,adapters={},role='local') {
    this.db=db;
    this.role=role;
    this.started=Date.now();
    this.workers=new Workers(info);
    this.workers.disabled=new Set(db.get('disabledWorkers')||[]);
    this.engine=new Engine(db,{...this.workers.functions(),...adapters});
    this.engine.sandboxAvailable=()=>this.sandbox?.pass!==false;
    this.engine.checkingSandbox=()=>!!this.checkingSandbox;
    this.engine.groupGuard=(job,cost)=>groupGuard(this,job,cost);
    this.engine.groupRoute=who=>this.role==='host'&&this.workers.route(who)==='host';
    this.engine.unavailable=job=>{
      const resume=resumeStage(db,job);
      const required=[];
      if(!resume&&job.author!=='local')required.push(job.author);
      if(resume!=='checking'&&['module','code','repository'].includes(job.kind))required.push('review');
      if(job.kind==='room')required.push('gemini');
      if(job.roomLead==='gpt')required.push('review');
      for(const who of required){
        const name=who==='review'?'Independent reviewer':labels[who];
        if((job.kind==='repository'||job.roomLead==='gpt')&&(this.role!=='host'||this.workers.route(who)!=='host'))return name+' must be ready on the M4 for this assignment.';
        if(this.workers.disabled.has(who))return name+' is paused. Resume that worker or change the assignment.';
        if(!this.workers.route(who))return name+' is offline. Waiting for a connection or reassignment.';
      }
    };
    this.engine.error=e=>this.db.event(null,'Office',e.message);
    this.refreshing=null;
  }
  async checkSandbox(){
    invariant(!this.engine.running&&!this.engine.probing&&!this.db.jobs('queued').length,
      'Finish current work before checking the sandbox.');
    if(!this.checkingSandbox)this.checkingSandbox=sandboxHealth().then(result=>{
      this.sandbox=result;
      return result;
    }).finally(()=>{
      this.checkingSandbox=null;
      queueMicrotask(()=>this.engine.pump().catch(this.engine.error));
    });
    return this.checkingSandbox;
  }
  start() {
    this.db.recover();
    this.timer=setInterval(()=>this.tick().catch(e=>this.engine.error(e)),15000);
    this.tick().catch(e=>this.engine.error(e));
  }
  async tick() {
    if(this.checkingSandbox||this.engine.running||this.engine.probing||this.db.get('paused'))return;
    const queued=this.db.jobs('queued');
    if(!queued.length)return;
    await this.engine.pump();
    if(this.engine.running||this.engine.probing||this.db.get('paused'))return;
    const budget=allowance(this.db);
    if(!budget.stale)return;
    const now=Date.now(),w=budget.quota?.windows;
    const held=this.db.jobs('queued').find(j=>j.author==='claude'&&!j.resumeFrom&&(!j.baseline||j.baselineCheck)
      &&(!j.group||!groupGuard(this,j,j.estimate))&&!this.engine.unavailable(j)&&!(j.estimate?.nextAt>now)&&j.quotaCheckedFor!==readingKey(j,w,now));
    if(!held)return;
    if(now-(this.db.get('lastProbe')||0)<=5*60000)return;
    this.db.change(held.id,{quotaCheckedFor:readingKey(held,w,now)},'Scheduler','One usage check before the approved task.');
    try {
      const checked=await this.engine.refresh(held.id);
      if(this.db.job(held.id).status==='queued')this.db.change(held.id,{quotaCheckedFor:readingKey(held,checked.quota?.windows)});
    }catch(e){
      if(this.db.job(held.id).status==='queued')this.db.change(held.id,{status:'paused',reason:'Usage check failed. '+e.message},'Scheduler',e.message);
      return;
    }
    await this.engine.pump();
  }
  status() {
    const {db,engine}=this;
    const recent=db.calls(Date.now()-86400000);
    const totals={};
    for(const c of recent){
      const r=totals[c.provider]||={calls:0,tokens:0,output:0,unknown:0};
      r.calls++;
      const total=tokens(c);
      if(total==null||!Number.isSafeInteger(r.tokens+total)){r.unknown++;continue}
      r.tokens+=total;
      r.output+=c.outputTokens;
    }
    const devices=this.workers.snapshot(),desktop=db.get('desktop');
    if(desktop)devices.desktop={fingerprint:desktop.fingerprint,expires:desktop.expires};
    return {version:8,at:Date.now(),started:this.started,role:this.role,devices,sandbox:this.sandbox,goals:goalSummaries(db),projects:projectSummaries(db),checkouts:checkouts(db),
      paused:!!db.get('paused'),probing:!!engine.probing,running:engine.running&&{id:engine.running.id,started:engine.running.started},
      jobs:db.jobs().map(j=>select(j,db)),events:db.events(null,60),rules:db.rules(),
      calls:recent.slice(0,30),totals,budget:allowance(db),labels};
  }
  async dispatch(input,source='controller') {
    const {op,id,value}=input;
    const {db,engine,workers}=this;
    if(source==='windows'){
      invariant(this.role==='host'&&db.get('desktop')?.expires>Date.now(),'Windows worker is not paired.');
      if(op==='workerPoll')return workers.heartbeat(input.info,input.active,'windows');
      if(op==='workerReply')return workers.receive(input,'windows');
      throw Error('Qwen workers can only collect and return their own assignment.');
    }
    if(source==='peer'&&this.role==='host') {
      if(checkoutOps.includes(op))return checkoutRequest(db,input);
      if(projectOps.includes(op))return onProject(engine,input);
      if(runOps.includes(op))return groupOperation(this,input);
      if(op==='fieldResult')return recordField(db,workers,input);
      if(op==='workerPoll')return workers.heartbeat(input.info,input.active);
      if(op==='workerReply')return workers.receive(input);
      if(op==='bootstrap'){
        const receipt=importState(db,input.data);
        workers.disabled=new Set(db.get('disabledWorkers')||[]);
        return receipt;
      }
      if(op==='snapshot'){
        invariant(!engine.probing&&!engine.running,'Finish active work first.');
        return exportState(db);
      }
    }
    if(op==='pauseRun')return pauseRun(this,id);
    if(op==='checkSandbox')return this.checkSandbox();
    invariant(operations.includes(op),'Unsupported operation.');
    switch(op){
      case 'ping':return {ok:true,role:this.role,started:this.started,at:Date.now()};
      case 'workerState':{
        const {provider,enabled}=input;
        invariant(['claude','review','gemini','qwen'].includes(provider)&&typeof enabled==='boolean','Select one worker to pause or resume.');
        if(enabled)workers.disabled.delete(provider);else workers.disabled.add(provider);
        db.put('disabledWorkers',[...workers.disabled]);
        db.event(null,'Owner',(enabled?'Resumed ':'Paused ')+(provider==='review'?'GPT review':labels[provider])+' assignments.');
        queueMicrotask(()=>engine.pump().catch(engine.error));
        return {provider,enabled};
      }
      case 'pairDesktop':case 'unpairDesktop':{
        invariant(this.role==='host'&&this.trustDesktop,'Use the M4 host to pair a PC.');
        invariant(workers.pending?.route!=='windows','Stop active Qwen work before changing the PC.');
        const old=db.get('desktop');
        if(op==='pairDesktop')invariant(!old,'A PC is paired. Disconnect it before pairing a new one.');
        else invariant(old&&old.fingerprint===input.fingerprint,'Check the current PC identity before disconnecting.');
        const desktop=this.trustDesktop(op==='pairDesktop'?text(input.cert,'PC certificate',6500):null);
        db.put('desktop',desktop);workers.windows=null;
        db.event(null,'Owner',desktop?'Paired Qwen worker · '+desktop.fingerprint.slice(0,12):'Disconnected Qwen worker.');
        return {paired:!!desktop,fingerprint:desktop?.fingerprint};
      }
      case 'supersede':{
        const original=db.job(text(id,'Task',48));
        const next=db.detail(text(input.replacement,'Replacement',48));
        invariant(original.status==='blocked'&&original.kind==='replay'&&next.kind==='replay'&&next.status==='verified'
          &&original.created<next.created&&original.project===next.project&&original.phase===next.phase,
          'A replacement needs a newer, independently verified replay in the same project phase.');
        return db.change(id,{status:'superseded',replacement:next.id,reason:'This failed run was replaced by a verified release check. The original attempts remain in the timeline.'},'Office','Verified replacement · '+next.id);
      }
      case 'status':return this.status();
      case 'checkStaged':{
        const current=onProject(engine,{op:'projectIndex',project:input.project});
        invariant(current.revision&&current.revision===input.revision,'The staging record changed. Open the latest project.');
        return current;
      }
      case 'goal':return createGoal(engine,input.goal);
      case 'history':return db.events(id||null,count(input.limit,500),Number.isSafeInteger(input.after)?input.after:0);
      case 'task':{
        const job=db.detail(text(id,'Task',48));
        if(['draft','blocked','paused','queued'].includes(job.status)&&job.attempt<2&&job.integrity!==false)job.forecast=forecast(db,job);
        if(job.kind==='code'&&['awaiting_test','verified'].includes(job.status)){
          try{job.proposalTest=engine.proposal(job)}
          catch(e){job.proposalTest={error:e.message}}
        }
        return job;
      }
      case 'testProposal':{
        await engine.testProposal(text(id,'Task',48),input.sha,input.cases);
        return this.dispatch({op:'task',id},source);
      }
      case 'file':{
        const name=text(input.name,'File',100);
        const task=text(id,'Task',48);
        const data=db.file(task,name);
        const file=db.files(task).find(f=>f.name===name);
        return {...file,text:data.toString('utf8')};
      }
      case 'handoff':return engine.receive(input);
      case 'find':{
        const s='%'+text(input.query,'Search',120).replace(/[\\%_]/g,v=>'\\'+v)+'%';
        return db.db.prepare("SELECT payload FROM jobs WHERE payload LIKE ? ESCAPE '\\' OR id IN (SELECT job FROM events WHERE note LIKE ? ESCAPE '\\' UNION SELECT job FROM report_text WHERE content LIKE ? ESCAPE '\\') ORDER BY created DESC LIMIT 50")
          .all(s,s,s).map(r=>select(JSON.parse(r.payload),db));
      }
      case 'plan':return projectPlan(db,input);
      case 'draft':{
        const j=engine.create(input.task);
        return {...j,forecast:forecast(db,j)};
      }
      case 'start':case 'pause':case 'stop':case 'reassign':{
        const job=db.job(text(id,'Task',48));
        if(op==='start'){
          invariant(db.checked(job).integrity!==false,'Record failed its integrity check.');
          invariant(input.expected==null||input.expected===job.updated,'Task has changed. Read the current task before approving it.');
          invariant(input.approval===forecast(db,job).approval,'Approval missing or brief changed. Review again.');
          const offline=engine.unavailable(job);
          invariant(!offline,offline);
        }
        return engine.action(job.id,op,value);
      }
      case 'rule':return engine.rule(input.rule);
      case 'revoke':return engine.revoke(id);
      case 'refresh':{
        invariant(!workers.disabled.has('claude'),'Claude is paused. Resume before checking usage.');
        return engine.refresh();
      }
      case 'connections':{
        if(!this.refreshing)this.refreshing=inspect().finally(()=>{this.refreshing=null});
        workers.here=await this.refreshing;
        return workers.snapshot();
      }
      case 'freeze':case 'resume':{
        const paused=op==='freeze';
        db.put('paused',paused);
        db.event(null,'Owner',paused?'Dispatch paused':'Dispatch resumed');
        if(!paused)queueMicrotask(()=>engine.pump().catch(engine.error));
        return {paused};
      }
    }
  }
  async stop(){
    clearInterval(this.timer);
    this.engine.shutdown();
    for(let i=0;i<60&&(this.engine.running||this.engine.probing);i++)await new Promise(r=>setTimeout(r,50));
    for(const s of active) for(const j of this.db.jobs(s))this.db.change(j.id,{status:'paused',reason:'Service stopped. Inspect the last attempt.'},'Office','Saved after shutdown.');
  }
}
