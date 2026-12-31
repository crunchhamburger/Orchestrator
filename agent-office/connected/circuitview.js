import {validCircuitId,selectedRecords,circuitModel} from './circuitdata.js';
import {circuitPlanes} from './circuitmap.js';
import {continuousMap} from './circuitloop.js';
import {nightSurface,mapCamera} from './circuitcamera.js';

// The portable copy replaces this null with a minimal, preverified read model.
// It never opens a connection, reads session files or runs a worker.
const replay=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const compact=matchMedia('(max-aspect-ratio:11/10),(max-width:899px)');
const $=id=>document.getElementById(id);
const project=$('project'),sections=[...project.querySelectorAll('section')];
const circuitScroll=continuousMap(project);
let pages=[];
const yearTime=t=>new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',hour12:true})+' ET';
const dateText=t=>new Date(t).toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'});
const graphic=name=>'<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
const surface=nightSurface($('depth'));
const titles={map:'Back to map',room:'Agent Room',run:'Trace the run',proof:'See verification',files:'Inspect files'};
const keyOf=page=>page?.getAttribute('aria-labelledby');
if(!replay&&location.hash)history.replaceState(null,'',location.pathname+location.search);
const prefTarget=new URLSearchParams(location.search).get('circuit');
const initial=replay?replay.menu[0]?.tasks[0]?.id:validCircuitId(prefTarget)?prefTarget:null;
let selected=initial,current=null,menu=[],signature='',views=[],paused=reduced.matches;
let connected=false,seen=0,loading=0,ready=false,mounted=false,poll=null,stopLoading,pauseTimer;
let frame=0,dirty=true,previous=0,phase=2.55,activeNow=0;


