import { el,icon,esc,author,active,time,update,symbol } from './ui.js';
import { fly,pan } from './valley.js';

export function stages(j) {
  const files=j.files||[],n=j.attempt+'-';
  const file=key=>files.find(f=>f.name===n+key)?.name;
  const step=(key,name,glyph,label,text,status='waiting',evidence,detail)=>({key,name,glyph,label,text,status,evidence,detail});
  const signed=j.approvedAt||j.attempt>0;
  const code=['module','code','scope','pacing'].includes(j.kind);
  const done=j.status==='verified',baseline=j.baseline&&!j.attempt&&j.status==='checking';
  const failed=['blocked','superseded','needs_brief'].includes(j.status);
  const checks=Array.isArray(j.checks)?j.checks:[j.checks].filter(Boolean);
  const receipt=j.reviewSha&&j.reviewSha===j.sha;
  const writer=j.calls?.find(c=>c.provider===j.author);
  const worker=author[j.author]||j.author;
  const result=[];
  const request=step('brief','Request','message',signed?'Approved':'Objective',j.title,signed?'approved':'draft',file('brief.json'),j.goal);
  const lead=step('lead','ChatGPT','route','Coordinator',j.kind==='room'?'Compare two perspectives':j.kind==='replay'?'Check the release':code?'Assign and verify':'Route the brief',active.includes(j.status)?'active':signed?'approved':'draft',null,j.reason);
  if(code){
    const wrote=!!j.sourceName;
    result.push(step('author',worker,j.author==='qwen'?'chip':'code','Implementation',wrote?(j.attempt>1?'Revision '+j.attempt:'Candidate ready'):j.status==='writing'?'Writing':j.status==='needs_brief'?'Skipped':failed?'Blocked':'Waiting',
      wrote?'approved':j.status==='writing'?'active':failed?'blocked':'waiting',j.sourceName,
      wrote?'The writer returned '+j.sourceName+'. This is an implementation claim.':j.reason));
    const accepted=receipt&&j.review?.verdict==='accept'&&!j.review.critical?.length;
    result.push(step('review','GPT review','review','Due diligence',accepted?'Accepted':receipt?'Revise':j.status==='reviewing'?'Reviewing':failed&&wrote?'Blocked':'Waiting',
      accepted?'approved':receipt||failed&&wrote?'blocked':j.status==='reviewing'?'active':'waiting',file('review.json'),j.review?.reason));
    const testFile=j.kind==='code'?file('proposal-test-'+j.proposalRuns+'.json'):file('sandbox.json');
    const prepare=j.proposalTest?.cases?.length;
    const next=prepare?'Run '+prepare+' checks':j.proposalTest?.error?'Check format':'Add examples';
    result.push(step('test','Sandbox','sandbox','Runtime',done?(j.checks.match?j.checks.match.length+' tests passed':'14 tests passed'):baseline?'Reproducing':j.status==='checking'?'Testing':j.status==='needs_brief'?'Check example':failed&&accepted?'Check failed':j.status==='awaiting_test'?j.checks?.pass===false?'Test failed':next:'Waiting',
      done?'verified':j.status==='checking'?'active':(failed&&accepted||j.checks?.pass===false)?'blocked':'waiting',testFile,j.checks?.note||j.proposalTest?.error||(j.status==='awaiting_test'?prepare?'Independent examples are ready. Choose Review checks to run them.':'Ask ChatGPT for independent examples for this function.':null)));
  }else if(j.kind==='handoff'){
    request.name='Shared source';lead.text='Review the handoff';
    result.push(step('specialist',j.source,'report','Reference data','Report saved','reported','source.txt',j.reason));
  }else if(j.kind==='replay'){
    for(const [i,name] of ['Instructions','Usage limits'].entries()){
      const c=checks[i];const ok=c?.pass&&done;
      result.push(step('suite'+i,name,i?'gauge':'layers','Sandbox',ok?'14 tests passed':failed?'Check failed':j.status==='checking'?'Testing':'Waiting',
        ok?'verified':failed?'blocked':j.status==='checking'?'active':'waiting',file('replay.json'),c?.note||j.reason));
    }
  }else if(j.kind==='room'){
    for(const [i,key,name,glyph,what] of [[0,'idea.txt','Gemini','gemini','First idea'],[1,'counterpoint.txt','Claude Code','code','Counterpoint'],[2,'discussion.txt','Gemini','gemini','Synthesis']]){
      result.push(step('room'+i,name,glyph,what,file(key)?'Reported':'Waiting',file(key)?'reported':'waiting',file(key)));
    }
  }else {
    const reported=j.status==='reported';
    result.push(step('specialist',worker,j.author==='gemini'?'gemini':'chip',j.kind==='video'?'Video access':j.kind==='advice'?'Local advice':'Research',
      reported?'Findings ready':failed?'Blocked':j.status==='researching'?'Researching':'Waiting',reported?'reported':failed?'blocked':j.status==='researching'?'active':'waiting',
      file('findings.txt')||files.find(f=>f.name==='transcript-notes.txt')?.name,j.reason));
  }
  return {request,lead,result,writer};
}
const field=el('field'),map=el('map');
let zoom=1,x=0,y=0,drag=null,stageId=null,tapLock=false;
function transform(){
  const portrait=field.clientWidth<585&&field.clientHeight>=field.clientWidth*.95;
  map.classList.toggle('portrait',portrait);
  const ratio=portrait?Math.min(1.19,(field.clientWidth-25)/344,(field.clientHeight-12)/map.offsetHeight):
    Math.min(1.22,(field.clientWidth-32)/676,(field.clientHeight-16)/516);
  map.style.setProperty('--scale',Math.max(.28,ratio)*zoom);
  map.style.setProperty('--pan-x',x+'px');map.style.setProperty('--pan-y',y+'px');
  el('zoom').textContent=Math.round(zoom*100)+'%';
}
export function scale(action) {
  if(action==='fit'){zoom=1;x=y=0;pan(0)}
  if(action==='minus')zoom=Math.max(.6,zoom-.1);
  if(action==='plus')zoom=Math.min(1.85,zoom+.1);
  transform();
}
new ResizeObserver(transform).observe(field);
field.addEventListener('pointerdown',e=>{
  if(e.target.closest('button')||e.button!==0)return;
  drag={x:e.clientX-x,y:e.clientY-y,id:e.pointerId};
  field.setPointerCapture(e.pointerId);field.classList.add('drag');
});
field.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  const clamp=(amount,limit)=>Math.min(limit,Math.max(-limit,amount));
  x=clamp(e.clientX-drag.x,field.clientWidth*.42);y=clamp(e.clientY-drag.y,field.clientHeight*.42);
  pan(-x/140);transform();
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])field.addEventListener(evt,()=>{drag=null;field.classList.remove('drag')});
function vertex(d,cls) {
  const body='<span class="vertex-header">'+icon(d.glyph,cls==='lead'?24:21)+'<strong>'+esc(d.name)+'</strong></span>';
  const subtitle='<span class="vertex-meta">'+esc(d.label)+'</span>';
  const foot='<span class="vertex-result">'+(d.status==='waiting'?'':icon(d.status==='approved'?'check':symbol(d.status),15))+esc(d.text)+'</span>';
  const content=cls==='request'?'<span class="vertex-meta">'+icon(d.glyph,15)+esc(d.name)+'</span><strong>'+esc(d.text)+'</strong>':
    cls==='lead'?body+'<span class="vertex-meta">'+esc(d.text)+'</span>':body+subtitle+foot;
  return '<button type="button" data-node="'+d.key+'" class="vertex '+cls+' '+d.status+'" aria-pressed="false"><span class="face">'+content+'</span></button>';
}
function graph(j){
  const {request,lead,result}=stages(j),n=result.length;
  const positions=n===3?[111,338,565]:n===2?[221,455]:[338];
  const min=positions[0],max=positions.at(-1),path=n===1?'M338 300V383':
    'M338 300V341 M'+min+' 383V353Q'+min+' 341 '+(min+12)+' 341H'+(max-12)+'Q'+max+' 341 '+max+' 353V383'+(n===3?' M338 341V383':'');
  const links='<svg class="wires" viewBox="0 0 676 516" aria-hidden="true"><path d="M338 112V182 '+path+'"/>'+
    [112,182,300].map(cy=>'<circle cx="338" cy="'+cy+'" r="3.8"/>').join('')+positions.map(cx=>'<circle cx="'+cx+'" cy="383" r="3.8"/>').join('')+'</svg>';
  const rowEnd=313+(n-1)*93;
  const stem='<svg class="wires stem" viewBox="0 0 344 '+(rowEnd+45)+'" aria-hidden="true">'+
    '<path d="M172 93V132 M172 223V237Q172 249 160 249H34Q22 249 22 261V'+(rowEnd-12)+'Q22 '+rowEnd+' 34 '+rowEnd+'H46'+
    result.slice(1).map((_,i)=>'M22 '+(313+i*93)+'H46').join('')+'"/>'+
    [93,132,223].map(cy=>'<circle cx="172" cy="'+cy+'" r="3.5"/>').join('')+
    result.map((_,i)=>'<circle cx="46" cy="'+(313+i*93)+'" r="3.5"/>').join('')+'</svg>';
  return links+stem+vertex(request,'request')+vertex(lead,'lead')+'<div class="children n'+n+'">'+result.map(stage=>vertex(stage,'worker')).join('')+'</div>';
}
export function draw(j,index,selected){
  const changed=stageId!==j?.id;
  if(changed){fly(Math.max(0,index),stageId===null);scale('fit');stageId=j?.id}
  update(map,j?graph(j):'');
  for(const b of map.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.node===selected));
  if(changed&&j&&!matchMedia('(prefers-reduced-motion: reduce)').matches)map.animate([{opacity:.52,filter:'blur(2px)'},{opacity:1,filter:'blur(0)'}],{duration:365,easing:'cubic-bezier(.2,.85,.2,1)'});
  transform();
}
export function timeline(j) {
  if(!j)return '';
  return '<section><h2>Timeline</h2><p>'+esc(j.title)+'</p><ol>'+j.events.map(e=>'<li><time>'+time(e.at)+'</time><div><strong>'+esc(e.actor)+'</strong><p>'+esc(e.note)+'</p></div></li>').join('')+'</ol></section>';
}
