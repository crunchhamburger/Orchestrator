import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { lab } from './lab.mjs';
import { originalOffice,officeSource } from '../bin/edition.mjs';
import { Sessions,browserServer } from '../src/web.mjs';
import { environment } from '../src/process.mjs';
import { privateDir,origin as localOrigin } from '../src/paths.mjs';
import { briefing, discussionTarget, officeUrl, taskUrl } from '../src/brief.mjs';
import { officePath, officeTarget } from '../src/officeLinks.mjs';
import { recordField } from '../src/field.mjs';
import { digest } from '../src/ledger.mjs';
const available=existsSync(join(officeSource,'connected/desk.js'));
const linked=(title,fn)=>test(title,{skip:!available},fn);

linked('packaging preserves the original reader, app scripts and verified action file only',async()=>{
  const files=originalOffice();
  const names=Object.keys(files);
  assert.ok(names.length>20);
  for(const file of names){
    assert.match(file,/^space\/(?:server\.mjs|(?:lib|public|connected)\/[a-z]+\.(js|mjs|html|css))$/);
    assert.equal(digest(files[file]),digest(readFileSync(join(officeSource,file.slice(6)))));
  }
  const header=files['space/public/index.html'].toString();
  for(const [,file] of header.matchAll(/<script src="([^"]+)"/g))assert.ok(names.includes('space/public/'+file));
});
linked('linked host preserves browser pairing and keeps session records out of the inspection browser',async t=>{
  const fixture=lab(t);
  const {base,op}=fixture;
  const sessions=new Sessions(base);
  const folder=privateDir(join(base,'.agent-office/inbox'));
  writeFileSync(join(folder,'office-check.jsonl'),JSON.stringify({kind:'ask',t:new Date().toISOString(),text:'Private fixture',name:'Local',project:'Lab'})+'\n');
  const host=await browserServer(q=>op(q.op,q),sessions,0,{officeDir:officeSource,env:{...environment(),HOME:base}});
  t.after(()=>{host.close();host.closeAllConnections()});
  const origin='http://127.0.0.1:'+host.address().port;
  const get=(url,cookie='',headers={})=>fetch(origin+url,{headers:{cookie,...headers}});
  const post=(url,body,cookie='',headers={})=>fetch(origin+url,{method:'POST',body:JSON.stringify(body),headers:{origin,'Content-Type':'application/json',cookie,...headers}});
  const auth=async id=>{
    const r=await post('/connect',sessions.permit('ticket',id));
    assert.equal(r.headers.get('X-Office-View'),'space');
    assert.equal((await r.json()).ready,true);
    return r.headers.get('set-cookie').split(';')[0];
  };
  assert.match(await (await get('/')).text(),/id="entry"/);
  assert.equal((await get('/api/state')).status,401);
  assert.equal((await get('/space/desk.js')).status,401);
  const testSession=await auth('check');
  assert.deepEqual((await (await get('/api/state',testSession)).json()).agents,[]);
  assert.equal((await get('/api/health',testSession)).status,403);
  assert.equal((await post('/api',{op:'chat'},testSession)).status,403);
  assert.equal((await post('/api',{op:'testProposal'},testSession)).status,403);
  const cookie=await auth();
  const html=await (await get('/',cookie)).text();
  assert.match(html,/src="\/space\/desk.js"/);assert.match(html,/id="c"/);
  assert.doesNotMatch(html,/<style>|<script>/);
  assert.ok(html.indexOf('desk.js')<html.indexOf('live.js'));
  for(const url of ['/office?goal=123456abcdef','/office?task=bootstrap-scope','/office?view=sandbox','/office?evidence=0123456789ab']){
    assert.match(await (await get(url)).text(),/id="entry"/);
    assert.equal(await (await get(url,cookie)).text(),html);
    assert.equal((await post(url,{op:'chat'},cookie)).status,404);
  }
  for(const query of ['action=start','view=runOnce','task=bad','goal=0123456789ab&action=resume',
    'view=team=view','view=team&view=room','task=%2Fetc','view=constructor','view=team%23fragment']){
    assert.equal((await get('/office?'+query,cookie)).status,404,query);
  }
  for(const [,path] of html.matchAll(/(?:src|href)="(\/space\/[^"]+)"/g)){
    assert.equal((await get(path,cookie)).status,200,path);
  }
  assert.equal((await post('/api',{op:'goal'},cookie)).status,403);
  for(const op of ['projectPreview','projectStage','projectStep','projectFiles','projectIndex','projectSend','projectDraft','runPreview','runOnce']){
    assert.equal((await post('/api',{op},cookie)).status,403);
  }
  assert.equal((await post('/api/review',{},cookie)).status,403);
  assert.equal((await post('/api/goal',{},cookie,{'x-office':'1'})).status,404);
  assert.equal((await get('/api/shot?id=not-valid',cookie)).status,404);
  let got;
  for(let i=0;i<30;i++){
    got=await (await get('/api/state',cookie)).json();
    if(!got.loading)break;
    await new Promise(resolve=>setTimeout(resolve,90));
  }
  assert.equal(got.agents.length,1);assert.match(JSON.stringify(got.agents),/Private fixture/);
  assert.equal((await (await get('/api/state',testSession)).json()).agents.length,0);
  sessions.permit('signout');
  assert.equal((await get('/api/state',cookie)).status,401);
});
test('links contain one fixed inspection target and never copy a title, action or token',()=>{
  const id='123456abcdef';
  for(const type of ['goal','usage','ideas','task','activity','evidence']){
    const path=officePath(type,id);
    assert.equal(path,'/office?'+type+'='+id);
    assert.deepEqual(officeTarget(path),{type,value:id});
    for(const bad of [null,{},[id],id+'#ticket',id+'?op=start',id+'=x',id+'&op=stop',' '+id,'constructor']){
      assert.equal(officeUrl(type,bad),undefined);
    }
  }
  assert.equal(taskUrl({id,kind:'room',title:'secret'}),localOrigin+'/office?ideas='+id);
  assert.equal(taskUrl({id,status:'verified',approval:'secret'}),localOrigin+'/office?evidence='+id);
  assert.equal(officeTarget('/office?view=team&action=approve'),undefined);
  assert.equal(officePath('view','start'),undefined);
  assert.equal(officePath('goal','bootstrap-scope'),undefined);
});
test('goal, settings, idea and task discussions retain exactly the intended context without authorizing work',async t=>{
  const {op,draft,db}=lab(t);
  const j=await draft({reference:'Sensitive reference'});
  const goal={nonce:'discussion',title:'Brief',project:j.project,objective:'A private objective',success:'A private test',taskIds:[j.id]};
  const g=await op('goal',{goal});
  const choose=async input=>discussionTarget(input,q=>op(q.op,q));
  const read=async input=>{
    const selected=await choose(input);
    const s=await op('status');
    s.client={selected};
    return s;
  };
  const explicit=await read({goalId:g.id});
  const b=briefing(explicit);
  assert.equal(b.selectedGoal.id,g.id);
  assert.equal(b.selectedGoal.next.id,j.id);
  assert.equal(b.selectedInOffice,undefined);
  assert.equal(briefing(explicit,{project:'Other'}).selectedGoal,undefined);
  assert.doesNotMatch(JSON.stringify(b),/Sensitive reference|approval|A private/);
  explicit.at+=31*60000;
  assert.equal(briefing(explicit).selectedGoal,undefined);
  const byTask=briefing(await read({id:j.id}));
  assert.equal(byTask.selectedGoal.id,g.id);
  assert.equal(byTask.selectedInOffice.officeUrl,localOrigin+'/office?task='+j.id);
  await op('goal',{goal:{...goal,nonce:'other',title:'Different'}});
  const multiple=briefing(await read({id:j.id}));
  assert.equal(multiple.selectedGoal,undefined);
  assert.equal(multiple.relatedGoals.length,2);
  for(const view of ['room','goals','settings','team']){
    const panel=briefing(await read({view}));
    assert.equal(panel.selectedView.officeUrl,panel.views[view]);
    assert.equal(panel.selectedInOffice,undefined);
    assert.equal(panel.selectedGoal,undefined);
  }
  assert.equal(await choose({}),undefined);
  for(const bad of [{goalId:'missing'},{view:'queue'},{id:j.id,goalId:g.id},{project:'obsolete'},{view:1}]){
    await assert.rejects(choose(bad));
  }
  assert.equal(db.job(j.id).status,'draft');assert.equal(db.calls().length,0);
});
linked('team and sidebar never infer a verification from a written report',async()=>{
  const {current,stages,groups,owner,title,step}=await import(pathToFileURL(join(officeSource,'connected/assignments.js')));
  const report={id:'room',status:'reported',author:'claude',kind:'room',title:'Idea discussion'};
  const code={id:'code',status:'awaiting_test',author:'claude',kind:'code',title:'Write a standalone JavaScript function summarizeFiles(rows)',gates:{review:'accepted'}};
  const bad={...code,id:'bad',status:'verified',integrity:false};
  assert.equal(title(code),'Summarize files');
  assert.equal(current(report),'Not proved');assert.equal(owner(code),'Sandbox');
  assert.equal(stages(code).at(-1).state,'Not proved');
  assert.equal(stages(report).length,3);assert.equal(stages(report).filter(s=>s.state==='Proved').length,0);
  assert.equal(step(bad).group,'decision');assert.equal(current(bad),'Check failed');
  assert.equal(stages(bad).some(s=>s.state==='Proved'),false);
  assert.deepEqual(groups({jobs:[report,code,bad]}).jobs.map(j=>j.id),['bad','code','room']);
});
test('opening ChatGPT supplies a scoped, temporary reference and no authority',async t=>{
  const {draft,op,db}=lab(t);
  const j=await draft({reference:'Sensitive reference'});
  const state=await op('status');state.client={selected:{id:j.id,at:state.at}};
  assert.equal(briefing(state).selectedInOffice.id,j.id);
  assert.equal(briefing(state,{project:'Other'}).selectedInOffice,undefined);
  assert.doesNotMatch(JSON.stringify(briefing(state)),/Sensitive reference|approval/);
  state.at+=31*60000;assert.equal(briefing(state).selectedInOffice,undefined);
  assert.equal(db.job(j.id).status,'draft');assert.equal(db.calls().length,0);
});
test('a real-device record requires a matched goal, discussion, worker routes and current builds',async t=>{
  const {complete,control,op,db}=lab(t,{room:async()=>'A direction.'});
  const room=await complete({kind:'room',title:'Direction',cases:undefined});
  const task=await complete({});
  const g=await op('goal',{goal:{nonce:'web-proof',title:'Plan',objective:'Check work',success:'All pass',project:task.project,taskIds:[task.id],roomId:room.id,requiresDevice:true}});
  assert.equal(g.devicePending,true);
  const w=control.workers;
  w.here.decision=task.sha;
  w.heartbeat({name:'Test Air',build:'air-lab'});
  const receipt={application:'office',id:task.id,goalId:g.id,sha:task.sha,created:0,calls:0,build:'lab',airBuild:'air-lab',screenshot:'0'.repeat(64),teamScreenshot:'1'.repeat(64),boxes:['Goal','ChatGPT','Claude Code','GPT review','Sandbox'],labels:['View evidence','Read creative discussion'],workers:w.snapshot().providers};
  for(const bad of [{goalId:'bad'},{build:'other'},{airBuild:'changed'},{workers:{}},{labels:[]},{calls:1},{boxes:['Goal']},{screenshot:null},{sha:'different'}]){
    assert.throws(()=>recordField(db,w,{...receipt,...bad}));
    assert.equal(db.detail(task.id).field,undefined);
  }
  const saved=recordField(db,w,receipt);
  const checked=(await op('status')).goals[0];
  assert.equal(checked.deviceTested,1);assert.equal(checked.devicePending,false);assert.equal(checked.status,'verified');
  assert.equal(saved.application,'Agent Office');assert.equal(db.detail(task.id).status,'verified');
  assert.equal(db.detail(task.id).field.sha,task.sha);
  const count=db.files(task.id).length;recordField(db,w,receipt);assert.equal(db.files(task.id).length,count);
});
