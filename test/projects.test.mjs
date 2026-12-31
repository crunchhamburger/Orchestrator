import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFileSync,mkdirSync,realpathSync,readFileSync,readdirSync,lstatSync,linkSync,symlinkSync,unlinkSync } from 'node:fs';
import { selection } from '../src/selection.mjs';
import { projectOps,allowedNames,changes,projectLabel } from '../src/projects.mjs';
import { digest } from '../src/evidence.mjs';
import { lab,temporary,request,author,idle } from './lab.mjs';
import { exportState } from '../src/snapshot.mjs';
import { briefing } from '../src/brief.mjs';
import { environment } from '../src/process.mjs';
import { checkSource } from '../src/verify.mjs';
import { Ledger } from '../src/ledger.mjs';
import { Control } from '../src/control.mjs';
import { recordField } from '../src/field.mjs';

const project='Two Macs';
const sum='export function solve(a,b){return a-b}\n';
const style='body{margin:0}';
const path='src/add.mjs';
const setup=(t,adapters={})=>{
  const host=lab(t,adapters);
  host.control.role='host';
  const repo=realpathSync(temporary(t));
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:repo,env:{...environment(),GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'}});
  git('init','-q');
  mkdirSync(join(repo,'src'));
  const put=(name,value)=>writeFileSync(join(repo,name),value);
  put(path,sum);put('index.css',style);put('other.js','const hidden=0;');
  git('add','--',path,'index.css','other.js');
  let time=Date.now();
  const sent=[];
  const send=q=>{sent.push(q);return host.control.dispatch(q,'peer')};
  const route=selection(send,()=>time,host.base);
  const preview=(files=[path],over={})=>route({op:'projectPreview',repo,project,files,...over});
  const stage=(ticket)=>route({op:'projectStage',ticket});
  const index=()=>send({op:'projectIndex',project});
  const draft=(revision,over={})=>send({op:'projectDraft',project,path,nonce:'repair',mode:'repair',revision,
    acceptance:'Return 5 for 1 plus 4.',title:'Fix addition',goal:'Add two numbers.',cases:request().cases,...over});
  const roll=(ms)=>time+=ms;
  const location=revision=>join(host.base,'projects',project+'-'+revision.slice(0,16));
  return {...host,repo,git,put,preview,stage,send,route,sent,index,draft,roll,location};
};

test('preview reveals no source to the M4 and no arbitrary paths are accepted',async t=>{
  const {op,preview,sent,repo,db}=setup(t);
  const p=await preview();
  assert.deepEqual(p.summary,{counts:{new:1,identical:0,conflict:0,m4Only:0},copyCandidates:[path]});
  assert.equal(p.files[0].sha,digest(sum));
  assert.equal(p.action,'stage');assert.equal(p.ticket.length,64);
  assert.deepEqual(sent,[{op:'projectIndex',project,source:digest(repo)}]);
  assert.deepEqual((await op('status')).projects,[]);
  assert.equal(db.events().length,0);
  assert.ok(!JSON.stringify(p).includes(repo)&&!JSON.stringify(p).includes('return a-b'));
  for(const names of [[],[null],['.env'],['.git/secret.js'],['../a.js'],['/tmp/a.mjs'],['/src/add.mjs'],
    ['src/../a.js'],['src//a.js'],['-dash.js'],['README.md'],['node_modules/index.js'],['dist/t.js'],
    ['private-key.mjs'],['api_keys.ts'],['src/secret.mjs'],['src/credentials.js'],['src/a\0.js'],['secrets.js'],
    ['token.py'],['LOCAL.JS','local.js'],['src/f.js','Src/g.mjs'],['one.js','one.js/two.js'],[path,path]]){
    assert.throws(()=>allowedNames(names),undefined,String(names));
  }
  for(const value of ['bad/name','.','two\nmacs','../job',' Project',''])assert.throws(()=>projectLabel(value));
  await assert.rejects(preview([path],{repo:'../folder'}),/absolute/);
  await assert.rejects(preview([path],{repo:join(repo,'src')}),/root folder/);
  assert.equal(sent.length,1);
});
test('the Office sees a recent preview without source, hashes or authority to copy',async t=>{
  const {preview,route,roll,repo,stage,put}=setup(t);
  assert.equal(route.preview([]),undefined);
  const p=await preview();
  const publicView=route.preview([]);
  assert.deepEqual(publicView.rows,[{path,status:'new'}]);
  assert.deepEqual(publicView.counts,p.summary.counts);
  assert.equal(publicView.action,'stage');
  assert.equal(publicView.message,'1 new file ready. Existing M4 files stay unchanged.');
  assert.equal(publicView.expires-publicView.at,15*60000);
  const encoded=JSON.stringify(publicView);
  for(const privateValue of [repo,p.ticket,p.files[0].sha,digest(repo),sum])assert.ok(!encoded.includes(privateValue));
  publicView.rows.length=0;
  p.rows[0].path='changed.js';
  assert.deepEqual(route.preview([]).rows,[{path,status:'new'}]);
  roll(15*60000);
  assert.equal(route.preview([]),undefined);
  const again=await preview();
  const receipt=await stage(again.ticket);
  assert.equal(route.preview([]),undefined);
  await preview();
  const projects=[{project,revision:receipt.revision}];
  assert.equal(route.preview(projects).action,'unchanged');
  assert.equal(route.preview([{project,revision:'changed'}]),undefined);
  assert.equal(route.preview(projects),undefined);
  put(path,sum+'// changed');
  await preview([path,'index.css']);
  assert.equal(route.preview(projects).action,'conflict');
  assert.equal(route.preview(projects).message,'1 conflict blocks this transfer. Nothing will be copied.');
  assert.deepEqual(route.preview(projects).counts,{new:1,conflict:1,identical:0,m4Only:0});
  await assert.rejects(preview(['.env']));
  assert.equal(route.preview(projects),undefined);
  const next=await preview(['index.css']);
  put('index.css','wrong bytes');
  await assert.rejects(stage(next.ticket),/source changed/);
  assert.equal(route.preview(projects),undefined);
});
test('one-use approval is bound to exact bytes, the destination, and a time limit',async t=>{
  const {stage,preview,put,roll,sent}=setup(t);
  const first=await preview();
  put(path,sum+'// edit');
  await assert.rejects(stage(first.ticket),/source changed/i);
  put(path,sum);
  await assert.rejects(stage(first.ticket),/Preview these files/);
  const second=await preview();
  roll(15*60000);
  await assert.rejects(stage(second.ticket),/Preview these files/);
  const a=await preview(),b=await preview(['index.css']);
  const receipt=await stage(a.ticket);
  assert.ok(receipt.verified);assert.equal(receipt.executed,false);
  await assert.rejects(stage(a.ticket),/Preview these files/);
  await assert.rejects(stage(b.ticket),/staged project changed/i);
  assert.equal(sent.filter(q=>q.op==='projectSend').length,1);
  assert.ok(!JSON.stringify(sent).includes('other.js'));
});
test('staging is additive, hash-checked, restartable and independent of task records',async t=>{
  const {db,base,op,preview,stage,repo,put,index,sent,location,control}=setup(t);
  const a=await stage((await preview()).ticket);
  const first=join(location(a.revision),path);
  assert.equal(readFileSync(first,'utf8'),sum);
  assert.equal(lstatSync(first).mode&0o077,0);
  assert.deepEqual(readdirSync(location(a.revision)),['src']);
  const seen=await preview();
  assert.equal(seen.action,'unchanged');assert.ok(!seen.ticket);
  let p=await preview(['index.css']);
  assert.deepEqual(p.summary.counts,{new:1,identical:0,conflict:0,m4Only:1});
  assert.equal(p.action,'stage');
  const b=await stage(p.ticket);
  assert.notEqual(a.revision,b.revision);
  assert.deepEqual(b.added,['index.css']);
  assert.equal(readFileSync(join(location(b.revision),path),'utf8'),sum);
  assert.equal(readFileSync(first,'utf8'),sum);
  assert.deepEqual(sent.filter(q=>q.op==='projectSend').map(q=>q.additions.map(f=>f.path)),[[path],['index.css']]);
  put(path,sum+'// conflict');
  p=await preview([path,'index.css','other.js']);
  assert.equal(p.action,'conflict');assert.ok(!p.ticket);
  assert.deepEqual(p.summary.counts,{new:1,identical:1,conflict:1,m4Only:0});
  assert.equal((await index()).revision,b.revision);
  assert.equal(readFileSync(join(repo,path),'utf8'),sum+'// conflict');
  const status=await op('status');
  assert.equal(status.projects[0].count,2);
  assert.match(briefing(status).summary,/1 project staged/);
  assert.equal(briefing(status,{project:'Elsewhere'}).projects.length,0);
  assert.ok(!JSON.stringify(status).includes(path)&&!JSON.stringify(status).includes(repo));
  assert.equal(db.jobs().length,0);assert.equal(db.calls().length,0);
  assert.ok(!JSON.stringify(exportState(db)).includes('return a-b'));
  const reopened=new Ledger(base);
  try{
    const host=new Control(reopened,control.workers.here,{},'host');
    assert.deepEqual(await host.dispatch({op:'projectIndex',project},'peer'),await index());
  }finally{reopened.close()}
});
test('untracked, oversized, linked, binary and suspected credential files stop before the network',async t=>{
  const {preview,repo,put,sent}=setup(t);
  put('local.js','// unsaved');
  await assert.rejects(preview(['local.js']),/tracked/);
  const target=join(repo,path);
  for(const content of [Buffer.alloc(32),Buffer.alloc(640,255),Buffer.alloc(65537,70),'const apiKey = "exampleCredentialValue";']){
    put(path,content);await assert.rejects(preview());
  }
  unlinkSync(target);symlinkSync(join(repo,'other.js'),target);
  await assert.rejects(preview(),/linked/);
  unlinkSync(target);linkSync(join(repo,'index.css'),target);
  await assert.rejects(preview(),/single regular/);
  assert.equal(sent.length,0);
});
test('a tampered or mismatched M4 response cannot produce a successful transfer receipt',async t=>{
  const {send,repo}=setup(t);
  const bad=selection(async q=>{
    const result=await send(q);
    if(q.op==='projectIndex'&&result.revision)return {...result,files:[]};
    return result;
  });
  const {ticket}=await bad({op:'projectPreview',repo,project,files:[path]});
  await assert.rejects(bad({op:'projectStage',ticket}),/different revision/);
});
test('M4 validates inbound bytes, rejects stale manifests and rechecks content before use',async t=>{
  const {stage,preview,send,sent,location,index,draft,db}=setup(t);
  const p=await preview([path,'index.css']);
  const {source}=sent[0];
  const additions=p.summary.copyCandidates.map(path=>({path,body:Buffer.from(path==='index.css'?style:sum).toString('base64')}));
  const message={op:'projectSend',project,source,base:null,files:p.files,additions};
  for(const error of [{additions:[]},{base:'other'},{source:null},{additions:additions.toReversed()},
    {additions:[additions[0],{path,body:'!' }]},{files:[{...p.files[0],path:'../a.ts'},p.files[1]]},
    {files:[p.files[0],{...p.files[1],sha:digest('changed')}]}]){
    await assert.rejects(send({...message,...error}));assert.equal((await index()).revision,null);
  }
  const r=await stage(p.ticket);
  await assert.rejects(send(message),/staged project changed/);
  await assert.rejects(send({op:'projectIndex',project,source:digest('other')}),/another source/);
  await assert.rejects(send({op:'projectIndex',project:project.toLowerCase()}),/existing spelling/);
  await assert.rejects(draft('a'.repeat(64)),/revision/);
  await assert.rejects(draft(r.revision,{path:'other.js'}),/staged file/);
  writeFileSync(join(location(r.revision),path),'// changed');
  await assert.rejects(index(),/file changed/);
  await assert.rejects(draft(r.revision),/file changed/);
  assert.equal(db.jobs().length,0);
});
test('repair takes the one selected baseline, reproduces it, then tests a separate fix',async t=>{
  const {stage,preview,draft,task,approve,settle,db,location}=setup(t,{check:checkSource});
  const {revision}=await stage((await preview([path,'index.css'])).ticket);
  const g=await draft(revision);
  assert.equal(g.tasks.length,1);assert.equal(g.tasks[0].status,'draft');
  assert.equal((await draft(revision)).id,g.id);
  const j=await task(g.tasks[0].id);
  assert.equal(j.baseline,sum);assert.ok(!JSON.stringify(j).includes(style));assert.match(j.reference,/src\/add.mjs/);
  assert.equal(db.calls().length,0);
  await approve(j);
  const done=await settle(j.id);
  assert.equal(done.status,'verified',done.reason);assert.deepEqual(done.baselineCheck.match,[false]);
  assert.equal(done.review.verdict,'accept');assert.deepEqual(done.checks.match,[true]);
  assert.equal(readFileSync(join(location(revision),path),'utf8'),sum);
  const extra=await draft(revision,{goalId:g.id,path:'index.css',mode:'reference',nonce:'other'});
  assert.equal(extra.id,g.id);
  const ref=await task(extra.tasks[1].id);
  assert.ok(!ref.baseline&&ref.reference.endsWith(style));
  assert.equal(ref.status,'draft');
  assert.equal(db.calls().length,2);
});
test('a verified staged repair can return as a private, applicable patch without editing either original',async t=>{
  const {stage,preview,draft,task,approve,settle,db,repo,route,put,location,git,base}=setup(t,{check:checkSource});
  const original='// first line · π\r\n'+sum.trimEnd();
  put(path,original);
  const {revision}=await stage((await preview()).ticket);
  const goal=await draft(revision),j=await task(goal.tasks[0].id);
  const make=(sha,over={})=>route({op:'projectPatch',repo,id:j.id,project,path,sha,revision,...over});
  await assert.rejects(make('0'.repeat(64)),/verified module/);
  await approve(j);
  const done=await settle(j.id),{sha}=done;
  assert.equal(done.status,'verified',done.reason);
  await assert.rejects(make(sha,{path:'other.js'}),/exact staged file/);
  await assert.rejects(make(sha,{revision:'0'.repeat(64)}),/exact staged file/);
  await assert.rejects(make(sha,{project:'Different'}),/exact staged file/);
  put(path,original+'// local edit');
  await assert.rejects(make(sha),/original changed/);
  put(path,original);
  const patch=await make(sha);
  assert.equal(patch.path,join(base,'exports',j.id,sha,'repair.patch'));
  assert.equal(patch.originalSha,digest(original));
  assert.equal(patch.sha,sha);assert.equal(patch.applied,false);assert.equal(patch.target,path);
  assert.equal(lstatSync(patch.path).mode&0o077,0);
  assert.equal(digest(readFileSync(patch.path)),patch.patchSha);
  assert.deepEqual(await make(sha),patch);
  git('apply','--check',patch.path);
  assert.equal(readFileSync(join(repo,path),'utf8'),original);
  assert.equal(readFileSync(join(location(revision),path),'utf8'),original);
  assert.equal(db.calls().length,2);
  // Only this disposable test repository gets an actual apply.
  git('apply',patch.path);
  assert.equal(digest(readFileSync(join(repo,path))),sha);
  await assert.rejects(make(sha),/original changed/);
  put(path,original);
  writeFileSync(patch.path,'local review notes');
  await assert.rejects(make(sha),/modified/);
  assert.equal(readFileSync(patch.path,'utf8'),'local review notes');
  await stage((await preview(['index.css'])).ticket);
  await assert.rejects(make(sha),/original changed/);
});
test('only matching installed code, real staged files and exact group totals close the device goal',async t=>{
  let step=0;
  const {stage,preview,draft,control,op,task,db}=setup(t,{check:checkSource,claude:async()=>{
    const result=await author();
    if(step++)result.answer='export function solve(a,b){return b+a}';
    return result;
  }});
  const {revision}=await stage((await preview()).ticket);
  const goal=await op('goal',{goal:{project,requiresDevice:true,title:'Use the staged example',objective:'Show the sum.',
    success:'The figures agree.',nonce:'check-usage',steps:[{kind:'module',title:'First step',goal:'Compute one sum.',cases:request().cases}]}});
  const both=await draft(revision,{mode:'reference',goalId:goal.id,nonce:'check-preview'});
  const plan={goalId:both.id,taskIds:both.taskIds,until:Date.now()+1800000,claudeBudget:15000};
  const {approval}=await control.dispatch({op:'runPreview',...plan},'peer');
  await control.dispatch({op:'runOnce',...plan,approval},'peer');
  await idle(()=>control.engine.running||control.engine.probing);
  const [first,last]=await Promise.all(both.taskIds.map(task));
  assert.equal(first.status,'verified');assert.equal(last.status,'verified');
  const before=(await op('status')).goals[0];
  assert.equal(before.devicePending,true);
  const codes={summarizeCalls:first.sha,explainPreview:last.sha};
  const host={...control.workers.here,...codes},air={name:'Air',build:'air-2',...codes};
  control.workers.here=host;
  control.workers.heartbeat(air);
  const input={application:'visibility',id:last.id,goalId:goal.id,build:host.build,airBuild:air.build,sha:last.sha,
    revision,message:'No new files. Existing M4 files stay unchanged.',names:[path],usage:before.usage,
    screenshot:'0'.repeat(64),previewScreenshot:'1'.repeat(64),created:0,calls:0};
  const record=over=>recordField(db,control.workers,{...input,...over});
  for(const invalid of [{goalId:'unrelated'},{usage:[]},{names:[]},{calls:1},{message:'Ready'},{screenshot:input.previewScreenshot},
    {sha:first.sha},{revision:'0'.repeat(64)},{usage:before.usage.map(row=>({...row,knownTokens:row.knownTokens+1}))}]){
    assert.throws(()=>record(invalid));
  }
  control.workers.heartbeat({...air,explainPreview:first.sha});
  assert.throws(()=>record({}));
  control.workers.heartbeat(air);
  assert.equal((await op('status')).goals[0].devicePending,true);
  assert.deepEqual(record({}).usage,before.usage);
  assert.equal((await op('status')).goals[0].status,'verified');
  assert.equal(db.calls().length,4);
});
test('an already passing baseline spends no worker tokens',async t=>{
  const {stage,preview,draft,task,approve,settle,db}=setup(t,{check:checkSource});
  const {revision}=await stage((await preview()).ticket);
  const g=await draft(revision,{cases:[{args:[5,1],expected:4}]});
  const j=await task(g.tasks[0].id);
  await approve(j);
  const done=await settle(j.id);
  assert.equal(done.status,'needs_brief');assert.equal(db.calls().length,0);
});
test('project operations cannot be reached via ordinary dispatch',async t=>{
  const {op,send}=setup(t);
  for(const name of [...projectOps,'projectPreview','projectStage','projectFiles','projectStep'])
    await assert.rejects(op(name),/Unsupported/);
  await assert.rejects(send({op:'projectPreview'}),/Unsupported/);
});
test('the device receipt checks both installations, actual M4 files and a repeat preview',async t=>{
  const {db,control,put,git,stage,preview,complete,location}=setup(t);
  const job=await complete({project});
  const keys=['compareFiles','stageDecision','summarizeFiles'];
  const installed={},paths=[];
  for(const key of keys){
    const source=key==='stageDecision'?db.file(job.id,job.sourceName):Buffer.from('// '+key);
    const file='src/'+key+'.mjs';
    installed[key]=digest(source);put(file,source);paths.push(file);
  }
  git('add','--',...paths);
  const receipt=await stage((await preview(paths)).ticket);
  const {revision,files,added}=receipt;
  const again=(await preview(paths)).summary;
  const w=control.workers;
  Object.assign(w.here,installed);
  const input={application:'handoff',project,id:job.id,sha:job.sha,build:'lab',airBuild:'air-lab',revision,files,added,again,created:0,calls:0};
  w.heartbeat({name:'Air',build:'air-lab'});
  assert.throws(()=>recordField(db,w,input));
  w.heartbeat({name:'Air',build:'air-lab',...installed});
  for(const extra of [{revision:'x'},{calls:1},{added:[]},{project:'Wrong'},{files:[]},{again:{}},{airBuild:'x'}])
    assert.throws(()=>recordField(db,w,{...input,...extra}));
  assert.equal(recordField(db,w,input).revision,revision);
  assert.equal(db.detail(job.id).status,'verified');
  writeFileSync(join(location(revision),paths[0]),'// changed');
  assert.throws(()=>recordField(db,w,input),/file changed/);
});
test('comparison agrees with all combinations of overlapping, missing and changed paths',()=>{
  const entries=v=>Array.from({length:4},(_,n)=>({path:'f'+n+'.js',sha:digest('a'),bytes:1}))
    .flatMap((f,n)=>v[n]===0?[]:[v[n]===1?f:{...f,sha:digest('b')}]);
  const states=Array.from({length:81},(_,n)=>Array.from({length:4},(_,k)=>Math.floor(n/3**k)%3));
  for(const source of states.slice(1))for(const dest of states){
    const result=changes(entries(source),entries(dest));
    const expected=source.some((s,i)=>s&&dest[i]&&s!==dest[i])?'conflict':
      source.some((s,i)=>s&&!dest[i])?'stage':'unchanged';
    assert.equal(result.action,expected);
    assert.deepEqual(result.merged.map(f=>f.sha),entries(source.map((s,i)=>dest[i]||s)).map(f=>f.sha));
  }
});
