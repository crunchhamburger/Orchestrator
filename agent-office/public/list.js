'use strict';
// The same work as plain text: for screen readers, for the keyboard, and when there is no 3D.
const TEXTORDER=['Not proved','Working','Waiting','Proved','Finished'];
// Where each box of a session goes. Every box lands in exactly one place, in the order of the records.
function textPlan(g){
 const asks=g.boxes.some(b=>b.id==='q'&&b.st==='Needs you'),look=b=>b.st==='Check failed'||b.st==='Needs you'&&(calls(b)||!asks);
 const crowd=new Set(g.helpers),rest=g.boxes.filter(b=>!look(b)),by=new Map,rank=st=>(TEXTORDER.indexOf(st)+1)||99;
 for(const b of rest)if(crowd.has(b)){if(!by.has(b.st))by.set(b.st,[]);by.get(b.st).push(b)}
 return{first:g.boxes.filter(look).sort((a,b)=>(b.id==='q')-(a.id==='q')),team:rest.filter(b=>!b.alone&&!crowd.has(b)),
  groups:[...by].sort((a,b)=>rank(a[0])-rank(b[0])).map(([st,boxes])=>({st,boxes,t:plural(boxes.length,'helper')+' '+(st?st.toLowerCase():'with no state')})),
  alone:rest.filter(b=>b.alone)}}
const textName=b=>b.n?b.t+', '+(b.page||b.line):b.t;
// One element. Words always go in as text, never as HTML, because they can come from a log.
function textEl(tag,set,...kids){const e=document.createElement(tag),{f,tone,...rest}=set||{};if(f)e.dataset.f=f;if(tone!==undefined)e.style.setProperty('--t',toneOf(tone));Object.assign(e,rest);e.append(...kids);return e}
// data-f names everything that can hold the focus, so that it is found again after a new drawing
const textAt=f=>[...$('text').querySelectorAll('[data-f]')].find(e=>e.dataset.f===f);
function textEntry(b,list){
 const E=textEl,s=b.steps,a=b.a,line=b.n?'':b.line||'',go=E('button',{f:b.key+' go',className:'go',type:'button',onclick(){textView(false,$('c'));visit(b,list)}},'Show in space');go.setAttribute('aria-label','Show in space: '+textName(b));
 // The same buttons and the same activity as under an open box
 const yes=a&&E('button',{f:b.key+' accept',className:'go accept',type:'button',onclick(){press(b.a)}});if(a)mark(yes,a);
 const more=!a?[]:[...(a.shot?[E('a',{f:b.key+' shot',className:'go',href:shotAt(a),target:'_blank',rel:'noopener'},'Latest screenshot')]:[]),E('details',null,E('summary',{f:b.key+' log'},E('b',null,'Activity')),...[a.asked,a.check].filter(Boolean).map(s=>E('p',null,s)),...did(a).flatMap(([t,e])=>a.crew?.length&&t?[E('p',null,t+':'),e]:[e]))];
 return E('details',null,E('summary',{f:b.key},E('span',null,E('b',null,textName(b)),' ',E('span',null,line)),' ',E('i',null,b.who||''),' ',E('em',{tone:b.st},b.st||'')),
  E('dl',null,...HEADS.flatMap((h,k)=>[E('dt',null,headOf(b,k)),k===2&&s?E('dd',null,'Help page '+b.n+', as written:',E('ol',null,...s.steps.map((t,j)=>E('li',null,...(j===s.bad?[E('strong',{tone:'Check failed'},'Wrong step:'),' ',t]:[t]))))):E('dd',null,b.d[k]||'Nothing recorded.')])),
  ...(gl?[go]:[]),...(a&&!yes.hidden?[yes]:[]),...more)}
function textSession(g){
 const E=textEl;if(g.blank)return E('section',null,E('h3',{f:g.id,tabIndex:-1},g.name),E('p',null,g.boxes[0].line));
 const p=textPlan(g),some=(title,list)=>list.length?[...(title?[E('h4',null,title)]:[]),...list.map(b=>textEntry(b,list))]:[],mixed=p.first.length>0;
 return E('section',null,E('h3',{f:g.id,tabIndex:-1},g.name),E('p',null,E('em',{tone:g.st},g.note),', '+g.place),
  ...(g.jobId&&globalThis.officeDesk?[globalThis.officeDesk.taskButton(g)]:[]),
  ...some('Look here first',p.first),...some(mixed?'The rest of the team':'',p.team),
  ...p.groups.map(q=>E('details',null,E('summary',{f:g.id+' group '+q.st},E('b',null,q.t)),...q.boxes.map(b=>textEntry(b,q.boxes)))),
  ...some('Agents that work alone',p.alone))}
