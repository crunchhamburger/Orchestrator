// One read model for all four views. Only current, matched receipts may
// advance a gate. A discussion is context and cannot promote an assignment.
import { circuitModel, conversation, selectedRecords, validCircuitId, projectChoices } from './circuitdata.js';
import { usageShares } from './atlasshares.js';
import { deviceInterval } from './atlaswait.js';

export const C={lead:'#e0f8a0',room:'#cba2fa',code:'#85caff',review:'#78e1c3',test:'#61dfbf',air:'#b4ccd4',context:'#edc582',ink:'#d0d1da',reject:'#f8a58b'};
export const lanes=['lead','room','code','review','test','air','context'];
export const views={atlas:'Atlas',team:'Team',flow:'Flow',dial:'Checks'};
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',day:'numeric'});
const clean=(v,n=440)=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,n);
const fmt=n=>Number.isSafeInteger(n)?n.toLocaleString('en-US'):'Unknown';
const number=(n,k)=>fmt(n)+' '+k+(n===1?'':'s');
const usage=u=>!u?.count?'No calls':u.tokens==null?'Not reported':number(u.tokens,'token');
const signed=(v,otherwise='Pending')=>v||otherwise;
const shortTime=at=>validTime(at)&&at<=8640000000000000?clock.format(at):'Unknown';
const stepStates={queued:'Queued',writing:'Writing',checking:'Testing',reviewing:'Reviewing',draft:'Draft',paused:'Paused',awaiting_test:'Needs tests',stopped:'Stopped',blocked:'Blocked',superseded:'Replaced'};
const route=v=>({host:'M4',air:'MacBook Air',windows:'Windows',local:'This Mac'})[v]||'Offline';

