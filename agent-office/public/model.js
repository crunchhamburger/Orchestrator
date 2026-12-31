'use strict';
// The records of the page, and everything that is counted from them. Nothing here reads, draws or sends.
// The scripts of the page share one scope, in the order in which index.html names them.

// A box: id, title, line, state, place [x,y,z], size [w,h,d], who, facts [its job, right now, how it got there, best next test]
const B=(id,t,line,st,p,s,who,d,shape)=>({id,t,line,st,p,s,who,d,shape:shape||'slab'});
const REQ=[4.5,1.3,.32],ORC=[4.9,1.72,.34],SUB=[2.55,1.5,.3],CYL=[2.1,1.6,2.1],NONE='No follow-up needed.';
// A box that calls you: the question box, or a job of a schedule whose question has no box of its own
const calls=b=>b.st==='Needs you'&&(b.id==='q'||!!b.ask);
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
// One box for when there is nothing to show: the office opens, reads, does not answer, or has no session yet
const blank=(t,line)=>({id:'none',name:t,short:t,place:'',state:'',blank:true,told:true,boxes:[B('o',t,line,'',[0,.4,0],ORC,'',['Show what your agents do.',line,'Nothing has happened yet.','Nothing to test here.'])],links:[]});
const NOBODY=blank('No sessions yet','Start Claude Code or Codex in any folder. It appears here within about 15 seconds.');

// A box and a session as the page keeps them. `text` is the record they came from, so that a new answer is compared with it.
const boxOf=(b,id,i)=>({...b,key:id+'/'+b.id,g:i,out:0,hot:0,text:JSON.stringify(b)});
// The boxes of a record, with those of agents that work alone
const rawBoxes=s=>[...s.boxes,...(s.alone||[]).map(([t,line,st,who],k)=>({id:'alone'+(k+1),alone:k+1,t,line,st,who,shape:'slab',s:[3.3,1.7,.32],d:[t+'.',line+'.',st==='Working'?'One agent, no team.':'One agent, no team. It has finished.',st==='Proved'||st==='Finished'?NONE:'Run the check again.']}))];
const sessionOf=(s,i,text=JSON.stringify(s))=>({...s,i,text,boxes:rawBoxes(s).map(b=>boxOf(b,s.id,i)),by:{}});

/* Records in, everything countable out. `loop` joins the last session to the first, for the sample office only.
 base is the place of the first session on the road. It moves when sessions come or go, so that the one you look at stays where it is.
 v goes up with every change, so that nobody has to compare everything again. */
function model(records,{loop=true}={}){if(!records.length){records=[NOBODY];loop=false}
 const M={S:records.map((s,i)=>sessionOf(s,i)),loop,base:0,v:0};
 // What there is to count, in the order in which it is shown. Kinds that are not there are left out.
 const KINDS=[['finished',['Finished','Proved']],['working',['Working']],['failed',['Check failed']],['not proved',['Not proved']],['waiting',['Waiting','Needs you']]];
 M.tally=()=>{M.v++;M.blank=!!M.S[0].blank;M.all=M.S.flatMap(g=>g.boxes);for(const g of M.S){g.by={};g.boxes.forEach(b=>g.by[b.id]=b);const team=g.boxes.filter(b=>!b.alone),h=g.crowd?team.filter(b=>b.n):[];g.helpers=h;g.failed=h.filter(b=>b.st==='Check failed');
  const c=st=>h.filter(b=>st.includes(b.st)).length,parts=KINDS.map(([w,st])=>[c(st),w]).filter(p=>p[0]);g.count={all:h.length,finished:c(KINDS[0][1]),working:c(KINDS[1][1]),failed:g.failed.length,parts};
  const has=st=>team.some(b=>b.st===st);g.st=g.state??(['Needs you','Working','Check failed','Not proved','Proved'].find(has)||'Finished');
  const bad=g.boxes.filter(b=>b.st==='Check failed'&&(b.id!=='o'||!g.failed.length)).length;g.bad=bad;g.note=g.st+(bad&&(bad>1||g.st!=='Check failed')?', '+bad+' failed':'');
  // The words on the orchestrator of a crowd follow from the count. A real session brings its own facts.
  if(g.crowd){const o=g.by.o,left=g.count.working;o.line=parts.map(p=>p.join(' ')).join(', ');if(!g.told){o.d=[...o.d];o.d[1]=plural(h.length,'helper')+': '+o.line+'.';o.d[3]=g.failed.length?'Check page'+(g.failed.length>1?'s ':' ')+g.failed.map(b=>b.n).join(', ').replace(/, (\d+)$/,' and $1')+' again.':left?left===1?'Wait for the last helper to finish.':'Wait for the last '+left+' helpers to finish.':h.every(b=>KINDS[0][1].includes(b.st))?NONE:'Check the pages that are not proved yet.'}}}
  M.questions=M.all.filter(calls);M.older=M.all.filter(b=>b.a&&b.a.older)};
 M.tally();return M}
