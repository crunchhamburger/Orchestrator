import { C, lanes, views, duration } from './atlasmodel.js';
import { hitAt, bead, ground, paint } from './atlasdraw.js';
import { liveWorkspace, api, confirmedHandoff } from './atlaslive.js';
// An already paired browser may receive a one-use launcher fragment.
if(location.hash)window.history.replaceState(null,'',location.pathname+location.search);
const root=document.getElementById('ao-workspace');
const $=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s));
const stage=$('.ao-stage'),map=$('.ao-map'),mat=$('.ao-nodes'),canvas=$('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const panel=$('.ao-side'),resizer=$('.ao-resize'),details=$('.ao-details'),trail=$('.ao-trail'),search=$('.ao-find'),input=$('.ao-find input');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const paths={
 down:'m6 9 6 6 6-6',terminal:'M3 4h18v16H3zM6 9l3 3-3 3m6-1h5',
 play:'M6 4l13 8-13 8Z',pause:'M7 4h2v16H7ZM15 4h2v16h-2Z',prev:'M5 5v14M19 5 8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
 atlas:'M2 11C2 5 7 2 14 3C21 4 23 10 21 16C19 22 12 22 6 19C3 17 2 14 2 11Z M6 11C6 7 10 5 14 7S19 14 16 16S6 17 6 11ZM10 11a2 2 0 1 0 4 1a2 2 0 1 0-4-1',
 team:'M9 2h6v6H9zM2 16h5v5H2zM9.5 16h5v5h-5zM17 16h5v5h-5zM12 8v8M4.5 16v-4h15v4',
 flow:'M3 5h13a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h13m-3-3 3 3-3 3M3 3v4',
 dial:'M20 14a8 8 0 1 1-10-10M12 1v4m5-3-1.6 3.4M21 5l-3 2.2M23 10l-3.5.6M8.5 12.5l2.4 2.5 4.8-5',
 history:'M3 5v5h5M3 10A9 9 0 1 1 4.5 17M12 7v5l3.5 2',
 search:'M17.5 10.5a7.25 7.25 0 1 1-14.5 0 7.25 7.25 0 1 1 14.5 0ZM16 16l5 5',
 panel:'M4 3.5h16a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 19V5A1.5 1.5 0 0 1 4 3.5ZM15 4v16',
 hand:'M7 13V5a1.6 1.6 0 0 1 3.2 0v6M10.2 5V3a1.6 1.6 0 0 1 3.2 0v8m0-6a1.6 1.6 0 1 1 3.2 0v7m0-4a1.6 1.6 0 1 1 3.2 0v7.5a6 6 0 0 1-6 6h-1.5c-3 0-4.4-1.4-6-3.6l-3.1-4.7c-1.4-2.3.8-3.5 2.5-1.9L7 13',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',close:'M6 6l12 12M18 6 6 18',go:'m9 6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',tree:'M6 8a2.6 2.6 0 1 1 0-5.2A2.6 2.6 0 0 1 6 8ZM6 8v8m0-4h7a4 4 0 0 0 4-4m0 0a2.6 2.6 0 1 1 0-5.2A2.6 2.6 0 0 1 17 8ZM6 21.2A2.6 2.6 0 1 1 6 16a2.6 2.6 0 0 1 0 5.2Z',
 paper:'M6 3h9l4 4v14H5V3zm8 1v4h4M8.5 12h7m-7 4h5',room:'M3 4h14v11H9l-5 4v-4H3zM20 8h2v12l-4-2h-5M7 8h6m-6 3h4',
 box:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 air:'M4 16V5h16v11M2 17h20l-1 2H3z',verify:'m12 2 8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5ZM8 11l3 3 5-5',
 code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',test:'m6 3h12M9 3v7L3 20q0 1 2 1h14q2 0 2-1l-6-10V3M7 14h10',
 yes:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-13 0 3 3 5-6',link:'M10 14a5 5 0 0 1 0-7l3-3a5 5 0 0 1 7 7l-2 2M14 10a5 5 0 0 1 0 7l-3 3a5 5 0 1 1-7-7l2-2',
 note:'M4 5h16v10l-5 5H4zM14 20v-6h6M8 9h8',
};
function elem(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function icon(name){
 const mark=$('template[data-brand="'+name+'"]');
 if(mark){const v=mark.content.firstElementChild.cloneNode(true);v.classList.add('ao-mark');v.setAttribute('aria-hidden','true');v.querySelector('title')?.remove();return v}
 const ns='http://www.w3.org/2000/svg',v=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
 v.setAttribute('viewBox','0 0 24 24');v.classList.add('ao-i');v.setAttribute('aria-hidden','true');p.setAttribute('d',paths[name]||paths.paper);v.append(p);return v;
}
function button(cls,label){const el=elem('button',cls);el.type='button';el.setAttribute('aria-label',label);return el}
for(const e of all('[data-icon]'))e.replaceWith(icon(e.dataset.icon));

let current=null,items={},label={},compact={},groups=[],logbook=[];
const chipName=(id,tiny)=>tiny&&compact[id]?compact[id]:items[id].name;
let mode='atlas',chosen='lead',opened=false,hand=false,history=[],W=0,H=0,dpr=1,pose={x:0,y:0,k:1},scene,anim=0,hover='';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),fade=t=>t*t*(3-2*t);

function save(){
 try{sessionStorage.setItem('ao-map:'+selectedId,JSON.stringify({mode,chosen,opened,panel:!panel.hidden}))}catch{}
}
function restoreState(){
 try{
   const d=JSON.parse(sessionStorage.getItem('ao-map:'+selectedId));
   if(!d||!Object.hasOwn(views,d.mode)||!Object.hasOwn(items,d.chosen))return;
   mode=d.mode;chosen=d.chosen;opened=!!d.opened;panel.hidden=resizer.hidden=d.panel===false;
 }catch{}
}

for(const [id,text] of Object.entries(views)){
 const el=button('ao-view',text);el.dataset.mode=id;el.append(icon(id),document.createTextNode(text));$('.ao-center').append(el);
}
function itemLink(id,more=false){
 const a=items[id],el=button('ao-item',a.name+' · '+a.title);
 el.dataset.id=id;el.style.setProperty('--ink',a.ink);const arrow=icon('go');arrow.classList.add('ao-go');
 const name=elem('span','ao-what',a.name);el.append(icon(a.mark),name);
 if(more)name.append(elem('small','',a.title));
 else if(label[id])el.append(elem('span','ao-flag',label[id]));
 el.append(arrow);return el
}
function group(text,ids){
 const row=elem('div','ao-group'),head=elem('h3','ao-label',text);
 row.append(head);
 for(const id of ids)row.append(itemLink(id));details.append(row);
}
function showShares(facts){
 const {shares,m}=current;
 const roles=[m.author,'GPT review','Plan checks'];
 const colors=[C.code,C.review,C.context];
 const summary=shares?.map((v,i)=>roles[i]+' '+v+'%').join(' · ');
 if(chosen==='lead'){
   const cost=facts.querySelector('dd:last-child'),jump=button('ao-usage-link','Inspect token usage');
   jump.dataset.id='usage';jump.append(document.createTextNode(cost.textContent),icon('go'));
   cost.replaceChildren(jump);
 }
 if(!shares)return;
 const bar=elem('div','ao-meter');
 bar.setAttribute('role','img');bar.setAttribute('aria-label',summary);
 for(const [index,part] of shares.entries()){
   if(!part)continue;
   const segment=elem('i','');
   segment.style.flexGrow=String(part);segment.style.backgroundColor=colors[index];
   bar.append(segment);
 }
 if(chosen==='usage'){
   details.insertBefore(bar,facts);
   for(const [index,term] of Array.from(facts.querySelectorAll('dt')).slice(0,3).entries()){
     const percent=elem('span','ao-percent',shares[index]+'%');
     percent.style.color=colors[index];term.append(percent);
   }
 }else{
   const jump=button('ao-shares','Token breakdown · '+summary);
   jump.dataset.id='usage';jump.title=summary;
   const row=elem('span','ao-parts');
   for(const [i,text] of ['Code','Review','Plan'].entries()){
     const key=elem('span','',text+' '),value=elem('span','ao-percent',shares[i]+'%');
     value.style.color=colors[i];key.append(value);row.append(key);
   }
   jump.append(bar,row);details.append(jump);
 }
}

