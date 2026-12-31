'use strict';
// The linked edition adds the host's assignments to the same road, camera,
// map, keyboard controls and List used by the original local session reader.
globalThis.officeDesk=(()=>{
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  const moduleReady=Promise.all([import('./assignments.js'),import('/src/usage.mjs'),import('/src/officeLinks.mjs')]);
  let links,initialLink=location.pathname==='/office'&&location.search?location.pathname+location.search:'';
  let ui,usage,queue,index,issue='',logs,fingerprint='',selection='',drawerView=null,revision=0;
  let filter='work',lastSuccess=0,actions=0;
  const people=()=>ui?.people||{};
  const displayTime=at=>at?new Date(at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not recorded';
  const number=n=>Number.isSafeInteger(n)?n.toLocaleString():'Unknown';
  const node=(tag,css,...parts)=>{const item=el(tag,null,{className:css||''});item.append(...parts.flat().filter(p=>p!=null));return item};
  const para=(text,css='')=>node('p',css,text);
  const name=(text)=>node('strong','',text);
  const title=(text)=>node('h3','',text);
  const secondary=(t)=>node('span','desk-note',t);
  const btn=(text,fn,css='',props={})=>el('button',text,{type:'button',className:css,onclick:fn,...props});
  const control=(id,text,fn,css='')=>btn(text,fn,css,{id});
  const symbol=kind=>{
    const paths={
      goals:'M20 12a8 8 0 1 1-8-8m4 8a4 4 0 1 1-4-4m0 4L21 3m-5 5V4l4-3v4h4l-3 3z',
      room:'M3 4h13v10H8l-5 4zM19 8h2v12l-4-3h-6',
      team:'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4',
      open:'M6 18 18 6M7 6h11v11',
      settings:'M3 6h10m4 0h4M3 12h4m4 0h10M3 18h10m4 0h4M13 4h4v4h-4zM7 10h4v4H7zM13 16h4v4h-4z',
      close:'m5 5 14 14M19 5 5 19',back:'m14 5-7 7 7 7',check:'M4 13 9 18 20 6',
      arrow:'m9 6 6 6-6 6', chat:'M21 11a9 8 0 0 1-9 8c-1.5 0-3-.3-4.2-.8L3 20l1.6-4A8 8 0 0 1 3 11a9 8 0 1 1 18 0Z'
    };
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','i');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[kind]);svg.append(path);return svg;
  };
  const withIcon=(id,icon,text,fn,css='')=>{const b=control(id,null,fn,css);b.append(symbol(icon),text);return b};
  async function api(op,args={},timeout=16000) {
    const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...args}),signal:AbortSignal.timeout(timeout)});
    const v=await r.json();if(!r.ok)throw Error(v.error||'The host did not answer.');
    return v.value;
  }
  const nav=node('div','desk-nav');
  const goals=withIcon('desk-goals','goals','Goals',()=>show({page:'goals'}));
  const room=withIcon('desk-room','room','Agent Room',()=>show({page:'room'}));
  const goalCount=node('span','desk-count'),roomCount=node('span','desk-count');goals.append(goalCount);room.append(roomCount);
  const teamButton=control('desk-team','Team',()=>show({page:'team'}));
  const settings=withIcon('desk-settings','settings','Settings',()=>show({page:'settings'}));
  const chat=withIcon('desk-chat','chat','Open ChatGPT',()=>switchToChat(selected()?{id:selected().id}:{}),'desk-chat');
  chat.append(symbol('open'));chat.title='Set goals and approve work in your conversation';
  nav.append(withIcon('desk-atlas','open','Project atlas',()=>{
    const j=selected(),id=['module','code','repository','scope','pacing'].includes(j?.kind)&&j.id;
    location.assign((id&&links?.officePath('atlas',id))||'/office?view=atlas');
  }),goals,room);
  $('heads').before(nav);$('mode').append(teamButton);
  $('foot').querySelector('div').append(settings);$('foot').after(chat);
  const filters=node('div','desk-filter');
  const choices=[['all','All'],['work','Tasks'],['logs','Sessions']];
  for(const [key,label] of choices){
    const b=control('desk-'+key,label,()=>choose(key));b.setAttribute('aria-pressed',key===filter);filters.append(b);
  }
  $('heads').before(filters);$('heads').classList.add('sr');
  const focusBar=node('div','desk-focus');
  focusBar.id='desk-focus';focusBar.hidden=true;
  const focusText=btn(null,()=>{
    const j=selected(),goal=index?.membership.get(j?.id);
    if(goal)show({page:'goals',id:goal.id,back:{page:'goals'}});
    else details(j,'o');
  },'desk-focus-text');
  const caption=node('span','desk-eyebrow'),main=name(''),detail=btn(null,()=>details(selected()),'desk-details');
  detail.id='desk-details';focusText.append(caption,main);focusBar.append(focusText,detail);
  const more=control('desk-box',null,()=>details(selected(),(view.open||waiting)?.id));more.hidden=true;
  $('close').before(more);
  const dialog=node('dialog','desk-sheet');dialog.id='desk-sheet';dialog.setAttribute('aria-labelledby','desk-heading');
  const wall=node('div','desk-page');wall.tabIndex=-1;
  const close=withIcon('desk-close','close','',()=>dialog.close(),'desk-icon');
  close.setAttribute('aria-label','Close panel');
  const back=withIcon('desk-back','back','',()=>show(drawerView.back),'desk-icon');
  back.setAttribute('aria-label','Back');
  const heading=node('h2','');heading.id='desk-heading';
  const head=node('header','desk-head',back,heading,close);
  const message=node('div','desk-message');message.hidden=true;message.setAttribute('role','status');
  const toast=node('div','desk-toast');toast.hidden=true;toast.setAttribute('role','status');
  dialog.append(head,message,wall);document.body.append(focusBar,dialog,toast);
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    revision++;drawerView=null;teamButton.setAttribute('aria-pressed','false');addressBar();
  });
  dialog.addEventListener('click',evt=>{
    if(evt.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(evt.clientX<r.left||evt.clientX>r.right||evt.clientY<r.top||evt.clientY>r.bottom)dialog.close();
  });
  dialog.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  let toastTimer;
  function announce(text,error=false) {
    const spot=dialog.open?message:toast;
    spot.textContent=text;spot.hidden=!text;spot.classList.toggle('desk-error',error);
    if(spot===toast){clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,6000)}
  }
  async function runAction(button,action,wait='Working…') {
    if(actions||button.disabled)return;
    actions++;const previous=Array.from(button.childNodes);
    button.disabled=true;button.textContent=wait;
    try{await action()}
    catch(error){announce(error.message,true)}
    finally{actions--;button.replaceChildren(...previous);button.disabled=false}
  }
  function actionButton(text,fn,css='',wait) {
    const b=btn(text,()=>runAction(b,fn,wait),css);b.disabled=!!issue;return b;
  }
  async function switchToChat(target) {
    try{await api('chat',target);if(dialog.open)dialog.close()}
    catch(error){announce(error.message,true)}
  }
  function selected(){return index?.byId.get(M.S[here()]?.jobId)}
  function choose(key,goTo) {
    filter=key;putAway();
    choices.forEach(([k])=>$('desk-'+k).setAttribute('aria-pressed',k===filter));
    if(S){take(records(S));hint('');sidebar()}
    if(goTo){
      const g=M.S.find(v=>v.jobId===goTo);
      if(g){if(reads()&&!gl)textTo(g.i);else{if(reads())textView(false);go(g.i)}}
    }
    if(index&&!M.blank)focus(M.S[here()],view.open||waiting);
  }
  function locate(job) {
    dialog.close();
    choose('work',job.id);
  }
  const localState=got=>{
    if(got&&!got.loading&&!got.queueOnly)logs=got;
    if(!logs||!got||got.loading||got.queueOnly){
      const now=Date.now();
      return {...(logs||{agents:[],sources:[],series:[],places:[],shared:[],goals:[],hidden:0}),now,readAt:now,
        trouble:got?.loading?'Reading local sessions. Host tasks are available.':got?.trouble||(!got?'The local session reader is offline.':'')};
    }
    return got;
  };
  function placeJob(j) {
    const goal=index.membership.get(j.id),state=ui.current(j),short=ui.title(j),lead=ui.next(j);
    const result=ui.outcome(j);
    const story=(job,now,from,test)=>[job,now,from,test].map(s=>ui.clean(s,170));
    const goalText=goal?.title||short;
    const boxes=[
      B('r','Goal',ui.clean(goalText,51),'',[-.9,4,0],REQ,'',story(goal?.objective||j.title,short,j.project+' · '+j.phase,goal?.success||lead)),
      B('o','ChatGPT',ui.clean(result,44),state,[0,1.85,-.4],ORC,'Coordinator',story('Keep the goal and assignments together.',result,j.reason||'Assigned through the Office.',lead))
    ];
    const helpers=ui.stages(j).map(s=>B(s.id,s.name,ui.clean(s.line,35),s.state,null,null,'',story(s.job,s.line,short,s.check)));
    boxes.push(...placeBoxes([helpers]));
    for(const box of boxes)box.assigned=true;
    return {id:'work-'+j.id,jobId:j.id,outcome:result,reportOnly:j.status==='reported'&&j.integrity!==false,name:short,short,place:j.project,state,told:true,boxes,
      links:[['r','o'],...helpers.map(b=>['o',b.id])],alone:[]};
  }
  function records(state){
    const raw=fromOffice(state);
    if(!index||!ui)return raw;
    if(initialLink&&!issue)queueMicrotask(openLinked);
    const ids=new Set(index.jobs.map(j=>j.inbox).filter(Boolean));
    const local=raw.filter(g=>!ids.has(g.id));
    const work=index.jobs.map(placeJob);
    $('desk-work').title=plural(work.length,'task');$('desk-logs').title=plural(local.length,'local session');
    $('desk-work').textContent='Tasks '+work.length;$('desk-logs').textContent='Sessions '+local.length;
    return filter==='logs'?local.length?local:[blank('No local sessions','Switch to Tasks to see the host queue.')]:
      filter==='work'?work.length?work:[blank('No tasks yet','Tell ChatGPT what you want to accomplish.')]:[...work,...local];
  }
  function source() {
    if(issue)return queue?'Host unavailable · Last seen '+displayTime(lastSuccess):'Host offline · Local sessions only';
    if(!queue)return 'Connecting to the host…';
    const connected=Object.values(queue.devices.providers).filter(Boolean).length;
    return (queue.role==='host'?'M4 host':'Local host')+' · '+connected+' of 4 workers'+(queue.paused?' · Paused':'');
  }
  function focus(g,box) {
    const job=index?.byId.get(g?.jobId);
    const stamp=[job?.id,job?.updated,job?.estimate?.nextAt,job&&ui.pacing(job),box?.id,issue,view.mapOn,reads(),index?.membership.get(job?.id)?.title].join('/');
    if(selection===stamp)return;selection=stamp;
    focusBar.hidden=!job||reads()||view.mapOn;
    focusBar.classList.toggle('desk-open',!!box);more.hidden=!job||!box;
    if(!job)return;
    const goal=index.membership.get(job.id);
    const stage=ui.stages(job).find(s=>s.id===box?.id);
    caption.textContent=issue?'Last known state · Host offline':ui.pacing(job)?
      'Budget hold · Check '+displayTime(job.estimate.nextAt):(stage?.name||ui.owner(job))+'  /  '+ui.outcome(job);
    main.textContent=goal?.title||ui.title(job);main.title=main.textContent;
    focusText.setAttribute('aria-label',(goal?'Open goal · ':'Open brief · ')+main.textContent);
    const action=ui.step(job);
    detail.textContent=action.label;detail.title=ui.next(job);
    more.textContent=box?.id==='r'&&goal?'Goal details':stage?.id==='test'?'Test details':stage?.id==='review'?'Review details':'Details';
    more.onclick=()=>box?.id==='r'&&goal?show({page:'goals',id:goal.id}):details(job,box?.id);
  }
  async function refresh() {
    try{
      const [modules,data]=await Promise.all([moduleReady,api('status',{},7000)]);
      if(!queue&&!data.jobs.length&&filter==='work'){
        filter='all';
        choices.forEach(([k])=>$('desk-'+k).setAttribute('aria-pressed',k===filter));
      }
      const recovered=!!issue;
      [ui,usage,links]=modules;queue=data;index=ui.groups(queue);lastSuccess=Date.now();issue='';
      goalCount.textContent=index.goals.length||'';roomCount.textContent=index.jobs.filter(j=>j.kind==='room').length||'';
      const stamp=JSON.stringify([queue.jobs,queue.goals,queue.projects,queue.sandbox,queue.client?.preview,queue.client?.cmux,queue.paused,queue.rules,queue.devices.providers,queue.devices.disabled,queue.devices.host?.checkedAt,
        queue.devices.air?.connected,queue.devices.windows?.connected,queue.devices.windows?.benchmark,queue.devices.desktop?.expires,
        queue.running,queue.probing,queue.budget.spent,queue.budget.stale,queue.budget.nextAt,queue.totals]);
      const changed=recovered||stamp!==fingerprint;fingerprint=stamp;
      if(dialog.open&&changed&&!actions&&drawerView)show(drawerView,true);
    }catch(error){
      issue=error.message;
      if(dialog.open)announce('Host disconnected. The last response is shown. '+issue,true);
    }
    if(M?.S?.length)focus(M.S[here()],view.open||waiting);
  }

  // Drawers inspect already-recorded work. They never compose a prompt, fan out
  // an assignment or launch paid work when a task, idea or worker is selected.
  const row=(label,small,fn,aside='',css='')=>{
    const b=btn(null,fn,'desk-row '+css);
    b.append(node('span','',name(label),secondary(small)),aside?node('span','desk-aside',aside):symbol('arrow'));return b;
  };
  const tasks=(list,parent)=>node('div','desk-rows',list.map(j=>row(ui.title(j),ui.owner(j)+' · '+j.project,()=>details(j,null,parent),ui.outcome(j))));
  const valueRow=(key,v)=>node('div','desk-value',secondary(key),name(v));
  const tools=(...buttons)=>node('div','desk-actions',...buttons);
  const talk=(target,text='Discuss in ChatGPT')=>btn(text,()=>switchToChat(target),'desk-primary');
  const settingsLink=()=>el('a','Advanced controls',{href:'/console',className:'desk-link'});
  const dateOf=j=>displayTime(j.updated);
  const info=(k,t)=>node('section','desk-block',title(k),para(t));
  function where(who) {
    const d=queue.devices;if(d.disabled.includes(who))return 'Paused';
    const route=d.providers[who];
    if(!route)return 'Offline';
    if(route==='air')return 'MacBook Air';
    if(route==='windows')return 'Windows PC';
    return queue.role==='host'?'M4 desktop':'This Mac';
  }
  const brief=(g)=>g.total===1?(g.verified?'1 build step tested':'1 build step waiting for tests'):
    g.total?g.verified+' of '+g.total+' build steps tested':'No tested build steps';
  const noTasks=(text='No assignments recorded yet.')=>para(text,'desk-muted');
  const goalState=g=>g.devicePending?'Device check due':g.status==='verified'?
    g.deviceTested?'Device tested':'Sandbox passed':g.status==='attention'?'Needs review':
    g.next.nextAt>Date.now()?'Budget hold':g.next.reason?'Queued':'Active';
  function goalUsage(g){
    const section=node('section','desk-usage',title('Model usage'));
    const display=count=>count.knownTokens==null?'Unconfirmed':number(count.knownTokens)+' tokens'+
      (count.unknown?' + '+number(count.unknown)+' unknown':'');
    for(const entry of g.usage||[]){
      const {provider,calls,knownTokens,unknown}=entry;
      const tokens=knownTokens==null?'Unconfirmed':number(knownTokens)+' tokens'+(unknown?' + '+number(unknown)+' unknown':'');
      section.append(valueRow((queue.labels[provider]||'Other')+' · '+plural(calls,'call'),tokens));
    }
    if(g.accounting?.plan.calls)section.append(valueRow('Claude plan checks · '+plural(g.accounting.plan.calls,'call'),display(g.accounting.plan)));
    if(g.accounting?.total.calls)section.append(valueRow('Goal total · '+plural(g.accounting.total.calls,'call'),display(g.accounting.total)));
    if(!g.usage?.length)section.append(noTasks('No worker calls recorded for this goal.'));
    if(Object.keys(g.estimates||{}).length){
      const values=Object.entries(g.estimates).map(([k,n])=>(queue.labels[k]||k)+' '+number(n));
      section.append(para('Remaining estimate · '+values.join(' · '),'desk-muted'));
    }
    const groups=g.groups||[];
    section.append(para('Includes retries'+(g.roomId?' and the linked discussion':'')+
      (groups.length?'. Group totals below include plan checks.':'. Only plan checks linked to this work count toward its total.'),'desk-muted'));
    return node('div','',section,...groups.map(group=>{
      const checks=group.checks,claude=group.claude;
      return node('section','desk-account',title('M4 group · '+plural(group.steps,'step')),secondary(displayTime(group.first)),
        valueRow('Claude plan checks · '+plural(checks.calls,'call'),display(checks)),
        valueRow('Claude including checks',display(claude)),
        valueRow('Approved Claude budget',number(group.claudeBudget)+' tokens'),
        valueRow('Group total · '+plural(group.total.calls,'call'),display(group.total)),
        group.total.unknown?para('The full cost is unknown until all usage is reported.','desk-muted'):null,
        group.byTime?para(plural(group.byTime,'older plan check')+(group.byTime===1?' was':' were')+
          ' matched by time, between approval and the last model call.','desk-muted'):null);
    }));
  }
  function transferPreview(filterBy){
    const p=queue.client?.preview;
    if(!p||p.expires<=Date.now()||filterBy&&filterBy!==p.project)return null;
    const labels={new:'New',identical:'Identical',conflict:'Conflict',m4Only:'On M4 only'};
    const ordered=p.rows.slice().sort((a,b)=>Number(b.status==='conflict')-Number(a.status==='conflict'));
    return node('section','desk-preview',title('Latest transfer preview'),
      secondary(p.project+' · '+displayTime(p.at)),para(p.message||'Check the file list before continuing.',p.action==='conflict'?'desk-error':''),
      fold('Compare '+plural(p.rows.length,'file'),node('div','',ordered.map(r=>valueRow(r.path,labels[r.status]))),p.action==='conflict'),
      para('Preview only. A transfer rechecks both Macs before copying.','desk-muted'));
  }
  function projectRows(page,filterBy){
    const staged=(queue.projects||[]).filter(p=>!filterBy||filterBy===p.project);
    const preview=transferPreview(filterBy);
    if(!staged.length)return preview;
    return node('section','',preview,title('Staged on the M4'),node('div','desk-rows',
      staged.map(p=>row(p.project,'Received '+displayTime(p.at),()=>show({page:'project',id:p.project,back:page}),plural(p.count,'file')))));
  }
  async function projectPage(page){
    const p=queue.projects?.find(x=>x.project===page.id);
    if(!p)throw Error('No current staging record. Open Goals to check the latest list.');
    const sheet=node('section','',node('h3','desk-title',p.project),
      valueRow('Received on the M4',displayTime(p.at)),valueRow('Size',number(p.bytes)+' bytes'));
    try{
      const {files}=await api('checkStaged',{project:p.project,revision:p.revision});
      sheet.append(node('div','desk-status',name('Files rechecked'),secondary(plural(files.length,'file'))),
        para('The M4 checked each file against its transfer record. A copy here gives no worker permission to edit or run it.','desk-muted'),
        tools(talk({project:p.project}),
          btn('Check again',()=>show(page),'desk-minor')),title('Files'),
        ...files.map(item=>fold(item.path,textFile(number(item.bytes)+' bytes\nSHA-256\n'+item.sha))),
        fold('Staged revision',textFile(p.revision)));
    }catch(err){
      sheet.append(para('The M4 could not verify the files. '+err.message,'desk-error'),
        tools(btn('Check again',()=>show(page),'desk-minor'),talk({view:'goals'})));
    }
    return sheet;
  }
  async function goalsPage(page) {
    const g=index.goals.find(item=>item.id===page.id);
    if(!g)return node('section','',para('Goals come from your conversation with ChatGPT. Open one to trace the decision, assignments and evidence.','desk-muted'),
      index.goals.length?node('div','desk-rows',index.goals.map(item=>row(item.title,item.project+' · '+brief(item),()=>show({page:'goals',id:item.id,back:page}),goalState(item)))):noTasks('No goal has been recorded yet. Existing tasks are still visible in Space.'),
      projectRows(page),
      tools(talk({view:'goals'},'Set a goal in ChatGPT')));
    const roomJob=g.roomId&&index.byId.get(g.roomId);
    const jobs=g.tasks.map(j=>index.byId.get(j.id)||{...j,project:g.project});
    const all=g.groups?.length===1&&g.groups[0].steps===g.taskIds.length&&!g.roomId?g.groups[0].total:g.accounting?.total;
    const label=all?plural(all.calls,'call')+' · '+(all.unknown||all.knownTokens==null?'Usage unconfirmed':number(all.knownTokens)+' tokens'):'View usage';
    const costLink=btn(label,()=>show({...page,tab:'usage',back:page.tab==='usage'?page.back:page}),'desk-cost-link');
    costLink.append(symbol('arrow'));
    return node('section','',node('div','desk-goal-meta',secondary(g.project+' · '+goalState(g)),costLink),
      node('h3','desk-title',g.title),para(g.objective),
      info('Success criteria',g.success),
      roomJob?node('div','desk-rows',row('Agent Room discussion',ui.title(roomJob),()=>details(roomJob,null,page))):null,
      title(brief(g)),tasks(jobs,page),
      info('Next step',g.next.reason?g.next.reason+(g.next.nextAt>Date.now()?'. Next check '+displayTime(g.next.nextAt)+'.':''):g.next.action),
      tools(talk({goalId:g.id})),goalUsage(g),projectRows(page,g.project));
  }
  function roomsPage(page) {
    const rooms=index.jobs.filter(j=>j.kind==='room');
    return node('section','',para('Gemini proposes a direction, Claude challenges it and Gemini responds. ChatGPT brings the options back to you.','desk-muted'),
      rooms.length?tasks(rooms,page):noTasks('No discussions yet. Use a room when you want several perspectives.'),
      tools(talk({view:'room'},'Explore an idea in ChatGPT')));
  }
  function teamPage(page) {
    const card=(key,role,label,small,fn)=>{
      const button=btn(null,fn,'desk-member desk-member-'+key);
      const route=where(key);
      const color=!fn?'':route==='Offline'?'dim':route==='Paused'?'hold':'on';
      button.append(node('span','desk-job',role),name(label),node('span','desk-signal '+color,small));
      if(!fn)button.disabled=true;
      return button;
    };
    const duty={gemini:'Research & video',claude:'Build',review:'Review',qwen:'Local advice'};
    const active=index.jobs.filter(ui.running);
    const waiting=index.jobs.filter(j=>j.status==='queued');
    const workers=Object.keys(duty).map(key=>{
      const now=active.find(j=>ui.needed(j).includes(key)&&ui.owner(j)===people()[key]);
      return card(key,duty[key],people()[key],now?'Working':where(key),()=>show({page:'worker',id:key,back:page}));
    });
    const coordinator=btn(null,()=>show({page:'goals',back:page}),'desk-member desk-chief');
    coordinator.append(name('ChatGPT'),secondary('Goals & assignments'));
    return node('section','',node('div','desk-chain',
      node('div','desk-root',btn('You',()=>switchToChat({view:'team'}),'desk-owner')),
      node('div','desk-center',coordinator),
      node('div','desk-branches',workers)),
      node('div','desk-cross',
        row('Agent Room','Ideas, critique and a response',()=>show({page:'room',back:page})),
        row('Sandbox',queue.sandbox?.pass?'Self-check passed · '+displayTime(queue.sandbox.at):
          queue.sandbox?'Self-check failed · Builds on hold':'Isolated checks and device evidence',()=>show({page:'worker',id:'local',back:page}))),
      title('Work in progress'),active.length?tasks(active,page):noTasks('No worker is running a task.'),
      waiting.length?node('section','',title('Queued'),tasks(waiting,page)):null,
      tools(btn('Worker settings',()=>show({page:'settings',back:page}),'desk-minor'),talk({view:'team'},'Open ChatGPT')));
  }
  async function change(op,extra,note) {
    await api(op,extra,30000);
    await tick();if(issue)throw Error(issue);
    if(dialog.open&&drawerView){await show(drawerView,true);announce(note)}
  }
  function toggleWorker(key) {
    const enabled=queue.devices.disabled.includes(key);
    return actionButton((enabled?'Resume':'Pause')+' assignments',()=>change('workerState',{provider:key,enabled},(enabled?'Resumed ':'Paused ')+people()[key]+'.'),'desk-minor');
  }
  function sandboxPanel(){
    const state=queue.sandbox,host=queue.role==='host'?'M4 desktop':'This Mac';
    const describe=value=>value?'Passed':'Not confirmed';
    const check=actionButton('Check sandbox',async()=>{
      const result=await api('checkSandbox',{},22000);
      await tick();
      if(issue)throw Error(issue);
      if(dialog.open&&drawerView)await show(drawerView,true);
      announce(result.pass?'Sandbox self-check passed. No model was called.':'Self-check failed. Testable builds are on hold.',!result.pass);
    },'desk-minor','Checking…');
    const busy=!!(queue.running||queue.probing||queue.jobs.some(j=>j.status==='queued'));
    check.disabled||=busy;
    return node('section','desk-sandbox',
      valueRow(host,state?.pass?'Self-check passed':state?'Self-check failed':'Not checked'),
      state?secondary(displayTime(state.at)):null,
      state?valueRow('File, process and network restrictions',describe(state.isolation)):null,
      state?valueRow('Correct example accepted',describe(state.correctAccepted)):null,
      state?valueRow('Incorrect example rejected',describe(state.incorrectRejected)):null,
      para('This checks the test runner. Each task still needs its own examples.','desk-muted'),
      tools(check),busy?secondary('Available when the queue is idle.'):secondary('No model calls or project changes.'));
  }
  function windowsPanel(){
    if(queue.role!=='host')return null;
    const {windows:pc,desktop}=queue.devices,stats=pc?.benchmark;
    const state=pc?.connected?pc.qwen?'Ready':'Waiting for the model':desktop?'Paired · Offline':'Not paired';
    const measured=(value,unit)=>Number.isFinite(value)?value.toLocaleString()+' '+unit:'Not measured';
    return node('section','desk-windows',valueRow('Windows PC',state),
      !desktop?para('Start the Qwen kit on the PC. Pair its public certificate with the M4, then compare the fingerprints.','desk-muted'):null,
      pc?.checkedAt?secondary('Last check · '+displayTime(pc.checkedAt)):null,
      stats?.latencyMs?node('div','',title('Last local benchmark'),
        valueRow('Generation speed',measured(stats.tokensPerSecond,'tokens/s')),
        valueRow('Sample time',measured(stats.latencyMs,'ms')),
        valueRow('Available RAM',measured(stats.availableGB,'GiB')),
        valueRow('Free GPU memory',measured(stats.gpuFreeMB,'MiB'))):
        para('No local benchmark recorded yet.','desk-muted'),
      el('a','Windows connection',{href:'/console?view=devices',className:'desk-link'}));
  }
  function workerPage(page) {
    const key=page.id,local=key==='local';
    const jobs=index.jobs.filter(j=>local?ui.building(j)||j.kind==='replay':ui.needed(j).includes(key));
    const active=jobs.filter(ui.running),rest=jobs.filter(j=>!ui.running(j));
    const usage=queue.totals[key==='review'?'gpt':key];
    const provider=where(key);
    const description={
      claude:'Writes code and critiques initial ideas. ChatGPT routes each approved assignment.',
      gemini:'Gathers information and proposes ideas in Agent Room. For video, check whether Gemini could see frames or only read text.',
      review:'Checks the saved change independently before it goes to testing.',
      qwen:'Gives local advice on blockers. It requires a paired Windows worker and a loaded model.',
      local:'Runs supported JavaScript against separate examples. A passed review alone does not run a test.'
    }[key];
    const eligible=jobs.filter(j=>j.status==='awaiting_test');
    return node('section','',para(description,'desk-muted'),
      local?sandboxPanel():valueRow('Connection',provider),
      key==='qwen'?windowsPanel():null,
      local?valueRow('Waiting for examples',number(eligible.length)):valueRow('Model calls in 24 hours',number(usage?.calls||0)),
      !local&&usage?valueRow('Recorded tokens',number(usage.tokens)+(usage.unknown?' + '+usage.unknown+' unreported':'')):null,
      !local?tools(toggleWorker(key),btn('Settings',()=>show({page:'settings',back:page}),'desk-minor')):null,
      active.length?node('section','',title('Active tasks'),tasks(active,page)):null,
      title(local?'Test records':'Assignments'),rest.length?tasks(rest,page):noTasks());
  }
  function settingsPage(page) {
    const d=queue.devices,b=queue.budget,w=b.quota?.windows?.five_hour;
    const up=queue.paused;
    const rules=queue.rules.filter(r=>!r.revoked&&!r.revokedAt&&(!r.expiresAt||r.expiresAt>Date.now()));
    const device=(label,info,detail)=>node('div','desk-value',name(label),secondary(info?info.cpu+' · '+info.ram+' GB · '+detail:detail));
    const group=node('div','desk-rows',['claude','gemini','review','qwen'].map(key=>row(people()[key],where(key),()=>show({page:'worker',id:key,back:page}))));
    return node('section','',
      valueRow('Queue',up?'Paused':queue.running?'Running':'Ready'),
      para('Pausing the queue holds future starts. Open a running task to pause that individual attempt.','desk-muted'),
      tools(actionButton(up?'Resume queue':'Pause queue',()=>change(up?'resume':'freeze',{},up?'New assignments can start.':'New starts paused.'),'desk-minor'),
        actionButton('Recheck workers',()=>change('connections',{},'Connection checks finished.'),'desk-minor','Checking…')),
      title('Assignments'),group,
      title('Devices'),device(queue.role==='host'?'M4 desktop':'Local Mac',d.host,'Host'),
      d.air?device('MacBook Air',d.air,d.air.connected?'Connected':'Offline'):null,
      valueRow('Windows PC',d.windows?.connected?'Connected':d.desktop?'Paired · Offline':'Not paired'),
      valueRow('cmux',queue.client?.cmux||'Unknown'),
      projectRows(page),
      title('Claude pacing'),valueRow('Local token budget',number(b.spent)+' / '+number(b.cap)),
      b.checks?.calls?valueRow('Includes '+plural(b.checks.calls,'plan check'),number(b.checks.tokens)+' tokens'+(b.checks.unknown?' + '+b.checks.unknown+' unknown':'')):null,
      valueRow('Reserved',number(b.reserved)),valueRow('Last plan reading',displayTime(b.quota?.observedAt)),
      w?valueRow('Five-hour reset',displayTime(w.resetsAt)):null,
      para('The last 15 minutes are reserved for verification. Unreported usage stays unknown.','desk-muted'),
      !b.allowed?para(b.reason+(b.nextAt>Date.now()?'. Next check '+displayTime(b.nextAt)+'.':''),'desk-muted'):null,
      title('Active instructions'),rules.length?rules.map(r=>node('div','desk-rule',para(r.text),secondary([r.scope,r.project,r.phase,r.expiresAt&&'Until '+displayTime(r.expiresAt)].filter(Boolean).join(' · ')))):noTasks('No active instructions.'),
      tools(talk({view:'settings'},'Discuss settings'),settingsLink()));
  }
  const textFile=s=>node('pre','desk-raw',s);
  function fold(label,content,open=false) {
    const d=node('details','desk-fold',node('summary','',label),content);d.open=open;return d;
  }
  const cost=(calls=[])=>{
    let sum=0,unreported=0;
    for(const call of calls){
      const n=Object.hasOwn(call,'totalTokens')?call.totalTokens:usage.solve(call);
      if(!Number.isSafeInteger(n)||n<0)unreported++;
      else if(!Number.isSafeInteger(sum+n))return 'Unconfirmed';
      else sum+=n;
    }
    return number(sum)+(unreported?' + '+unreported+' unreported':'');
  };
  function details(job,box,parent) {
    if(!job)return;
    const step=ui.step(job);
    const defaultTab=step.group==='history'||step.group==='active'?'activity':
      ['proof','report'].includes(step.group)||job.integrity===false||job.status==='blocked'&&job.gates?.source?'proof':'overview';
    const tab=job.kind==='room'?'discussion':!box?defaultTab:['review','test','field','write','report'].includes(box)?'proof':'overview';
    show({page:'task',id:job.id,tab,box,back:parent});
  }
  async function discussion(j,parent) {
    const pieces=[['idea','Gemini · First idea'],['counterpoint','Claude · Counterpoint'],['discussion',j.roomLead==='gpt'?'GPT · Recommendation':'Gemini · Response']];
    const actual=await Promise.all(pieces.map(async([suffix,label])=>{
      const file=j.files.find(f=>f.name===j.attempt+'-'+suffix+'.txt'&&f.intact);
      if(!file)return;
      const {text}=await api('file',{id:j.id,name:file.name});
      const body=suffix==='discussion'&&j.roomLead!=='gpt'?text.split('Gemini follow-up\n\n').at(-1):text;
      return fold(label,para(body,'desk-copy'),parent.box===({idea:'idea',counterpoint:'critique',discussion:'synthesis'})[suffix]||(!parent.box&&suffix==='discussion'));
    }));
    const g=index.membership.get(j.id);
    return node('div','',para('These are ideas. A direction becomes an assignment only after a decision.','desk-muted'),
      g?row('Recorded goal',g.title,()=>show({page:'goals',id:g.id,back:parent})):null,
      actual.filter(Boolean).length?actual.filter(Boolean):noTasks('No discussion has been saved yet.'));
  }
  function proposal(j,parent) {
    const p=j.proposalTest;
    const reason=p?.error||(!p?'This host needs the connected sandbox update.':!p.cases?.length?
      'Ask ChatGPT to prepare independent examples for '+p.fn+'. No worker needs to rewrite the function.':j.checks?.match&&!j.checks.pass?'Review failed cases in ChatGPT before the next run.':'');
    if(reason)return node('section','desk-callout',name('Test pending'),para(reason),tools(talk({id:j.id},'Discuss the test')));
    const button=actionButton('Run '+p.cases.length+' sandbox checks',async()=>{
      const tested=await api('testProposal',{id:j.id,sha:j.sha,cases:p.cases},30000);
      await tick();
      if(dialog.open&&drawerView?.id===j.id){
        await show({...parent,tab:'proof',box:'test'});
        announce(tested.reason,tested.status!=='verified');
      }
    },'desk-primary','Running checks…');
    button.id='desk-run-tests';
    return node('section','desk-callout',name('Ready to test '+p.fn),para('Only the reviewed function runs. The examples are separate from the author’s tests. This uses no model tokens.'),
      fold('Inspect '+p.cases.length+' examples',textFile(JSON.stringify(p.cases,null,2))),
      fold('Inspect the exact function',textFile(p.source)),tools(button));
  }
  function proof(j,parent) {
    const a=j.review,c=j.checks;
    const list=node('section','');
    if(j.integrity===false){
      list.append(title('Verification withdrawn'),para('A saved file or receipt no longer matches. Check the original evidence before relying on this task.','desk-error'));
      for(const file of j.files)list.append(valueRow(file.name,file.intact?'File intact':'Missing or changed'));
      return list;
    }
    const candidate=j.files.find(f=>f.name===j.sourceName);
    if(candidate?.intact)list.append(row('Read '+(people()[j.author]||'worker')+'’s '+(j.kind==='code'?'proposal':'code'),
      'Attempt '+j.attempt+' · '+number(candidate.bytes)+' bytes',()=>show({page:'file',id:j.id,name:candidate.name,back:parent})));
    if(j.field){
      list.append(info('Device test',j.field.observation),secondary(displayTime(j.field.at)));
      if(j.field.revision&&queue.projects?.some(p=>p.revision===j.field.revision)){
        list.append(row('Staged files',j.project,()=>show({page:'project',id:j.project,back:parent})));
      }
    }
    if(a){
      const accepted=a.verdict==='accept'&&j.reviewSha===j.sha;
      list.append(title(accepted?'GPT review · Accepted':'GPT review · Changes requested'),para(a.reason||'No explanation recorded.'));
      for(const p of a.critical||[])list.append(para(typeof p==='string'?p:JSON.stringify(p),'desk-error'));
    }
    if(Array.isArray(c)){
      for(const check of c)list.append(valueRow(check.name,check.note));
    }else if(c){
      list.append(title('Sandbox'),para(c.note||'No test summary recorded.'));
      if(Array.isArray(c.match)){
        const examples=c.match.map((ok,i)=>fold((ok?'Pass':'Failed')+' · Example '+(i+1),
          textFile(JSON.stringify({example:j.cases?.[i],observed:c.results?.[i]},null,2)),!ok));
        list.append(fold('Test examples · '+examples.length,node('div','',examples),!c.pass||parent.box==='test'));
      }
    }else if(ui.building(j)&&j.status!=='awaiting_test'){
      list.append(info('Sandbox','No completed example run for this attempt.'));
    }
    if(ui.building(j)&&!j.field)list.append(info('Device test','No real-device observation has been recorded for this revision.'));
    if(j.files.length)list.append(title('Files by attempt'));
    const readable=node('div','desk-rows');
    for(const file of [...j.files].reverse()){
      const button=row(file.name,file.intact?number(file.bytes)+' bytes':'File missing or changed',()=>show({page:'file',id:j.id,name:file.name,back:parent}));
      button.disabled=!file.intact;
      readable.append(button);
    }
    list.append(readable);
    return list;
  }
  function activityPage(j){
    const plans=(j.planChecks||[]).filter(c=>c.checkFor===j.id),calls=[...j.calls,...plans];
    return node('section','',valueRow('Model calls',number(calls.length)),valueRow('Recorded tokens',cost(calls)),
      ...j.calls.map(c=>valueRow((people()[c.provider]||queue.labels[c.provider]||c.provider),cost([c])+' tokens')),
      ...plans.map(c=>valueRow('Claude plan check',cost([c])+' tokens')),
      title('Task history'),
      node('ol','desk-timeline',[...j.events].reverse().map(e=>node('li','',secondary(displayTime(e.at)+' · '+e.actor),para(e.note)))));
  }
  function overview(j,parent) {
    const g=index.membership.get(j.id);
    const steps=ui.stages(j),rules=j.currentRules||[];
    const items=steps.map(s=>row(s.name,s.job,()=>details(j,s.id,parent.back),s.line));
    return node('section','',g?row('Goal',g.title,()=>show({page:'goals',id:g.id,back:parent})):null,
      title('Assignment'),para(j.goal||j.title,'desk-copy'),j.acceptance?info('Success criteria',j.acceptance):null,
      title('Handoffs'),node('div','desk-rows',items),
      rules.length?node('div','',title('Applicable instructions'),...rules.map(r=>para(r.text||r))):null,
      j.forecast?.estimates?node('div','',title('Estimate for one attempt'),Object.entries(j.forecast.estimates).map(([k,v])=>valueRow(queue.labels[k]||k,number(v)+' tokens'))):null);
  }
  async function taskPage(page){
    const j=await api('task',{id:page.id});
    j.gates=index.byId.get(j.id)?.gates;
    j.deviceTest=j.status==='verified'&&!!j.field;
    const tabs=node('div','desk-tabs');
    for(const [id,label] of [...(j.kind==='room'?[['discussion','Ideas']]:[]),['overview','Brief'],['activity','Activity'],['proof','Evidence']]){
      const t=btn(label,()=>show({...page,tab:id,box:null}));
      t.setAttribute('aria-pressed',id===page.tab);tabs.append(t);
    }
    const discussionJob=j.kind==='room'&&index.membership.has(j.id);
    const next=discussionJob?'A goal was recorded from this discussion. Open the goal to follow its assignments.':ui.next(j);
    const controls=tools(talk({id:j.id}),btn('Show in Office',()=>locate(j),'desk-minor'));
    if(queue.client?.cmux&&queue.client.cmux!=='unavailable')controls.append(actionButton('Open in cmux',async()=>{
      const response=await api('cmux',{id:j.id},22000);
      if(!response.opened)throw Error(response.reason||'cmux did not acknowledge the task.');
      announce('Task opened in cmux.');
    },'desk-minor','Opening…'));
    if(ui.running(j)||j.status==='queued')controls.append(actionButton('Pause task',()=>change('pause',{id:j.id},'Task paused.'),'desk-minor'));
    const group=j.group;
    const liveGroup=group&&index.jobs.some(task=>task.group?.id===group.id&&(ui.running(task)||task.status==='queued'));
    if(liveGroup)controls.append(actionButton('Pause group',()=>change('pauseRun',{id:group.id},'Remaining steps paused.'),'desk-minor'));
    return node('section','',
      secondary(j.project+' · '+(j.attempt?'Attempt '+j.attempt:'Draft')+' · '+dateOf(j)),
      node('h3','desk-title',ui.title(j)),node('div','desk-status',name(ui.outcome(j)),secondary(ui.owner(j))),
      group?fold('M4 group · Step '+group.position+' of '+group.total,node('div','',
        valueRow('Start deadline',displayTime(group.cutoff)),
        valueRow('Group Claude budget',number(group.claudeBudget)+' tokens'),
        valueRow('GPT review estimate',number(group.estimates?.gpt)+' tokens'),
        para('One attempt per step. Later steps wait for review and testing. Actual usage can differ from estimates.','desk-muted')),liveGroup):null,
      j.reason&&j.status!=='awaiting_test'&&!discussionJob?para(j.reason):null,
      j.status==='awaiting_test'&&j.integrity!==false?proposal(j,page):para(next,'desk-muted'),
      controls,tabs,page.tab==='discussion'?await discussion(j,page):page.tab==='proof'?proof(j,page):page.tab==='activity'?activityPage(j):overview(j,page));
  }
  async function filePage(page) {
    const f=await api('file',{id:page.id,name:page.name});
    let text=f.text;
    if(page.name.endsWith('.json'))try{text=JSON.stringify(JSON.parse(text),null,2)}catch{}
    return node('section','',node('h3','desk-title',page.name),secondary(number(f.bytes)+' bytes'),textFile(text));
  }
  function titleFor(p){
    return ({settings:'Settings',team:'Team',room:'Agent Room',goals:p.id?'Goal':'Goals',project:'Project files',task:'Task details',worker:people()[p.id],file:'Evidence'})[p.page];
  }
  const pages={settings:settingsPage,team:teamPage,room:roomsPage,goals:goalsPage,project:projectPage,task:taskPage,worker:workerPage,file:filePage};
  const linkedTabs={task:'overview',ideas:'discussion',evidence:'proof',activity:'activity'};
  function addressBar(page){
    if(!links)return;
    let path;
    if(page?.page==='goals'&&page.id)path=links.officePath(page.tab==='usage'?'usage':'goal',page.id);
    else if(page?.page==='task')path=links.officePath(Object.keys(linkedTabs).find(key=>linkedTabs[key]===page.tab),page.id);
    else if(page?.page==='worker')path=links.officePath('view',page.id==='local'?'sandbox':page.id);
    else if(page?.page==='file')path=links.officePath('evidence',page.id);
    else if(page)path=links.officePath('view',page.page);
    // Replace instead of pushing every tab or automatic refresh into Back.
    if((path||'/')!==location.pathname+location.search)history.replaceState(null,'',path||'/');
  }
  function openLinked(){
    if(!initialLink||!index||issue)return;
    const target=links.officeTarget(initialLink);initialLink='';
    if(!target||dialog.open)return;
    const {type,value:id}=target;
    if(type==='view'){
      if(id==='space')return;
      if(['team','room','goals','settings'].includes(id))return show({page:id});
      return show({page:'worker',id:id==='sandbox'?'local':id,back:{page:'team'}});
    }
    if(type==='goal'||type==='usage'){
      const goal=index.goals.find(g=>g.id===id);
      if(goal){
        const job=goal.next.id||goal.taskIds.at(-1);
        if(index.byId.has(job))choose('work',job);
        const base={page:'goals',id,back:{page:'goals'}};
        return show(type==='usage'?{...base,tab:'usage',back:base}:base);
      }
    }else{
      const job=index.byId.get(id);
      if(job&&(type!=='ideas'||job.kind==='room')){
        choose('work',id);
        const goal=index.membership.get(id);
        const back=type==='ideas'?{page:'room'}:goal?{page:'goals',id:goal.id,back:{page:'goals'}}:undefined;
        return show({page:'task',id,tab:linkedTabs[type],back});
      }
    }
    addressBar();
    announce('This item is not in the current Office. Check the goal with ChatGPT.',true);
  }
  async function show(page,keep=false){
    if(!keep){initialLink='';addressBar(page)}
    const token=++revision;drawerView=page;const previous=wall.scrollTop;
    const open=keep?[...wall.querySelectorAll('details[open]')].map(f=>f.querySelector('summary').textContent):[];
    const had=keep&&wall.contains(document.activeElement)?document.activeElement.textContent:'';
    heading.textContent=titleFor(page)||'Office';
    back.hidden=!page.back;message.hidden=true;
    dialog.classList.toggle('desk-wide',page.page==='team');
    teamButton.setAttribute('aria-pressed',page.page==='team');
    if(!dialog.open){putAway();dialog.showModal();close.focus({preventScroll:true})}
    if(!keep)wall.replaceChildren(secondary('Reading saved work…'));
    try{
      if(!queue)throw Error(issue||'Waiting for the host.');
      const content=await pages[page.page](page);
      if(token!==revision||!dialog.open)return;
      wall.replaceChildren(content);
      wall.querySelectorAll('details').forEach(d=>{if(open.includes(d.querySelector('summary').textContent))d.open=true});
      wall.scrollTop=keep?previous:0;
      if(!keep&&page.page==='goals'&&page.tab==='usage')wall.querySelector('.desk-usage')?.scrollIntoView({block:'start'});
      if(had)[...wall.querySelectorAll('button,summary')].find(b=>b.textContent===had)?.focus({preventScroll:true});
      if(issue)announce('Showing the last response. '+issue,true);
    }catch(error){
      if(token!==revision||!dialog.open)return;
      if(!keep)wall.replaceChildren(para(error.message),tools(btn('Try again',async()=>{await tick();show(page)},'desk-minor'),settingsLink()));
      else announce(error.message,true);
    }
  }
  return {localState,records,refresh,focus,source,
    headroom:()=>innerWidth<=860?138:92,
    taskButton:g=>g.jobId?btn('Task details',()=>details(index?.byId.get(g.jobId)),'go',{'data-f':g.id+' details'}):null};
})();
