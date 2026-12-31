import {esc,icon,button,count,stamp,percent,line,note,block,author,kinds,tokens,current,duration} from './ui.js';

export const form=(name,body,label,extra='')=>'<form id="'+name+'">'+body+'<p class="form-error" role="alert" hidden></p><div class="form-actions">'+button('dismiss','Cancel')+extra+'<button class="primary">'+esc(label)+'</button></div></form>';
const input=(name,label,value='',size=100,required=true,placeholder='')=>'<label>'+esc(label)+'<input name="'+name+'" '+(required?'required':'')+' maxlength="'+size+'" placeholder="'+esc(placeholder)+'" value="'+esc(value)+'"></label>';
const area=(name,label,value='',size=2000,required=false,rows=3,placeholder='')=>'<label>'+esc(label)+'<textarea name="'+name+'" '+(required?'required':'')+' maxlength="'+size+'" rows="'+rows+'" placeholder="'+esc(placeholder)+'">'+esc(value)+'</textarea></label>';
const select=(name,label,pairs,value)=>'<label>'+esc(label)+'<select name="'+name+'">'+pairs.map(([k,v])=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
const pair=inner=>'<div class="pair">'+inner+'</div>';
export function newBrief(base={}){
  const types=['code','module','research','video','advice','room','replay'].map(k=>[k,kinds[k]]);
  return form('new-task',select('kind','Work type',types,base.kind||'code')+'<p id="role-help"></p>'+
    input('title','Task name',base.title,110,true,'What needs doing?')+
    pair(input('project','Project',base.project||'Orchestrator',70)+input('phase','Phase',base.phase||'build',52))+
    area('goal','Objective',base.goal,4000,true,3,'Describe the smallest useful outcome.')+
    area('acceptance','How to check it',base.acceptance,1700,false,2,'What should a successful result look like?')+
    '<div data-kinds="video">'+input('url','Public YouTube link',base.url,300,false,'https://www.youtube.com/watch?v=…')+'</div>'+
    '<div data-kinds="module">'+area('cases','JSON examples · fn defaults to solve',base.cases?JSON.stringify(base.cases):'',12000,false,3,'[{"args":[1,2],"expected":3}]')+'</div>'+
    '<div data-kinds="module"><details><summary>Reproduce an existing bug first</summary>'+
      area('baseline','Original JavaScript module',base.baseline,16000,false,5,'Paste the current module. Include an example for each exported function.')+
      note('The original must fail an example before a model is called.')+'</details></div>'+
    '<details><summary>Task-only instructions and reference data</summary>'+
      area('constraint','Only for this task',base.constraint,1000,false,2,'Expires with this task.')+
      area('reference','Reference data',base.reference,24000,false,4,'Add only relevant source material. Omit credentials.')+
      '<div data-kinds="module code">'+select('author','Implementation worker',[['claude','Claude Code'],['qwen','Qwen4']],base.author)+'</div></details>'+
    note('Saving a draft does not contact a model.'),'Save draft',button('plan','Plan steps','branch'));
}
export function adjustForm(f){
  const k=f.elements.kind.value;
  const help={code:'Claude Code proposes a change. GPT reviews it. A project-specific test is still required.',
    module:'Claude Code writes a standalone JavaScript module. GPT reviews it and the Mac runs your examples. Set fn on a case to test a named function.',
    research:'Gemini handles research. Results arrive as an unverified report.',
    video:'Gemini checks the public source. Access to frames or audio must be confirmed in the report.',
    advice:'Qwen4 considers a technical blocker on the paired Windows PC.',
    room:'One optional exchange between Gemini and Claude. You decide what to build.',
    replay:'The M4 retests the two reviewed core modules without spending model tokens.'};
  f.querySelector('#role-help').textContent=help[k];
  for(const section of f.querySelectorAll('[data-kinds]')){
    section.hidden=!section.dataset.kinds.split(' ').includes(k);
    for(const control of section.querySelectorAll('input,select,textarea'))control.disabled=section.hidden;
  }
  f.elements.cases.required=k==='module';f.elements.url.required=k==='video';
  if(k==='replay'){
    f.elements.title.value ||= 'Check the installed release';
    f.elements.goal.value ||= 'Rerun scope and scheduling tests and compare the reviewed source hashes.';
  }
}
export function approve(j){
  const who={...author,gpt:'GPT review'};
  return form('approval','<h3>'+esc(j.title)+'</h3>'+note(j.goal)+
    (j.acceptance?block('Acceptance',note(j.acceptance)):'')+
    block('Instructions for this attempt',note(j.constraint||'No task-only instruction.')+(j.currentRules||[]).map(r=>note(r.scope+' · '+r.text)).join(''))+
    (j.reference?'<details><summary>Reference data · '+count(j.reference.length)+' characters</summary><pre>'+esc(j.reference)+'</pre></details>':'')+
    (j.baseline?'<details><summary>Check original code first</summary><pre>'+esc(j.baseline)+'</pre></details>'+note('If no issue reproduces, the worker will not start.'):'')+
    (j.url?note(j.url):'')+(j.cases?'<details><summary>'+j.cases.length+' test cases</summary><pre>'+esc(JSON.stringify(j.cases,null,2))+'</pre></details>':'')+
    (j.forecast?.resumeFrom?block('Reuse saved work',note(j.forecast.resumeFrom==='checking'?'Only the sandbox will run again. The candidate and independent review match.':'Only GPT review and any remaining checks will run. The writer will not repeat its work.')+line('Saved revision',j.sha.slice(0,12))):'')+
    block('Estimated usage',j.author==='local'||j.forecast?.total===0?note('Local execution only. No model call.'):
      Object.entries(j.forecast?.estimates||{}).map(([k,n])=>line(who[k]||k,'~'+count(n)+' tokens')).join('')+
        (j.forecast?.claude?.probeEstimate?line('Limit check','~'+count(j.forecast.claude.probeEstimate)+' tokens'):'')+
        (j.forecast?.claude?note(j.forecast.claude.reason):'')+
        (j.forecast?.claude?.nextAt?line('Recheck after',stamp(j.forecast.claude.nextAt)):'')+note('Only the approved brief and relevant source material go to these workers.'))+
    (j.attempt?area('retry','What assumption will you test differently?','',600,true,2)+note('This is the final attempt for this task.'):'')+
    '<input type="hidden" name="taskId" value="'+esc(j.id)+'"><input type="hidden" name="expected" value="'+j.updated+'"><input type="hidden" name="approval" value="'+esc(j.forecast?.approval||'')+'">',
    'Approve one attempt');
}
export function newRule(j) {
  const scopes=[['phase','This project phase'],['project','Entire project'],['global','Every project']];
  if(j?.status==='draft'||j?.status==='paused')scopes.unshift(['task','Selected task only']);
  return form('rule-create',area('text','Instruction','',600,true,2,'For example, use mock data for the prototype.')+
    select('scope','Applies to',scopes,scopes[0][0])+
    '<div id="scope-info"></div>'+
    '<label>Expires at<input name="until" type="datetime-local"></label>'+
    '<label class="checkbox"><input type="checkbox" name="permanent">Keep until I revoke it</label>'+
    note('Expired instructions disappear from new briefs. Changing an approved brief pauses dispatch until you review it again.'),'Save instruction');
}
export function scopeDetails(scope,j){
  if(scope==='global')return note('This affects every project.');
  if(scope==='task')return note(j.title);
  return input('project','Project',j?.project||'Orchestrator',70)+(scope==='phase'?input('phase','Phase',j?.phase||'prototype',52):'');
}
export function rules({rules,at}){
  return note('Only instructions you add here carry across tasks. Research and handoff reports stay separate.')+
    (rules.length?rules.slice().reverse().map(r=>block([r.scope,r.project,r.phase].filter(Boolean).join(' · '),
      '<p>'+esc(r.text)+'</p>'+note(r.revoked?'Revoked':!current(r,at)?'Expired':r.expiresAt?'Expires '+stamp(r.expiresAt):'Until revoked')+
      (current(r,at)?button('revoke','Revoke','','plain danger','data-rule="'+r.id+'"'):'')
    )).join(''):block('No saved instructions',note('A temporary constraint belongs in the task brief.')))+
    button('new-rule','Add instruction','plus','primary');
}
export function devices(s) {
  const {host,air,windows:pc,desktop}=s.devices;
  const description=(d,name,img,live)=>'<div class="device-line">'+icon(img,25)+'<div><h3>'+esc(name)+'</h3><p>'+esc(d.cpu)+' · '+esc(d.ram)+' GB · Node '+esc(d.node)+'</p></div><span class="'+(live?'ready':'muted')+'">'+(live?'Online':'Offline')+'</span></div>';
  const benchmark=pc?.benchmark;
  const connection=pc?.connected?(pc.qwen?'Ready':'Loading'):desktop?'Offline':'Unpaired';
  const pcLine='<div class="device-line">'+icon('pc',25)+'<div><h3>Windows desktop</h3><p>'+esc(pc?.cpu||'Ryzen 7 5800X')+' · '+esc(pc?.gpu||'RTX 3080 10 GB')+' · '+esc(pc?.ram||32)+' GB</p></div><span class="'+(pc?.qwen&&pc?.connected?'ready':'muted')+'">'+connection+'</span></div>';
  return description(host,s.role==='host'?'M4 desktop':'This Mac','server',true)+line('Installed build',host.build||'Earlier build')+line('Started',stamp(s.started))+
    (air?description(air,'MacBook Air','laptop',air.connected)+line('Last heartbeat',stamp(air.at)):'')+
    pcLine+(benchmark?.latencyMs?block('Local benchmark',line('Qwen4 35B A3B',benchmark.tokensPerSecond?benchmark.tokensPerSecond+' tokens/s':'Rate unknown')+
      line('Sample time',duration(benchmark.latencyMs))+line('Free memory',count(benchmark.availableGB)+' GiB')+
      line('Free GPU memory',count(benchmark.gpuFreeMB)+' MiB')):'')+
    (s.role==='host'&&s.version>=2?(desktop?line('Public ID',desktop.fingerprint.slice(0,12))+line('Valid until',stamp(desktop.expires))+
      button('unpair-pc','Disconnect PC','close','plain danger'):button('pair-pc','Pair Windows','plus')):'')+
    (s.role==='host'&&host.installed?block('Desktop sign-ins',
      line('Claude Code',host.claude?'Max connected':host.installed.claude?'Check Max sign-in':'Not installed')+
      line('ChatGPT',host.review?'Connected':'Check sign-in')+
      line('Gemini',host.gemini?'Connected':host.installed.gemini?'Check sign-in':'Not installed')+
      (!host.gemini||!host.claude?note('On the M4, open Connect Office Workers in your Applications folder to use the desktop while the Air sleeps.') :'')):'')+
    block('On this Mac',line('Agent Office inbox',s.client?.inbox?'Linked':'Unavailable')+line('cmux',({verified:'Opened a task',installed:'Installed',unavailable:'Unavailable'})[s.client?.cmux]||'Unchecked'))+
    note('The desktop keeps the queue. Jobs that need an offline worker wait for that worker or your reassignment.')+
    button('check','Recheck devices','refresh');
}
export function pairPC() {
  return form('pair-desktop',note('Extract the Qwen Windows kit on the PC and open Start Qwen.cmd. Copy only office-pc.pem to this Mac.')+
    '<label>Public certificate<input type="file" name="publicFile" accept=".pem" required></label>'+
    '<div hidden id="fingerprint">'+note('Compare all eight groups with the PC before pairing.')+'<code class="digest"></code></div>'+
    note('The PC can receive and return approved Qwen assignments only.'),'Pair this PC');
}
export function agents(s){
  const roles=[['review','route','ChatGPT','Your point of contact. Codex reads the office and independently reviews candidates.'],
    ['claude','code','Claude Code','Writes one candidate at a time with no subagents. Claude Max sign-in is required.'],
    ['gemini','gemini','Gemini','Research and video requests through Antigravity. Direct video access depends on the source.'],
    ['qwen','chip','Qwen4 35B A3B','Technical alternatives on the paired Windows machine. No cloud fallback.']];
  return roles.map(([key,glyph,name,desc])=>{
    const route=s.devices.providers[key],held=s.devices.disabled?.includes(key);
    const provider=key==='review'?'gpt':key;
    const totals=s.totals[provider];
    const latest=s.calls.find(c=>c.provider===provider&&c.job);
    const recent=latest&&s.jobs.find(j=>j.id===latest.job);
    const busy=s.running&&s.jobs.find(j=>j.id===s.running.id);
    const active=busy&&(busy.status==='reviewing'?key==='review':busy.author===key&&busy.status!=='checking');
    return '<section class="agent-line"><div>'+icon(glyph,23)+'<h3>'+esc(name)+'</h3><span class="'+(route?'ready':'muted')+'">'+(held?'Paused':route?(route==='air'?'Air':route==='windows'?'Windows':s.role==='host'?'M4 host':'This Mac'):'Offline')+'</span></div>'+note(desc)+
      (totals?note('24h · '+totals.calls+' calls · '+count(totals.tokens)+(totals.unknown?' + unknown':'')+' tokens'):'')+
      (active?note('Current task · '+busy.title):'')+
      '<div class="worker-controls">'+(recent?button('last-job','Last task','arrow','subtle','data-job="'+esc(recent.id)+'"'):'')+
      button('worker-state',held?'Resume assignments':'Pause assignments',held?'play':'pause','subtle','data-provider="'+key+'" data-enabled="'+!!held+'"')+'</div></section>';
  }).join('')+button('check','Recheck connections','refresh')+button('discuss','Start a room draft','message')+
    block('Source handoffs',note('You can add a report from another app. It stays separate from instructions and is searchable by ChatGPT.')+
      button('handoff','Add a source report','report'));
}
export function handoff(){
  const sources=['ChatGPT','Dot','Claude Code','Cowork','Duet','Gemini','Muse','Grok','Qwen','Other'];
  return form('handoff',select('source','Source label',sources.map(v=>[v,v]),'ChatGPT')+
    input('title','Report name','',110)+input('project','Project','Orchestrator',70)+
    area('content','Report','',24000,true,7,'Paste a relevant excerpt. Leave out passwords, keys and personal account data.')+
    note('A source label records where you got the material. It does not establish a live connection.'),'Save report');
}
export function usage(s){
  const b=s.budget,q=b.quota,w=q?.windows||{};
  const meter=(name,item)=>{
    if(!item||item.resetsAt<=s.at)return line(name,'Refresh required');
    const pct=Math.round(item.utilization*100);
    return '<div class="meter">'+line(name,pct+'% used')+'<meter value="'+pct+'" min="0" max="100" high="80" optimum="0"></meter>'+note('Resets '+stamp(item.resetsAt))+'</div>';
  };
  const limits=meter('Five-hour session',w.five_hour)+meter('Weekly',w.seven_day);
  const totals=Object.entries(s.totals).map(([k,t])=>line((author[k]||k)+' · '+t.calls+' calls',count(t.tokens)+(t.unknown?' + unknown':'')+' tokens')).join('');
  return block('Claude Max',limits+note(b.reason)+(q?note('Last reading '+stamp(q.observedAt)):'')+
    button('refresh','Check limits','refresh')+note('This check uses one small Claude turn.'))+
    block('Local Claude budget',line('Counted this window',count(b.spent)+' tokens')+line('In progress',count(b.reserved-(b.uncertain||0)))+
      (b.uncertain?line('Estimated without receipts',count(b.uncertain)):'')+
      line('Current pace',b.stale?'Last reading expired':percent(b.pace))+line('Local cap',count(b.cap)+' tokens')+
      note('The cap is a planning limit. Actual Max availability comes from Claude. New requests stop before the last 15 minutes, at 80% session usage or at 90% weekly usage.'))+
    block('Recorded in the last 24 hours',totals+note('Includes input, cached input and output from worker calls. Your own conversation is separate.'));
}
export function receipts(j){
  return j.calls.map(c=>block(c.model||c.provider,line('Recorded',stamp(c.at))+
    (tokens(c)==null&&c.status!=='pending'?note('No complete receipt. Actual usage is unknown.'+(c.estimatedTokens?' Reserved estimate · '+count(c.estimatedTokens)+' tokens.':'')):c.status==='pending'?note('Awaiting a usage receipt.'):'')+line('Input',count(c.inputTokens))+
    line('Read from cache',count(Object.hasOwn(c,'cacheRead')?c.cacheRead:0))+line('Written to cache',count(Object.hasOwn(c,'cacheWrite')?c.cacheWrite:0))+line('Output',count(c.outputTokens))+line('Total tokens',count(tokens(c)))+
    (c.durationMs?line('Elapsed',duration(c.durationMs)):''))).join('');
}
export function planner() {
  return form('plan-project',input('project','Project','Orchestrator',70)+area('goal','Overall goal','',1400,true,2)+
    area('steps','One self-contained coding step per line','',16000,true,5,'Load the saved preferences\\nValidate the selected theme\\nTest the settings screen')+
    '<label>Claude tokens per group<input type="number" name="capacity" min="1" max="50000" value="50000" required></label>'+
    note('Preview an ordered split. You can then save the individual drafts without starting any work.'),'Estimate groups');
}