$('fallback').hidden=!!replay;
for(const page of sections){
  if(replay&&page!==sections[0])page.querySelector('.where').insertAdjacentHTML('beforeend','<span class="section-source">/ M4 replay</span>');
  page.querySelector('.tools').innerHTML='<button type="button" class="sync" data-action="update"></button>'+
      '<span class="position"></span><button class="stop" type="button" data-action="pause"></button>';
  page.querySelector('.controls').innerHTML='<span class="turn">'+graphic('move')+'<strong>Drag to turn</strong></span>'+
      '<div class="zoom"><button type="button" data-action="out" aria-label="Zoom out">'+graphic('minus')+'</button>'+
      '<button type="button" class="reset" data-action="reset" aria-label="Reset this view" title="Reset view (0)">100%</button>'+
      '<button type="button" data-action="in" aria-label="Zoom in">'+graphic('plus')+'</button></div>'+
      '<button data-action="next" type="button" class="forward"></button>';
}
function setMotion(value){
  paused=value;
  for(const el of document.querySelectorAll('.stop')){
    el.innerHTML=graphic(paused?'play':'pause');
    el.setAttribute('aria-label',paused?'Play flow':'Pause flow');el.title=(paused?'Play':'Pause')+' motion (Space)';
  }
  wake();
}
function jump(where,instant=false,branch){
  const i=typeof where==='string'?pages.findIndex(p=>keyOf(p)===where):where;
  const page=pages[i];
  if(!page||!mounted)return;
  if(branch&&!reduced.matches&&!paused)views[i].trace(branch);
  page.querySelector('h1,h2').focus({preventScroll:true});
  page.scrollIntoView({behavior:reduced.matches||instant?'instant':'smooth',block:'start'});
  wake();
}
function setState(name){
  connected=name==='online';
  document.body.classList.toggle('online',connected);
  document.body.classList.toggle('stale',name==='stale');
  for(const el of project.querySelectorAll('.status')){
    el.textContent=name==='replay'?'M4 replay':connected?(current?.host==='M4'?'M4 host':'This Mac'):name==='stale'?'Disconnected':'Checking';
  }
  for(const b of project.querySelectorAll('.invoke,.settings'))b.hidden=!connected;
  for(const b of project.querySelectorAll('.sync')){
    b.textContent=name==='replay'?'Saved run':connected?'Connected':name==='stale'?'Offline · retry':'Checking';
    b.hidden=!!replay;
    b.title=connected?'Refresh from the host':'Check the paired connection';
  }
  if(current&&name==='stale')$('nextStep').textContent='M4 disconnected. Showing the last response from '+yearTime(seen)+'.';
  if(current&&connected)$('nextStep').textContent=nextText(current);
  wake();
}
function nextText(m){
  if(m.changed){
    const file=m.receipts.find(f=>!f.intact);
    return file?'Evidence changed. '+file.name+' no longer matches its receipt.':'Evidence changed. Check the saved files before trusting this result.';
  }
  if(m.states.review==='blocked')return 'GPT requested changes. The sandbox is waiting for a revised patch.';
  if(m.states.sandbox==='blocked')return 'A sandbox check failed. Review the failed case before another attempt.';
  if(m.complete)return m.report?'The recorded checks passed. The report is ready.':'This step passed. The full goal still has open work.';
  if(m.states.sandbox==='passed'&&m.states.device==='waiting')return m.repository?'Code and tests passed. The installed Air view still needs a check.':'Sandbox passed. The device check is still open.';
  return m.next+'.';
}
function notice(text){
  const el=$('notice');clearTimeout(pauseTimer);
  el.textContent=text;el.hidden=false;pauseTimer=setTimeout(()=>{el.hidden=true},4400);
}
function selectOptions(el,options,selectedKey){
  el.replaceChildren(...options.map(([key,label])=>new Option(label,key,false,key===selectedKey)));
}
function describe(map){
  const parts=map.list.map(n=>n.name+' · '+n.sub);
  const paths=map.edges.map(e=>e.a.name+' to '+e.b.name+(e.kind==='loop'?' if rejected':e.kind==='pending'?' when ready':e.kind==='off'?' inactive':''));
  return parts.join('. ')+'. '+paths.join('. ')+'.';
}
function rebuild(){
  if(!current)return;
  views.forEach(v=>v.dispose());
  const anchor=pages[activeNow];
  const maps=circuitPlanes(current,compact.matches);
  for(const page of sections)page.hidden=!maps.some(m=>m.name===keyOf(page));
  pages=sections.filter(page=>!page.hidden);
  activeNow=Math.max(0,pages.indexOf(anchor));
  circuitScroll.align(pages,activeNow);
  views=pages.map((page,i)=>{
    const map=maps[i];
    const next=maps[(i+1)%maps.length].name;
    page.querySelector('.position').innerHTML='<b>0'+(i+1)+'</b> / 0'+maps.length;
    page.querySelector('.forward').innerHTML=titles[next]+graphic('down');
    page.querySelector('.access').textContent=describe(map);
    return mapCamera(page.querySelector('.cosmos'),map,i,jump,wake);
  });
  wake();
}
function describeRoom(room){
  $('roomTitle').textContent=room?.title||'';
  $('roomCost').textContent=room?[room.at?dateText(room.at)+' · '+yearTime(room.at):null,room.usage.tokens==null?'Usage unknown':room.usage.tokens.toLocaleString('en-US')+' tokens',room.linked?'Linked to goal':'Project only'].filter(Boolean).join('  /  '):'';
  $('decisionNote').textContent=!room?'':room.changed?'The discussion record changed. Its conclusions are unavailable.':room.designRound?'You chose Return Circuit. The map shows decisions. Approve work in ChatGPT.':room.goalRound?'Claude wanted the next test visible. The open question was whether to highlight active work too.':room.recorded?'The discussion is saved. Coding approval is recorded separately.':'The creative discussion is still open.';
}
function describeFiles(m){
  const bad=m.receipts.find(f=>!f.intact);
  const all=m.receipts.every(f=>f.bytes!=null);
  const total=all?m.receipts.reduce((n,f)=>n+f.bytes,0):null;
  $('attempt').textContent=m.attempt?'Attempt '+m.attempt+' · '+m.project:m.project;
  $('fileSummary').textContent=bad?bad.name+' no longer matches its saved receipt.':m.changed?'The records disagree. Verification has been withdrawn.':m.records?'Each file shows the first eight characters of its SHA-256 digest.':'No evidence has been recorded for this attempt.';
  $('fileStamp').textContent=['Task '+m.id,total===null?null:total.toLocaleString('en-US')+' bytes'].filter(Boolean).join('  /  ');
}
function apply(data,choices){
  const key=JSON.stringify([data,choices]);
  if(key===signature&&mounted)return;
  const switched=!!current&&current.id!==data.id;
  signature=key;current=data;selected=data.id;menu=choices;
  const m=data;
  const group=menu.find(g=>g.name===m.project);
  if(!group)throw Error('Project unavailable.');
  selectOptions($('projectSelect'),menu.map(g=>[g.name,g.name]),group.name);
  for(const field of ['quickSelect','taskSelect']){
    selectOptions($(field),group.tasks.map(t=>[t.id,t.name]),m.id);
    $(field).parentElement.title=m.title+' · Change assignment';
  }
  $('taskText').textContent=m.title;
  $('projectText').textContent=m.project;$('goal').textContent=m.goal;
  document.title='Return Circuit · '+m.project;
  $('nextStep').textContent=nextText(m);
  $('clock').textContent=[m.started?dateText(m.started)+' · '+yearTime(m.started):'No start time',m.attempt?'Attempt '+m.attempt:null].filter(Boolean).join(' · ');
  $('checked').textContent=!m.changed&&m.lastSandbox?'Sandbox · '+yearTime(m.lastSandbox):'Check the evidence';
  $('evidenceId').textContent=m.source?'Source '+m.source+(m.commit?'  /  Git '+m.commit:''):'No verified source';
  const rounds=m.room?.recorded;
  const usageSummary=m.usage.total.unknown?'Some usage is unknown.':m.usage.plan.count?'The coding total includes the plan check.':'Only calls attributed to this task are counted.';
  $('runSummary').textContent=rounds?'Agent Room usage is separate. '+usageSummary:usageSummary;
  describeRoom(m.room);describeFiles(m);
  const observed=m.device.length>108?m.device.split(/(?<=\.)\s/)[0]:m.device;
  $('deviceSummary').textContent=m.changed?'The record no longer matches. Verification has been withdrawn.':observed||
    (m.requires?'Compare this assignment, its review and its test results on the Air with the M4 receipts.':'No device check is required for this step.');
  project.hidden=false;$('empty').hidden=true;mounted=true;
  rebuild();
  if(switched)jump(0,true);
  if(!replay&&location.search!=='?circuit='+m.id)history.replaceState(null,'','/office?circuit='+m.id);
  $('announce').textContent=m.project+'. '+m.goal+'. '+nextText(m);
}
function wake(){
  dirty=true;
  if(!frame&&ready&&!document.hidden)frame=requestAnimationFrame(tick);
}
function tick(t){
  frame=0;if(document.hidden||!ready)return;
  const flow=!!replay||connected;
  if(dirty||t-previous>31){
    const dpr=Math.min(Math.max(devicePixelRatio,1),2.8,Math.sqrt(4100000/(innerWidth*innerHeight)));
    if(previous&&!paused&&flow)phase+=Math.min(.09,(t-previous)*.001);
    previous=t;dirty=false;
    surface(phase,circuitScroll.background(),dpr,compact.matches);
    activeNow=0;let best=0;
    for(let i=0;i<views.length;i++){
      const p=pages[i].getBoundingClientRect(),visible=Math.min(p.bottom,innerHeight)-Math.max(0,p.top);
      if(visible>best){best=visible;activeNow=i}
      if(visible>.5)views[i].render(phase,dpr,paused||!flow,flow);
    }
  }
  if(!paused&&flow&&mounted)frame=requestAnimationFrame(tick);
}
async function api(op,id,signal){
  if(replay)throw Error('Read-only saved replay.');
  const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,id}),signal:signal||AbortSignal.timeout(23000),credentials:'same-origin',cache:'no-store'});
  if(res.status===401)throw Error('pair');
  if(!res.ok)throw Error('Unavailable');
  const data=await res.json();
  if(!Object.hasOwn(data,'value'))throw Error('Unavailable');
  return data.value;
}
function empty(text){
  circuitScroll.reset();
  views.forEach(v=>v.dispose());views=[];project.hidden=true;mounted=false;
  $('empty').hidden=false;$('state').textContent=text;
  $('empty').querySelector('button').hidden=!!replay;
}
async function update(id=selected){
  clearTimeout(poll);
  if(replay){
    const model=replay.models[id];
    if(!model)return empty('No corresponding saved assignment.');
    apply(model,replay.menu);setState('replay');return;
  }
  if(document.hidden)return;
  const generation=++loading;
  stopLoading?.abort();stopLoading=new AbortController();
  const signal=AbortSignal.any([stopLoading.signal,AbortSignal.timeout(15500)]);
  try{
    const status=await api('status',undefined,signal);
    if(generation!==loading)return;
    const {job,room,menu:choices}=selectedRecords(status,id);
    if(!job){
      empty(id?'This assignment is no longer in the project. Open the project map to choose another run.':'No coding assignments yet. Set a goal in ChatGPT.');
      if(id){selected=null;current=null;signature=''}
      return;
    }
    const [detail,roomDetail]=await Promise.all([api('task',job.id,signal),room?api('task',room.id,signal):null]);
    if(generation!==loading)return;
    const model=circuitModel(status,detail,roomDetail);
    seen=Date.now();apply(model,choices);setState('online');
  }catch(e){
    if(generation!==loading)return;
    if(e.message==='pair'){current=null;signature='';empty('The browser session expired. Reopen Agent Office to pair this browser.');return}
    if(mounted){
      $('projectSelect').value=current.project;
      $('taskSelect').value=$('quickSelect').value=current.id;
      setState('stale');
    }else empty('The paired M4 is unavailable. Check that both Macs are on the same private network and Agent Office is open.');
  }finally{
    if(generation===loading&&!document.hidden)poll=setTimeout(()=>update(),connected?15000:30000);
  }
}
$('projectSelect').addEventListener('change',e=>{
  const choice=menu.find(g=>g.name===e.target.value);
  if(choice)update(choice.tasks[0].id);
});
for(const field of ['quickSelect','taskSelect'])$(field).addEventListener('change',e=>{if(validCircuitId(e.target.value))update(e.target.value)});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  const idx=pages.indexOf(b.closest('section')),op=b.dataset.action;
  if(op==='update'){await update();return}
  if(op==='pause'){setMotion(!paused);return}
  if(op==='top'){jump(0);return}
  if(op==='next'){jump((idx+1)%pages.length);return}
  if(op==='in'||op==='out'){views[idx].zoom(op==='in'?1:-1);return}
  if(op==='reset'){views[idx].reset();return}
  if(!connected||replay||!['cmux','chat'].includes(op)||!validCircuitId(current?.id))return;
  b.disabled=true;
  try{
    const result=await api(op,current.id);
    if(result?.opened===true)notice(op==='cmux'?'Opened the assignment in cmux.':'Opened ChatGPT with this assignment selected. No message was sent.');
    else notice('Open the paired app to continue.');
  }catch{notice('The handoff could not be confirmed. The job has not been restarted.')}
  finally{b.disabled=false}
});
document.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||!mounted||e.target.tagName==='SELECT')return;
  if(e.code==='Space'&&e.target.tagName==='BUTTON')return;
  if(['+','='].includes(e.key))views[activeNow].zoom(1);
  else if(e.key==='-')views[activeNow].zoom(-1);
  else if(e.key==='0'||e.key==='Escape')views[activeNow].reset();
  else if(e.code==='Space')setMotion(!paused);
  else if(e.key==='ArrowRight')jump((activeNow+1)%pages.length);
  else if(e.key==='ArrowLeft')jump((activeNow+pages.length-1)%pages.length);
  else if(/^[1-5]$/.test(e.key)&&Number(e.key)<=pages.length)jump(Number(e.key)-1);
  else return;
  e.preventDefault();
});
window.addEventListener('scroll',wake,{passive:true});
window.addEventListener('resize',()=>{if(mounted)circuitScroll.align(pages,activeNow);wake()});
compact.addEventListener('change',()=>{const i=activeNow;rebuild();jump(i,true)});
reduced.addEventListener('change',e=>setMotion(e.matches));
document.addEventListener('visibilitychange',()=>{
  previous=0;
  if(document.hidden){clearTimeout(poll);cancelAnimationFrame(frame);frame=0;return}
  if(!replay&&Date.now()-seen>14000)update();
  wake();
});
async function openMap(){
  history.scrollRestoration='manual';
  await Promise.all([450,550,610].map(w=>document.fonts.load(w+' 18px Inter').catch(()=>{})));
  await document.fonts.ready;ready=true;setMotion(paused);await update();wake();
}
openMap();