function refreshDetails(){
 const a=items[chosen],tag=elem('div','ao-heading');tag.style.setProperty('--ink',a.ink);
 tag.append(icon(a.mark),document.createTextNode(a.id==='lead'?'ChatGPT · Orchestrator':a.name));
 const head=elem('h2','',a.title),desc=elem('p','ao-desc',a.copy),facts=elem('dl','ao-facts');
 for(const [k,v] of a.facts)facts.append(elem('dt','',k),elem('dd',/^(Verified|Confirmed|Accepted|Passed|[0-9]+ passed)$/.test(v)?'ao-pass':/pending|failed|blocked|changes|check evidence|hold/i.test(v)?'ao-hold':'',v));
 details.replaceChildren(tag,head,desc,facts);
 if(chosen==='lead'||chosen==='usage')showShares(facts);
 if(chosen==='lead'&&!current.ready){const tip=elem('p','ao-next',current.next);details.append(tip)}
 group(({lead:'Workflow',room:'Design exchange',code:'Subtasks',review:'Review links',test:'Test groups',context:'Shared records',patch:'Files and review'})[chosen]||'Linked work',a.links);
 if(chosen==='lead')group('Creative discussion',['room']);
 else if(a.lane!=='room'&&chosen!=='context')group('Project',['context']);
 if(a.ref){const ref=elem('div','ao-ref');ref.append(icon('link'),document.createTextNode(a.ref));details.append(ref)}
 inspectLinks(a);details.scrollTop=0;
}
function makeControls(){
 startPlayer.classList.toggle('ao-principal',chosen==='lead');
 startPlayer.hidden=!!film||mode!=='flow'||opened||logbook.length<2;setGapButton();closePlayer.hidden=!film;
 trail.classList.toggle('ao-short',!startPlayer.hidden);
 if(film){renderReplay();return}
 for(const e of all('[data-mode]'))e.setAttribute('aria-pressed',e.dataset.mode===mode?'true':'false');
 $('[data-op=hand]').setAttribute('aria-pressed',String(hand));
 $('[data-op=shared]').setAttribute('aria-pressed',String(chosen==='context'));
 $('[data-op=panel]').setAttribute('aria-expanded',String(!panel.hidden));
 const back=button('ao-square','Go back');back.dataset.op='back';back.append(icon('back'));
 const home=button('','Project overview');home.dataset.op='home';home.textContent='Overview';
 trail.replaceChildren();
 if(chosen==='lead'&&!opened){
   if(history.length)trail.append(back);
   const viewNames={atlas:'Project atlas',team:'Team structure',flow:'Task handoffs',dial:'Test results'};
   trail.append(elem('span','ao-current',viewNames[mode]));
 }else{
   if(history.length)trail.append(back);
   trail.append(home,icon('go'));
   const a=items[chosen];
   if(a.id!==a.lane&&W>570){const parent=button('',items[a.lane].name);parent.dataset.id=a.lane;parent.textContent=items[a.lane].name;trail.append(parent,icon('go'))}
   trail.append(elem('span','ao-current',chipName(chosen,W<485)));
 }
 $('.ao-hint').textContent=hand?'Pan mode · Drag anywhere':chosen==='lead'&&!opened?({atlas:'Drag to arrange · Click to open',team:'Select a lane to see tasks',flow:'',dial:groups.length?'One mark per check':'No check counts recorded'})[mode]:'';
}
function searchResults(){
 const s=input.value.toLowerCase().trim(),arr=Object.values(items).filter(a=>!s||[a.name,a.title,label[a.id],a.ref,a.copy,...a.facts.flat()].join(' ').toLowerCase().includes(s));
 if(s)arr.sort((a,b)=>Number(b.name.toLowerCase().includes(s))-Number(a.name.toLowerCase().includes(s)));
 const out=$('.ao-results');out.replaceChildren(...arr.map(a=>itemLink(a.id,true)));out.scrollTop=0;
 if(!arr.length)out.append(elem('p','','No matches in this project.'));
}
function find(open){if(open&&!projectMenu.hidden)projects(false,false);search.hidden=!open;if(open){input.value='';searchResults();input.focus({preventScroll:true})}else $('[data-op=find]').focus({preventScroll:true})}
input.addEventListener('input',searchResults);


