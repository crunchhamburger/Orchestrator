'use strict';
// Keeps the page up to date and starts it. Every two seconds it asks the office how things stand. It sends something only
// when you press "Accept without proof" or undo that, and in the Mac app the number for the Dock and the moves of the window.

/* ---------- a new answer: what is still there keeps its place in the picture, and only what changed is drawn again ---------- */
// What the page itself writes on a box. Everything else on it comes from the record.
const OWN=new Set(['key','g','out','hot','vel','pulled','rank','big','small','stale','face','text','slot','sheet','flat','from','go','age']);
const shapeOf=(r,boxes)=>JSON.stringify([r.crowd||0,r.links,boxes.map(b=>[b.id,b.alone?0:b.p,b.s,b.n,b.shape])]);
const live=g=>!!g&&M.S[g.i]===g,inSight=g=>{const d=stationFor(g.i)-view.t;return view.map>0||view.mapOn||d>-1.5&&d<3};
const said=b=>JSON.stringify([b.t,b.line,b.st,b.who,b.d]);
// One session that changed. Gives back where its boxes stood when they have to be placed again, or else null.
function renewSession(g,r,text,gone){const raw=rawBoxes(r),byId=new Map(g.boxes.map(b=>[b.id,b])),stood=shapeOf(r,raw)===shapeOf(g,g.boxes)?null:new Map(g.boxes.map(b=>[b,local(g,b,view.spread)]));
 const boxes=raw.map(n=>{const b=byId.get(n.id);if(!b)return Object.assign(boxOf(n,g.id,g.i),{age:0});byId.delete(n.id);const t=JSON.stringify(n);if(t===b.text)return b;
  if(b.n&&!n.n){for(const k of ['slot','sheet','flat','rank'])delete b[k];b.out=b.vel=0;b.pulled=false} // it no longer stands in a crowd
  for(const k of Object.keys(b))if(!(k in n)&&!OWN.has(k))delete b[k];return Object.assign(b,n,{text:t})});
 for(const b of byId.values())gone.add(b);for(const k of ['crowd','state','daily'])if(!(k in r))delete g[k];Object.assign(g,r,{boxes,text});return stood}
