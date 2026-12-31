'use strict';
// The HTML around the picture: the sidebar, the bars, the activity of an agent, and the line at the top when something is old.
const el=(tag,text,props={})=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;for(const k in props)k==='tone'?e.style.setProperty('--t',props[k]):k.includes('-')?e.setAttribute(k,props[k]):e[k]=props[k];return e};
let glance='',listed='',listedAt='',unrolled='';
// The state, what failed, and the folder, because two sessions can have the same title
const noteOf=s=>{const e=el('small',s.outcome||s.st);if(!s.outcome&&s.note!==s.st)e.append(', ',el('em',s.note.slice(s.st.length+2),{tone:toneOf('Check failed')}));if(s.place&&s.place!=='Folder not known')e.append(', ',el('span',s.place));return e};
// Written again only when something in it has changed, so that a button never goes away under a click
function sidebar(){const g=M.S[here()],now=view.open||waiting,quick=[M.v,g.id,now&&now.key,view.wideOn,unrolled].join('/');globalThis.officeDesk?.focus(g,now);if(quick===glance)return;glance=quick;
 const all=toCheck().length,key=JSON.stringify([M.blank,g.id,now&&now.key,view.wideOn,unrolled,M.S.map(s=>[s.id,s.short,s.st,s.note,s.place,s.outcome]),g.boxes.filter(b=>!b.slot).map(b=>[b.key,b.t,b.st]),g.count,M.questions.map(q=>[q.key,q.ask||q.t,q.line]),all,M.older.length]);if(key===listed)return;listed=key;
 const nav=$('list'),had=document.activeElement?.dataset?.key,out=[],top=nav.scrollTop,seat=nav.querySelector('[aria-current=true]')?.offsetTop;let mine=null,tree=null;
 if(!M.blank)for(const s of M.S){const b=el('button',null,{className:'s',title:s.name});b.dataset.key='s/'+s.id;b.setAttribute('aria-current',s===g);b.append(el('i',null,{className:'d',tone:toneOf(s.st)}),el('b',s.short),noteOf(s));b.onclick=()=>reads()?textTo(s.i):go(s.i);out.push(b);
  if(s!==g)continue;mine=b;const t=tree=el('div',null,{className:'tree'});const row=(b,cls)=>{const e=el('button',null,{className:cls||'',title:b.st?b.t+', '+b.st:b.t});e.dataset.key=b.key;e.append(el('span',b.t));if(b.st==='Check failed'||calls(b))e.append(el('em',b.st==='Check failed'?'Failed':'Waiting',{tone:toneOf(b.st)}));e.setAttribute('aria-pressed',b===now);e.onclick=()=>visit(b);t.append(e)};
  g.boxes.filter(b=>!b.alone&&!b.slot).forEach(b=>row(b));if(g.crowd){const e=el('button',null);e.dataset.key='all/'+g.id;e.append(el('span',plural(g.count.all,'helper')));if(g.count.failed)e.append(el('em',g.count.failed+' failed',{tone:toneOf('Check failed')}));e.setAttribute('aria-pressed',view.wideOn);e.onclick=()=>setWide(!view.wideOn);t.append(e)}
  g.boxes.filter(b=>b.alone).forEach(b=>row(b,'alone'));
  // Five rows are enough to know the session. What failed, what waits, what is open and what the keyboard is on is always among them.
  const rows=[...t.children],must=e=>e.querySelector('em')||e.getAttribute('aria-pressed')==='true'||e.dataset.key===had;if(rows.length>6&&unrolled!==g.id){let free=5-rows.filter(must).length;const hidden=rows.filter(e=>!must(e)&&free--<=0);hidden.forEach(e=>e.remove());const more=el('button',null,{className:'alone'});more.dataset.key='more';more.append(el('span',hidden.length+' more'));more.onclick=()=>{const next=hidden[0].dataset.key;unrolled=g.id;sidebar();rowOf(next)?.focus({preventScroll:true})};t.append(more)}
  out.push(t)}
 nav.replaceChildren(...out);
 // The one you look at stays where it was on the screen. Another one comes into sight.
 if(listedAt===g.id&&mine)nav.scrollTop=top?top+(mine.offsetTop-seat||0):0;else if(mine){tree.scrollIntoView?.({block:'nearest'});mine.scrollIntoView?.({block:'nearest'})}listedAt=g.id;
 const wait=[$('ask'),$('todo'),$('older')].find(e=>e===document.activeElement); // one of these three may go away below
 if(had)(rowOf(had)||nav.querySelector('[aria-pressed=true]')||rowOf('s/'+g.id)||cv).focus({preventScroll:true});
 const q=M.questions[0],n=M.questions.length,a=$('ask'),titleOf=q=>q.ask||q.t,asks=q=>/^Question/.test(titleOf(q));a.hidden=!q;$('menu').querySelector('i').hidden=!q;
 if(q)a.replaceChildren(el('span',n>1?M.questions.every(asks)?n+' questions wait for you':n+' sessions need you':asks(q)?'Waiting for your answer':titleOf(q)),q.line);
 $('todo').hidden=!all;$('todo').textContent=plural(all,'session')+(all===1?' needs':' need')+' a look';
 $('older').hidden=!M.older.length;$('older').textContent=plural(M.older.length,'older question');
 if(wait&&wait.hidden)(rowOf('s/'+g.id)||cv).focus({preventScroll:true})}