const positions=new Map();
const shelf=()=>current.m.id+'/'+mode+'/'+(opened?chosen:'overview');
function restoreAction(){
 const changed=positions.has(shelf());
 $('.ao-tidy').hidden=!changed;$('.ao-hint').hidden=changed;setGapButton();
}
function arrange(s){
 const map=positions.get(shelf());
 for(const n of [...s.nodes,...s.areas]){
   n.ox??=n.x;n.oy??=n.y;
   const d=map?.get(n.id);
   n.x=n.ox+(d?.x||0)*s.width;n.y=n.oy+(d?.y||0)*s.height;
 }
 restoreAction()
}
function moveNode(id,dx,dy,orig){
 const key=shelf();if(!positions.has(key))positions.set(key,new Map());
 const table=positions.get(key);
 const branches={room:['idea','critique','revision'],code:['repo','source','tests'],review:['verdict','test','air']};
 const children=(mode==='team'&&!opened)?branches[id]||[]:[];
 for(const token of [id,...children]){
   const initial=orig.get(token)||{x:0,y:0};
   table.set(token,{x:initial.x+dx/(scene.width*pose.k),y:initial.y+dy/(scene.height*pose.k)});
 }
 arrange(scene);draw();
}
function graphFor(view,selected,focus){
 const small=W<479,mid=W<655,tall=H>W*1.14;
 const pad=small?4:Math.max(10,(W-1280)/2),top=small?59:48;
 const height=Math.min(825,H-top-(small?71:86)),width=W-pad*2;
 const sy=top+((H-top-(small?71:86))-height)/2;
 const X=f=>pad+f*width,Y=f=>sy+f*height;
 const S={ink:items[selected].ink,nodes:[],edges:[],words:[],areas:[],view,focus,selected,width,height,small,mid};
 const put=(id,x,y,look='area',sub='',name='')=>{
  const n={id,x:X(x),y:Y(y),look,sub,name:name||chipName(id,mid)};
  S.nodes.push(n);return n;
 };
 const line=(a,b,col,style='track',o={})=>S.edges.push({a,b,col,style,...o});
 const word=(txt,x,y,col='#acadb6',size=12,align='center')=>S.words.push({txt,x:X(x),y:Y(y),col,size,align});
 const island=(n,i,sw,sh,scale=1)=>{
   S.areas.push({id:n.id,x:n.x,y:n.y,seed:i,w:sw*Math.min(width,height*1.93)*scale,h:sh*Math.min(height,width*1.10)*scale,ink:items[n.id].ink});
 };
 // A detail view stays in the same plane. Its parent, children and related records are paths, not dialogs.
 if(film&&view==='flow')return replayMap(S,put,line,word);
 const owner=items[selected].lane;
 const child=selected!==owner;
 const isProof=view==='dial'&&['test','added','base','contract'].includes(selected);
 const zoomed=focus&&!isProof;
 if(zoomed){
   const a=items[selected],links=a.links;
   const up=child?owner:selected==='test'?'review':'lead';
   const from=put(up,.5,.055,'small'),key=put(selected,.5,.305,'lane',label[selected]);
   line(from,key,a.ink,'spine');
   if(view==='atlas'){island(key,lanes.indexOf(owner),.72,.67);island(from,lanes.indexOf(items[up].lane),.29,.23)}
   const rows=links.length>3?Math.ceil(links.length/2):3;
   const lr=links.length>3,vert=view==='flow';
   const horiz=lr?2:links.length;
   links.forEach((id,i)=>{
     let x,y;
     if(lr){x=i%2?.743:.257;y=.54+Math.floor(i/2)*(.38/(rows-1))}
     else if(vert){x=i%2?.68:.32;y=.545+i*.183}
     else if(small){x=[.204,.5,.796][i];y=i===1?.874:.628}
     else{x=(i+.5)/horiz;y=view==='atlas'&&i%2?.83:.69}
     const n=put(id,x,y,mid?'small':'task',mid?'':label[id],id==='tests'&&W<630?compact.tests:'');
     if(view==='atlas')island(n,(lanes.indexOf(owner)+i+1)%7,small?.54:lr?.43:.44,small?.36:lr?.34:.45);
     if(view==='flow'&&i&&!lr)line(S.nodes.at(-2),n,items[id].ink,'route');
     else line(key,n,items[id].ink,view==='team'?'tree':lr?'branch':vert?'branch':'spine',{side:x<.5?-1:1});
   });
   if(view==='dial')S.detailDial={x:key.x,y:key.y,r:Math.min(height*.16,width*.18)};
   S.focusPoint=key;S.detail=true;
 }else if(view==='atlas'){
   const coords=small?[
    [.48,.119,.66,.36],[.205,.337,.6,.36],[.493,.521,.65,.45],[.79,.29,.62,.40],
    [.773,.698,.66,.42],[.449,.889,.57,.36],[.187,.702,.55,.38]
   ]:[
    [.49,.162,.49,.53],[.171,.332,.49,.61],[.46,.53,.556,.586],[.793,.303,.47,.58],
    [.792,.718,.536,.626],[.48,.872,.466,.472],[.172,.755,.47,.52]
   ];
   const n=lanes.map((id,i)=>{const [x,y,w,h]=coords[i],a=put(id,x,y);island(a,i,w,h);return a});
   line(n[0],n[1],C.room,'arc',{bend:1,muted:true});line(n[0],n[2],C.code,'arc',{bend:.48});
   line(n[2],n[3],C.review,'arc',{bend:-.5});line(n[3],n[4],C.review,'arc',{bend:-.48});
   line(n[4],n[5],C.air,'arc',{bend:-.68});
   for(const i of [1,2,5])line(n[6],n[i],C.context,'share',{bend:-.27});
 }else if(view==='team'){
   const head=put('lead',.5,.095,'lane',mid?'':'Orchestrator');
   const xs=small?[.173,.5,.827]:[.167,.5,.833];
   const chiefs=['room','code','review'].map((id,i)=>{
     const n=put(id,xs[i],.37,mid?'area':'lane',mid?'':({room:'Creative work',code:'Implementation',review:'Verification'})[id]);
     line(head,n,items[id].ink,'tree');return n
   });
   const sets=[['idea','critique','revision'],['repo','source','tests'],['verdict','test','air']];
   for(let i=0;i<3;i++){
    const first=chiefs[i];let prev=first;
    sets[i].forEach((id,j)=>{
      const n=put(id,xs[i],.560+j*.172,'small','',compact[id]&&W<630?compact[id]:id==='tests'?compact.tests:id==='idea'?'Proposal':id==='revision'?'Synthesis':id==='critique'?'Critique':'');
      line(prev,n,items[id].ink,'spine');prev=n
    });
   }
   const shared=put('context',small?.83:.84,.095,'small');line(head,shared,C.context,'share');
 }else if(view==='flow'){
   const q=small?[.192,.5,.808]:[.17,.50,.83];
   const r1=small?.263:.24,r2=small?.636:.602,r3=small?.922:.89;
   const p=put('lead',q[0],r1,'lane',label.lead);
   const a=put('code',q[1],r1,'lane',label.code);
   const b=put('review',q[2],r1,'lane',label.review);
   const c=put('test',q[2],r2,'lane',label.test);
   const d=put('air',q[1],r2,'lane',label.air);
   const e=put('report',q[0],r2,'lane',label.report);
   const f=put('room',small?.245:q[0],r3,'small');
   const g=put('context',small?.752:q[2],r3,'small');
   const gates=[label.lead==='Approved',!!current.m.source,!!current.m.review,!!current.m.checks,current.ready];
   const path=[p,a,b,c,d,e];
   for(let i=1;i<path.length;i++)line(path[i-1],path[i],gates[i-1]?items[path[i].id].ink:'#67686f',gates[i-1]?'route':'share');
   line(b,p,C.reject,'return',{lift:height*(small?.208:.148)});
   line(f,g,C.context,'share');
   word(current.m.states.review==='blocked'?'Changes requested':'If rejected',.5,small?.055:.092,C.reject,12);
   if(!small)word('Separate design discussion',.5,r3,'#c0b8d0',12);
   if(!mid){
     const patch=put('patch',.666,.405,'small');line(a,patch,C.context,'share');line(patch,b,C.context,'share');
     const core=put('brief',.332,.405,'small');line(p,core,C.context,'share');line(core,a,C.context,'share');
   }
 }else{
   const rr=small?Math.min(width*.399,height*.318):Math.min(width*.307,height*.445);
   const cx=X(small?.5:.345),cy=Y(small?.376:.496);
   S.dial={cx,cy,rr,groups};
   const tracks=current.m.repository?['base','contract','added']:['verdict','contract','air'];
   tracks.forEach((id,i)=>{
    const n=put(id,small?(.171+.329*i):.819,small?.864:.5,'track',label[id],chipName(id,small));
    if(!small)n.y=cy+(i-1)*Math.max(rr*.607,74);
   });
   const t=put('test',.5,.5,'dial');t.x=cx;t.y=cy;
   S.focusPoint=t;
 }
 if(!S.nodes.some(n=>n.id===selected)&&view!=='dial'&&selected!=='lead'){
   const pin=S.nodes.find(n=>n.id===owner)||S.nodes.find(n=>n.id==='context');
   if(pin){pin.bound=selected;pin.sub=chipName(selected,true)}
 }
  S.focusPoint ||= S.nodes.find(n=>n.id===selected)||S.nodes[0];arrange(S);return S;
}


