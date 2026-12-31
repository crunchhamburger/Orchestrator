'use strict';
/* Real sessions. One answer of the office at /api/state in, records out.
 It only reads what it is given: no request, no timer, nothing is started, approved or sent. The sample office never uses it.

 States, from the office's own `status` and `proof`. The first line that fits counts:
   status needs    -> Needs you
   status working  -> Working
   proof failed    -> Check failed
   proof unproven  -> Not proved
   proof proved    -> Proved        only the office says this, it is never worked out here
   proof reviewed  -> Finished      you accepted it without proof, and the facts say so
   status finished -> Finished
   anything else   -> Waiting       such as quiet: the log stops and does not say that it finished

 Whose word it is, as in docs/data.md of the office: "It says" and "It asks" are the agent's own word, "You wrote" is yours,
 and "The log shows" is the log. Words from a log stand in “ ”, and marks inside them are changed, so that no log can
 write a sentence that looks like one of ours. */

// Rows of boxes under the main one, six at most in a row. Row 0 is the height of the main box, for a job that has none.
function placeBoxes(rows,from=1){
 const LEVEL=[[1.8,-.4],[-.5,-.8],[-2.95,-1.2]];
 rows.forEach((row,r)=>{const n=row.length,[y,z]=LEVEL[from+r],gap=n<2?0:Math.min(3.3,(n>5?13:11.6)/(n-1)),w=n<2?SUB[0]:Math.min(SUB[0],Math.round(gap*100-30)/100);
  row.forEach((b,k)=>{b.p=[(k-(n-1)/2)*gap,y,z];b.s=[w,SUB[1],SUB[2]]})});
 return rows.flat()}