const rowOf=key=>[...$('list').querySelectorAll('[data-key]')].find(e=>e.dataset.key===key);
/* A button that goes through a list. In the list view each click goes on to the next one. Through what needs a look it goes session by
 session, in the order that the round began with: one that you have dealt with is passed over, and new ones come last. */
let lastOne='',lastAt='',order=[];
function round(l,look){if(!l.length)return;const ids=l.map(b=>M.S[b.g].id);
 if(!reads()){visit(l[0],l);if(look){whole='look';tour=ids}return}
 let k=(l.findIndex(b=>b.key===lastOne)+1)%l.length;
 if(look){order=[...new Set([...order,...ids])];const at=order.indexOf(lastAt),to=at<0?-1:ids.indexOf(order.slice(at+1).find(id=>ids.includes(id)));
  if(to<0){order=ids;k=ids.length>1&&l[0].key===lastOne?1:0}else k=to;lastAt=ids[k]} // a new round does not begin with what you just saw
 lastOne=l[k].key;textTo(l[k].g,l[k])}
function controls(){const g=M.S[here()],b=view.open||waiting,a=b&&b.a,on=(id,v)=>$(id).setAttribute('aria-pressed',!!v),held=document.activeElement?.closest('.bar,#log')&&document.activeElement;on('space',!view.mapOn);on('map',view.mapOn);on('orbit',view.orbitOn);on('expand',view.wideOn);on('play',!!playing);
 $('mode').hidden=$('heads').hidden=M.blank;$('play').hidden=!M.loop||!gl;
 $('expand').hidden=$('expand').nextElementSibling.hidden=!g.crowd;$('expand').querySelector('span').textContent=view.wideOn?'Collapse':'Expand';$('tools').hidden=!!b||view.mapOn||M.blank;$('steps').hidden=!b;$('play').textContent=playing?'Stop':'Play handoff';
 if(b){const n=steps.length,issues=n>1&&steps.every(s=>s.n&&s.pulled&&s.g===b.g);$('back').hidden=$('next').hidden=$('count').hidden=$('end').hidden=n<2;$('count').textContent=(issues?'Issue ':'')+(steps.indexOf(b)+1)+' of '+n;$('next').textContent=issues?'Next issue':'Next';if($('hint').style.opacity!=='0')hint('')}
 $('deeds').hidden=!a;if(a)mark($('accept'),a);
 if(!a)logOn=false;drawLog();on('activity',logOn);low=0;if(b)beside(!!a);
 if(held&&held.closest('[hidden]'))cv.focus({preventScroll:true})} // what the keyboard was on is not there any more
/* What you can do with this agent stands in a bar of its own: beside the other one, or above it in a small window. So Previous,
 Next and Close stay where they are from box to box, and a second click on Next can never land on Accept. */
function beside(two){const s=$('steps'),d=$('deeds'),half=s.offsetWidth/2,w=two?d.offsetWidth:0,over=two&&half+10+w+12>(W-side)/2,root=document.documentElement.style,tall=s.offsetHeight||46;d.classList.toggle('over',over);
 low=Math.max(0,tall-46)+(over?(d.offsetHeight||46)+8:0);root.setProperty('--half',half+10+'px');root.setProperty('--bar',tall+8+'px');root.setProperty('--low',low+'px')}