// History is frozen while playing. It cannot start, retry or approve work.
const player=$('.ao-player'),scrub=player.querySelector('input'),startPlayer=$('[data-film=open]'),closePlayer=$('[data-film=exit]'),score=$('.ao-story');
let film=null;
const gap=$('[data-film=gap]');
function setGapButton(){
 const room=items[chosen].lane==='room',changed=!$('.ao-tidy').hidden;
 gap.hidden=!!film||mode!=='atlas'||room||hand||changed&&W<660||current.historyGap<0||!current.logbook.length;
 const confirmed=current.interval.state==='confirmed';
 const wait=confirmed?duration(current.interval.elapsedMs)+' wait':'Waiting on the Air';
 gap.querySelector('.ao-gap-long b').textContent=wait;
 gap.dataset.confirmed=String(confirmed);
 gap.setAttribute('aria-label',confirmed?'Replay the '+wait+' for the Air':'Replay the wait for the Air');
 const roomForLabel=W-(chosen==='lead'?176:W>570?425:305)-(changed?145:0);
 gap.dataset.size=roomForLabel>205?'full':roomForLabel>112?'compact':'icon';
}
function setupTimeline(){
 scrub.max=String(Math.max(logbook.length-1,0));
 $('.ao-steps').replaceChildren();
 for(const [i,row] of logbook.entries()){
   const b=button('ao-time',row.time+' Eastern, '+row.name);
   b.dataset.seek=String(i);b.append(elem('span','',row.name),elem('time','',row.time));
   $('.ao-steps').append(b);
 }
}
function renderReplay(){
 const f=film,entry=logbook[f.step];
 map.dataset.replay='true';
 trail.replaceChildren(icon('history'),elem('span','ao-current',current.m.host+' replay · '+entry.time+' ET'));
 const state=$('[data-film=toggle]'),ended=f.step===logbook.length-1;
 state.replaceChildren(icon(f.playing?'pause':ended?'history':'play'));
 state.setAttribute('aria-label',f.playing?'Pause replay':ended?'Replay from the beginning':'Play replay');
 $('[data-film=prev]').disabled=f.step===0;
 $('[data-film=next]').disabled=ended;
 scrub.value=String(f.step);scrub.setAttribute('aria-valuetext',entry.name+' at '+entry.time+' Eastern');
 $('.ao-counter').textContent=(f.step+1)+' / '+logbook.length;
 $('.ao-story .ao-heading').replaceChildren(icon(items[entry.id].mark),document.createTextNode(items[entry.id].name+' · '+entry.time+' ET'));
 $('.ao-story h2').textContent=entry.title;
 $('.ao-story p').textContent=entry.explain;
 $('.ao-story .ao-label').replaceChildren(document.createTextNode(entry.date),elem('small','','Eastern'));
 for(const e of all('.ao-story [data-seek]'))e.setAttribute('aria-current',Number(e.dataset.seek)===f.step?'step':'false');
}
function queueReplay(){
 if(!film)return;
 clearTimeout(film.timer);
 if(film.playing)film.timer=setTimeout(()=>seek(film.step+1,true),logbook[film.step].wait);
}
function seek(index,autoplay=false){
 if(!film)return;
 const step=clamp(index,0,logbook.length-1);
 const previous=film.step;
 film.step=step;film.playing=autoplay&&step<logbook.length-1;
 if(previous!==step){
   score.scrollTop=0;compose();
   if(!reduced.matches&&logbook[step].index===logbook[previous].index+1)advanceEdge(step);
 }else renderReplay();
 queueReplay();
}
function advanceEdge(step){
 const link=scene.edges[logbook[step].index-1],t0=performance.now();
 if(!link)return;
 function tick(t){
  if(!film||film.step!==step)return;
  const u=clamp((t-t0)/435,0,1);
  draw();
  if(u>=1){anim=0;return}
  const v=fade(u),{a,b}=link;
  bead(ctx,a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v,5,'#dbfc83','#101012',1.6);
  anim=requestAnimationFrame(tick);
 }
 tick(t0);
}
function beginReplay(atGap=false){
 if(film||logbook.length<2||atGap&&current.historyGap<0||!atGap&&(mode!=='flow'||opened))return;
 live.pause(true);setConnection('Replay','replay');
 film={previous:snapshot(),fromGap:atGap,offset:details.scrollTop,hidden:panel.hidden,playing:!atGap&&!reduced.matches,step:atGap?current.historyGap:0,timer:0};
 mode='flow';opened=false;for(const e of all('[data-mode]'))e.setAttribute('aria-pressed',String(e.dataset.mode===mode));
 stopMotion();resetPose();
 score.hidden=false;details.hidden=true;$('.ao-actions').hidden=true;
 score.scrollTop=0;
 $('.ao-paneltitle').replaceChildren(icon('history'),document.createTextNode('Run history'));
 $('.ao-dock').hidden=true;player.hidden=false;
 $('.ao-hint').hidden=true;
 if(panel.hidden)showPanel(true);
 compose();queueReplay();
 $('[data-film=toggle]').focus({preventScroll:true});
}
function leaveReplay(refocus=false){
 if(!film)return;
 stopMotion();clearTimeout(film.timer);
 const {previous,hidden,offset,fromGap}=film;film=null;
 mode=previous.mode;opened=previous.opened;chosen=previous.id;
 delete map.dataset.replay;
 score.hidden=true;details.hidden=false;$('.ao-actions').hidden=false;
 $('.ao-paneltitle').replaceChildren(icon('paper'),document.createTextNode('Task details'));
 $('.ao-dock').hidden=false;player.hidden=true;
 if(hidden)showPanel(false);
 pose={x:previous.p.x*W,y:previous.p.y*H,k:previous.p.k};compose();
 details.scrollTop=offset;
 if(refocus)(fromGap?gap:startPlayer).focus({preventScroll:true});
 setConnection('Refreshing','sync');live.pause(false);
}
function filmAction(id){
 if(id==='gap')return beginReplay(true);
 if(id==='open')return beginReplay();
 if(!film)return;
 if(id==='exit')return leaveReplay(true);
 if(id==='prev'||id==='next')return seek(film.step+(id==='prev'?-1:1));
 if(id==='toggle')return seek(film.step===logbook.length-1?0:film.step,!film.playing);
}
function replayMap(S,put,line,word){
 const xs=S.small?[.19,.5,.81]:[.176,.5,.824],phase=logbook[film.step].index;
 const nodes=['lead','code','review','test','air','report'].map((id,i)=>{
   const active=i===phase,x=xs[i<=2?i:5-i],y=i<=2?.268:.704;
   const index=logbook.findLastIndex(r=>r.index===i);
   const done=i<phase&&index>=0;
   const n=put(id,x,y,'lane',done?label[id]:active?logbook[film.step].sub:index<0&&i<phase?'No event':'Waiting');
   n.timing=done?'done':active?phase===4?'wait':'now':'later';
   n.index=active?film.step:index;
   return n;
 });
 for(let i=1;i<nodes.length;i++){
   const a=nodes[i-1],b=nodes[i];
   line(a,b,i>phase?'#696a70':i===4&&phase===4?C.context:C.test,i>phase?'share':'route');
 }
 if(!S.mid)for(const [i,n] of nodes.entries()){
  if(n.index<0||i>phase)continue;
  word(logbook[n.index].time,xs[i<=2?i:5-i],i<=2?.268-49/S.height:.704+49/S.height,i===phase?'#eff7d8':'#96979d',13);
 }
 S.focusPoint=nodes[phase];S.replay=true;return S;
}
scrub.addEventListener('input',()=>seek(scrub.valueAsNumber));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&film?.playing)seek(film.step)});


