import {ice,white,jade,lilac,orange,slate,coral,red} from './circuitdraw.js';

const fmt=n=>Number.isSafeInteger(n)?n.toLocaleString('en-US'):'Unknown';
const lab=(u,unit='tokens')=>!u?.count?'No call':u.tokens==null?'Usage unknown':fmt(u.tokens)+' '+unit;
const seconds=n=>Number.isFinite(n)&&n>=0?((n/1000).toFixed(1)+' s'):'No time';
const stamp=t=>Number.isFinite(t)?new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:false}):'No record';
const duration=(a,b)=>a&&b&&b>=a?seconds(b-a):'No duration';

const stateName={blocked:'Blocked',active:'Working',waiting:'Waiting',skipped:'Not required',passed:'Passed'};
const route=(stage,passed)=>stage==='passed'?passed:stateName[stage]||'Unknown';
const countLabel=checks=>checks?.total==null?'Checks passed':fmt(checks.total)+' passed';
function plane(small){
  const list=[],position={},edges=[],captions=[];
  const pick=value=>Array.isArray(value)?value[small?1:0]:value;
  function add(key,wide,mobile,heading,caption,tint=ice,size=1,state='ready',destination=null,branch='base'){
    const p=small?mobile:wide;if(!p)return;
    const [x,y,layout='below',z=0]=p;
    const style=({idle:'off',skipped:'off',blocked:'blocked',waiting:'pending',active:'active',hub:'hub',done:'done'})[state]||'';
    const color=({off:slate,blocked:red,pending:orange})[style]||tint;
    const n={key,x,y,layout,z,name:pick(heading),sub:pick(caption),color,style,size,state,branch,destination};
    list.push(n);position[key]=n;
  }
  function note(wide,mobile,name,color=slate,size=13){
    const loc=small?mobile:wide;if(!loc)return;
    const [x,y,align='center',z=0]=loc;
    captions.push({x,y,z,name:pick(name),color,align,size:small?16:size});
  }
  function edge(from,to,wide='down',mobile=wide,options={}){
    const a=position[from],b=position[to];
    if(!a||!b)return;
    const type=b.style;
    const kind=({pending:'pending',blocked:'blocked',off:'off'})[type];
    edges.push({a,b,color:b.color,kind,shape:small?mobile:wide,branch:b.branch,...options});
  }
  return {list,position,captions,edges,add,edge,note,small};
}
const rejected={kind:'loop',color:coral,pointer:.83};
function topMap(m,small){
  const env=plane(small),{add,edge,note}=env;
  const {states:s,room:r,checks:c}=m;
  const proposal=m.repository;
  const stage=s.device;
  const block=m.changed||Object.values(s).includes('blocked');
  const codeState=m.changed?'blocked':s.code;
  const verdict=route(s.review,'Accepted');
  const report=m.report?'ready':block?'blocked':'waiting';
  const choice=r?.recorded?(r.linked?'Linked to goal':'Discussion saved'):r?.changed?'Check evidence':'Optional';
  const task=proposal?['Track the workflow','Voice or text']:['Review the change','Voice or text'];
  add('brief',[754,87,'right',65],[270,76,'right',65],'Your brief',task,white,1.07,'ready',1);
  add('chat',[754,226,'below',189],[329,231,'below',148],'ChatGPT','Orchestrator',ice,1.9,'hub',1);
  add('context',[510,148,'left',-49],[101,231,'below',-18],'Context',['Ledger & files','Ledger + files'],lilac,1,'ready',1);
  add('office',[291,226,'left',-114],null,'Office & cmux','Inspect the run',ice,1.15,'ready',1);
  add('gpt',[1176,226,'below',120],[568,231,'below',85],'GPT review',[s.review==='passed'?'Codex accepted':verdict,verdict],jade,1.2,s.review,1,'review');
  add('report',[1387,226,'right',-17],null,'Report',m.report?'Ready to discuss':block?'On hold':s.device==='waiting'?'After device check':'On hold',jade,1.05,report,2,'verify');
  edge('brief','chat','line','line',{weight:1.3});
  edge('context','chat','across','line',{color:lilac});
  edge('chat','office','line');
  edge('chat','gpt','line');
  edge('gpt','report','line');
  edge('gpt','chat',[[1139,137,8],[1001,118,-71],[873,144,-26]],[[538,145],[408,159]],{...rejected,branch:'review'});
  note([1028,93],[499,119],s.review==='blocked'?'CHANGES REQUESTED':['RETURN IF REJECTED','IF REJECTED'],coral);
  note([514,203],null,'STATUS',ice);
  note([964,203],null,proposal?'PATCH':'SOURCE',jade);
  add('room',[297,399,'right',38],[116,412,'below',24],'Agent Room',r?(r.changed?'Check evidence':r.recorded?[r.linked?'Goal discussion':'Project discussion','Creative round']:['Discussion open','In progress']):['Optional discussion','No discussion'],lilac,1.4,r?.changed?'blocked':r?'ready':'idle',1,'room');
  add('code',[754,399,'right',67],[350,412,'below',43],m.author,route(s.code,m.host+' · '+(m.attempt||1)+' '+(m.attempt===1?'attempt':'attempts')),ice,1.4,codeState,1,'code');
  add('verify',[1210,399,'right',33],[584,412,'below',24],'Sandbox',route(s.sandbox,c?.total==null?'Checks passed':fmt(c.total)+' passed'),jade,1.4,s.sandbox,2,'verify');
  for(const k of ['room','code','verify'])edge('chat',k,'corner','corner',{mid:.63,weight:1.13});
  edge('gpt','verify',[[1251,243,-34],[1299,293,-40],[1264,355,35]],'down');
  note([1357,324],null,s.review==='passed'?'ACCEPTED':s.review==='blocked'?'STOPPED':'ON ACCEPTANCE',s.review==='blocked'?red:jade,12);
  if(r){
    const cols=[123,311,502];
    const names=['Propose','Critique','Synthesize'];
    const ends=r.designRound?['First proposal','Risk','Your choice']:['First draft','Counterpoint',r.linked?'Goal':'Discussion'];
    const leaves=r.designRound?['Drag to approve','Accidental approval','Return Circuit']:['Proposal saved','Trade-offs',r.linked?'Linked':choice];
    for(let i=0;i<3;i++){
      const step=r.steps[i],k='idea'+i,state=r.changed?'blocked':step?.passed?'ready':'waiting';
      const context=r.designRound?['Compare','Approval risk','Voice decision'][i]:names[i];
      add(k,[cols[i],548,'below',-55],[116,553+134*i,'below',-30],step?.model||'Agent',[names[i],context],lilac,1,state,1,'room');
      add(k+'out',[cols[i],700,'below',-139],null,ends[i],step?.passed?leaves[i]:'No receipt',lilac,.9,state,1,'room');
      edge(small&&i?'idea'+(i-1):'room',k,'corner','line',{pointer:.81});
      edge(k,k+'out','line','line',{pointer:.8});
    }
    add('round',null,[116,955],r.designRound?'Your choice':'Room record',r.designRound?'Return Circuit':r.recorded?'Saved':'Incomplete',lilac,.94,r.recorded?'ready':'waiting',1,'room');
    edge('idea2','round','line','line',{pointer:.81});
  }else{
    add('outside',[297,548],[116,553],'No round','For this task',slate,1,'idle',1,'room');
    edge('room','outside','line');
  }
  const inputs=proposal?['Office repo','M4 copy','Patch','New tests']:['Assignment','Run','Source','Review'];
  const inputsSub=proposal?[m.commit||'No revision',m.repoCount?m.repoCount+' files':'No count',m.files.length?m.files.length+' files':'No patch',c?.added?c.added+' passed':'No results']:
    ['Scoped task',m.attempt?'Attempt '+m.attempt:'Not started',m.source?'#'+m.source:'No source',verdict];
  for(const [i,k] of ['repo','copy','patch','tests'].entries()){
    const x=i<2?660:859,j=i%2;
    const st=i===3?(proposal?s.sandbox:s.review):i===2?s.code:m.changed?'blocked':'ready';
    add(k,[x,548+j*152,'below',-80-68*j],[350,553+134*i,'below',-30],inputs[i],inputsSub[i],ice,j?.9:1,st,1,'code');
    edge(small?['code','repo','copy','patch'][i]:j?i===1?'repo':'patch':'code',k,j?'line':'corner','line',{pointer:.8});
  }
  const hasSuite=proposal&&c;
  const result=[
    [proposal?'Contract':'Examples',proposal?c?c.independent+' passed':route(s.sandbox,'Passed'):route(s.sandbox,countLabel(c)),s.sandbox],
    [proposal?'Isolation':'Evidence',proposal?c?.isolated?'Passed':'No result':m.records+' files',s.sandbox],
    [proposal?'Project tests':'Revision',proposal?hasSuite?(c.original+c.added)+' passed':route(s.sandbox,'Passed'):c?.revision||'No result',s.sandbox],
    [proposal?'Breakdown':'Run',proposal?hasSuite?c.original+' old + '+c.added+' new':'No results':m.attempt?'Attempt '+m.attempt:'Waiting',s.sandbox],
    ['Device check',route(stage, 'Confirmed'),stage],
    ['Your report',m.report?'Ready':block?'On hold':'On hold',report]
  ];
  result[4][1]=stage==='waiting'?s.sandbox==='passed'?'Air · pending':'Waiting':stage==='skipped'?'Optional':route(stage,'Confirmed');
  for(const [i,[n,sub,st]] of result.entries()){
    const j=i%2,x=[1047,1239,1433][i>>1],key='proof'+i;
    const mob=[0,2,4,5].indexOf(i);
    add(key,[x,548+j*152,'below',-80-68*j],mob===-1?null:[584,553+134*mob,'below',-27],n,sub,jade,j?.9:1,st,2,'verify');
    edge(small?(mob>0?'proof'+[0,2,4][mob-1]:'verify'):j?'proof'+(i-1):'verify',key,j?'line':'corner','line',{pointer:.81});
  }
  for(const n of env.list)if(n.branch==='room')n.destination=r?'room':null;
  return env;
}