// One part for each session. Only a part that has changed is written again, and what you read stays where it is on the screen.
let pages=new Map,wasOpen=new Set;
const openIn=e=>new Set([...e.querySelectorAll('details')].filter(d=>d.open).map(d=>d.querySelector('summary').dataset.f));
const aboutText=()=>(gl?'The same sessions and helpers as in the 3D picture.':lost?'The 3D picture stopped, because the graphics card took it away. Everything is here as text.':'The 3D picture needs WebGL, and there is none here. Everything is here as text.')+(globalThis.officeDesk?' Open Task details for activity and evidence.':' This view only reads your logs: it starts nothing and answers nothing.');
// The picture stopped while the list was open. What you have opened stays open, but nothing leads back to the picture.
function noPicture(){const x=textAt('shut'),had=x&&x===document.activeElement;x?.remove();if(had)textFocus(textAt('top'));textAt('about').textContent=aboutText();for(const p of pages.values())p.sign=''}
// The words on the buttons for accepting are not in the record: a save that is on its way, or one that failed
const savesOf=g=>g.boxes.filter(b=>b.a).map(b=>saving.has(b.a.id)?2:+unsaved.has(wish(b.a))).join('');
function drawText(){
 const T=$('text'),E=textEl,at=T.contains(document.activeElement)?document.activeElement.dataset.f:'',top=T.scrollTop,sight=[...pages].find(([,p])=>p.node.offsetTop+p.node.offsetHeight>top+84),seat=sight&&sight[1].node.offsetTop;
 if(!pages.size)T.replaceChildren(E('h2',{f:'top',tabIndex:-1},'All sessions as text'),...(gl?[E('button',{f:'shut',id:'shut',className:'p',type:'button',onclick(){textView(false)}},'Close')]:[]),E('p',{f:'about'},aboutText()));
 for(const [id,p] of pages)if(!M.S.some(g=>g.id===id))p.node.remove();
 const now=new Map;let after=textAt('about');
 for(const g of M.S){const sign=g.text+savesOf(g),was=pages.get(g.id);let p=was;
  if(!p||p.sign!==sign||p.g!==g){const open=p?openIn(p.node):wasOpen;p={g,sign,node:textSession(g)};for(const d of p.node.querySelectorAll('details'))d.open=open.has(d.querySelector('summary').dataset.f);if(was)was.node.replaceWith(p.node)}
  if(after.nextElementSibling!==p.node)after.after(p.node);after=p.node;now.set(g.id,p)}
 pages=now;
 const same=sight&&now.get(sight[0]);T.scrollTop=same?top+(same.node.offsetTop-seat||0):top;if(at&&!T.contains(document.activeElement))textFocus(textAt(at)||textAt('top'))}
// An entry can have moved into a closed group: open that group, or the focus would be lost
function textFocus(e){const d=e.closest('details'),up=d&&d.parentNode.closest('details');if(up)up.open=true;e.focus({preventScroll:true})}
let textBack=null;
function textView(on=true,then){
 const T=$('text'),b=$('astext');if(!gl)on=true;if(on!==T.hidden)return;
 if(on){textBack=document.activeElement;drawText();document.body.classList.remove('menu')}
 T.hidden=!on;
 // Only the sidebar, the text and the line at the top can be reached while the text is open
 for(const e of document.body.children)if(!e.matches('aside,#menu,#text,#say,#bad,#grip,#desk-sheet,.desk-toast,script,style'))e.inert=on;
 b.hidden=!gl;b.setAttribute('aria-pressed',on);b.setAttribute('aria-label','List of all sessions and helpers'+(on?', open':''));b.title=on?'Close the list (Escape)':'All sessions and helpers as text';
 if(on){T.scrollTop=0;textFocus(textAt('top'));return}
 wasOpen=openIn(T);T.replaceChildren();pages=new Map;paint(); // a closed list keeps nothing but what was open in it
  // What had the keyboard before may be hidden by now, when you have gone to another session meanwhile
 const back=textBack&&textBack.isConnected&&textBack!==document.body&&!textBack.closest('[hidden]')?textBack:b;(then||(!side&&back.closest('aside')?cv:back)).focus({preventScroll:true})}
// Bring session i, or one box of it, to the top of the text. Does nothing while the text is closed.
function textTo(i,b){
 const T=$('text'),g=M.S[i],e=g&&!T.hidden&&(b&&textAt(b.key)||textAt(g.id));if(!e)return;document.body.classList.remove('menu');
 if(i!==here()){leave();home();view.mapOn=false;view.t=view.goal=anchor=stationFor(i);controls();sidebar()} // the sidebar shows the same session as the text
 if(b&&e.dataset.f===b.key)e.parentNode.open=true;
 textFocus(e);T.scrollTop+=e.getBoundingClientRect().top-T.getBoundingClientRect().top-textAt('top').offsetHeight-6}
// Escape closes the sidebar first where it lies over the text, then the text. Nothing else may react to the same key.
addEventListener('keydown',e=>{const over=document.body.classList;if(e.target.closest?.('#desk-sheet'))return;if(e.key!=='Escape'||$('text').hidden||!gl&&!over.contains('menu'))return;
 e.preventDefault();e.stopImmediatePropagation();if(over.contains('menu')){const had=document.activeElement?.closest('aside');over.remove('menu');if(had&&!side)textFocus(textAt('top'))}else textView(false)},true);
