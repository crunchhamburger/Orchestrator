import { el,icon,esc,state,labels,active,button,block,kinds,line,note,stamp,time,duration,count,tokens,author,update,displayEvidence } from './ui.js';
import { stages } from './map.js';

const cost=c=>tokens(c)==null?'Unreported':count(tokens(c))+' tokens';
const shortHash=s=>s?.slice(0,12);
function evidenceLink(f) {
  if(!f)return '';
  const title=displayEvidence(f.name);
  const kind=f.name.endsWith('.mjs')?'code':f.name.endsWith('.json')?'file':'report';
  return '<button class="file-link" data-file="'+esc(f.name)+'" '+(!f.intact?'disabled':'')+'>'+icon(kind)+
    '<span><b>'+esc(title)+'</b><small>'+esc(f.name)+(f.intact?' · '+count(f.bytes)+' B':' · Changed')+'</small></span>'+icon('right',15)+'</button>';
}
function overview(j,node) {
  const {request,lead,result}=stages(j);
  const current=[request,lead,...result].find(s=>s.key===node);
  const proof=j.files.find(f=>f.name===(current?.evidence||(j.kind==='code'?j.attempt+'-proposal-test-'+j.proposalRuns+'.json':j.attempt+'-sandbox.json')));
  let main='';
  if(current) {
    main+=block(current.name,'<div class="node-caption">'+icon(current.glyph,18)+esc(current.label)+'</div>'+
      note(current.detail||current.text)+(current.evidence?evidenceLink(proof):''));
  }else{
    main+=block('Objective',j.goal.length<110?note(j.goal):'<p class="summary-goal">'+esc(j.goal)+'</p><button class="subtle" data-tab="brief">Read full brief '+icon('right',14)+'</button>');
    const test=j.status==='verified'&&j.checks?.match?count(j.checks.match.length)+' of '+count(j.checks.match.length)+' examples passed in the sandbox.':j.reason;
    main+=block(j.status==='verified'?'Verification':j.status==='reported'?'Handoff':'Current step',
      '<p class="reason">'+esc(test)+'</p>'+
      (j.review?'<div class="byline">'+icon('review',15)+'GPT review · '+esc(j.review.verdict==='accept'?'Accepted':j.review.verdict)+'</div>':'')+
      (j.sha?'<button class="hash" data-action="proof" title="Show revision evidence">'+icon('code',14)+shortHash(j.sha)+icon('right',13)+'</button>':''));
  }
  if(j.status==='awaiting_test')main+=block('Sandbox',note(j.proposalTest?.error||
    (j.checks?.match&&!j.checks.pass?'Read the failed examples with ChatGPT before retrying.':
      j.proposalTest?.cases?.length?'Independent examples are ready. The local test uses no model tokens.':'Ask ChatGPT to supply independent examples for the accepted function.')));
  if(j.status==='reported'){
    const report=j.files.find(f=>/(findings|transcript-notes|discussion|source)\.txt$/.test(f.name));
    if(report&&report!==proof)main+=evidenceLink(report);
    main+=note('This report has not been independently verified.');
    if(report&&report.intact)main+=button('reference','Use as a reference','file','subtle','data-reference="'+esc(report.name)+'"');
  }
  if(j.baselineCheck)main+=block('Original behavior',note(j.baselineCheck.match?
    j.baselineCheck.match.filter(v=>v===false).length+' of '+j.baselineCheck.match.length+' examples failed before the change.':j.baselineCheck.note)+
    '<button class="subtle" data-file="baseline.json">View reproduction '+icon('right',14)+'</button>');
  if(j.field&&j.integrity!==false)main+=block('Device test',note(j.field.observation)+
    '<div class="byline">'+icon('laptop',15)+esc(stamp(j.field.at))+'</div>'+
    '<button class="subtle" data-file="'+esc(j.field.file)+'">View device evidence '+icon('right',14)+'</button>');
  else if(j.status==='verified'&&['module','code'].includes(j.kind))main+=block('Device test',note('Sandbox examples passed. No separate application test is recorded.'));
  if(j.status==='blocked'&&j.attempt>=2&&!j.replacement)main+=block('Stopped after two attempts',note('Check the shared assumption before preparing a revised brief.'));
  if(j.replacement)main+=button('replacement','Open the replacement','arrow','plain');
  if(j.forecast&&j.attempt<2){
    main+=block('Next attempt',Object.entries(j.forecast.estimates).map(([k,v])=>line(author[k]||k,'~'+count(v)+' tokens')).join('')+
      (j.forecast.claude?note(j.forecast.claude.reason):'')+
      (j.forecast.claude?.nextAt?line('Recheck after',stamp(j.forecast.claude.nextAt)):'')+
      (j.forecast.claude?.probeEstimate?line('Limit check','~'+count(j.forecast.claude.probeEstimate)+' tokens'):'')+
      (j.forecast.resumeFrom?note(j.forecast.resumeFrom==='checking'?'Sandbox only. No additional model calls.':'The saved candidate goes directly to independent review.'):
        note(j.forecast.total?'Estimates include input and likely output. Provider limits are checked separately.':'Local check. No additional model calls.')));
  }
  if(j.calls.length) {
    const totals=new Map();
    for(const c of j.calls) {
      const k=author[c.provider]||c.provider;
      if(tokens(c)==null||totals.get(k)===null)totals.set(k,null);else totals.set(k,(totals.get(k)||0)+tokens(c));
    }
    main+=block('Usage',Array.from(totals,([k,n])=>line(k,n==null?'Unreported':count(n)+' tokens')).join('')+
      (j.estimate?line('Claude estimate',count(j.estimate.tokens)+' tokens'):'')+
      line('Attempts',j.attempt+' of 2')+'<button class="subtle" data-action="receipt">View usage by call '+icon('right',14)+'</button>');
  }
  if(j.review&&current?.key!=='review')main+=block('Reviewer notes',note(j.review.reason));
  if(!j.calls.length)main+=block('Run details',line('Assigned to',author[j.author])+line('Attempts',j.attempt+' of 2')+line('Created',stamp(j.created)));
  return main;
}
function proof(j) {
  const attempts=[...new Set(j.files.map(f=>f.name.match(/^\d+(?=-)/)?.[0]||''))].sort().reverse();
  return (j.integrity===false?'<p class="error">'+esc(j.reason)+'</p>':'')+
    (j.sha?block('Candidate SHA-256','<code class="digest">'+esc(j.sha)+'</code>'+line('Review matches',j.reviewSha===j.sha?'Yes':'No')+line('Test matches',j.status==='verified'&&j.checks?.sha===(j.kind==='code'?j.proposalTest?.sourceSha:j.sha)?j.kind==='code'?'Extracted function':'Yes':'Unconfirmed')):'')+
    (j.kind==='module'&&j.status==='verified'?button('export','Save verified source','folder','plain full'):'')+
    (attempts.length?attempts.map(n=>block(n?'Attempt '+n:'Source material',j.files.filter(f=>(f.name.match(/^\d+(?=-)/)?.[0]||'')===n).map(evidenceLink).join(''))).join(''):note('Files will appear as each step finishes.'));
}
function brief(j){
  return block('Task',line('Project',j.project)+line('Phase',j.phase)+line('Worker',author[j.author])+line('Task ID',j.id))+
    block('Objective',note(j.goal))+(j.acceptance?block('Acceptance',note(j.acceptance)):'')+
    (j.constraint?block('Only this task',note(j.constraint)):'')+
    block('Matching instructions now',j.currentRules?.length?j.currentRules.map(r=>note(r.scope+' · '+r.text)).join(''):note('No standing instruction applies.'))+
    (j.url?block('Source',note(j.url)):'')+(j.reference?block('Reference data','<pre>'+esc(j.reference)+'</pre>'):'')+
    (j.baseline?block('Original module','<pre>'+esc(j.baseline)+'</pre>'):'')+
    (j.cases?block('Test cases','<pre>'+esc(JSON.stringify(j.cases,null,2))+'</pre>'):'')+
    (j.brief?block('Original assignment','<pre>'+esc(j.brief)+'</pre>'):'');
}
export function inspector(j,tab,node,client){
  for(const button of el('tabs').querySelectorAll('[role="tab"]'))button.setAttribute('aria-selected',String(button.dataset.tab===tab));
  const title=j?.title||'Choose a task';
  update(el('inspector-head'),'<div class="row">'+(j?state(j.status):'')+'<button type="button" aria-label="Hide task details" title="Hide task details" class="square" data-action="details">'+icon('close')+'</button></div><h1>'+esc(title)+'</h1>'+
    (j?'<p class="caption">'+esc(kinds[j.kind])+'<span>·</span>'+stamp(j.created)+'</p>':''));
  update(el('inspector-body'),!j?note('Select a task to inspect its brief and proof.'):tab==='summary'?overview(j,node):tab==='proof'?proof(j):brief(j));
  let actions='';
  if(j){
    const canStart=['draft','blocked','paused'].includes(j.status)&&j.attempt<2&&j.integrity!==false;
    const canReassign=canStart&&['module','code'].includes(j.kind);
    const ongoing=active.includes(j.status);
    const canStop=ongoing||canStart||j.status==='awaiting_test';
    if(j.status==='awaiting_test'&&j.integrity!==false&&j.proposalTest?.cases?.length&&!j.checks?.match)
      actions+=button('review-checks','Review checks','sandbox','primary');
    if(canStart)actions+=button('approve',j.attempt?'Review retry':'Review and approve','play','primary');
    if(ongoing||canReassign||canStop)actions+='<div class="action-row">'+(ongoing?button('pause','Pause','pause'):'')+(canReassign?button('reassign','Reassign','refresh'):'')+(canStop?button('stop','Stop','stop','plain danger'):'')+'</div>';
    if(j.status==='needs_brief'||j.status==='blocked'&&j.attempt>=2&&!j.replacement)actions+=button('revise','Revise brief','message');
    if(client?.cmux!=='unavailable')actions+=button('cmux','Open in cmux','terminal','plain full');
    actions+=button('timeline','View timeline','list','plain mobile-timeline');
  }
  update(el('actions'),actions);
}