function nodeButton(n){
 const a=items[n.id],b=button('ao-node',a.name+' · '+a.title);
 b.dataset.id=n.id;b.dataset.look=n.look;b.style.setProperty('--ink',a.ink);b.setAttribute('aria-current',String(film?n.index===film.step:n.id===chosen||n.bound===chosen));
 if(n.timing){b.disabled=n.index<0;b.dataset.index=String(n.index);b.dataset.timing=n.timing;b.setAttribute('aria-label',a.name+' · '+n.sub+' · Show this event')}
 const plate=elem('span','ao-plate'),name=elem('span','ao-title',n.name);
 if(n.look==='dial'){
    const group=groups.find(g=>g.id===chosen);
    const number=group?group.passed:current.matchCount;
    const legend=group||current.total!==current.matchCount?'of '+current.total+' checks':'checks passed';
    name.textContent=current.total?String(number):'—';
    name.append(elem('span','ao-sub',current.total?legend:label.test));plate.append(name);
    b.setAttribute('aria-label',current.total?number+' of '+current.total+' checks passed. Select all checks':'Sandbox · '+label.test);
 }
 else{
  if(n.look==='small')plate.append(elem('i','ao-pip'));else plate.append(icon(a.mark));
  if(n.sub)name.append(elem('span',n.bound?'ao-sub ao-tied':'ao-sub',n.sub));plate.append(name);
  if(n.look==='lane'&&n.id!==chosen&&!film){const go=icon('go');go.classList.add('ao-arrow');plate.append(go)}
 }
 if(!film&&['area','lane'].includes(n.look)){
   const phase=({code:'code',review:'review',test:'sandbox',air:'device'})[n.id];
   const stage=phase&&current.m.states[phase];
   if(['active','blocked'].includes(stage)||n.id==='air'&&current.pending){
     b.dataset.stage=stage;b.setAttribute('aria-label',a.name+' · '+label[n.id]+' · '+a.title);
   }
   b.title=a.name+' · '+label[n.id];
 }
 b.append(plate);n.button=b;
 b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!pointers.size&&!anim){hover=n.id;draw()}});
 b.addEventListener('pointerleave',()=>{if(hover===n.id&&!anim){hover='';draw()}});
 b.addEventListener('focus',()=>{
   if(!b.matches(':focus-visible'))return;
   const x=pose.x+n.x*pose.k,y=pose.y+n.y*pose.k;
   const limit=Math.min(W/2,Math.ceil(b.offsetWidth*nodeZoom(pose.k)/2)+4);
   if(x<limit||x>W-limit||y<68||y>H-95){
     stopMotion();pose.x+=clamp(x,limit,W-limit)-x;pose.y+=clamp(y,78,H-100)-y;draw();
   }
 });
 return b;
}
const nodeZoom=k=>k<1?Math.max(.65,k):Math.min(1.37,k**.55);
function place(n,x,y,k=1,opacity=1){
 const e=n.button;e.style.left=x+'px';e.style.top=y+'px';
 e.style.transform='translate(-50%,-50%) scale('+nodeZoom(k)+')';
 e.style.opacity=opacity;e.style.zIndex=n.id===chosen?'3':'1'
}
function draw(){
 if(!scene)return;
 ground(ctx,dpr,W,H,pose);paint(ctx,scene,pose.k,pose.x,pose.y,hover);
 for(const n of scene.nodes)place(n,n.x*pose.k+pose.x,n.y*pose.k+pose.y,pose.k);
 $('[data-op=zoom]').textContent=Math.round(pose.k*100)+'%';
}
function stopMotion(){if(anim)cancelAnimationFrame(anim);anim=0}
function compose(animate=false,previousPose,point){
 if(!current||main.hidden)return;
 stopMotion();hover='';stage.style.cursor='';
 const old=scene,prev=previousPose||pose;
 const next=graphFor(mode,chosen,opened);
 scene=next;const wasActive=document.activeElement?.classList?.contains('ao-node')&&mat.contains(document.activeElement);
 mat.replaceChildren(...scene.nodes.map(nodeButton));makeControls();
 if(wasActive)scene.focusPoint.button.focus({preventScroll:true});
 if(!old||!animate||reduced.matches){draw();return}
 const start=performance.now(),switchView=old.view!==next.view;
 const anchor=point||old.nodes.find(n=>n.id===chosen)||old.focusPoint;
 const shift={x:anchor.x*prev.k+prev.x,y:anchor.y*prev.k+prev.y};
 const oldByKey=new Map(old.nodes.map(n=>[n.id,n]));
 const duration=switchView?390:335;
 function slide(now){
  const t=clamp((now-start)/duration,0,1),u=fade(t),v=1-(1-t)**3;
  ground(ctx,dpr,W,H,pose);
  if(t<.82){
   const k=prev.k*(1+(switchView?0:next.detail?.78:-.26)*u);
   const aim=next.focusPoint;
   paint(ctx,old,k,shift.x-anchor.x*k+(aim.x-shift.x)*u,shift.y-anchor.y*k+(aim.y-shift.y)*u,hover,1-fade(Math.min(t/.82,1)))
  }
  const k=pose.k*(switchView?1:.78+.22*v),p=next.focusPoint;
  const x=pose.x+p.x*(pose.k-k),y=pose.y+p.y*(pose.k-k);
  paint(ctx,next,k,x,y,hover,u,v);
  for(const n of next.nodes){
   const oldN=oldByKey.get(n.id),sX=oldN?oldN.x*prev.k+prev.x:shift.x,sY=oldN?oldN.y*prev.k+prev.y:shift.y;
   place(n,sX*(1-v)+(pose.x+n.x*pose.k)*v,sY*(1-v)+(pose.y+n.y*pose.k)*v,prev.k*(1-v)+pose.k*v,oldN?1:u)
  }
  if(t<1)anim=requestAnimationFrame(slide);else{anim=0;draw()}
 }
 slide(start)
}
function measure(){
 if(!current||main.hidden)return;
 const w=stage.clientWidth,h=stage.clientHeight,d=Math.min(2,window.devicePixelRatio||1);
 if(!w||!h||w===W&&h===H&&d===dpr)return;
 const lastW=W,lastH=H;W=w;H=h;dpr=d;
 if(lastW>0&&lastH>0){pose.x*=W/lastW;pose.y*=H/lastH}
 map.dataset.width=W<479?'small':W<655?'medium':'large';
 canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
 compose();resizer.setAttribute('aria-valuenow',String(panel.offsetWidth));
}
const snapshot=()=>({id:chosen,mode,opened,p:{x:pose.x/W||0,y:pose.y/H||0,k:pose.k}});
function remember(){
 const s=snapshot();if(JSON.stringify(s)!==JSON.stringify(history.at(-1)))history.push(s);if(history.length>32)history.shift()
}
function update(old,point){
 refreshDetails();compose(true,old,point);save();
 $('.ao-announce').textContent=views[mode]+'. '+items[chosen].title;
}
function showPanel(open){
 panel.hidden=resizer.hidden=!open;measure();makeControls()
}
const resetPose=()=>{pose={x:0,y:0,k:1}};
function go(id,fromNode=false){
 if(!Object.hasOwn(items,id))return;
 const old=pose,anchor=fromNode&&scene.nodes.find(v=>v.id===id);
 if(panel.hidden)showPanel(true);
 if(search.hidden===false)find(false);
 if(chosen===id&&opened&&id!=='lead'){center();return}
 remember();
 chosen=id;
 if(id==='lead')opened=false;
 else if(mode==='dial'&&['contract','added','base','test'].includes(id))opened=false;
 else opened=true;
 resetPose();update(old,anchor)
}
function setMode(m){
 if(!Object.hasOwn(views,m))return;
 const old=pose;
 if(mode===m&&opened){remember();opened=false;resetPose();update(old);return}
 if(mode===m){center();return}
 remember();mode=m;
 opened=false;
 resetPose();update(old)
}
function back(){
 if(!history.length){overview();return}
 const s=history.pop(),old=pose;if(!Object.hasOwn(items,s.id))return overview();chosen=s.id;mode=s.mode;opened=s.opened;
 pose={x:s.p.x*W,y:s.p.y*H,k:s.p.k};update(old)
}
function overview(){
 const old=pose;if(opened||chosen!=='lead'||pose.k!==1||pose.x||pose.y)remember();
 chosen='lead';opened=false;resetPose();update(old)
}
function center(){stopMotion();resetPose();draw()}
function zoom(k,x=W/2,y=H/2){
 stopMotion();const z=clamp(k,.42,4.2);
 pose={x:x-(x-pose.x)*z/pose.k,y:y-(y-pose.y)*z/pose.k,k:z};
 draw()
}
function act(op){
 if(op==='tidy'){positions.delete(shelf());resetPose();compose(true);return}
 if(op==='fit'){
  if(opened){remember();const old=pose;opened=false;resetPose();update(old);return}
  const x=scene.nodes.map(n=>n.x),y=scene.nodes.map(n=>n.y),x0=Math.min(...x),y0=Math.min(...y),x1=Math.max(...x),y1=Math.max(...y);
  if(!positions.has(shelf()))return center();
  stopMotion();const k=Math.min(1,(W-146)/Math.max(1,x1-x0),(H-205)/Math.max(1,y1-y0));
  pose={x:(W-(x0+x1)*k)/2,y:(H-(y0+y1)*k)/2-13,k};draw();return
 }
 if(op==='in'||op==='out')return zoom(pose.k*(op==='in'?1.22:1/1.22));
 if(op==='zoom')return center();
 if(op==='back')return back();
 if(op==='home')return overview();
 if(op==='find')return find(search.hidden);
 if(op==='shared')return chosen==='context'?back():go('context');
 if(op==='panel'){showPanel(panel.hidden);save();return}
 if(op==='hand'){hand=!hand;makeControls();stage.classList.toggle('panning',hand)}
}
let swallow=false;
root.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(b?.dataset.live||b?.dataset.task)return liveAction(b);
 if(!current||main.hidden)return;
 if(b?.dataset.film)return filmAction(b.dataset.film);
 if(film){
  if(!b)return;
  if(b.dataset.seek!==undefined)return seek(Number(b.dataset.seek));
  if(b.dataset.index!==undefined){if(Number(b.dataset.index)>=0)seek(Number(b.dataset.index));return}
  const wasHidden=film.hidden,previousMode=film.previous.mode;leaveReplay();
  if(b.dataset.mode===previousMode)return;
  if(wasHidden&&b.dataset.op==='panel')return;
 }
 if(!b){if(e.target===stage&&!swallow){const track=hitAt(at(e),scene,pose);if(track)go(track,true)}return;}
 if(swallow&&stage.contains(b)&&e.detail>0){swallow=false;return}
 if(b.dataset.mode)return setMode(b.dataset.mode);
 if(b.dataset.id)return go(b.dataset.id,mat.contains(b));
 if(b.dataset.op)act(b.dataset.op)
});
const pointers=new Map();
let drag=null,gesture=null;
function pair(){
 const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}
