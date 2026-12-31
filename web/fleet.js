import {el,esc,icon,labels,attention,active,ago,stamp,update} from './ui.js';
import {officePath} from '/src/officeLinks.mjs';
import {sessionNodes} from './fleetsessions.js';
import {layout,width,height} from './fleetlayout.js';
import {camera} from './fleetcamera.js';

const view=el('viewport'),scene=el('scene'),rows=el('rows'),panel=el('detail');
const cam=camera(view,scene);
const viewer=location.hash.match(/^#viewer=([a-zA-Z0-9_-]{43})$/)?.[1]||history.state?.viewer;
if(location.hash)history.replaceState(viewer?{viewer}:null,'',location.pathname);
const headers=viewer?{'x-fleet-key':viewer}:{};
const names={...labels,working:'Working',quiet:'Quiet',needs:'Needs you',finished:'Finished',device_pending:'Device pending'};
const classes=s=>s==='working'||active.includes(s)&&s!=='queued'?'working':
  attention.includes(s)||['needs','device_pending'].includes(s)?'attention':s==='verified'?'passed':'';
const label=s=>Object.hasOwn(names,s)?names[s]:'Unknown';
const clock=t=>new Date(t).toLocaleTimeString('en-GB',{hour12:false});
const brand=p=>{
  const key={'Claude Code':'claude',Codex:'codex',Gemini:'gemini','GPT review':'openai','GPT synthesis':'openai'}[p];
  return typeof key==='string'?'<img width="18" height="18" alt="" src="/fleet'+key+'.svg">':
    icon(p==='Sandbox'?'sandbox':p==='Agent Room'?'boxes':p==='Qwen'?'chip':'report',17);
};
for(const item of document.querySelectorAll('[data-icon]'))item.innerHTML=icon(item.dataset.icon==='back'?'arrow':item.dataset.icon);
let office,local,loading=true,officeLost=false,localLost=false,expired=false,source,filter='all',mode=matchMedia('(max-width:740px)').matches?'list':'tree';
let items=[],visible=[],plan,signature='',selected,details,timer,busy=false,opening=false,logUnavailable=false;
const current=()=>items.find(n=>n.id===selected);
const stale=()=>source==='jobs'?officeLost:localLost;
const officeUrl=path=>(office?.office||'')+path;
function feedback(message){
  el('feedback').textContent=message;el('feedback').hidden=!message;
}
async function request(data){
  const r=await fetch(data?'/api':'/api/state',{
    method:data?'POST':'GET',headers:data?{...headers,'Content-Type':'application/json'}:headers,
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(data?.op==='cmux'?32000:18000)
  });
  if(r.status===401){
    expired=true;
    if(office&&!viewer)location.replace('/fleet');
    throw Error('Session expired.');
  }
  if(!data&&r.status===404)return {queueOnly:true};
  const payload=await r.json();
  if(!r.ok)throw Error(payload.error||'Could not reach Agent Office.');
  return data?payload.value:payload;
}
function connection(){
  const jobs=source==='jobs';
  const problems=[];
  if(officeLost)problems.push('Office disconnected.'+(office?' Assignments last updated at '+clock(office.at)+'.':' Open Agent Office to reconnect.'));
  if(localLost&&!jobs)problems.push('Session reader unavailable.'+(local?.readAt?' Last read at '+clock(local.readAt)+'.':''));
  else if(local?.trouble&&!jobs)problems.push('Some local session records could not be read.');
  if(office?.paused&&jobs)problems.push('Assignment dispatch is paused.');
  if(local?.hidden&&!jobs)problems.push(local.hidden+' older groups are outside the local reader’s window.');
  if(expired)problems.splice(0,problems.length,'This viewer is no longer connected. Reopen Fleet from its launcher.');
  el('notice').hidden=!problems.length;el('notice').textContent=problems.join(' ');
  const sync=el('sync'),problem=stale()||officeLost;
  sync.className=problem?'attention':loading?'':'ready';
  sync.querySelector('span').textContent=problem?'Retry':loading?'Connecting':'Live';
  sync.title=problem?'Retry connection':'Refresh now';
  el('office').href=officeUrl('/');
  el('office').hidden=!!viewer&&!office;
  const sessions=el('source').querySelector('[data-source="sessions"]');
  sessions.disabled=office?.local===false;
  sessions.title=sessions.disabled?'This connection only includes assignments.':'Local sessions on this Mac';
  el('workers').title='Assignment workers · last Office response';
  update(el('workers'),(office?.workers||[]).map(w=>{
    const state=officeLost?'disconnected':w.state;
    const hint=w.label+' · '+state+(w.route&&!officeLost?' on '+w.route:'');
    return '<span title="'+esc(hint)+'" aria-label="'+esc(hint)+'"><i class="dot '+state+'"></i>'+esc(w.label)+
      (state==='paused'?'<small>Paused</small>':'')+'</span>';
  }).join(''));
}

function matches(n,q){
  return !q||[n.project,n.provider,n.title,n.name,n.id,label(n.status),n.reason,...(n.goals||[]).map(g=>g.title)]
    .some(v=>v?.toLowerCase().includes(q));
}
function choose(){
  const q=el('search').value.toLowerCase().trim();
  const matchesSearch=items.filter(n=>matches(n,q));
  for(const button of el('filters').children){
    const key=button.dataset.filter;
    button.setAttribute('aria-pressed',key===filter);
    button.querySelector('b').textContent=key==='all'?matchesSearch.length:matchesSearch.filter(n=>classes(n.status)===key).length;
  }
  visible=matchesSearch.filter(n=>filter==='all'||classes(n.status)===filter);
  for(const [key,value] of [['source',source],['mode',mode]]){
    for(const button of el(key).children)button.setAttribute('aria-pressed',button.dataset[key]===value);
  }
  const count=visible.length,projects=new Set(visible.map(n=>n.project)).size;
  el('summary').textContent=count?projects+' project'+(projects===1?'':'s')+'  ·  '+count+
    (source==='jobs'?' assignment':' session')+(count===1?'':'s'):'';
  const empty=el('empty');
  empty.hidden=!!count;
  if(!count){
    const filtered=q||filter!=='all';
    const title=filtered?'No matches':loading?'Reading sessions…':source==='jobs'?'No recent assignments':
      localLost?'Local sessions unavailable':'No recent sessions';
    const next=filtered?'<button class="action" id="clear">Clear filters</button>':
      source==='sessions'&&!loading?'<button class="action" data-source="jobs">View assignments</button>':'';
    update(empty,'<h2>'+title+'</h2>'+next);
  }
  view.hidden=mode!=='tree'||!count;el('tools').hidden=view.hidden;
  rows.hidden=mode!=='list'||!count;
  if(!count){scene.replaceChildren();update(rows,'');signature='';return}
}
const status=n=>'<span class="status '+classes(n.status)+'"><i class="dot"></i>'+label(n.status)+'</span>';
const name=n=>n.name||n.provider;
const who=n=>'<span class="who">'+brand(n.provider)+'<span>'+esc(name(n))+'</span></span>';
const ariaText=n=>[name(n),n.provider===name(n)?'':n.provider,n.title,label(n.status)].filter(Boolean).join(' · ');
const when=n=>n.updated?'<time title="'+esc(stamp(n.updated))+'">'+esc(ago(n.updated))+'</time>':'';
const nodeHead=n=>'<span class="nodehead">'+who(n)+'<i class="dot"></i></span>';
const card=n=>nodeHead(n)+'<span class="task">'+esc(n.title)+'</span><span class="nodefoot"><span>'+label(n.status)+'</span>'+when(n)+'</span>';
function position(item,x,y,w,h){
  Object.assign(item.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
}
function drawTree(reset){
  const key=JSON.stringify([source,view.clientWidth,view.clientHeight,...visible.map(n=>[n.id,n.parent,n.project])]);
  if(key!==signature){
    const focus=scene.contains(document.activeElement)?document.activeElement.dataset.id:null;
    signature=key;
    plan=layout(visible,view.clientWidth/Math.max(100,view.clientHeight-55));
    const panels=plan.boxes.map((box,index)=>{
      const area=document.createElement('section');
      area.setAttribute('aria-label',box.project);
      position(area,box.x,box.y,box.w,box.h);
      area.innerHTML='<button class="cluster-title" data-group="'+index+'" title="Focus this group">'+icon('folder',18)+
        '<span>'+esc(box.project)+'</span><small>'+box.nodes.length+'</small></button>'+
        '<svg class="wires" aria-hidden="true">'+box.wires.map(w=>'<path transform="translate('+w.x+' '+w.y+')" d="'+w.path+'"/>').join('')+'</svg>';
      for(const part of box.nodes){
        const button=document.createElement('button');
        button.dataset.id=part.node.id;
        position(button,part.x,part.y,width,height);
        part.button=button;area.append(button);
      }
      box.area=area;
      return area;
    });
    scene.replaceChildren(...panels);
    cam.set(plan,reset);
    if(focus)scene.querySelector('[data-id="'+focus+'"]')?.focus({preventScroll:true});
  }else if(reset)cam.center();
  const fresh=new Map(visible.map(n=>[n.id,n]));
  for(const box of plan.boxes){
    let working=false;
    for(const {button,node} of box.nodes){
      const n=fresh.get(node.id);
      const tone=classes(n.status);
      working||=tone==='working';
      button.className='node '+tone;
      button.setAttribute('aria-label',ariaText(n));
      button.title=n.provider+' · '+n.title+'\n'+(n.latest?.note||n.reason);
      update(button,card(n));
    }
    box.area.className='cluster'+(working?' busy':'');
  }
}
function drawList(){
  const groups=new Map();
  for(const n of visible){
    if(!groups.has(n.project))groups.set(n.project,[]);
    groups.get(n.project).push(n);
  }
  const byId=new Map(items.map(n=>[n.id,n]));
  const html=[...groups].map(([project,nodes])=>'<h2 class="blockheading">'+icon('folder',16)+esc(project)+'<small>'+nodes.length+'</small></h2>'+
    nodes.map(n=>{
      const parent=byId.get(n.parent);
      const last=(parent?'From '+name(parent)+' · ':'')+(n.latest?.note||n.reason||n.provider);
      return '<button class="row'+(parent?' helper':'')+'" data-id="'+esc(n.id)+'" aria-label="'+esc(ariaText(n))+'">'+who(n)+
        '<span class="topic"><span>'+esc(n.title)+'</span><small>'+esc(last)+'</small></span>'+status(n)+when(n)+'</button>';
    }).join('')).join('');
  update(rows,html);
}

function render(reset=false){
  source||=office?.local===false||local?.queueOnly?'jobs':'sessions';
  items=source==='jobs'?office?.jobs||[]:sessionNodes(local,office?.jobs);
  connection();choose();
  if(visible.length){
    if(mode==='tree')drawTree(reset);
    else {drawList();if(reset)rows.scrollTop=0}
  }
  if(panel.open)showDetail();
}

function logLine(at,actor,note,cls=''){
  return '<p class="'+cls+'"><time title="'+esc(stamp(at))+'">'+(at?clock(at):'')+'</time><b>'+esc(actor)+'</b><span>'+esc(note)+'</span></p>';
}
function follow(output,html){
  const tail=output.scrollHeight-output.scrollTop-output.clientHeight<32;
  update(output,html);
  if(tail)output.scrollTop=output.scrollHeight;
}
function teamOf(session){
  const byId=new Map(),children=new Map();
  for(const n of items){
    byId.set(n.id,n);
    if(!children.has(n.parent))children.set(n.parent,[]);
    children.get(n.parent).push(n);
  }
  let lead=session;
  while(lead.parent)lead=byId.get(lead.parent);
  const team=[lead];
  for(const member of team)team.push(...children.get(member.id)||[]);
  return team;
}
function showPanes(team){
  const panes=el('panes');
  const key=team.map(n=>n.id).join('-');
  if(panes.dataset.team!==key){
    panes.dataset.team=key;
    panes.innerHTML=team.map(n=>'<section><button data-related="'+esc(n.id)+'"></button><div class="stream" tabindex="0"></div></section>').join('');
    panes.scrollTop=0;
  }
  team.forEach((n,i)=>{
    const pane=panes.children[i],head=pane.firstElementChild;
    update(head,who(n)+status(n)+icon('fit',15));
    head.setAttribute('aria-label','Focus '+ariaText(n));
    const lines=n.events.map(e=>logLine(e.at,e.actor,e.note));
    if(n.reason&&n.reason!==n.events.at(-1)?.note)lines.push(logLine(n.updated,label(n.status),n.reason,'result'));
    follow(pane.lastElementChild,'<h3>'+esc(n.title)+'</h3>'+(lines.join('')||'No events recorded.'));
  });
}
function showDetail(){
  const row=current(),job=source==='jobs';
  // Status and events arrive separately. Keep derived device and sandbox
  // states unless the detail belongs to a newer revision.
  const n=details?.updated>row?.updated?{...row,status:details.status,reason:details.reason}:row;
  if(!n){
    el('logState').textContent='No longer in the latest snapshot';
    el('cmux').disabled=true;el('split').disabled=true;
    return;
  }
  const related=el('related'),output=el('output');
  const team=job?[]:teamOf(n);
  const split=team.length>1&&el('split').getAttribute('aria-pressed')==='true';
  el('split').hidden=team.length<=1;el('split').disabled=false;
  el('split').lastElementChild.textContent=split?'Single log':'Team logs';
  panel.classList.toggle('split',split);
  el('panes').hidden=!split;output.hidden=split;related.hidden=split;
  update(el('identity'),brand(n.provider)+'<strong>'+esc(name(n))+'</strong>'+(n.name?'<small>'+esc(n.provider)+'</small>':''));
  update(el('status'),status(n));
  update(el('context'),esc(n.project)+'<code>'+esc(n.id)+'</code>'+(n.group?esc('Step '+n.group.position+' of '+n.group.total):''));
  el('title').textContent=n.title;
  if(job){
    update(related,n.goals.map(g=>'<a target="_blank" rel="noopener" href="'+officeUrl(officePath('goal',g.id))+'">'+esc(g.title)+icon('external',13)+'</a>').join(''));
  }else{
    const linked=items.filter(row=>row.id===n.parent||row.parent===n.id);
    update(related,linked.map(row=>'<button data-related="'+esc(row.id)+'" title="'+esc(row.title)+'">'+(row.id===n.parent?'↑ ':'↳ ')+esc(name(row))+' · '+esc(row.id.slice(-4))+'</button>').join(''));
  }
  const events=job?details?.events:n.events;
  const calls=details?.calls||[];
  const pending=job&&(!details||details.updated<n.updated);
  const lost=stale()||logUnavailable;
  const at=job?details?.updated:n.updated;
  el('logState').textContent=lost?'Offline'+(at?' · '+stamp(at):''):pending?'Reading…':(events.length?'Latest '+events.length+' · ':'')+stamp(at);
  if(split){
    if(!lost)el('logState').textContent=team.length+' sessions · '+team.filter(m=>classes(m.status)==='working').length+' working';
    showPanes(team);
    return;
  }
  const lines=(events||[]).map(e=>logLine(e.at,e.actor,e.note));
  for(const c of calls){
    const usage=c.status==='pending'?'In progress':c.totalTokens==null?'Usage unknown':c.totalTokens.toLocaleString()+' tokens';
    lines.push(logLine(c.at,c.provider,[c.model,usage].filter(Boolean).join(' · '),'call'));
  }
  if(n.reason&&n.reason!==events?.at(-1)?.note)lines.push(logLine(Math.max(n.updated,at||0),label(n.status),n.reason,'result'));
  follow(output,lines.join('')||(pending?'Reading recent activity…':'No events recorded.'));
  const link=job?officePath(n.kind==='room'?'ideas':n.status==='draft'?'task':'evidence',n.id):officePath('view','space');
  el('record').hidden=!!viewer&&!office;
  el('record').href=officeUrl(link);
  el('cmux').hidden=!job||!office?.cmux;
  el('cmux').disabled=lost||opening||pending;
}

async function fetchLog(){
  const id=selected;
  if(!id||source!=='jobs')return;
  const version=++logVersion;
  try{
    const data=await request({op:'fleet',id});
    if(selected!==id||version!==logVersion)return;
    details=data;logUnavailable=false;
  }catch{
    if(selected!==id||version!==logVersion)return;
    logUnavailable=true;
  }
  showDetail();
}
let logVersion=0;
function inspect(id){
  if(!items.some(n=>n.id===id))return;
  selected=id;details=null;logUnavailable=false;
  el('split').setAttribute('aria-pressed','false');
  feedback('');showDetail();
  if(!panel.open)panel.showModal();
  el('output').scrollTop=el('output').scrollHeight;
  fetchLog();
}
el('split').onclick=()=>{
  const button=el('split');
  button.setAttribute('aria-pressed',button.getAttribute('aria-pressed')!=='true');
  showDetail();
  if(!el('panes').hidden)el('panes').querySelector('button')?.focus({preventScroll:true});
  else el('output').scrollTop=el('output').scrollHeight;
};
panel.onclose=()=>{selected=null;details=null;logVersion++};
panel.onclick=e=>{
  if(e.target===panel)panel.close();
  const link=e.target.closest('[data-related]');
  if(link)inspect(link.dataset.related);
};
el('back').onclick=el('close').onclick=()=>panel.close();
el('cmux').onclick=async()=>{
  if(opening||!current()||source!=='jobs'||officeLost||!office?.cmux||logUnavailable)return;
  const id=selected;
  opening=true;feedback('Opening the task in cmux…');showDetail();
  try{
    const result=await request({op:'cmux',id});
    if(selected===id)feedback(result.opened?'Task opened in cmux.':result.reason||'Check cmux for a confirmation.');
  }catch(e){if(selected===id)feedback(e.message)}
  finally{opening=false;if(panel.open)showDetail()}
};

function clear(){filter='all';el('search').value=''}
el('fleet').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(d.id)return inspect(d.id);
  if(d.group!==undefined)return cam.center(plan.boxes[Number(d.group)]);
  if(d.filter)filter=d.filter;
  else if(d.source){source=d.source;clear()}
  else if(d.mode)mode=d.mode;
  else if(b.id==='clear')clear();
  else return;
  render(true);
};
el('search').oninput=()=>render(true);
document.addEventListener('keydown',e=>{
  if(panel.open)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();el('search').focus();el('search').select();return;
  }
  if(e.key==='Escape'){clear();el('search').blur();render(true);return}
  if(e.target===el('search')||e.ctrlKey||e.metaKey||view.hidden)return;
  const action={'+':'in','=':'in','-':'out','0':'fit',f:'fit'}[e.key];
  if(action){e.preventDefault();cam.actions[action]()}
});
new ResizeObserver(()=>{if(!view.hidden&&visible.length)drawTree(true)}).observe(view);

async function refresh(){
  if(busy||document.hidden)return;
  busy=true;clearTimeout(timer);
  try{
    try{office=await request({op:'fleet'});officeLost=false}
    catch{officeLost=true}
    if(office?.local!==false&&!expired){
      try{
        const state=await request();
        const unavailable=state.queueOnly&&state.trouble;
        localLost=!!unavailable||(!state.loading&&state.readAt!=null&&Date.now()-state.readAt>=30000);
        if(!unavailable&&(!state.loading||!local?.agents))local=state;
      }catch{localLost=true}
    }
    loading=!!local?.loading&&!localLost&&source!=='jobs';
    if(!source&&!loading&&office?.jobs.length&&!sessionNodes(local,office.jobs).length)source='jobs';
    if(!cam.moving())render();
    if(selected&&source==='jobs'&&!officeLost)await fetchLog();
  }finally{
    busy=false;
    if(!expired)timer=setTimeout(refresh,loading?850:items.some(n=>classes(n.status)==='working')||selected?2800:6000);
  }
}
el('sync').onclick=refresh;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
refresh();