function fromOffice(state){
 const MOST=160,SILENT='The log does not say.',UNTITLED='No task text',MONTH='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
 /* ---------- safe pieces: whatever is missing or odd becomes empty ---------- */
 const obj=v=>v&&typeof v==='object'?v:{},arr=v=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[],num=v=>Number.isFinite(v)?v:0,time=t=>num(t)>0&&t<864e13?t:0;
 // One line of plain text: no colour codes, nothing that controls, hides or turns text around, no towers of accents
 const plain=(v,max=MOST)=>{const s=(typeof v==='string'?v:Number.isFinite(v)?String(v):'').slice(0,4000).replace(/\u001b\[[\d;]*[A-Za-z]/g,'').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu,' ').replace(/[\p{Cf}\p{Cs}\p{Co}\p{DI}]/gu,'').replace(/(\p{M}{2})\p{M}+/gu,'$1').replace(/\s+/g,' ').trim(),c=[...s];
  if(c.length<=max)return s;const head=c.slice(0,max-1).join(''),k=head.lastIndexOf(' ');
  return(c[max-1]===' '||k<head.length/2?head:head.slice(0,k)).replace(/[\s,;:.…(“"'-]+$/,'')+'…'};
 const quote=(v,max)=>{const s=plain(v,max).replace(/[“”„‟]/g,'"');return s&&'“'+s+'”'};
 /* A command in quotes, for a sentence. When it is too long and goes to a folder first, only the last part of that folder is named,
  after the command: “npm test” in web. With a ";" or "||" something also runs when the folder is not there, so that is all it says:
  “npm test” after “cd …/web”. When it failed, the folder may be the reason, so it stays in front: “cd …/web && npm test”.
  The office writes a new line after the folder as ";". What is not surely such a folder stays as it is. */
 const GOES=/^(In the background: )?cd (?:(?:-[LPe]+|--) )*(?!-\S)((?:"(?:[^"\\]|\\.)*"|'[^']*'|`[^`]*`|\$\([^()]*\)|\\.|[^\s"'`\\;&|<>()])+)(?: ?\d?>>? ?&?[\w\/.-]+(?![\w\/.-]))*( \|\| (?:exit|return)(?: (?:\d+|\$\?))?)? ?(&&|;) ?/;
 // No name for a folder that only the shell knows: `…`, $(…), ${…:-…} or ..
 const tail=f=>{const n=f.replace(/\\(.)/g,'$1').replace(/["']/g,'').split('/').filter(Boolean).at(-1)||'';return/[`(]|\$\{(?!\w+\})/.test(f)||/^[.~-]*$/.test(n)?'':n};
 const deed=(v,max,failed)=>{const all=plain(v,400);let s=all,to=null,m;if([...all].length>max)for(let n=0;n<(failed?1:4)&&(m=s.match(GOES))&&!/^…?$/.test(s.slice(m[0].length));n++){to=m;s=(m[1]||'')+s.slice(m[0].length)}
  if(!to)return quote(all,max);const [,,dir,stops,by]=to,n=tail(dir),goes='cd '+(dir===n?'':n?'…/':'…')+plain(n,20);
  const sure=stops||by==="&&"&&!/;|\|\|/.test(s.replace(/"(?:[^"\\]|\\.)*"|'[^']*'|\\./g,""));
  return failed?quote(goes+(by===';'?'; ':' && ')+s,max):quote(s,max)+(!n?'':!sure?' after '+quote(goes,40):' in '+(/^[\w.@+-]{1,20}$/.test(n)?n:quote(n,20)))};
 const words=(v,max=30)=>(Array.isArray(v)?v:[]).map(x=>plain(x,max)).filter(Boolean),some=(l,n)=>l.slice(0,n).join(', ')+(l.length>n?' and '+(l.length-n)+' more':'');
 // Parts in order of weight. One that no longer fits is left out whole, so that no sentence loses its end.
 // Only the first part may be longer than usual, and only where it holds a question to you: that one is never cut short.
 const fit=(parts,gap=' ',first=MOST)=>{let s='';for(const p of parts)if(p){if(!s)s=plain(p,first);else if(s.length+gap.length+p.length<=MOST)s+=gap+p}return s||SILENT};
 // Clock times and not "2 minutes ago", so that a text changes only when something has happened
 const S=obj(state),now=time(S.now)||time(S.readAt),clock=t=>{const d=new Date(t),h=d.getHours();return(h%12||12)+':'+String(d.getMinutes()).padStart(2,'0')+(h<12?' AM':' PM')},today=t=>!!now&&new Date(t).toDateString()===new Date(now).toDateString(),date=t=>{const d=new Date(t);return MONTH[d.getMonth()]+' '+d.getDate()};
 const at=t=>!time(t)?'':today(t)?'at '+clock(t):'on '+date(t)+' at '+clock(t),since=t=>!time(t)?'':'since '+(today(t)?'':date(t)+', ')+clock(t);
 const maker=new Map([['claude','Claude'],['codex','Codex'],['other','Other agent']]),whoOf=a=>maker.get(a.kind)||'';
 const titled=v=>{const s=plain(v);return s===UNTITLED?'':s};
 /* ---------- states and proof ---------- */
 const PROOF=new Map([['failed','Check failed'],['unproven','Not proved'],['proved','Proved'],['reviewed','Finished']]);
 const stOf=x=>x.status==='needs'?'Needs you':x.status==='working'?'Working':PROOF.get(x.proof)||(x.status==='finished'?'Finished':'Waiting');
 const proofText=x=>{const by=words(x.by),names=by.length?by:words(x.failing),l=(x.one===true&&names.length>1?'at least one of ':'')+some(names,3);
  switch(x.proof){
   case'failed':return l?'Failed check: '+l+(x.before?', before the last change':'')+'. No pass since.':'A check failed and has not passed since.';
   case'unproven':return x.theirs?'Files changed while a helper worked, and nothing has proved them.':num(x.openEdits)>0?plural(x.openEdits,'edit')+' not proved.':'Its changes are not proved.';
   case'proved':return'Proved: '+(by.length?some(by,3):'a check')+' passed after the last change.';
   case'reviewed':return'You accepted it without proof.';
   case'none':return x.kind==='other'?'It names no change that needs a check.':'The log shows no change that needs a check.'}
  return'The log does not say if it was checked.'};
 // The latest check, and why a pass of it may prove nothing here
 const checkText=a=>{const c=obj(a.check),q=deed(c.text,80,/^(?:fail|unclear)$/.test(c.result)),r=new Map([['pass',' passed'],['fail',' failed'],['unclear',' gave no clear result'],['claimed',', its own claim']]).get(c.result),maybe=words(a.unsure);if(!q||!r)return'';
  return'Latest check: '+q+r+(c.early?', but it started before the last edit':c.away==='elsewhere'?', but in another folder, so it proves nothing here':c.away?', but its log does not tell in which folder, so it proves nothing here':c.result!=='pass'||a.proof!=='unproven'?'':maybe.length?', but '+some(maybe,2)+(maybe.length>1?' are':' is')+' still in doubt':', but that does not cover every edit')+'.'};
 // A question in full, as the office gives it, and what you can choose from. If not every choice has room, it says how many are missing.
 const asksOf=x=>{const told=plain(x.why,300).match(/^Asked: (.+)/);return quote(obj(x.question).text,240)||(told?quote(told[1],240):'')};
 const canText=x=>{const l=(Array.isArray(obj(x.question).choices)?x.question.choices:[]).map(c=>quote(c,80)).filter(Boolean);let s='',n=0;for(const c of l){if(n&&s.length+c.length>190)break;s+=(n++?', ':'')+c}return n?'You can choose: '+s+(n<l.length?' and '+(l.length-n)+' more':'')+'.':''};
 // The helpers of a session in the order in which they began, so that each keeps its number. What you accepted counts for them too.
 const crewOf=a=>{const ids=new Set;return arr(a.helpers).filter(h=>typeof h.id==='string'&&h.id&&!ids.has(h.id)&&ids.add(h.id)).map(h=>({...h,...(a.proof==='reviewed'&&/^(?:failed|unproven)$/.test(h.proof)&&{proof:'reviewed'})})).sort((x,y)=>(time(x.first)||9e15)-(time(y.first)||9e15)||(x.id<y.id?-1:1))};
 // What can be opened or done for one session: its activity, its screenshot, and accepting its work without proof.
 // `crew` are helpers that have no box of their own, `asked` is an older question with its choices.
 const DID=new Map([['say','Said'],['edit','Edited'],['run','Ran'],['refused','Did not run'],['tool','Used'],['shot','Took a screenshot'],['check','Check']]),ENDED=new Map([['pass',' passed'],['fail',' failed'],['unclear',', result unclear'],['claimed',', its own claim']]);
 const deskOf=(a,crew=[])=>typeof a.id!=='string'||!a.id?undefined:{id:a.id,lastEdit:num(a.lastEdit),open:/^(?:failed|unproven)$/.test(a.proof),done:a.proof==='reviewed',team:arr(a.helpers).length>0,older:time(a.older),shot:time(a.shot),check:checkText(a),
  asked:time(a.older)&&asksOf(a)?['It asked you: '+asksOf(a),canText(a)].filter(Boolean).join(' '):'',crew:crew.map((h,k)=>({name:'Helper '+(k+1),st:stOf(h),job:titled(h.task)||SILENT,now:fit(nowText({...h,kind:a.kind}))})),
  log:arr(a.log).slice(0,14).map(e=>{const text=e.kind==='shot'?'':plain(e.text,320),mine=a.kind!=='other'&&a.helper===false&&!/^Scheduled task:/.test(text),bad=e.result==='fail'||e.ok===false;
   return{at:!time(e.t)?'':(today(e.t)?'':date(e.t)+', ')+clock(e.t),word:e.kind==='ask'?mine?'You wrote':'Was asked':(DID.get(e.kind)||'Did')+(ENDED.get(e.result)||(e.ok===false?', with an error':'')),text,bad}})};
 /* ---------- what it does ---------- */
 const past=e=>{const q=/^(?:say|tool)$/.test(e.kind)?quote(e.text,36):deed(e.text,36,e.ok===false||/^(?:fail|unclear)$/.test(e.result));if(e.kind==='shot')return'Took a screenshot.';if(!q)return'';
  switch(e.kind){
   case'edit':return'Changed '+q+'.';
   case'check':return e.result==='pass'?q+' passed.':e.result==='fail'?q+' failed.':e.result==='claimed'?'It says that it checked: '+q+'.':q+' gave no clear result.';
   case'run':return e.ok===false?q+' failed.':'Ran '+q+'.';
   case'tool':return e.ok===false?q+' did not work.':'Used '+q+'.';
   case'refused':return q+' was refused.';
   case'say':return'It said: '+q+'.'}
  return''};
 const saysText=x=>{const s=obj(obj(x.doing).says),q=quote(s.text,56);return!q?'':'It says: '+(num(s.at)>0&&num(s.of)>0?'step '+s.at+' of '+s.of+', ':'')+q+'.'};
 const doesText=x=>{const e=obj(obj(x.doing).does),own=x.kind==='other',t=at(e.t);if(!e.running){const p=past(e);return p&&(own?'It says':'Last in the log')+(t?', '+t:'')+': '+p}
  const q=e.kind==='tool'?quote(e.text,56):deed(e.text,56),s=since(e.t);if(e.kind==='helper')return'The log shows: a helper that it started has not reported back.';
  return!q||e.kind==='question'?'':(own?'It says: ':'The log shows: ')+(e.kind==='edit'?'a change to '+q:q)+' has been running'+(s?' '+s:'')+'.'};
 const STATES=[['Needs you','need you'],['Working','working'],['Check failed','failed'],['Not proved','not proved'],['Proved','proved'],['Finished','finished'],['Waiting','quiet']];
 const teamText=helpers=>{if(!helpers.length)return'';const l=helpers.map(stOf);return plural(l.length,'helper')+': '+STATES.map(([st,word])=>[l.filter(x=>x===st).length,word]).filter(c=>c[0]).map(c=>c.join(' ')).join(', ')};
 // What waits for you, or null. An old question no longer calls you, so it stands only in the facts.
 // A question, a command and an error stand there in full, because you have to answer them. What the office itself had to cut
 // ends in "…", and then no sentence may say that all of it is there. who: the job, when several of them share one question box.
 const askOf=(a,who='It')=>{if(a.status!=='needs')return null;const q=obj(a.question),s=obj(a.stuck),why=plain(a.why,300),raw=typeof a.why==='string'?a.why.replace(/^(?:Asked|Stopped by an error): /,''):'',told=asksOf(a),last=at(a.last),one=who==='It',log=one?'The log':who+': the log',office=one?'The office':who+': the office';
  // given: the text as the office sent it. It cuts at 240, and a text that is shorter may well end in "…" by itself
  const wait=(s,t)=>s+(since(t)?' '+since(t)+'.':'. The log does not say since when.'),ask=(t,line,job,right,can='',brief='',given=raw)=>{const whole=plain(line,240),cut=whole!==plain(line,4000)||given.length>=240&&given.endsWith('…');return{t,line:plain(line,80),d:[job,right],can,...(whole.length>80&&{whole,brief:brief+(cut?' The white box shows how it begins. The rest stands only in the session.':' The white box shows all of it.')})}};
  if(told)return ask('Question for you',told.slice(1,-1),who+' asks: '+told,fit([wait('Waits for your answer',q.t),num(q.more)>0&&'And '+plural(q.more,'more question')+'.']),canText(a),who+' asks you something.',plain(q.text)?q.text:raw);
  if(plain(s.tool)||plain(s.cmd))return ask('May need your approval',s.cmd||s.tool,log+' shows a call without an answer: '+[quote(s.tool,30),quote(s.cmd,240)].filter(Boolean).join(', ')+'.',wait('No answer',s.t)+' It may need your approval.','',log+' shows a call without an answer'+(plain(s.tool)?': '+quote(s.tool,30):'')+'.',String(s.cmd||''));
  if(/^Asked/.test(why))return ask('Question for you','Its text cannot be read here',who+' asked you something. The text cannot be read here.',wait('Waits for your answer'));
  const bad=why.match(/^Stopped by an error:? ?(.*)/);if(bad)return ask('Stopped by an error',bad[1]||SILENT,log+' shows an error: '+(quote(bad[1],240)||SILENT),'Stopped by an error.'+(last?' Last entry '+last+'.':''),'',log+' shows an error.');
  return ask('Needs you',why||SILENT,why?office+' says: '+quote(why,240):SILENT,'Needs you.'+(last?' Last entry '+last+'.':''),'',office+' says that it needs you.')};
 const nowText=(x,helpers=[])=>{const own=x.kind==='other',last=at(x.last),end=last?' Last entry '+last+'.':'',team=teamText(helpers),proof=proofText(x),why=plain(x.why,100);
  const open=/^(?:failed|unproven)$/.test(x.proof)&&proof,unsure=words(x.unsure),maybe=unsure.length&&'Still in doubt: '+some(unsure,2)+'. A failure in the log may count here.',crew=team&&team+'.',last_=checkText(x),but=open&&/, but /.test(last_)&&!/still in doubt/.test(last_)&&last_; // maybe says that already
  switch(x.status){
   // What is failed or not proved comes second, so that it is never the part that has no room
   case'needs':return[askOf(x).d[1],open,crew,maybe,but];
   case'working':{const l=[x.over&&'It has finished its own part and waits for its helpers.',saysText(x),doesText(x)].filter(Boolean),[head='Working. The log does not say on what.',...more]=l;return[head,open,...more,crew,maybe,but]}
   case'finished':return[(own?'It says that it finished.':'Finished.')+end,proof,maybe,but,crew,why];
   case'quiet':{const quiet='Quiet. The log does not say that it finished.'+end,q=asksOf(x);return time(x.older)?['It asked you something '+at(x.older)+(q?': '+q:'')+'. The log shows no answer.',proof,quiet,maybe,but,crew]:[quiet,proof,maybe,but,crew]}}
  return['The log does not say what it does now.'+end,proof,crew]};
 // As one text. An older question stands there in full, like one that still calls you, and what else is open keeps its own room.
 // When it is long, the open box says where it stands, because so many words would run off the panel.
 const nowOf=(x,parts)=>{if(x.status!=='quiet'||!time(x.older))return{now:fit(parts)};const rest=parts.slice(1).filter(Boolean),more=rest.length?' '+fit(rest):'';
  return{now:parts[0]+more,...(asksOf(x).length>82&&{short:[1,'It asked you something '+at(x.older)+'. The question stands under Activity. The log shows no answer.'+more]})}};
 // How it got there: first what stands in head, then the latest things that count, the oldest first. When there is no room for
 // all of them, the newest stay. Tools and talk only when there is nothing else.
 const story=(x,head=[])=>{const all=arr(x.log).filter(e=>e.kind!=='ask').map(e=>[e.kind,past(e)]).filter(e=>e[1]),main=all.filter(e=>!/^(?:tool|say)$/.test(e[0])),steps=arr(x.steps),done=steps.filter(s=>s.state==='done').length;
  const first=[...head,x.kind==='other'&&all.length&&'All of this is its own word:'].filter(Boolean),keep=[];
  for(const [,t] of (main.length?main:all).slice(0,3))if(t!==keep[0]){if([...first,t,...keep].join('\n').length>MOST)break;keep.unshift(t)}
  return fit([...first,...keep,steps.length&&'It says that '+done+' of '+plural(steps.length,'step')+(steps.length===1?' is':' are')+' done.'],'\n')};
 const testText=(a,x=a,team=false)=>{const n=obj(a.next),line=quote(n.line,70),dir=plain(n.in,30);
  if(/^(?:failed|unproven)$/.test(x.proof)){
   if(line)return fit([(team?'For the whole team: run ':'Run ')+line+(dir?' in '+dir:'')+'.',plain(n.reason,110)]);
   return n.none==='missing'?'The project’s package.json names no check. There may still be a test.':n.none==='unknown'?'The office found no test that would surely help. There may still be one.':SILENT}
  return x.proof==='proved'?x.status==='finished'?NONE:'Nothing to test right now: a check passed after the last change.':x.proof==='reviewed'?'Nothing is open: you accepted it without proof.':x.proof==='none'?'Nothing to test: the log shows no change that needs a check.':SILENT};
 // Files that this one and another team both changed
 const sharedText=(id,what)=>{const l=arr(S.shared).filter(p=>Array.isArray(p.teams)&&p.teams.includes(id)&&arr(p.files).length);if(!l.length)return'';
  const p=l[0],files=arr(p.files),name=titled(Array.isArray(p.titles)?p.titles[p.teams[0]===id?1:0]:''),more=files.length-1+num(p.more);
  return(name?quote(name,40):'Another session')+' and '+what+' both changed '+(quote(files[0].name,36)||'a file')+(more>0?' and '+plural(more,'more file'):'')+' within half an hour.'+(l.length>1?' '+plural(l.length-1,'more team')+' did too.':'')};
 /* ---------- boxes ---------- */
 const box=(id,t,line,st,p,s,who,d,shape='slab')=>({id,t,line,st,p,s,who,d,shape});
 const record=(id,name,place,first,boxes,links,crowd,state,daily)=>({first,r:{id,name:plain(name,80),short:plain(name,80),place,...(crowd&&{crowd}),...(state&&{state}),...(daily&&{daily}),told:true,boxes,links,alone:[]}});
 const requestBox=(a,p)=>{const l=arr(a.log).filter(e=>e.kind==='ask'&&plain(e.text)),task=titled(a.task),head=task.replace(/…$/,''),e=l.find(e=>head&&plain(e.text,400).startsWith(head))||l[0],job=e&&/^Scheduled task:/.test(plain(e.text)),mine=!!e&&a.helper===false&&a.kind!=='other'&&!job;
  const who=!e?'':job?'Schedule':a.kind==='other'?'':a.helper===false?'You':a.helper===true?'Another agent':'',says=mine?'You wrote: ':job?'The schedule wrote: ':a.kind==='other'?'It says that it was asked: ':a.helper===true?'The agent that started it wrote: ':'The log shows this request: ',t=e&&at(e.t),later=e&&l[0]!==e&&quote(l[0].text,70);
  return box('r','Request',plain(e?e.text:task,76)||SILENT,'',p,REQ,who,[
   e?says+quote(e.text,118):task?'The session is called '+quote(task,70)+'. The request is not among its latest entries.':SILENT,
   fit([t&&(mine?'You sent it ':'It came ')+t+'.',later&&(mine?'Your latest message: ':'The latest message: ')+later+'.']),
   fit([time(a.first)?'The session began '+at(a.first)+(plain(a.project)?' in '+plain(a.project,40):'')+'.':plain(a.project)&&'It runs in '+plain(a.project,40)+'.']),'Nothing to test here.'])};
 // Too long for a line: the open box shows it whole, and the panel that would say the same says only what it is
 const questionBox=(ask,d2,p,s,who)=>({...box('q',ask.t,ask.line,'Needs you',p,s,who,[ask.d[0],ask.d[1],d2,ask.can||'Nothing to test here. Answer it in the session: this view only shows it.']),...(ask.whole&&{whole:ask.whole,short:[0,ask.brief]})});
 const lineOf=(x,parts)=>plain(/^(?:needs|working)$/.test(x.status)?parts[0]:x.status==='quiet'&&!PROOF.has(x.proof)?'Quiet. The log does not say that it finished.':proofText(x),84).replace(/\.$/,'');

 /* ---------- a session, alone or with its helpers ---------- */
 const RANK=['none','proved','unproven','failed'];
 function session(a){
  // The office sorts helpers by their state. Here the order is by when they began, so that each keeps its number and its slot.
  const all=crewOf(a);
  const crowd=all.length>6,byId=new Map(all.map((h,k)=>[h.id,{h,k,b:null}])),name=k=>'Helper '+(crowd?String(k+1).padStart(2,'0'):k+1);
  const upOf=h=>{const x=byId.get(h.up);if(!x||x.h===h)return null;for(let y=x,n=0;y;y=byId.get(y.h.up))if(y.h===h||n++>all.length)return null;return x},depth=h=>{const x=upOf(h);return x?depth(x.h)+1:1};
  // Its own state, unless the office sees something worse in the team that no box would show
  const self=obj(a.self),worst=Math.max(RANK.indexOf(self.proof),...all.map(h=>RANK.indexOf(h.proof))),proof=!all.length||a.proof==='reviewed'||!RANK.includes(self.proof)||RANK.indexOf(a.proof)>worst?a.proof:self.proof,same=self.proof===proof;
  const me={...a,proof,by:same?self.by:[],one:same&&words(self.by).length?self.one:a.one,before:same&&self.before,theirs:same&&!!all.length&&self.theirs===true,over:self.status==='finished'&&all.some(h=>h.status==='working'),openEdits:all.length&&same?self.openEdits:a.openEdits},parts=nowText(me,all),team=teamText(all),task=titled(a.task),ask=askOf(a);
  const right=nowOf(a,parts),boxes=[requestBox(a,crowd?[-1.05,2.2,.7]:[-.9,4,0]),box('o',all.length?'Orchestrator':'Agent',team||lineOf(me,parts),stOf(me),crowd?[0,.02,.1]:[0,1.85,-.4],ORC,whoOf(a),[
    task?'Title of the session: '+quote(task,130)+'.':SILENT,right.now,story(a,[sharedText(a.id,'this session'),a.helper===true&&'Another agent started it.']),testText(a)])],links=[['r','o']];boxes[1].a=deskOf(a);if(right.short)boxes[1].short=right.short;
  if(ask){const low=!all.length;boxes.push(questionBox(ask,story(a),low?[0,-.5,-.8]:crowd?[5.2,.3,-.6]:[5.2,1.75,-.6],low?[4.9,1.6,.32]:[4.4,1.6,.32],whoOf(a)));links.push(low?['o','q']:['o','q','side'])}
  const rows=[[],[]];
  for(const x of byId.values()){const{h,k}=x,job=titled(h.task),up=upOf(h),page=plain(job,48)||SILENT,hNow=nowText({...h,kind:a.kind});
   const b=x.b=box('h-'+h.id,name(k),page,stOf(h),null,null,whoOf(a),[job?'The agent that started it wrote: '+quote(job,120)+'.':SILENT,fit(hNow),
    story({...h,kind:a.kind},[up&&'Started by '+name(up.k)+'.',time(h.first)&&'Began '+at(h.first)+'.']),testText(a,h,true)]);
   if(h.proof==='failed')b.failed=true; // also while it works on it again
   if(crowd){Object.assign(b,{shape:'cube',s:[.72,.72,.72],n:k+1,page});delete b.p}else rows[Math.min(depth(h),2)-1].push(x);boxes.push(b)}
  if(!crowd&&all.length){
   // Whoever was started by a helper stands in the second row, right after the one before it
   const low=[],put=x=>{for(const y of rows[1])if(upOf(y.h)===x){low.push(y);put(y)}};rows[0].forEach(put);placeBoxes([rows[0].map(x=>x.b),low.map(x=>x.b)].filter(r=>r.length));
   for(const x of rows[0])links.push(['o',x.b.id]);
   // In one row a line can only reach a neighbour. For the others the facts say who started them.
   low.forEach((x,k)=>{const up=upOf(x.h);if(rows[0].includes(up))links.push([up.b.id,x.b.id]);else if(low[k-1]===up)links.push([up.b.id,x.b.id,'side'])})}
  return record(a.id,task||'Session without a title',plain(a.project,40)||'Folder not known',time(a.first),boxes,links,crowd&&[all.length>120?10:5,Math.min(4,Math.ceil(all.length/(all.length>120?10:5))),Math.ceil(all.length/(all.length>120?40:20))],stOf(a))}

 /* ---------- a scheduled job: the clock starts every part, so every line comes from the schedule ---------- */
 function daily(d,agents){
  const ids=new Set,order=s=>{const m=plain(s).match(/^(\d+)(.*)/);return m?[+m[1],m[2]]:[1e9,'']},all=arr(d.jobs).filter(j=>typeof j.id==='string'&&j.id&&!ids.has(j.id)&&ids.add(j.id)).map(j=>{const g=obj(agents.get(j.id)),self=obj(g.self),a={...g,status:j.status,proof:j.proof},crew=crewOf(a);
   // The names of its checks are known only when the state comes from the job itself and not from one of its helpers
   const mine=self.proof===j.proof&&!crew.some(h=>h.proof===j.proof);return{j,crew,a:{...a,...(mine&&{by:self.by,one:self.one,before:self.before,theirs:!!crew.length&&self.theirs===true}),over:self.status==='finished'&&crew.some(h=>h.status==='working')},key:order(j.step)}});
  all.sort((x,y)=>x.key[0]-y.key[0]||(x.key[1]<y.key[1]?-1:x.key[1]>y.key[1]?1:0)||time(x.j.first)-time(y.j.first)||(x.j.id<y.j.id?-1:1));
  // There is room for 18. If there are more, those that need a look stay.
  const weight=x=>['Needs you','Check failed','Working','Not proved'].indexOf(stOf(x.a))+1||9,kept=all.length>18?new Set([...all].sort((x,y)=>weight(x)-weight(y)).slice(0,17)):null,shown=kept?all.filter(x=>kept.has(x)):all;
  const named=j=>plain(j.step,6)?'Job '+plain(j.step,6):'Job';
  const title=titled(d.title),asks=[],boxes=shown.map(x=>{const{j,a,crew}=x,name=named(j),job=titled(j.title),old=j.now===false&&'Not part of the newest run.',parts=nowText({...a,last:time(a.last)||j.last},crew),ask=askOf(a,name),right=nowOf(a,a.status==='quiet'&&time(a.older)?[parts[0],old,...parts.slice(1)]:[old,...parts]);
   const b=box('j-'+j.id,name,plain((old?'Earlier run: ':'')+(job||SILENT),48),stOf(a),null,null,whoOf(a),[job?'Title of the job: '+quote(job,120)+'.':SILENT,right.now,
    story(a,[time(j.first)?'The clock started it '+at(j.first)+'.':'The clock started it. The log does not say when.']),testText(a)]);
   b.a=deskOf(a,crew);if(right.short)b.short=right.short;if(ask)asks.push({ask,a,b,name,rest:[old,...parts.slice(1)].filter(Boolean)});return b});
  if(kept){const rest=all.filter(x=>!kept.has(x)),b=box('more',plural(rest.length,'more job'),'Not shown here','',null,null,'',['More jobs of the same schedule.','They have no box here, because there is no room for them. Their state stands under Activity.'+(rest.some(x=>x.a.status==='needs')?' Some of them need you.':''),'The clock started them.','Nothing to test here.']);
   b.a={id:d.id+'/more',lastEdit:0,open:false,done:false,team:false,older:0,shot:0,check:'',asked:'',log:[],crew:rest.map(({j,a,crew})=>({name:named(j),st:stOf(a),job:titled(j.title)||SILENT,now:fit([askOf(a)&&askOf(a).d[0],...nowText(a,crew)],' ',320)}))};boxes.push(b)}
  const lines=Math.ceil(boxes.length/6),per=Math.ceil(boxes.length/lines),rows=[];for(let k=0;k<boxes.length;k+=per)rows.push(boxes.slice(k,k+per));placeBoxes(rows,0);for(const b of boxes)b.p[2]=rows[0][0].p[2]; // one depth, so that all of them hang from one line
  const HOW=new Map([['finished','finished'],['working','still at work'],['needs','needs you'],['quiet','one did not end properly']]),past3=arr(d.runs).slice(-3).map(r=>time(r.from)&&date(r.from)+', '+clock(r.from)+': '+plural(num(r.jobs),'job')+(HOW.has(r.status)?', '+HOW.get(r.status):'')+(r.proof==='failed'?', check failed':'')+'.').filter(Boolean);
  // The newest run always comes first into the room that there is, or an older one would look like the latest result
  const both=sharedText(d.id,'this scheduled job'),told3=[];for(const t of past3.reverse()){if([both,t,...told3].filter(Boolean).join('\n').length>MOST)break;told3.unshift(t)}
  const began=at(d.first),place=[...new Set(all.map(x=>plain(x.a.project,30)).filter(Boolean))];
  const s=box('s','Schedule',began?'Newest run began '+began:SILENT,'',[-.9,4,0],REQ,'',['Start the jobs of '+(quote(title,90)||'this schedule')+' by the clock.',(began?'The newest run began '+began+'. ':'')+'The log does not say when the next one comes.',fit([both,...told3],'\n'),'Nothing to test here.']);
  const links=boxes.map(b=>['s',b.id]),first=asks[0];
  if(first){const many=asks.length>1,q=questionBox(first.ask,story(first.a),[5.2,4,-.3],[4.4,1.6,.32],whoOf(first.a));if(many)q.d[1]=fit([asks.length+' jobs need you: '+some(asks.map(x=>x.name),4)+'.',q.d[1]]);boxes.push(q);for(const x of asks)links.push(['q',x.b.id])}
  // There is room for one question box. What the other jobs ask stands on their own boxes, and each of them counts as one that calls you.
  // Its failed check and its helpers stay in the facts, after what it asks.
  for(const{ask,b,rest} of asks.slice(1)){const more=rest.length?' '+fit(rest):'';Object.assign(b,{ask:ask.t,line:ask.line,d:[b.d[0],ask.d.join(' ')+more,b.d[2],ask.can||b.d[3]],...(ask.whole&&{whole:ask.whole,short:[1,ask.d[1]+more]})})}
  return record(d.id,title||'Scheduled job without a title','Scheduled job'+(place.length===1?', '+place[0]:''),time(d.first),[s,...boxes],links,false,stOf(d),true)}

 // A quote that ends its own sentence needs no second stop after it. Marks inside a quote are changed, so this is never a log's own text.
 const stop=s=>s.replace(/([.?!…。？！]”)\.(?=\s|$)/g,'$1'),tidy=r=>{for(const b of r.boxes){b.d=b.d.map(stop);if(b.short)b.short=[b.short[0],stop(b.short[1])];const a=b.a;if(a)Object.assign(a,{asked:stop(a.asked),check:stop(a.check),crew:a.crew.map(h=>({...h,now:stop(h.now)}))})}return r};
 /* ---------- all of them, the one that began last first: this order does not change while they work ---------- */
 const agents=new Map(arr(S.agents).filter(a=>typeof a.id==='string'&&a.id).map(a=>[a.id,a])),series=new Map(arr(S.series).filter(d=>typeof d.id==='string'&&d.id).map(d=>[d.id,d]));
 const places=Array.isArray(S.places)?[...new Set(S.places)]:[...[...agents.values()].filter(a=>!series.has(a.series)).map(a=>a.id),...series.keys()];
 return places.map(id=>series.has(id)?daily(series.get(id),agents):agents.has(id)?session(agents.get(id)):null).filter(Boolean).sort((x,y)=>y.first-x.first||(x.r.id<y.r.id?-1:1)).map(x=>tidy(x.r))}