function at(e){const r=stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
stage.addEventListener('pointerdown',e=>{
 if(!current)return;
 if(film)return;
 if(!search.hidden){find(false);return}
 if(e.button>1)return;
 stopMotion();swallow=false;hover='';
 const p=at(e);pointers.set(e.pointerId,p);
 const target=e.target.closest('.ao-node')||stage;
 target.setPointerCapture(e.pointerId);
 if(pointers.size===1)drag={...p,pose:{...pose},node:target!==stage&&!hand&&mode!=='dial'?target.dataset.id:null,prior:new Map(positions.get(shelf())),moved:false};
 if(pointers.size===2){gesture={...pair(),pose:{...pose}};swallow=true}
});
stage.addEventListener('pointermove',e=>{
 if(film)return;
 if(!pointers.has(e.pointerId)){if(e.pointerType==='mouse'&&e.target===stage&&!anim){const tr=hitAt(at(e),scene,pose)||'';if(hover!==tr){hover=tr;draw()}stage.style.cursor=tr&&!hand?'pointer':''}return;}
 const p=at(e);pointers.set(e.pointerId,p);
 if(pointers.size>=2&&gesture){
  const q=pair(),k=clamp(gesture.pose.k*q.d/gesture.d,.42,4.2),scale=k/gesture.pose.k;
  pose={x:q.x-(gesture.x-gesture.pose.x)*scale,y:q.y-(gesture.y-gesture.pose.y)*scale,k};swallow=true;draw();return
 }
 if(!drag)return;
 const dx=p.x-drag.x,dy=p.y-drag.y;
 if(!drag.moved&&Math.hypot(dx,dy)<4)return;
 drag.moved=true;swallow=true;stage.classList.add('drag');
 if(drag.node){moveNode(drag.node,dx,dy,drag.prior);return}
 pose={x:drag.pose.x+dx,y:drag.pose.y+dy,k:drag.pose.k};draw()
});
function endDrag(e){
 pointers.delete(e.pointerId);
 if(pointers.size===1){drag={...pointers.values().next().value,pose:{...pose},moved:true};gesture=null}
 if(!pointers.size){drag=gesture=null;stage.classList.remove('drag');draw()}
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,e=>{if(pointers.has(e.pointerId))endDrag(e)});
stage.addEventListener('pointerleave',()=>{if(!pointers.size&&hover&&!anim){hover='';draw()}});
stage.addEventListener('dblclick',e=>{if(!film&&!e.target.closest('button')){const p=at(e);zoom(pose.k*1.4,p.x,p.y)}});
stage.addEventListener('wheel',e=>{
 if(film)return;
 e.preventDefault();stopMotion();const p=at(e),factor=e.deltaMode===1?16:1;
 if(e.ctrlKey||e.metaKey){
   zoom(pose.k*Math.exp(-clamp(e.deltaY*factor*(Math.abs(e.deltaY)<16?.011:.0036),-.45,.45)),p.x,p.y);
 }else{pose.x-=(e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX)*factor;pose.y-=(e.shiftKey?0:e.deltaY)*factor;draw()}
},{passive:false});
function setWidth(w){
 const frame=root.clientWidth,width=Math.round(clamp(w,228,Math.min(470,frame-365)));
 root.style.setProperty('--ao-split',width+'px');root.style.setProperty('--ao-panel',width+'px');
 resizer.setAttribute('aria-valuenow',String(width))
}
resizer.addEventListener('pointerdown',e=>{e.preventDefault();resizer.setPointerCapture(e.pointerId)});
resizer.addEventListener('pointermove',e=>{if(resizer.hasPointerCapture(e.pointerId))setWidth(root.getBoundingClientRect().right-e.clientX)});
resizer.addEventListener('dblclick',()=>{root.style.removeProperty('--ao-split');root.style.removeProperty('--ao-panel')});
root.addEventListener('keydown',e=>{
 const k=e.key;
 if(!projectMenu.hidden||!current||main.hidden)return;
 if(e.target===resizer&&['ArrowLeft','ArrowRight'].includes(k)){setWidth(panel.offsetWidth+(k==='ArrowLeft'?16:-16));e.preventDefault();return}
 if(film){
  if(k==='Escape'){e.preventDefault();leaveReplay(true);return}
  if(e.target===scrub)return;
  if(k==='ArrowLeft'||k==='ArrowRight'){e.preventDefault();filmAction(k==='ArrowLeft'?'prev':'next');return}
  if(k==='/'||((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='k'))leaveReplay();else return;
 }
 if(k==='Escape'){
  if(!search.hidden)find(false);else if(history.length||opened)back();else center();
  e.preventDefault();return
 }
 if(!search.hidden){
   if(k==='Enter'&&e.target===input){$('.ao-results .ao-item')?.click();e.preventDefault()}
   if(k==='ArrowDown'||k==='ArrowUp'){
    const list=all('.ao-results button'),i=list.indexOf(document.activeElement);
    (k==='ArrowDown'?list[i+1]:list[i-1]||input)?.focus();e.preventDefault()
   }
   return
 }
 if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='k'||k==='/'){e.preventDefault();find(true);return}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(k==='+'||k==='='||k==='-'||k==='0'){e.preventDefault();act(k==='0'?'fit':k==='-'?'out':'in')}
 if(e.shiftKey&&(k==='ArrowLeft'||k==='ArrowRight')&&!panel.hidden&&root.clientWidth>=680){e.preventDefault();setWidth(panel.offsetWidth+(k==='ArrowLeft'?24:-24));return}
 if(k.startsWith('Arrow')){e.preventDefault();stopMotion();pose.x+=k==='ArrowLeft'?48:k==='ArrowRight'?-48:0;pose.y+=k==='ArrowUp'?48:k==='ArrowDown'?-48:0;draw()}
});
document.addEventListener('pointerdown',e=>{if(!search.hidden&&!search.contains(e.target)&&!e.target.closest('[data-op=find]'))find(false)},true);


const projectMenu=$('.ao-menu'),projectInput=$('.ao-menu input'),projectToggle=$('.ao-project');
const empty=$('.ao-empty'),main=$('.ao-main'),notice=$('.ao-notice'),actions=$('.ao-actions');
let connected=false,available=[],toastTimer,selectedId='',lastResponse,actionPending=false;
function setConnection(word,state){
 const badge=$('.ao-run');badge.dataset.state=state;$('.ao-run span').textContent=word;
 badge.title=state==='replay'?'Exit replay and refresh':(lastResponse?'Checked '+new Date(lastResponse).toLocaleTimeString()+'. ':'')+'Refresh workspace';
 badge.setAttribute('aria-label',state==='replay'?'Exit replay and refresh':'Refresh workspace');
}
function toast(text){
 const box=$('.ao-toast');box.textContent=text;box.hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,4000);
}
function renderMenu(){
 const list=$('.ao-choices'),term=projectInput.value.toLowerCase().trim();
 const previous=list.scrollTop;
 const focused=list.contains(document.activeElement)?document.activeElement.dataset.record:null;
 $('.ao-follow').hidden=!new URL(location.href).searchParams.has('atlas');
 list.replaceChildren();
 for(const project of available){
   const rows=project.tasks.filter(r=>!term||[project.name,r.name,r.id,r.status].join(' ').toLowerCase().includes(term));
   if(!rows.length)continue;
   const group=elem('section','ao-list');
   group.append(elem('h2','',project.name));
   for(const row of rows){
     const b=row.href?elem('a','ao-choice'):button('ao-choice',row.name);
     b.dataset.record=row.id;
     if(row.href)b.href=row.href;
     else b.dataset.task=row.id;
     if(row.id===selectedId)b.setAttribute('aria-current','true');
     const active=elem('i','');
     const status=row.id===selectedId&&current?current.outcome:row.status.replaceAll('_',' ');
     active.dataset.state=row.active?'running':status.toLowerCase();
     b.append(active,elem('span','',row.name),elem('small','',status));
     if(row.href)b.append(icon('go'));
     group.append(b);
   }
   list.append(group);
 }
 if(!list.childNodes.length)list.append(elem('p','',term?'No project or task matches.':'No tasks on this host yet.'));
 list.scrollTop=term?0:previous;
 if(focused)all('.ao-choice').find(el=>el.dataset.record===focused)?.focus({preventScroll:true});
}
function projects(open,refocus=true){
 if(open&&!search.hidden)find(false);
 projectMenu.hidden=!open;projectToggle.setAttribute('aria-expanded',String(open));
 if(open){
   projectInput.value='';renderMenu();projectInput.focus({preventScroll:true});
   $('.ao-choice[aria-current=true]')?.scrollIntoView({block:'nearest'});
 }else if(refocus)projectToggle.focus({preventScroll:true});
}
projectInput.addEventListener('input',renderMenu);
projectMenu.addEventListener('keydown',e=>{
 if(e.key==='Escape'){projects(false);e.preventDefault();e.stopPropagation();return}
 if(e.key==='Enter'&&e.target===projectInput){$('.ao-choice')?.click();e.preventDefault();return}
 if(!['ArrowDown','ArrowUp'].includes(e.key))return;
 const rows=all('.ao-choice'),i=rows.indexOf(document.activeElement);
 (e.key==='ArrowDown'?rows[i+1]:rows[i-1]||projectInput)?.focus();
 e.preventDefault();
});
document.addEventListener('pointerdown',e=>{
 if(!projectMenu.hidden&&!projectMenu.contains(e.target)&&!projectToggle.contains(e.target))projects(false,false);
},true);
document.addEventListener('focusin',e=>{
 if(!projectMenu.hidden&&!projectMenu.contains(e.target)&&!projectToggle.contains(e.target))projects(false,false);
});
function pageLink(title,href,cls=''){
 const a=elem('a',cls,title);a.href=href;return a;
}
function inspectLinks(a){
 const m=current.m,id=m.id;
 const room=a.lane==='room'&&m.room?.id;
 const source=room||id;
 const links=elem('div','ao-links');
 if(a.lane==='room')links.append(pageLink('Discussion',room?'/office?ideas='+room:'/office?view=room'));
 else links.append(pageLink('Evidence','/office?evidence='+id));
 links.append(pageLink('Activity','/office?activity='+source));
 if(current.goalId)links.append(pageLink('Goal','/office?goal='+current.goalId));
 if(['draft','paused','blocked','awaiting_test','queued','writing','checking','reviewing'].includes(m.status))
   links.append(pageLink('Task controls','/office?task='+id));
 if(a.lane==='test')links.append(pageLink('Sandbox health','/office?view=sandbox'));
 if(a.lane==='code')links.append(pageLink('Worker settings','/office?view='+m.role));
 if(a.id==='usage'&&current.goalId)links.append(pageLink('Goal usage','/office?usage='+current.goalId));
 if(a.id==='lead'||a.id==='context')links.append(pageLink('Settings','/office?view=settings'));
 details.append(links);
 actions.replaceChildren();
 const discuss=button('ao-discuss','Discuss in ChatGPT');
 discuss.dataset.live='chat';discuss.append(icon('openai'),document.createTextNode('Discuss in ChatGPT'));
 const terminal=button('ao-terminal','Open task in cmux');
 terminal.title='Open task in cmux';terminal.dataset.live='cmux';terminal.append(icon('terminal'));
 actions.append(discuss,terminal);
 for(const button of actions.children)button.disabled=!connected||actionPending;
 actions.dataset.source=source;
}
async function launch(op){
 if(!connected||!selectedId||actionPending||film)return;
 const id=actions.dataset.source;
 if(!id)return;
 actionPending=true;
 for(const el of actions.children)el.disabled=true;
 try{
   const result=await api(op,{id});
   if(!confirmedHandoff(op,id,result)){
     toast(op==='cmux'?'cmux did not confirm this task. Check the terminal before trying again.':'ChatGPT did not confirm the handoff. No message was sent.');
     return;
   }
   toast(op==='chat'?'ChatGPT opened with this selection. No message was sent.':'Opened the task in cmux.');
 }catch{toast(op==='chat'?'ChatGPT could not open. Check the Mac app and browser pairing.':'cmux could not open this task. Check the local terminal connection.')}
 finally{
   actionPending=false;
   for(const el of actions.children)el.disabled=!connected;
 }
}
function disable(value){
 for(const el of all('[data-mode],[data-op=find],[data-op=panel]'))el.disabled=value;
}
function blank(title,explanation,retry){
 main.hidden=true;empty.hidden=false;disable(true);
 $('.ao-empty h2').textContent=title;$('.ao-empty p').textContent=explanation;
 $('.ao-empty button').hidden=!retry;
}
function lost(pair,hasRecord){
 connected=false;root.dataset.connection='offline';
 setConnection(pair?'Sign in':'Offline','offline');
 if(pair){
   available=[];renderMenu();selectedId='';current=null;
   blank('Reconnect this browser','Reopen Agent Office from the Mac launcher to pair this browser.',false);
   $('.ao-empty p').append(document.createTextNode(' '),pageLink('Open pairing','/office?view=atlas'));
 }else if(hasRecord&&current&&!main.hidden){
   for(const el of actions.children)el.disabled=true;
   notice.hidden=false;
   $('.ao-notice span').textContent='Disconnected. Showing the last response from '+new Date(lastResponse).toLocaleTimeString()+'.';
 }else blank('Workspace unavailable','Check the paired host and its network. Agent Office will reconnect automatically.',true);
}
function renderLive({menu,info,model,missing,unchanged}){
 const previous=selectedId,last=details.scrollTop,wasOffline=!connected;
 lastResponse=Date.now();connected=true;notice.hidden=true;
 available=menu;
 const word=info.role==='host'?'M4':'Local';
 setConnection(word+' online','online');
 if(!model){
   delete root.dataset.task;delete root.dataset.gate;delete root.dataset.status;delete root.dataset.source;
   selectedId='';current=null;
   blank(missing?'Task unavailable':'No coding assignments yet',missing?'This task is missing or has its own evidence view. Open Projects to choose another.':'Give ChatGPT a goal. Coding assignments will appear here. Use Projects to inspect other activity.',false);
   if(!projectMenu.hidden)renderMenu();
   return;
 }
 const id=model.m.id;
 if(unchanged&&selectedId===id&&!wasOffline&&!main.hidden){
   if(chosen==='air'&&current.interval.state==='waiting'){
     const time=$('.ao-facts dd:last-child');
     if(time)time.textContent=duration(info.at-current.m.lastSandbox);
   }
   return;
 }
 const prevKey=document.activeElement?.closest('.ao-details [data-id]')?.dataset.id;
 const oldFocused=document.activeElement?.closest('.ao-actions button')?.dataset.live;
 current=model;selectedId=id;
 ({items,label,compact,groups,logbook}=model);
 const switched=previous!==id;
 if(switched){
   if(!search.hidden)find(false);
   history=[];resetPose();chosen='lead';opened=false;
   if(!previous)restoreState();
   if(positions.size>80)positions.clear();
   $('.ao-announce').textContent='Showing '+model.m.title;
 }
 if(!Object.hasOwn(items,chosen)){chosen='lead';opened=false;history=[]}
 const summary=model.m;
 if(!projectMenu.hidden)renderMenu();
 empty.hidden=true;main.hidden=false;disable(false);
 document.title=summary.title+' · Agent Office';
 root.dataset.task=id;root.dataset.status=summary.status;
 root.dataset.gate=model.outcome;root.dataset.source=summary.source;
 root.dataset.host=info.devices.host?.build||'';
 root.dataset.connection='online';
 projectToggle.title=summary.project+' · '+summary.title;
 if(!search.hidden)searchResults();
 setupTimeline();refreshDetails();
 if(!switched)details.scrollTop=last;
 measure();compose();
 if(prevKey&&!switched)all('.ao-details [data-id]').find(x=>x.dataset.id===prevKey)?.focus({preventScroll:true});
 if(oldFocused&&!switched)actions.querySelector('[data-live='+oldFocused+']')?.focus({preventScroll:true});
 if(previous===id)$('.ao-announce').textContent=summary.title+'. '+model.outcome+'. '+model.next;
 document.documentElement.dataset.ready='1';
}
function changeTask(id,fromHistory=false){
 if(film)leaveReplay();
 if(!projectMenu.hidden)projects(false);
 if(id!==selectedId){
   connected=false;
   blank('Opening assignment','Reading the selected task and its receipts…',false);
 }
 live.select(id,fromHistory);
}
window.addEventListener('popstate',()=>changeTask(new URL(location.href).searchParams.get('atlas'),true));
function liveAction(b){
 const op=b.dataset.live;
 if(b.dataset.task)return changeTask(b.dataset.task);
 if(op==='projects')return projects(projectMenu.hidden);
 if(op==='follow')return changeTask(null);
 if(op==='refresh'){
   if(film)return leaveReplay(true);
   setConnection('Refreshing','sync');return live.refresh(true);
 }
 if(op==='cmux'||op==='chat')return launch(op);
}
$('.ao-skip').addEventListener('click',e=>{
 e.preventDefault();
 if(current){showPanel(true);panel.focus({preventScroll:true})}
});


const observer=new ResizeObserver(()=>{if(root.style.getPropertyValue('--ao-panel')&&root.clientWidth>=680&&panel.offsetWidth>root.clientWidth-365)setWidth(panel.offsetWidth);measure()});
observer.observe(stage);observer.observe(root);
document.fonts?.ready.then(()=>{if(!anim)draw()});
disable(true);
const live=liveWorkspace({render:renderLive,fail:lost,busy:()=>pointers.size>0||!!drag});
live.refresh(true);