function runMap(m,small){
  const env=plane(small),{add,edge,note}=env;
  const {room:r,usage:u,states:s,checks:c}=m;

  const writer=u.writer,review=u.review;
  const roomResult=r?.changed?'blocked':!r?'idle':r.recorded?'ready':'waiting';
  const attended=m.approved?'ready':'waiting';
  add('owner',[762,104,'right',88],[296,58,'right',52],'Approval',m.approved?stamp(m.approved)+' ET':'Not recorded',white,1.12,attended);
  add('plan',[762,254,'right',-11],[296,189,'right',8],'Plan check',u.plan.count?lab(u.plan):'No linked call',ice,1.12,u.plan.count?'ready':'idle',null,'code');
  add('writer',[762,413,'right',144],[305,358,'below',61],m.author,lab(writer),ice,1.55,s.code,null,'code');
  add('raw',[569,582,'below',-22],[304,541,'below',-17],m.files[0]?.name||'Code',m.files[0]?.revision||'No receipt',ice,1.02,s.code,null,'code');
  add('cases',[932,582,'below',-79],[552,541,'below',-18],m.files[1]?.name||(m.repository?'Tests':'Checked file'),m.files[1]?.revision||c?.revision||'No receipt',ice,1.04,s.sandbox==='passed'?'ready':m.repository?s.code:s.sandbox,null,'code');
  add('review',[1251,406,'below',38],[525,717,'below',52],['GPT review · Codex','GPT review'],lab(review),jade,1.47,s.review,null,'review');
  add('pass',[1249,696,'below',71],[529,940,'below',78],route(s.review,'Accepted'),m.review?'Review '+m.review:'No receipt',jade,1.08,s.review,2,'review');
  add('usage',[758,755,'right',51],[295,936,'below',61],lab(u.total),[u.total.count+' calls · coding run',u.total.count+' calls'],ice,1.29,u.total.count?'ready':'idle',2,'code');
  edge('owner','plan','line');edge('plan','writer','down','down');
  if(!u.plan.count)edge('owner','writer',[[705,210,0],[701,325,23]],[[246,141],[246,264]]);
  edge('writer','raw','down','down');edge('writer','cases','down','down');
  edge('raw','review',[[663,699,23],[987,681,-30],[1179,582,23]],[[344,650],[459,670]],{weight:1.17});
  edge('cases','review',[[1067,561,3],[1185,526,22]],'down',{weight:1.22});
  edge('review','pass',[[1368,502,-17],[1361,628,20]],'down');
  edge('review','writer',[[1191,282,-12],[1034,231,-79],[904,301,33],[810,324,42]],[[670,604,-11],[654,369,7],[536,297,-56],[394,286,34]],rejected);
  note([1045,196],[545,258],s.review==='blocked'?'REJECTED':'IF REJECTED',coral);
  note([713,339,'right'],null,writer.first?stamp(writer.first)+' ET  ·  '+seconds(writer.duration):'NO CODING CALL',ice);
  note([1315,350],[512,848],review.first?stamp(review.first)+' ET  ·  '+seconds(review.duration):'NO REVIEW CALL',jade);
  edge('pass','usage',[[1155,779,35],[980,821,22],[826,789,25]],'line',{color:ice});
  add('room',[274,219,'below',39],[102,189,'above',7],'Agent Room',roomResult==='ready'?'Separate usage':'Optional',lilac,1.32,roomResult,null,'room');
  if(r){
    const roles=['Proposal','Critique','Synthesis'];
    r.steps.forEach((step,k)=>{
      const id='turn'+k;
      add(id,[278,358+118*k,'right',36-k*35],[102,345+k*161,'below',-31],[step.model+' · '+roles[k],step.model],
        step.tokens==null?'Usage unknown':[fmt(step.tokens)+' tokens',fmt(step.tokens)],lilac,1.03,step.passed?'ready':'waiting',null,'room');
      edge(k?'turn'+(k-1):'room',id,'line','line',{pointer:.82});
    });
    add('roomtotal',[278,749,'below',71],[112,888,'below',14],lab(r.usage),['Creative round only','Room only'],lilac,1.26,roomResult,null,'room');
    edge('turn2','roomtotal','line');

  }else{
    add('roomtotal',[278,402],[106,392],'No room','For this task',slate,1,'idle');
    edge('room','roomtotal','line');
  }
  for(const n of env.list){
    if(n.branch==='room'&&r)n.destination='room';
    if(['cases','raw'].includes(n.key))n.destination='files';
  }
  return env;
}
function proofMap(m,small){
  const env=plane(small),{add,edge,note}=env;
  const {states:s,checks:c}=m;
  const verified=s.sandbox==='passed'&&!!c;
  const last=s.device;
  const report=m.report?'ready':m.changed||Object.values(s).includes('blocked')?'blocked':'waiting';
  add('accept',[794,103,'right',91],[251,75,'right',51],'GPT review',route(s.review,'Accepted'),jade,1.1,s.review,1,'review');
  add('sandbox',[794,251,'right',136],[254,234,'right',74],'Sandbox',verified?duration(m.firstSandbox,m.lastSandbox)+' · '+m.host:stateName[s.sandbox],jade,1.65,s.sandbox,null,'verify');
  edge('accept','sandbox','line');
  const rows=m.repository?[
    ['Independent cases','Contract',c?.independent,'Gate order & integrity'],
    ['New tests','New tests',c?.added,'Submitted by Claude'],
    ['Regression tests','Original',c?.original,'Original Office suite']
  ]:[['Saved checks','Examples',c?.total,'Independent examples']];
  for(const [i,[name,compact,n,who]] of rows.entries()){
    const x=rows.length===1?794:[337,794,1251][i],mobile=rows.length===1?350:[117,350,583][i];
    add('set'+i,[x,432,'below',-105+46*i],[mobile,408,'below',-18],[name,compact],
      verified?n==null?'Verified':fmt(n)+' / '+fmt(n)+' passed':route(s.sandbox,'Passed'),jade,1.19,s.sandbox,null,'verify');
    edge('sandbox','set'+i,'corner','corner',{mid:.52,weight:1.15});
    note([x+16,380,'left'],null,who.toUpperCase(),jade,12);
  }
  add('tally',[794,623,'right',107],[260,597,'right',69],verified?countLabel(c):route(s.sandbox,'Sandbox'),
    verified?['Sandbox verified','Sandbox']:m.changed?'Evidence changed':'Unverified',jade,1.37,s.sandbox,null,'verify');
  for(let i=0;i<rows.length;i++)edge('set'+i,'tally','down','down',{weight:1.03,pointer:.72});
  add('device',[794,776,'below',92],[264,767,'below',54],['Device check','Device'],
    last==='waiting'?(verified?'Air · awaiting UI':'After sandbox'):last==='skipped'?'Not required':route(last,'Recorded'),jade,1.24,last,null,'verify');
  if(last!=='skipped')edge('tally','device','line','line');
  else edge('tally','device','line','line',{kind:'off'});
  add('out',[1303,776,'right',36],[500,767,'below',49],['ChatGPT → you','Report'],m.report?'Ready':report==='blocked'?'Check evidence':'On hold',ice,1.18,report,0,'verify');
  edge(last==='skipped'?'tally':'device','out',last==='skipped'?'down':'line',last==='skipped'?'down':'line');
  add('trail',[300,776,'left',29],[139,932,'right',10],'Evidence',m.changed?'Check files':m.records+' saved '+(m.records===1?'file':'files'),lilac,1.11,m.changed?'blocked':'ready',1,'code');
  env.position.trail.destination='files';
  edge('tally','trail','across',[[101,673],[66,849]],{color:lilac});
  return env;
}
// The room is a parallel creative conversation. Its final edge returns to the
// owner. Only the separately recorded assignment may have an approval node.
function roomMap(m,small){
  const env=plane(small),{add,edge,note}=env;
  const r=m.room;
  const subject=r.designRound?'How should approval work?':r.goalRound?'What needs attention?':'Compare the options';
  const idea=r.designRound?[
    ['The Drafting Table','Drag to approve','A quick gesture','Dissent becomes a footnote'],
    ['The Fork','Compare both paths','An accidental drop','Could approve the wrong goal'],
    ['The Drafting Fork','Confirm by voice or text','Read the goal back','Keep the disagreement visible']
  ]:r.goalRound?[
    ['Visible goals','Show assigned work','Group by goal','Risk of visual clutter'],
    ['Next test','Keep blockers visible','Show missing input','A drawer can hide a stall'],
    ['Decision needed','How many states?','Three or four states','Should active work stand out?']
  ]:null;
  add('question',[784,103,'right',94],[172,74,'right',55],'ChatGPT',subject,ice,1.47,'hub');
  add('start',[784,250,'right',28],[172,215,'right',12],'Agent Room',r.linked?'Goal discussion':'Project discussion',lilac,1.34,r.changed?'blocked':r.recorded?'ready':'waiting');
  edge('question','start','line');
  const turns=['Proposal','Critique','Synthesis'];
  for(const [i,item] of r.steps.entries()){
    const x=[298,784,1270][i],y=[355,562,769][i],key='turn'+i;
    const color=[lilac,ice,jade][i];
    const state=r.changed?'blocked':item.passed?'ready':'waiting';
    const copy=idea&&item.passed?idea[i]:[item.passed?'Response saved':'No response',item.receipt||'No receipt','Usage',item.tokens==null?'Unknown':fmt(item.tokens)+' tokens'];
    add(key,[x,399,'below',36-i*35],[152,y,'below',28],item.model,turns[i],color,1.45,state,null,'room');
    add('response'+i,[x,559,'below',-34],[352,y,'right',-15],copy[0],copy[1],color,1.08,state,null,'room');
    add('tradeoff'+i,[x,702,'below',-65],[352,y+86,'right',-47],copy[2],copy[3],color,1.03,state,null,'room');
    if(i)edge('turn'+(i-1),key,'line','line',{pointer:.66});
    else edge('start',key,[[668,266,5],[373,287,-45]],'line');
    edge(key,'response'+i,'line','line',{pointer:.79});
    edge('response'+i,'tradeoff'+i,'line','line',{pointer:.81});
    if(item.passed)note([x,354],null,(i+1)+'   '+(item.at?stamp(item.at)+' ET  /  ':'')+item.receipt,color,12);
  }
  add('owner',[1268,820,'right',74],[155,950,'right',54],r.designRound?'Your choice':r.linked?'Goal linked':'Your decision',
    r.designRound?'Return Circuit':r.linked?'See assignment':'In ChatGPT',white,1.32,r.recorded?'ready':'waiting',0);
  edge('tradeoff2','owner','line',[[335,920],[255,946]]);
  return env;
}
function compactFile(file){
  const full=file.name.replace(/^\d+-/,'');
  if(full.startsWith('device-'))return 'device · '+full.slice(7,13);
  return full.length>22?full.slice(0,19)+'…':full;
}
function receiptMap(m,small){
  const env=plane(small),{add,edge,note}=env;
  const rows=m.receipts;
  const mismatched=rows.filter(f=>!f.intact);
  const count=rows.length;
  const sources=rows.filter(f=>!f.name.includes('-device-'));
  const devices=rows.filter(f=>f.name.includes('-device-'));
  // Keep the current device observation and any mismatch ahead of historical
  // checks. Long histories stay explicitly counted, never implicitly passed.
  const order=[...new Set([...mismatched,...sources,...devices.filter(f=>f.activeDevice),...devices])];
  const visible=order.slice(0,9);
  const state=m.changed?'blocked':count?'ready':'waiting';
  add('root',[800,114,'right',97],[204,69,'right',72],'Evidence',m.changed?'Check required':count?m.records+' of '+count+' intact':'No records yet',white,1.55,state,2);
  if(!count){
    add('empty',[800,454],[350,460],'Waiting for files','Current attempt',slate,1.3,'waiting');
    edge('root','empty','line');
    return env;
  }
  const colors=[ice,lilac,jade];
  const columns=Math.min(3,Math.ceil(count/3));
  const per=Math.ceil(visible.length/columns);
  for(const [i,f] of visible.entries()){
    const col=Math.floor(i/per),row=i%per;
    const x=800+(col-(columns-1)/2)*477;
    const y=359+row*159;
    const key='receipt'+i;
    const mobileX=i%2?402:54,mobileY=252+Math.floor(i/2)*154;
    const label=compactFile(f);
    const sub=f.intact?f.revision:'Mismatch';
    const after=f.intact?sub+(f.bytes==null?'':' · '+fmt(f.bytes)+' B'):sub;
    add(key,[x-114,y,'right',62-row*47],[mobileX,mobileY,'right',17],label,[after,sub],colors[col],1.11,f.intact?'ready':'blocked',null,'files');
    if(!small){
      edge(row?'receipt'+(i-1):'root',key,row?'line':'corner','line',{mid:.46});
      note([x-93,y-49,'left'],null,'0'+(i+1)+'  '+(f.activeDevice?'DEVICE RESULT':f.name.endsWith('-review.json')?'INDEPENDENT REVIEW':f.name.endsWith('-brief.json')?'BRIEF':f.name.endsWith('-patch.txt')?'PATCH':f.name.endsWith('.tap')?'TEST LOG':f.name.endsWith('-contract.json')?'CONTRACT':f.name.endsWith('-sandbox.json')?'SANDBOX':'RECORD'),colors[col],12);
    }else edge(i<2?'root':'receipt'+(i-2),key,'corner',i<2?'corner':'line',{mid:.54});
  }
  const extra=count-visible.length;
  const outcome=extra?'+'+extra+' earlier files':m.changed?'Result withdrawn':m.report?'Report ready':m.complete?'Step complete':'Report on hold';
  add('last',[800,812,'right',54],[204,988,'right',68],outcome,m.changed?'Check the evidence':m.report?'Checks complete':m.requires&&!m.device?'Air check pending':m.complete?'Goal still open':'Review the run',m.report?jade:ice,1.26,m.changed?'blocked':m.report?'ready':'waiting',0);
  for(let i=0;i<visible.length;i++){
    const tail=small?i+2>=visible.length:(i+1)%per===0||i===visible.length-1;
    if(!tail)continue;
    const current=env.position['receipt'+i];
    const route=current.x>900?[[current.x,693,-18],[current.x-46,744,1],[880,768,6]]:'down';
    edge('receipt'+i,'last',route,'down',{pointer:.65});
  }
  return env;
}

export function circuitPlanes(model,small){
  const planes={map:topMap(model,small)};
  if(model.room)planes.room=roomMap(model,small);
  planes.run=runMap(model,small);
  planes.proof=proofMap(model,small);
  planes.files=receiptMap(model,small);
  const lookup=['map','run','proof'];
  for(const [name,chart] of Object.entries(planes)){
    chart.name=name;
    for(const n of chart.list)if(typeof n.destination==='number')n.destination=lookup[n.destination];
  }
  return Object.values(planes);
}