// Where the page opens: at the session that needs you, or else the newest that works, or else the newest
const startPlace=()=>{if(globalThis.officeDesk&&M.S[0]?.jobId)return 0;const first=st=>M.S.findIndex(g=>g.st===st),a=first('Needs you'),b=first('Working');return a>=0?a:Math.max(0,b)};
function take(records){const list=records.length?records:[NOBODY],texts=list.map(r=>JSON.stringify(r)),was=M.S;if(texts.length===was.length&&texts.every((t,i)=>t===was[i].text))return false;
 const empty=M.blank,at=here(),cur=was[at],place=stationFor(at),apart=was[wide],back=before&&was[indexOf(before.goal)],asked=M.questions.length,told_=fronts.map(f=>said(f.b)),homes=fronts.map(f=>f.home||worldOf(f.b,stationFor(f.b.g))),st=view.open&&view.open.st;
 const old=new Map(was.map(g=>[g.id,g])),gone=new Set,changed=new Set,moved=new Map,stood_=view.map>0&&!still()&&!empty?mapSeen():null,apartBy=still()?0:view.spread;
 // Every session gets its new number before any place is worked out, or the boxes of an expanded crowd would start from a wrong one
 list.forEach((r,i)=>{const g=old.get(r.id);if(g)g.i=i});if(apart)wide=list.findIndex(r=>r.id===apart.id);
 M.S=list.map((r,i)=>{let g=old.get(r.id);old.delete(r.id);if(!g){g=sessionOf(r,i,texts[i]);for(const b of g.boxes)b.age=0;changed.add(g);moved.set(g,null)}
  else{if(g.text!==texts[i]){changed.add(g);const stood=renewSession(g,r,texts[i],gone);if(stood)moved.set(g,stood)}for(const b of g.boxes)b.g=i}return g});
 const clear=g=>{if(gl)for(const l of g.lines||[])if(l)R.free(l);g.lines=null};
 for(const g of old.values()){g.boxes.forEach(b=>gone.add(b));clear(g)}for(const b of gone)forget(b);if(gone.size)listed=''; // no button in the sidebar may hold on to a box that is gone
 const turned=was.some((g,i)=>M.S[i]!==g);
 M.tally();ranks();
 // The road shifts, so that the session you look at keeps its place. When it is gone, the one after it takes the place.
 if(!M.loop)M.base=empty||M.blank?0:place-(live(cur)?cur:was.slice(at+1).find(live)||was.slice(0,at).reverse().find(live)||M.S[0]).i;
 if(empty||M.blank){fold();before=null;home();view.mapOn=false;view.map=view.spread=0;wide=-1;view.t=view.goal=anchor=stationFor(startPlace());settling=true}
 for(const [g,stood] of moved){clear(g);arrange(g);const calmly=still()||!inSight(g)||empty;
  for(const b of g.boxes){const p=stood&&stood.get(b);if(calmly)b.age=b.go=1;else if(p){const q=settled(g,b,view.spread);if(Math.hypot(...q.map((v,k)=>v-p[k]))>.01){b.from=p;b.go=0}}}if(stood&&!calmly)g.wired=0}
 for(const g of changed){for(const b of g.boxes){const f=faceOf(b);if(b.face!==f){if(b.face)b.stale=true;b.face=f}}if(moved.has(g)||g.crowd){fitOf(g);if(!g.view||still()||empty||!inSight(g))g.view=g.fit}}
 if(moved.size||old.size||[...changed].some(g=>g.crowd))mapCam=null;
 if(stood_&&!M.blank){const q=mapView();mapSlide={D:stood_.D-q.D,f:stood_.f.map((v,k)=>v-q.f[k])}}
 // Everything that remembers a session or a box
 wide=live(apart)&&apart.crowd?apart.i:-1;if(wide>=0&&!M.loop)wideAt=stationFor(wide); // A crowd that is none any more: the camera goes on from where it stands
 if(wide<0){if(apartBy>0&&live(apart)){const w=apart.wideSeen||apart.wideView;apart.view={...apart.view,D:mix(apart.view.D,w.D,apartBy),f:mix3(apart.view.f,w.f,apartBy)};turn[0]+=(w.yaw-YAW)*apartBy;turn[1]+=(w.pitch-PITCH)*apartBy}view.wideOn=false;view.spread=speed.spread=0}
 if(before){before.goal=live(back)?stationFor(back.i):place;if(!live(before.wide)||!before.wide.crowd)before.wideOn=false;if(gone.has(before.sel))before.sel=null}
 // Whoever is new joins the round of Previous and Next
// In the round of what needs a look, each session keeps its place and shows what matters most in it now
 steps=steps.filter(b=>!gone.has(b));{const o=view.open||waiting,g=o&&!gone.has(o)&&M.S[o.g];if(whole==='look'){const best=new Map(toCheck().map(b=>[M.S[b.g].id,b]));if(g)best.set(g.id,o);tour=[...new Set([...tour,...best.keys()])].filter(id=>best.has(id));steps=tour.map(id=>best.get(id))}else if(whole&&g)steps=whole==='crowd'&&g.helpers.length?g.helpers:inOrder(g)}
 seen=seen.filter(e=>!gone.has(e.b));if(gone.has(view.hover))view.hover=null;if(gone.has(view.sel))view.sel=null;if(playing&&(!live(playing.g)||moved.has(playing.g)))stopPlay();
 fronts.forEach((f,k)=>{if(gone.has(f.b))f.home=homes[k];else if(said(f.b)!==told_[k])f.old=true});
 const left=[view.open,waiting].find(b=>b&&gone.has(b));
 if(left){shut(nameOf(left)+' is no longer in the list');hint(nameOf(left)+' is no longer in the list');for(const f of fronts)if(f.home)f.quick=true}
 else if(!empty&&!M.blank&&!live(cur)){say(cur.name+' is no longer in the list');hint('No longer in the list: '+cur.short)}
 else if(view.open&&view.open.st!==st)tell(view.open);
 else if(!empty&&M.questions.length>asked){const q=M.questions.find(q=>changed.has(M.S[q.g]));if(q)say(spoken(M.S[q.g].name,q.t+': '+q.line))}
 if(empty)hello();
 if(unseen())return true; // it is drawn once when the window can be seen again
 if(reads())drawText();controls();if(!reads()&&(empty||M.blank||old.size||turned||fronts.length||[...changed].some(inSight)))paint();else sidebar();return true}