export function duration(ms){
  if(!validTime(ms))return 'Unknown';
  if(ms<1000)return '<1 sec';
  if(ms<60000)return Math.floor(ms/1000)+' sec';
  const mins=Math.floor(ms/60000);
  return mins<60?mins+' min':Math.floor(mins/60)+' h '+(mins%60)+' min';
}
// The unpinned home view follows a running assignment across projects.
// The older chart orders projects by name. Keep that preference out of the live view.
export function atlasProjects(info){
  const projects=projectChoices(info);
  const rank=task=>!task.active?0:task.status==='queued'?1:2;
  const compare=(a,b)=>rank(b)-rank(a)||b.updated-a.updated||a.id.localeCompare(b.id);
  for(const project of projects)project.tasks.sort(compare);
  return projects.sort((a,b)=>compare(a.tasks[0],b.tasks[0]));
}
export function selectedTask(info,id){
  if(!id)id=atlasProjects(info)[0]?.tasks[0]?.id;
  const result=selectedRecords(info,id);
  if(!result.room&&result.job&&!result.goal?.roomId){
    const rooms=info.jobs.filter(x=>x.kind==='room'&&x.project===result.job.project&&validCircuitId(x.id));
    const room=rooms.sort((a,b)=>b.updated-a.updated)[0];
    if(room)return {...result,room,projectOnly:true};
  }
  return result;
}
export function stageName(status,blocked,active,idle='Waiting'){
  return status==='blocked'?blocked:status==='active'?active:idle;
}
function readings(m,detail){
  if(m.changed)return [];
  const receipt=m.receipts.find(f=>f.intact&&f.name===m.attempt+'-sandbox.json');
  if(!m.repository){
    const match=detail.checks?.match;
    const valid=receipt&&detail.checks?.sha===detail.sha&&Array.isArray(match)&&match.length>0&&
      match.length===detail.cases?.length&&match.every(v=>typeof v==='boolean')&&m.review;
    if(!m.checks?.total&&!(valid&&m.states.sandbox==='blocked'&&match.includes(false)))return [];
    const results=m.checks?.total?Array(m.checks.total).fill(true):match;
    return [{id:'contract',nr:results.length,results,passed:results.filter(Boolean).length,ink:C.test,inner:.72,outer:.98,turn:5.85,theta:0}];
  }
  if(!m.checks)return [];
  return [
    {id:'base',nr:m.checks.original,ink:'#7de2c1',inner:.858,outer:.99,turn:5.86,theta:-.85},
    {id:'contract',nr:m.checks.independent,ink:'#f0c583',inner:.693,outer:.796,turn:5.55,theta:0},
    {id:'added',nr:m.checks.added,ink:'#95cfff',inner:.493,outer:.617,turn:5.25,theta:.72}
  ].map(g=>({...g,passed:g.nr}));
}
// Build a compressed timeline from dated transitions of the current attempt.
// No scheduled future phase, missing timestamp, or previous attempt is replayed.
function timeline(m,detail,interval,accepted,observedAt,labels){
  if(m.changed)return [];
  const log=[];
  const add=(id,index,at,name,title,sub,explain,wait=2450)=>{
    if(!validTime(at)||at>observedAt||at<(log.at(-1)?.at??0)||at>8640000000000000)return;
    log.push({id,index,at,date:date.format(at),time:shortTime(at),name,title,sub,explain,wait});
  };
  const taskCalls=detail.calls.filter(c=>c.job===m.id&&c.at>=m.approved);
  const reviewed=taskCalls.filter(c=>c.provider==='gpt'&&c.at>=m.started).sort((a,b)=>b.at-a.at)[0];
  if(validTime(m.approved))add('lead',0,m.approved,'Brief approved','One attempt approved','Approved','ChatGPT recorded the scope and handed the assignment to the scheduler.');
  else add('lead',0,detail.created,'Draft saved','Assignment drafted','Draft','The draft has no recorded approval yet.');
  if(validTime(m.started))add('code',1,m.started,'Coding started',m.author+' starts work','Coding',m.repository?'The writer received a separate checkout of '+m.project+'.':'The writer received the assignment and its constraints.');
  if(m.source&&reviewed)add('review',2,reviewed.at,m.repository?'Patch received':'Source received','GPT checks the change','Reviewing',m.author+' returned revision '+m.source+'. An independent review began.');
  if(m.review&&validTime(accepted))add('test',3,accepted,'Review passed','GPT accepts the change','Accepted','The review matched the submitted revision. The sandbox still had to run.');
  if(m.states.review==='blocked'){
    const declined=detail.events.filter(e=>e.job===m.id&&e.actor==='GPT review'&&e.at>=m.started).at(-1);
    add('review',2,declined?.at,'Changes requested','Review stopped the handoff','Changes',clean(detail.review?.reason)||m.reason);
  }
  if(m.states.sandbox==='blocked')add('test',3,m.lastSandbox,'Tests failed','The sandbox stopped the run','Failed',m.reason);
  if(m.checks){
    const waiting=interval.state==='waiting'||interval.state==='confirmed';
    const explanation=interval.state==='confirmed'?'The device confirmation arrived '+duration(interval.elapsedMs)+' later.':
      interval.state==='waiting'?'The device check is still pending. No completion was inferred.':
      m.requires?'The device receipt could not be dated.':'This step did not require a device check.';
    add(waiting?'air':'test',waiting?4:3,m.lastSandbox,'Tests passed',waiting?'Waiting for the Air':'Sandbox passed',waiting?'Pending':labels.test,
      (m.checks.total?number(m.checks.total,'check')+' passed. ':'The sandbox passed. ')+explanation,4300);
    if(interval.state==='confirmed')add('report',5,detail.field.at,'Device confirmed','The Air confirms the run',labels.report,m.device);
  }
  if(['stopped','paused','blocked'].includes(m.status)&&m.states.sandbox!=='blocked'&&m.states.review!=='blocked'){
    const index=log.at(-1)?.index??0;
    add(['lead','code','review','test','air','report'][index],index,m.at,labels.lead,labels.lead,labels.lead,m.reason);
  }
  return log;
}

