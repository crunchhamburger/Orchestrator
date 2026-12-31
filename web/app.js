import { el,icon,esc,labels,symbol,tone,active,attention,count,percent,time,stamp,ago,state,button,current,note,block,line,update,displayEvidence } from './ui.js';
import { draw,timeline,scale } from './map.js';
import { inspector } from './inspector.js';
import { theme } from './valley.js';
import * as forms from './forms.js';

for(const e of document.querySelectorAll('[data-icon]'))e.innerHTML=icon(e.dataset.icon);
let s=null,j=null,id=null,node='',tab='summary',mode='space',offline=false;
let dialogType='',pairTimer,toastTimer,searchTimer,findResults=null,foundFor='',version=0,changing=false,plan=null;
const compact=()=>matchMedia('(max-width:980px)').matches;
const mobile=()=>matchMedia('(max-width:690px)').matches;
const desk=el('desk'),dialog=el('dialog'),content=el('dialog-content');
const newId=()=>crypto.randomUUID();
const page=el('page');
const initial=location.hash.slice(1);
if(initial)history.replaceState(null,'',location.pathname+location.search);
function notice(text,delay=4200){
  const parent=dialog.open?dialog:document.body;
  if(el('notice').parentElement!==parent)parent.append(el('notice'));
  el('notice').textContent=text;el('notice').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el('notice').hidden=true,delay);
}
async function post(path,data,timeout=14000){
  const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(timeout)});
  const body=await r.json();
  if(path==='/connect'&&body.ready&&r.headers.get('X-Office-View')==='space'&&['/','/office'].includes(location.pathname))body.openSpace=true;
  if(r.status===401){desk.hidden=true;el('entry').hidden=false;connect();throw Error('Pair this browser again.')}
  if(!r.ok)throw Error(body.error||'Could not complete that action.');
  return body;
}
const api=async(op,args={})=>(await post('/api',{op,...args},op==='refresh'?140000:op==='cmux'?25000:18000)).value;
async function connect(ticket=''){
  clearTimeout(pairTimer);
  try {
    const pair=await post('/connect',{ticket});
    if(pair.ready){
      if(['/fleet','/fleet.html'].includes(location.pathname)){location.replace('/fleet');return}
      if(pair.openSpace){location.replace(location.pathname==='/office'?'/office'+location.search:'/');return}
      el('back-office').hidden=location.pathname!=='/console';
      el('pairing').hidden=true;el('entry').hidden=true;desk.hidden=false;
      await sync();
      if(s&&location.pathname==='/console'&&location.search==='?view=devices'){
        history.replaceState(null,'','/console');
        modal('devices','Devices',forms.devices(s));
      }
      return;
    }
    el('connection').textContent='Pair this browser with your office';
    el('pair-code').textContent=pair.code;el('pairing').hidden=false;
  }catch(e){el('connection').textContent=e.message}
  pairTimer=setTimeout(()=>connect(),3500);
}
function visible(){
  if(!s)return [];
  const q=el('query').value.trim().toLowerCase(),filter=el('filter').value;
  const source=q&&foundFor===q&&findResults?findResults:s.jobs;
  return source.filter(t=>{
    if(q&&source===s.jobs&&![t.title,t.id,t.reason,t.project,t.phase,t.author].join(' ').toLowerCase().includes(q))return false;
    if(filter==='attention')return attention.includes(t.status);
    if(filter==='active')return active.includes(t.status);
    if(filter==='archived')return ['stopped','superseded'].includes(t.status);
    return !filter||filter===t.status;
  });
}
function list(){
  if(!s)return;
  const jobs=visible(),index=jobs.findIndex(x=>x.id===id);
  const html=jobs.map(t=>'<button data-id="'+esc(t.id)+'" class="task '+tone(t.status)+'" aria-current="'+(id===t.id)+'">'+
    '<span class="task-icon">'+icon(symbol(t.status),16)+'</span><span><b>'+esc(t.title)+'</b><small>'+esc(labels[t.status])+'<i></i>'+time(t.updated)+'</small></span></button>').join('');
  update(el('tasks'),html||'<p class="empty">No matching tasks</p>');
  page.textContent=jobs.length&&index>=0?(index+1)+' / '+jobs.length:jobs.length+' tasks';
  document.querySelector('[data-action="prev"]').disabled=index<=0;
  document.querySelector('[data-action="next"]').disabled=!jobs.length||index>=jobs.length-1;
}
function render(){
  if(!s)return;
  list();
  el('host').textContent=s.role==='host'?'M4 desktop':'Local host';
  el('devices').textContent=offline?'Disconnected':s.devices.air?.connected?'Air connected':s.role==='host'?'Air offline':'Running on this Mac';
  el('online-count').textContent=Object.values(s.devices.providers).filter(Boolean).length+' / 4';
  el('rule-count').textContent=s.rules.filter(r=>current(r,s.at)).length||'';
  const session=s.budget.quota?.windows.five_hour;
  el('session-small').textContent=session&&session.resetsAt>s.at?(s.budget.stale?'Last ':'')+percent(session.utilization):'';
  update(el('dispatch'),icon(s.paused?'play':'pause',15)+'<span>'+(s.paused?'Resume queue':'Pause queue')+'</span>');
  el('dispatch').setAttribute('aria-label',s.paused?'Resume queue':'Pause queue');
  update(el('path'),icon('folder',16)+'<span>'+esc(j?.project||'Orchestrator')+'</span>'+(j?icon('right',14)+'<b>'+esc(j.phase)+'</b>':''));
  desk.classList.toggle('no-task',!j);
  const empty=!j?'<div class="intro"><h2>Start with one objective</h2>'+note('Create a draft, check the brief and choose when to run it.')+button('new','New task','plus','primary')+'</div>':'';
  if(!j&&!el('field').querySelector('.intro'))el('field').insertAdjacentHTML('beforeend',empty);
  if(j)el('field').querySelector('.intro')?.remove();
  draw(j,s.jobs.findIndex(t=>t.id===id),node);
  update(el('log'),timeline(j));
  inspector(j,tab,node,s.client);
  if(dialog.open&&['usage','devices','agents'].includes(dialogType))update(content,forms[dialogType](s));
}
function connectionError(e){
  offline=true;desk.classList.add('offline');el('lost').hidden=false;
  el('lost').textContent=(s?'Showing saved data from '+stamp(s.at)+'. ':'')+(e.message==='Failed to fetch'?'Reopen Orchestrator to reconnect.':e.message);
  el('devices').textContent='Disconnected';
}
async function sync(force=false){
  if(desk.hidden||document.hidden&&!force)return;
  const key=++version;
  try{
    const latest=await api('status');
    if(key!==version)return;
    const target=id||latest.running?.id||latest.jobs.find(t=>t.status==='draft')?.id||latest.jobs[0]?.id||null;
    const brief=latest.jobs.find(t=>t.id===target);
    let fresh=j;
    if(target&&(force||j?.id!==target||j.updated!==brief?.updated||j.status!==brief?.status||j.forecast||JSON.stringify(s?.rules)!==JSON.stringify(latest.rules)||latest.rules.some(r=>current(r,s?.at)!==current(r,latest.at)))){
      fresh=await api('task',{id:target});
    }
    if(key!==version)return;
    id=target;j=fresh;s=latest;
    offline=false;desk.classList.remove('offline');el('lost').hidden=true;
    render();
  }catch(e){if(key===version)connectionError(e)}
}
function sidebar(open){
  desk.classList.toggle('side-open',open);desk.classList.toggle('side-hidden',!open);
  el('veil').hidden=!open||!mobile();
}
function details(open){
  desk.classList.toggle('detail-open',open);desk.classList.toggle('detail-hidden',!open);
  if(open){desk.classList.remove('side-open');el('veil').hidden=!compact()}
  else el('veil').hidden=true;
}
function setTab(k,n=''){
  tab=k;node=n;el('inspector-body').scrollTop=0;
  details(true);render();
}
async function choose(target) {
  if(!target)return;
  const key=++version;
  const fresh=await api('task',{id:target});
  if(key!==version)return;
  id=target;j=fresh;node='';tab='summary';
  if(mobile())sidebar(false);
  if(compact())details(false);
  el('inspector-body').scrollTop=el('log').scrollTop=0;
  render();
  el('tasks').querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest'});
}
function move(direction){
  const jobs=visible(),index=jobs.findIndex(t=>t.id===id);
  return choose(jobs[index+direction]?.id);
}
function setMode(name) {
  mode=name;
  for(const b of document.querySelectorAll('.segment button'))b.setAttribute('aria-pressed',String(b.dataset.action===name));
  el('field').hidden=name!=='space';el('log').hidden=name!=='timeline';
  el('stage').classList.toggle('timeline',name==='timeline');
  if(compact())details(false);
  if(name==='space')scale('fit');
}
function modal(type,title,html) {
  dialogType=type;el('dialog-title').textContent=title;content._html=undefined;
  update(content,html);
  dialog.classList.toggle('wide',type==='file');
  if(!dialog.open)dialog.showModal();
  content.scrollTop=0;
  const input=content.querySelector('input:not([type=hidden]),textarea');
  if(input&&!mobile())input.focus();
}
function dismiss(){dialog.close();dialogType=''}
function search(){
  list();clearTimeout(searchTimer);
  const q=el('query').value.trim().toLowerCase();
  if(!q){findResults=null;return}
  searchTimer=setTimeout(async()=>{
    try{
      const results=await api('find',{query:q});
      if(el('query').value.trim().toLowerCase()===q){findResults=results;foundFor=q;list()}
    }catch(e){notice(e.message)}
  },250);
}
function draft(base={}){
  modal('new','New task',forms.newBrief(base));
  el('new-task').dataset.nonce=newId();forms.adjustForm(el('new-task'));
}
async function showFile(name){
  const f=await api('file',{id,name});
  modal('file',displayEvidence(name),'<div class="file-meta"><span>'+esc(f.name)+' · '+count(f.bytes)+' bytes</span>'+button('copy','Copy','copy')+'</div><pre id="contents">'+esc(f.text)+'</pre><small>SHA-256</small><code class="digest">'+esc(f.sha)+'</code>');
}
function showPlan(p){
  plan=p;
  modal('preview','Work sessions',note(p.goal)+
    (p.over.length?p.over.map(o=>note(o.title+' exceeds the selected budget. Split this step.')).join(''):
      p.batches.map((b,i)=>block('Group '+(i+1),b.steps.map(k=>line('Step '+k,p.jobs[k-1].title)).join('')+line('Claude Code','~'+count(b.claude)+' tokens')+line('GPT review','~'+count(b.gpt)+' tokens'))).join(''))+
    note(p.reason)+note('These are estimates. Each draft still needs approval and a fresh limit check.')+
    '<div class="form-actions">'+button('plan','Edit steps')+(p.over.length?'':button('save-plan','Save drafts','plus','primary'))+'</div>');
}
function showRules(){
  modal('rules','Instructions',forms.rules(s));
}
async function act(action,b) {
  if(!action)return;
  if(action==='dismiss')return dismiss();
  if(action==='office')return location.assign('/');
  if(action==='fleet')return location.assign('/fleet');
  if(action==='review-checks'){
    const p=j.proposalTest;
    const form=forms.form('proposal-checks',note('Only the function is run. Separate examples are checked in the local sandbox without calling a model.')+
      block('Independent examples','<pre>'+esc(JSON.stringify(p.cases,null,2))+'</pre>')+
      block('Exact source','<pre>'+esc(p.source)+'</pre>'),'Run '+p.cases.length+' checks');
    modal('checks','Test '+p.fn,form);
    const e=el('proposal-checks');e.receipt={id:j.id,sha:j.sha,cases:p.cases};
    return;
  }
  if(action==='sidebar')return sidebar(mobile()?!desk.classList.contains('side-open'):desk.classList.contains('side-hidden'));
  if(action==='details')return details(compact()?!desk.classList.contains('detail-open'):desk.classList.contains('detail-hidden'));
  if(action==='new')return draft();
  if(action==='handoff')return modal('handoff','Source handoff',forms.handoff());
  if(action==='reference'){
    const f=await api('file',{id,name:b.dataset.reference});
    return draft({project:j.project,reference:('Source · '+j.title+' · '+f.sha+'\n'+f.text).slice(0,24000)});
  }
  if(action==='revise')return draft({...j,reference:j.reference||'',title:'Revise '+j.title.slice(0,99)});
  if(action==='discuss')return draft({kind:'room',phase:'discovery'});
  if(action==='prev'||action==='next')return move(action==='prev'?-1:1);
  if(['plus','minus','fit'].includes(action))return scale(action);
  if(action==='space'||action==='timeline')return setMode(action);
  if(action==='proof')return setTab('proof');
  if(action==='replacement')return choose(j.replacement);
  if(action==='copy'){await navigator.clipboard.writeText(el('contents').textContent);return notice('Copied to clipboard')}
  if(action==='themes')return modal('themes','Background','<div class="looks">'+['Dark blue','Dark gray','Black'].map(v=>'<button data-look="'+v+'" aria-pressed="'+(document.documentElement.dataset.look===v)+'"><span></span>'+v+'</button>').join('')+'</div>');
  if(action==='plan'){
    modal('plan','Plan steps',forms.planner());
    if(plan){const f=el('plan-project').elements;f.goal.value=plan.goal;f.project.value=plan.project;f.capacity.value=plan.capacity;f.steps.value=plan.jobs.map(t=>t.goal).join('\n')}
    return;
  }
  if(!s||offline)throw Error('Reconnect to the host first.');
  if(action==='devices'||action==='agents'||action==='usage')return modal(action,{agents:'Agents',devices:'Devices',usage:'Usage'}[action],forms[action](s));
  if(action==='rules')return showRules();
  if(action==='pair-pc')return modal('pair-pc','Pair Windows',forms.pairPC());
  if(action==='unpair-pc')return modal('unpair-pc','Disconnect Windows?',forms.form('unpair-desktop',
    note('This removes access for the paired PC. Your model, records and settings stay on disk.')+
    '<input name="fingerprint" type="hidden" value="'+esc(s.devices.desktop.fingerprint)+'">','Disconnect PC'));
  if(action==='new-rule'){
    modal('rule','Add instruction',forms.newRule(j));
    el('scope-info').innerHTML=forms.scopeDetails(el('rule-create').elements.scope.value,j);
    const expiry=new Date(Date.now()+3600000);
    el('rule-create').elements.until.value=new Date(expiry-expiry.getTimezoneOffset()*60000).toISOString().slice(0,16);
    return;
  }
  if(action==='revoke'){await api('revoke',{id:b.dataset.rule});await sync(true);showRules();return}
  if(action==='last-job'){dismiss();await choose(b.dataset.job);details(true);return}
  if(action==='worker-state'){
    const enabled=b.dataset.enabled==='true';
    await api('workerState',{provider:b.dataset.provider,enabled});
    await sync(true);notice(enabled?'Assignments resumed.':'New assignments paused. Use Pause on a task to interrupt it.');
    return;
  }
  if(action==='receipt')return modal('receipt','Usage by call',forms.receipts(j));
  if(action==='refresh'||action==='check'){
    const op=action==='check'?'connections':'refresh';
    notice(action==='check'?'Checking sign-ins…':'Checking the Claude session…',120000);
    try{await api(op);await sync(true);notice('Updated')}catch(e){notice(e.message,6500)}
    return;
  }
  if(action==='dispatch'){await api(s.paused?'resume':'freeze');await sync(true);return notice(s.paused?'Queue paused. Current work continues.':'Queue resumed')}
  if(action==='save-plan'){
    if(!plan||plan.over.length)return;
    plan.key ||=newId();let first;
    for(const [i,step] of plan.jobs.entries()){
      const d=await api('draft',{task:{...step,project:plan.project,nonce:plan.key+'-'+i}});
      first ||= d.id;
    }
    plan=null;dismiss();await sync(true);await choose(first);return notice('Saved as drafts. No workers started.');
  }
  if(action==='export'){
    const saved=await api('exportModule',{id,sha:j.sha});
    return modal('export','Verified source saved',note('Saved on this Mac after checking the review and all '+saved.examples+' examples. Your project files are unchanged.')+
      '<pre id="contents">'+esc(saved.path)+'</pre>'+button('copy','Copy path','copy')+block('SHA-256','<code class="digest">'+esc(saved.sha)+'</code>'));
  }
  if(action==='cmux'){
    notice('Opening task in cmux…',21000);
    const result=await api('cmux',{id});return notice(result.opened?'Task opened in cmux':result.reason);
  }
  if(action==='approve'){
    j=await api('task',{id});
    if(!j.forecast)throw Error('Refresh the M4 release and review the current brief.');
    return modal('approve','Approve one attempt',forms.approve(j));
  }
  if(action==='reassign'){
    const next=j.author==='claude'?'qwen':'claude';
    return modal('change','Reassign this task',forms.form('reassign',note(j.title)+note('Move to '+(next==='claude'?'Claude Code':'Qwen4')+' and return to draft. Attempts already used still count.')+
      '<input type="hidden" name="author" value="'+next+'">','Reassign'));
  }
  if(action==='stop')return modal('stop','Stop this task?',forms.form('stop',note(j.title)+note('The remaining work will be cancelled. Saved evidence stays in the history.'),'Stop task'));
  if(action==='pause'){await api('pause',{id});await sync(true);notice('Task paused')}
}
async function submit(f){
  const data=Object.fromEntries(new FormData(f));
  if(f.id==='handoff'){
    const item=await api('handoff',data);
    dismiss();el('filter').value='';el('query').value='';findResults=null;await sync(true);await choose(item.id);
    details(true);return notice('Report saved as reference data.');
  }
  if(f.id==='pair-desktop'||f.id==='unpair-desktop'){
    if(f.id==='pair-desktop'){
      if(!f.publicKeyText)throw Error('Choose the public file and check the fingerprint first.');
      await api('pairDesktop',{cert:f.publicKeyText});
    }else await api('unpairDesktop',{fingerprint:data.fingerprint});
    await sync(true);return modal('devices','Devices',forms.devices(s));
  }
  if(f.id==='proposal-checks'){
    const result=await api('testProposal',f.receipt);
    dismiss();await sync(true);await choose(result.id);return notice(result.reason);
  }
  if(f.id==='new-task'){
    if(data.kind==='module'){
      try{data.cases=JSON.parse(data.cases)}catch{throw Error('Enter valid JSON examples with args and expected for each case.')}
    }
    const result=await api('draft',{task:{...data,nonce:f.dataset.nonce}});
    dismiss();el('filter').value='';el('query').value='';findResults=null;await sync(true);await choose(result.id);
    details(true);return notice('Draft saved. No model call.');
  }
  if(f.id==='plan-project'){
    const steps=data.steps.split('\n').map(v=>v.trim()).filter(Boolean).map(goal=>({goal,title:goal.slice(0,104),kind:'code'}));
    return showPlan(await api('plan',{goal:data.goal,project:data.project,capacity:Number(data.capacity),steps}));
  }
  if(f.id==='rule-create'){
    const {scope,project,phase}=data;
    const rule={text:data.text,scope,project:scope==='task'?j.project:project,phase,task:scope==='task'?id:undefined};
    if(!data.permanent){
      if(!data.until)throw Error('Choose an expiry or explicitly keep the instruction.');
      rule.expiresAt=new Date(data.until).getTime();
    }
    await api('rule',{rule});await sync(true);showRules();return;
  }
  if(f.id==='approval')await api('start',{id:data.taskId,expected:Number(data.expected),value:data.retry,approval:data.approval});
  else if(f.id==='stop')await api('stop',{id});
  else if(f.id==='reassign')await api('reassign',{id,value:data.author});
  dismiss();await sync(true);notice(f.id==='approval'?'One attempt approved':'Updated');
}
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target,btn=e.submitter,error=f.querySelector('.form-error');
  if(changing)return;changing=true;
  if(btn)btn.disabled=true;
  try{await submit(f)}catch(e){if(error){error.textContent=e.message;error.hidden=false;error.scrollIntoView({block:'nearest'})}else notice(e.message)}
  finally{changing=false;if(btn)btn.disabled=false}
});
document.addEventListener('change',async e=>{
  if(e.target.name==='publicFile'){
    const f=e.target.form,file=e.target.files[0],error=f.querySelector('.form-error'),out=el('fingerprint');
    f.publicKeyText='';out.hidden=true;error.hidden=true;
    if(!file)return;
    try{
      if(file.size>6500||file.name!=='office-pc.pem')throw Error();
      const pem=(await file.text()).trim();
      const body=pem.match(/^-----BEGIN CERTIFICATE-----([\r\nA-Za-z0-9+/=]+)-----END CERTIFICATE-----$/);
      if(!body)throw Error();
      const bytes=Uint8Array.from(atob(body[1]),c=>c.charCodeAt(0));
      const fp=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
      if(e.target.files[0]!==file)return;
      out.querySelector('code').textContent=fp.match(/.{8}/g).join(' ');
      out.hidden=false;f.publicKeyText=pem;
    }catch{error.textContent='Choose only office-pc.pem from the Windows kit.';error.hidden=false}
  }
  if(e.target.name==='kind')forms.adjustForm(e.target.form);
  if(e.target.name==='scope')el('scope-info').innerHTML=forms.scopeDetails(e.target.value,j);
  if(e.target.name==='permanent')e.target.form.elements.until.disabled=e.target.checked;
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  try{
    if(b.dataset.id)return await choose(b.dataset.id);
    if(b.dataset.tab)return setTab(b.dataset.tab);
    if(b.dataset.node)return setTab(b.dataset.node==='brief'?'brief':'summary',b.dataset.node);
    if(b.dataset.file)return await showFile(b.dataset.file);
    if(b.dataset.look){theme(b.dataset.look);dismiss();return}
    if(!b.dataset.action)return;
    if(['export','cmux','save-plan','dispatch','check','refresh','approve'].includes(b.dataset.action))b.disabled=true;
    await act(b.dataset.action,b);
  }catch(e){notice(e.message,6500)}
  finally{if(b.dataset.action)b.disabled=false}
});
el('pair-retry').onclick=()=>connect();
el('veil').onclick=()=>{details(false);if(mobile())sidebar(false)};
el('query').oninput=search;el('filter').onchange=list;
document.addEventListener('keydown',e=>{
  if(dialog.open)return;
  if(e.key==='Escape'){el('veil').click();return}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();sidebar(true);el('query').focus();return}
  if(e.target.closest('input,textarea,select,[contenteditable]')||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key.toLowerCase()==='n'&&s){draft();return}
  if(e.target.matches('[role="tab"]')&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();const tabs=[...el('tabs').children];const next=tabs[(tabs.indexOf(e.target)+(e.key==='ArrowRight'?1:2))%3];next.focus();next.click();return;
  }
  if(e.target.closest('#inspector-body,#log'))return;
  if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();move(e.key==='ArrowDown'?1:-1).catch(e=>notice(e.message))}
});
let delta=0,lastWheel=0;
el('field').addEventListener('wheel',event=>{
  event.preventDefault();
  if(event.ctrlKey){scale(event.deltaY>0?'minus':'plus');return}
  if(performance.now()-lastWheel<570)return;
  delta+=event.deltaY;
  if(Math.abs(delta)<48)return;
  lastWheel=performance.now();move(delta>0?1:-1).catch(e=>notice(e.message));delta=0;
},{passive:false});
window.addEventListener('resize',()=>{if(!compact())el('veil').hidden=true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync(true)});
let polling=false;
setInterval(async()=>{if(polling||changing||document.hidden||desk.hidden)return;polling=true;try{await sync()}finally{polling=false}},4400);
connect(initial);