/* ---------- asking the office ---------- */
const app=window.webkit?.messageHandlers?.office;
let S=null,demo=false,old=false,asking=null,badge='',made=null;const saving=new Set; // the agents whose review is on its way to the office
const when=t=>new Date(t).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});
const fresh=[]; // who waits for the next good answer
// One question at a time. Whoever asks while one is on its way waits for that one.
const tick=()=>asking||(asking=look_().finally(()=>{asking=null}));
async function look_(){if(demo)return;let got=null;
 const desk=globalThis.officeDesk,queued=desk?.refresh();
 try{const r=await fetch('api/state',{cache:'no-store',signal:AbortSignal.timeout(1e4)});if(r.ok)got=await r.json();else if(!S&&r.status===404)demo=await r.text()==='demo'}catch{}
 // Made-up sessions only when the office itself says that this is the sample
 if(demo){M.loop=true;made=SAMPLE;take(made);return status()}
 if(desk){await queued;got=desk.localState(got)}
 const load=got?.loading,far=load?.total?load.done+' of '+load.total:'';old=!got||!!load||Date.now()-got.readAt>2e4;
 try{if(got&&!load){S=got;try{take(desk?desk.records(S):fromOffice(S))}finally{for(const f of fresh.splice(0))f()}}else if(!S)take([load?blank('Reading your logs',got.trouble||(far?far+' are read':'Your agents appear once they are read')):blank('Agent Office is not answering','It is asked again every 2 seconds')]);status(got,far)}
 catch(e){console.error(e);notice('This page hit an error and may be out of date. Reload it.',true)}}
const hello=()=>{if(gl&&!M.blank)hint('Scroll to fly, drag to move, click a box to open it',7000)};
function status(got,far){if(!demo&&!S)return;
 const need=demo?M.questions.length:S.agents.filter(a=>a.status==='needs').length,n=old?0:need,title=(demo?'Sample: ':old?'Not live: ':n?`(${n}) `:'')+'Agent Office';if(document.title!==title)document.title=title;
 const news=n+' '+old;if(app&&news!==badge){badge=news;app.postMessage({path:'/app/badge',count:n,live:!old}).catch(()=>{})}
 const on=demo?'':S.sources.filter(s=>s.files).map(s=>({claude:'Claude Code',codex:'Codex',other:'inbox'})[s.kind]).join(' and ');
 const src=demo?'Sample office: these agents are made up':old?'Not live':on?on+', live'+(S.hidden?'. '+S.hidden+' older ones not shown':''):'No recent agent logs found on this computer yet';const shown=globalThis.officeDesk?.source()||src;if($('src').textContent!==shown)$('src').textContent=shown;
 if(demo)return notice('',false);const then='This is how things stood on '+when(S.readAt)+'.';
 notice(!old?S.trouble||'':!got?'Agent Office is not answering. '+then+' It is asked again every 2 seconds.':got.loading?'Agent Office has restarted and is reading your logs'+(far&&', '+far)+'. '+then:'The logs were last read on '+when(S.readAt)+', so this may be out of date.'+(S.trouble?' '+S.trouble+'.':''),old)}