export function workspace(info,detail,roomDetail,discussion=[]){
  const {goal,room,projectOnly}=selectedTask(info,detail?.id);
  // An older project discussion may be relevant but must not appear linked to a new task.
  const m=circuitModel(info,detail,roomDetail);
  if(projectOnly)m.room=conversation(room,roomDetail,false);
  const {states,checks,usage:cost,repository,room:talk}=m;
  const observed=info.at;
  const acceptedAt=detail.events.filter(e=>e.actor==='GPT review'&&e.job===m.id&&e.at>=m.started&&e.note?.startsWith('Review passed.')).at(-1)?.at;
  const timed=!!checks&&(m.requires||!!m.device);
  const interval=deviceInterval(timed?m.lastSandbox:null,m.device?detail.field?.at:null,observed);
  const invalidDevice=!!m.device&&interval.state!=='confirmed';
  const changed=m.changed||invalidDevice;
  const ready=m.complete&&!changed;
  const pending=m.requires&&!!checks&&!m.device;
  const report=m.report&&!changed;
  const groups=readings(m,detail);
  const rec=m.receipts.filter(r=>r.intact);
  const receipt=end=>rec.find(f=>f.name===m.attempt+'-'+end)?.revision;
  const items={},label={},compact={};
  function task(id,lane,name,mark,title,copy,facts,links,flag,small,ref=''){
    items[id]={id,lane,name,mark,title,copy,facts,links,ref,ink:C[lane]};
    label[id]=flag;compact[id]=small||name;
  }
  const inputs=[cost.writer,cost.review,cost.plan].map(u=>u.count?u.tokens:0);
  const shares=cost.writer.count+cost.review.count+cost.plan.count===cost.total.count&&cost.total.tokens!==null?usageShares(...inputs):null;
  const outcome=changed?'Check evidence':pending?'Device pending':ready?'Verified':stepStates[m.status]||'Needs inspection';
  const checkText=m.changed?'Unverified':checks?(checks.total?fmt(checks.total)+' passed':'Passed'):
    stageName(states.sandbox,'Failed','Testing',m.status==='awaiting_test'?'Needs tests':'Waiting');
  const deviceText=invalidDevice?'Check date':m.device?'Confirmed':!m.requires?'Optional':pending?'Pending':'Waiting';
  const approval=validTime(m.approved)?'Approved':'Draft';
  const revision=m.source?(repository?number(m.files.length,'file'):'Submitted'):stageName(states.code,'Blocked','Writing');
  const review=m.review?'Accepted':stageName(states.review,'Changes','Reviewing');
  const next=changed?'Inspect the changed evidence before using this result.':pending?'Open the installed workspace on the Air and compare the results with the M4.':
    ready?(report?'The run is ready to discuss in ChatGPT.':'This step passed. The goal still has open steps.'):m.reason;
  const acceptedMessage=clean(detail.review?.reason,560);
  const body=clean(goal?.objective||detail.goal,300);
  const ref=goal?.id;
  task('lead','lead','ChatGPT','openai',m.title,body,
    [['Status',outcome],['Owner','ChatGPT'],['Run usage',usage(cost.total)]],['code','review','test','air'],approval,'ChatGPT',m.id);
  const count=talk?.steps.filter(s=>s.passed).length||0;
  task('room','room','Agent Room','room',talk?.title||'Creative discussion',talk?.changed?'This discussion changed. Reopen its saved messages before using it.':
    talk?(talk.linked?'This discussion belongs to the selected goal. ':'This is a separate discussion in the same project. ')+'The proposal, critique and synthesis inform your decision. Only the approved brief guides the writer.':
    'No creative discussion is attached. You can ask ChatGPT to compare approaches before the next assignment.',
    [['Scope',talk?.linked?'This goal':talk?'Project only':'None'],['Messages',count?count+' of 3':'None'],['Discussion',usage(talk?.usage)]],
    ['idea','critique','revision'],talk?.changed?'Check files':count?number(count,'message'):'No discussion','Agent Room',talk?.id);
  for(const [i,key] of ['idea','critique','revision'].entries()){
    const part=talk?.steps[i],role=['Proposal','Critique','Synthesis'][i];
    const agent=part?.model||role;
    const text=part?.passed&&discussion[i]?.revision===part.receipt?clean(discussion[i].text,1600):'';
    task(key,'room',agent,agent==='Claude'?'claude':agent==='Gemini'?'gemini':'room',role,text||
      (part?.passed?'Open the recorded discussion to read this contribution.':'There is no verified message for this step.'),
      [['Role',role],['Message',part?.passed?'Recorded':'Unavailable'],['Tokens',fmt(part?.tokens)]],
      i===0?['critique','revision']:i===1?['idea','revision']:['idea','critique','brief'],role,role,part?.receipt);
  }
  const codeSource=repository?m.files[0]?.name||'Source file':'Source';
  const testsName=repository?m.files[1]?.name||'Test file':'Examples';
  const exampleCount=Array.isArray(detail.cases)?detail.cases.length:null;
  const testFacts=[['Review',review],['Sandbox',checkText],['Device',deviceText]];
  task('code','code',m.author,m.role==='claude'?'claude':'code',m.title,clean(detail.goal,530),
    [['Status',revision],['Current route',route(m.writerRoute)],['Author usage',usage(cost.writer)]],
    ['repo','source','tests'],revision,m.role==='claude'?'Claude Code':'Qwen',m.source);
  task('repo','code',repository?'M4 copy':'Scope','tree',repository?'Separate repository copy':'Assignment scope',
    repository?'The original project stays separate. The assigned change is limited to the named source and test files.':clean(detail.constraint||detail.acceptance||detail.goal,440),
    repository?[['Base commit',m.commit||'Unknown'],['Files',fmt(m.repoCount)],['History',fmt(m.commits)]]:
      [['Project',m.project],['Attempt',fmt(m.attempt)],['Approved',shortTime(m.approved)]],
    ['brief','source','tests'],repository?fmt(m.repoCount)+' files':approval,repository?'M4 copy':'Scope',m.commit);
  task('source','code',codeSource,'code',m.source?'Inspect the submitted change':'Source pending',
    m.source?'The saved revision is linked to this assignment. Open the evidence for its contents and review.':'The writer has not supplied an intact source file for this attempt.',
    [['Author',m.author],['Revision',signed(m.files[0]?.revision||m.source)],['Review',review]],['patch','tests','verdict'],revision,codeSource,m.source);
  task('tests','code',testsName,'test',repository?'Tests shipped with the patch':'Acceptance examples',clean(detail.acceptance,460)||'The isolated runner checks the submitted revision against the supplied cases.',
    [['Examples',fmt(repository?checks?.added:exampleCount)],['Result',checkText]],['contract','test','verdict'],
    checks?.added?number(checks.added,'test'):exampleCount?number(exampleCount,'case'):checkText,repository?'Test file':'Examples',m.files[1]?.revision);
  task('review','review','GPT review','codex','Independent review',m.review||states.review==='blocked'?acceptedMessage||m.reason:
    'GPT inspects the submitted code independently. The sandbox checks the accepted revision.',
    [['Verdict',review],['Current route',route(m.reviewRoute)],['Review usage',usage(cost.review)]],['verdict','patch','test'],review,'GPT review',m.review);
  task('verdict','review','Review verdict','verify',review==='Accepted'?'Review accepted':review==='Changes'?'Changes requested':'Verdict pending',
    (m.review||states.review==='blocked')&&acceptedMessage||'A recorded verdict must match the revision under review.',
    [['Source',signed(m.source)],['Review',signed(m.review)],['Sandbox',checkText]],['source','test','report'],review,'Verdict',m.review);
  task('test','test','Sandbox','box',checks?'Isolated checks passed':checkText==='Failed'?'Sandbox failed':'Sandbox verification',
    m.changed?'The stored files no longer match this run. The previous pass has been withdrawn.':
    checks?(repository?'The sandbox ran independent cases, the original project suite and the tests submitted with the change.':'The isolated runner checked the submitted revision against its acceptance cases.') :
    states.sandbox==='blocked'?m.reason:'The runner waits for an independent review. Only matching results count as passed.',
    [['Result',checkText],['Source',signed(checks?.revision||m.source)],['Device',deviceText]],
    repository?['base','contract','added']:['contract','verdict','air'],checkText,'Sandbox',receipt('sandbox.json'));
  const checkNames=repository?['Original tests','Contracts','New tests']:['Examples'];
  for(const [i,id] of (repository?['base','contract','added']:['contract']).entries()){
    const entry=groups.find(g=>g.id===id),name=checkNames[i],status=entry?fmt(entry.passed)+' passed':checkText;
    task(id,'test',name,['yes','verify','test'][i],name,entry?
      number(entry.passed,'check')+' passed out of '+fmt(entry.nr)+'. '+(id==='base'?'These are the original project tests.':id==='added'?'These came from the submitted test file.':'These cases are independent of the submitted code.'):'No confirmed count is available for this group.',
      [['Passed',fmt(entry?.passed)],['Total',fmt(entry?.nr)],['Failed',fmt(entry?entry.nr-entry.passed:null)]],
      ['test','tests','air'],status,repository?['Original','Contracts','Added'][i]:'Examples',receipt(id==='base'?'regression.tap':id==='added'?'contributed.tap':'contract.json')||receipt('sandbox.json'));
    if(entry)items[id].ink=entry.ink;
  }
  task('air','air','MacBook Air','air',m.device&&!invalidDevice?'Device check confirmed':m.requires?'Device verification':'Optional device check',
    invalidDevice?'The confirmation time is outside this run. Inspect the receipt before relying on it.':m.device||
      (m.requires?'A sandbox pass leaves this goal open until the Air checks the installed result against the paired M4.':'This step has no required device check. None has been recorded.'),
    [['Device',deviceText],['Sandbox',checkText],['Wait',duration(interval.elapsedMs)],...(m.device&&!invalidDevice?[['Tested build',clean(detail.field.build,24)]]:[])],['test','report','usage'],deviceText,'Air check',rec.find(f=>f.activeDevice)?.revision);
  task('context','context','Shared context','layers','What the agents shared','The approved brief, the writer’s submission, the review and the test receipts belong to the same assignment. Discussion and usage have separate records.',
    [['Project',m.project],['Task',m.id],['Intact files',fmt(m.records)]],['brief','patch','verdict','usage','report','room'],number(m.records,'file'),'Context',ref);
  task('brief','context','Project brief','paper',m.goal,clean(detail.goal,1000),
    [['Approval',approval],['Phase',clean(detail.phase,52)],['Scope',detail.constraint?'Task only':'Assignment']],['code','room','repo'],approval,'Brief',ref||m.id);
  task('patch','context',repository?'Code patch':'Submission','code',m.source?'The change under review':'Awaiting a submission',
    m.source?'The revision below identifies the exact submission. Its review and sandbox receipts are tracked separately.':'The submitted revision will appear here once the host has saved it.',
    [['Author',m.author],['Revision',signed(m.source)],['Review',review]],['source','tests','verdict'],revision,repository?'Patch':'Source',m.source);
  task('usage','context','Token usage','history',number(cost.total.count,'call')+' for this run',
    shares?'These percentages use the recorded token counts for this task, including its plan checks. Agent Room calls are separate.':cost.total.count?'Shares need a complete, positive token total. Missing counts remain unknown.':'No model calls are recorded for this task yet.',
    [[m.author,usage(cost.writer)],['GPT review',usage(cost.review)],['Plan checks',usage(cost.plan)],['Total',usage(cost.total)]],
    ['code','review','report'],usage(cost.total),'Usage',m.id);
  task('report','context','Final report','paper',report?'Ready for ChatGPT':'Report on hold',next,
    testFacts,['verdict','test','air','usage'],report?'Verified':'On hold','Report',m.id);
  const logbook=timeline(m,detail,interval,acceptedAt,observed,label);
  return {m,items,label,compact,groups,logbook,interval,shares,goalId:goal?.id,observed,outcome,ready,pending,report,next,changed,
    historyGap:logbook.findIndex(r=>r.id==='air'&&r.index===4),
    matchCount:groups.reduce((s,g)=>s+g.passed,0),total:groups.reduce((s,g)=>s+g.nr,0)};
}