/* ---------- what an agent did, and accepting its work without proof ---------- */
// A save that failed is remembered with the very state that it was for. When the work has changed since, the usual words come back.
let logOn=false,logged='',photo=null;const unsaved=new Set,wish=a=>[a.id,a.lastEdit,a.done].join(' ');
// The words on the button say what a click will do
function mark(e,a){const busy=saving.has(a.id);e.hidden=!(a.open||a.done);e.setAttribute('aria-disabled',busy);e.textContent=busy?'Saving':unsaved.has(wish(a))?'Could not save. Try again':a.done?'Undo acceptance':'Accept without proof';e.title=a.done?'It counts as open again':'You have looked at it yourself. It still does not count as proved'+(a.team?'. This covers the whole team':'')}
const shotAt=a=>'api/shot?id='+encodeURIComponent(a.id)+'&t='+a.shot;
const rowsOf=l=>{const o=el('ol',null,{className:'did'});for(const [at,word,text,tone] of l){const r=el('li');r.append(el('time',at),' ',el('b',word,tone?{tone:toneOf(tone)}:{}),' ',el('span',text));o.append(r)}return o};
// Titles and lists: the helpers that have no box of their own, and then what it did
function did(a){const crew=a.crew||[];return[...(crew.length?[[crew[0].name.replace(/ \S+$/,'')==='Job'?'The other jobs':'Its helpers',rowsOf(crew.map(h=>[h.name,h.st,h.job+' '+h.now,h.st]))]]:[]),...(a.log.length?[['Activity',rowsOf(a.log.map(e=>[e.at,e.word,e.text,e.bad&&'Check failed']))]]:crew.length?[]:[['',el('p','The log names nothing that it did.')]])]}
function drawLog(){const p=$('log'),b=view.open||waiting,a=b&&b.a;p.hidden=!logOn||!a;if(p.hidden){logged='';photo=null;return}
 const key=JSON.stringify([b.key,b.t,a]);if(key===logged)return;const same=logged.startsWith(JSON.stringify([b.key]).slice(0,-1)),top=p.scrollTop,on=document.activeElement,held=on!==p&&p.contains(on);logged=key;
 let shot=[];if(a.shot){const url=shotAt(a);if(photo?.url!==url){const link=el('a',null,{href:url,target:'_blank',rel:'noopener'});link.append(el('img',null,{src:url,alt:'Latest screenshot from '+b.t}));photo={url,link}}shot=[el('h3','Latest screenshot'),photo.link]}else photo=null;
 p.replaceChildren(el('h2',b.t),...[a.asked,a.check].filter(Boolean).map(s=>el('p',s)),...shot,...did(a).flatMap(([t,e])=>t?[el('h3',t),e]:[e]));p.scrollTop=same?top:0;if(held)(photo?photo.link:p).focus({preventScroll:true})}
function activity(on=!logOn,key=false){logOn=on;controls();paint();if(on&&key)$('log').focus({preventScroll:true});else if(!on)$('activity').focus({preventScroll:true})}

/* ---------- the line at the top: only when what you see may be old, or when the office has a problem ---------- */
let told={text:'',late:false};
function notice(text=told.text,late=told.late){told={text,late};const e=$('bad'),t=text||(M.loop&&W<=860?'Sample office: these agents are made up.':'');if(e.textContent!==t)e.textContent=t;e.hidden=!t;document.body.classList.toggle('late',late);
 const h=t?e.offsetHeight||0:0;if(h!==strip){strip=h;document.documentElement.style.setProperty('--strip',h+'px');M.S.forEach(fitOf);mapCam=null;paint()}}

/* ---------- the background ---------- */
function dress(){const r=document.documentElement.style;r.setProperty('--panel',th.panel);r.setProperty('--acc',th.acc);$('looks').replaceChildren(...THEMES.map(t=>{const b=el('button',null,{type:'button'});b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',t===th);const i=el('i');i.style.background=t.name==='Black'?'#000':t.name==='Dark gray'?'#33383c':'#0b3440';b.append(i,t.name);
 b.onclick=()=>{th=t;try{localStorage.setItem('look',t.name)}catch{}app?.postMessage({path:'/app/look',name:t.name}).catch(()=>{});M.all.forEach(forget);for(const f of fronts)f.old=true;dress();menu(false);$('look').focus();paint()};return b}))}
function menu(on){$('looks').hidden=!on;$('look').setAttribute('aria-expanded',on);if(on)$('looks').querySelector('[aria-checked=true]').focus()}

$('space').onclick=()=>setMap(false);$('map').onclick=()=>setMap(true);$('orbit').onclick=()=>setOrbit(!view.orbitOn);$('expand').onclick=()=>setWide(!view.wideOn);$('recenter').onclick=recenter;$('play').onclick=play;$('astext').onclick=()=>textView($('text').hidden);
$('back').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('close').onclick=()=>{shut();cv.focus({preventScroll:true})};$('menu').onclick=()=>document.body.classList.contains('menu')?putAway():document.body.classList.add('menu');$('look').onclick=()=>menu($('looks').hidden);
$('ask').onclick=()=>round(M.questions);$('todo').onclick=()=>round(toCheck(),true);$('older').onclick=()=>round(M.older);
$('activity').onclick=e=>activity(!logOn,e.detail===0);
$('accept').onclick=()=>press((view.open||waiting)?.a);