/* ---------- the one thing you can change here ---------- */
async function send(path,more){
 if(app)return(await app.postMessage({path:'/'+path,body:JSON.stringify(more)})).status===200;
 return(await fetch(path,{method:'POST',headers:{'x-office':'1'},body:JSON.stringify(more),signal:AbortSignal.timeout(1e4)})).ok}
// Each agent has a save of its own, so one that takes long keeps no other one waiting. The button says so until the new answer is there.
async function accept(a){if(!a||saving.has(a.id))return;if(demo)return pretend(a);
 const shown=()=>{controls();if(reads())drawText()},asked=wish(a);saving.add(a.id);for(const w of unsaved)if(w.startsWith(a.id+' '))unsaved.delete(w);shown();
 const ok=await send('api/review',{id:a.id,lastEdit:a.lastEdit,undo:a.done}).catch(()=>false);if(!ok)unsaved.add(asked);
 // An answer that was already on its way may not know about it yet, so the one after it counts. If the office stops just then, the
 // button waits until it answers again: it must not say that nothing was saved, nor change its words under a second press.
 if(asking)await asking;if(ok){const news=new Promise(r=>fresh.push(r));tick();await news}else await tick();saving.delete(a.id);pressed.set(a.id,performance.now());shown()}
// A second press right after the first one, or right after the words on the button have changed, must not take back what the first one did
const pressed=new Map;
function press(a){if(!a)return;const t=performance.now();for(const [id,at] of pressed)if(t-at>=500)pressed.delete(id);const twice=pressed.has(a.id);pressed.set(a.id,t);if(!twice)return accept(a)}
addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter'&&e.target.closest?.('.accept'))e.preventDefault()},true); // nor a key that is held down
// In the sample nothing is saved: the page plays what the office would answer
function pretend(a){made=made.map(r=>!r.boxes.some(b=>b.a&&b.a.id===a.id)?r:a.done?SAMPLE.find(s=>s.id===r.id):{...r,boxes:r.boxes.map(b=>b.a?{...b,a:{...b.a,open:false,done:true}}:/^(?:Check failed|Not proved)$/.test(b.st)?{...b,st:'Finished',d:[b.d[0],'You accepted it without proof.',b.d[2],'Nothing is open.']}:b)});take(made)}

/* ---------- when the window cannot be seen nothing is drawn, but the office is still asked and the Dock keeps its number ---------- */
function sight(){prev=0;if(unseen()){if(raf){cancelAnimationFrame(raf);raf=0}return}if(reads())drawText();controls();paint();tick()}
document.addEventListener('visibilitychange',sight);
document.addEventListener('office:visible',e=>{away=!e.detail;sight()});
// Without the graphics card there is only the text. It says why, and it cannot be closed until the picture is back.
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;gl=null;if(raf){cancelAnimationFrame(raf);raf=0}fronts=[];if(reads()){const had=document.activeElement===$('astext');$('astext').hidden=true;noPicture();drawText();if(had)textFocus(textAt('top'))}else textView(true);controls();say('The picture stopped. Here is everything as text.')});
cv.addEventListener('webglcontextrestored',()=>location.reload());
// In the Mac app there is no title bar: the top of the window moves it, and a double-click there zooms it. 52 points, as in mac/AgentOffice.swift.
if(app){document.body.classList.add('app');document.addEventListener('mousedown',e=>{if(e.button===0&&e.clientY<52&&!e.target.closest('button,a,summary'))app.postMessage({path:e.detail===2?'/app/zoom':'/app/drag'}).catch(()=>{})})}

/* ---------- start ---------- */
M=model([blank('Opening the office','Your agents appear once the logs are read')],{loop:false});
for(const g of M.S){arrange(g);for(const b of g.boxes)b.face=faceOf(b)}
if(gl)numbers();dress();refit();controls();if(!gl)textView(true);paint();
tick();setInterval(tick,2000);
