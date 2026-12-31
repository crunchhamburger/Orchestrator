import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn,execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { once } from 'node:events';
import { realpathSync,writeFileSync,readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { temporary } from './lab.mjs';
import { call } from '../src/rpc.mjs';
import { identity,writePrivate } from '../src/link.mjs';
import { root,node } from '../src/paths.mjs';
import { run,environment } from '../src/process.mjs';
import { digest } from '../src/evidence.mjs';

test('owner connector to Air socket to paired host works across independent restarts',{timeout:45000},async t=>{
  const homeAir=realpathSync(temporary(t)),homeHost=realpathSync(temporary(t)),repo=realpathSync(temporary(t));
  const [air,host]=await Promise.all([identity('air',homeAir),identity('host',homeHost)]);
  const server=async(home,cfg)=>{
    writePrivate(join(home,'peer.json'),JSON.stringify({...cfg,address:'127.0.0.1'}));
    const script="import {serve} from './src/server.mjs'; const app=await serve();console.log('Bound '+app.servers[1].address().port)";
    const process=spawn(node,['--input-type=module','-e',script],{cwd:root,stdio:['ignore','pipe','pipe'],
      env:{...environment(),OFFICE_TEST:'1',OFFICE_HOME:home,OFFICE_PORT:'0'}});
    const ended=once(process,'exit');
    t.after(()=>{if(process.exitCode===null&&!process.signalCode)process.kill()});
    let output='',errors='';
    process.stdout.on('data',s=>output+=s);
    process.stderr.on('data',s=>errors+=s);
    for(let i=0;i<120&&!/Bound (\d+)/.test(output)&&process.exitCode===null;i++)await wait(40);
    const port=Number(output.match(/Bound (\d+)/)?.[1]);
    assert.ok(port>0,'Test host did not bind. '+errors.slice(0,180));
    const request=(op,data={})=>call({op,...data},{socketPath:join(home,'control.sock')},3000);
    assert.equal((await request('localHealth')).role,cfg.role);
    const stop=async()=>{await request('quit');assert.equal((await ended)[0],0)};
    return {port,request,stop};
  };
  const start=async()=>{
    const m4=await server(homeHost,{role:'host',port:0,peer:air.cert});
    const client=await server(homeAir,{role:'air',port:m4.port,peer:host.cert});
    return {m4,client};
  };
  const ask=async(home,method,params={},source)=>{
    const input=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},
      {method:'notifications/initialized'},{id:2,method:'tools/call',params:{name:'office_'+method,arguments:params}}]
      .map(q=>JSON.stringify({jsonrpc:'2.0',...q})+'\n').join('');
    const {code,output}=await run(node,[join(root,'bin/mcp.mjs'),...(source?[source]:[])],
      {input,env:{...environment(),OFFICE_HOME:home,OFFICE_TEST:'1'},timeout:5000});
    assert.equal(code,0);
    const record=JSON.parse(output.trim().split('\n').at(-1));
    if(record.error||record.result.isError)throw Error(record.error?.message||record.result.content[0].text);
    return JSON.parse(record.result.content[0].text);
  };
  const project='Separate host proof',path='math.mjs',files=[path];
  const code='export const solve=(x,y)=>x-y;\n';
  writeFileSync(join(repo,path),code);
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:repo,env:{...environment(),GIT_CONFIG_GLOBAL:'/dev/null'}});
  git('init','-q');git('add','--',path);
  const {m4,client}=await start();
  const read=()=>ask(homeAir,'project_files',{project});
  const preview=()=>ask(homeAir,'project_preview',{repo,project,files});
  await assert.rejects(call({op:'status'},5000),/configured peer/);
  const first=await preview();
  assert.equal(first.action,'stage');assert.equal(first.files[0].sha,digest(code));
  const owner=(await client.request('status')).client;
  assert.deepEqual(owner.preview.rows,[{path,status:'new'}]);
  for(const v of [first.ticket,digest(code),repo])assert.ok(!JSON.stringify(owner.preview).includes(v));
  assert.equal((await ask(homeAir,'briefing',{project})).transferPreview.action,'stage');
  assert.equal((await ask(homeAir,'briefing',{project:'Other'})).transferPreview,undefined);
  assert.equal((await ask(homeHost,'status')).client.preview,undefined);
  await assert.rejects(ask(homeHost,'project_preview',{repo,project,files}),/MacBook Air/);
  await assert.rejects(ask(homeAir,'stage_project',{ticket:first.ticket},'Muse'),/Unsupported/);
  await assert.rejects(client.request('projectSend'),/Restricted/);
  assert.equal((await read()).revision,null);
  const done=await ask(homeAir,'stage_project',{ticket:first.ticket});
  assert.equal(done.verified,true);assert.equal((await read()).revision,done.revision);
  assert.equal((await client.request('status')).client.preview,undefined);
  assert.equal((await preview()).action,'unchanged');
  assert.equal((await client.request('status')).client.preview.action,'unchanged');
  assert.equal((await ask(homeAir,'briefing',{project})).transferPreview.message,'No new files. Existing M4 files stay unchanged.');
  const record=await client.request('checkStaged',{project,revision:done.revision});
  assert.deepEqual(record.files,first.files);
  await assert.rejects(client.request('checkStaged',{project,revision:'0'.repeat(64)}),/staging record/);
  await client.stop();
  const after=await ask(homeHost,'project_files',{project});
  assert.deepEqual(after,record);
  const g=await ask(homeHost,'project_step',{title:'Repair addition',mode:'repair',project,path,revision:done.revision,
    goal:'Return the sum of two integers.',acceptance:'The example passes.',nonce:'example1',cases:[{args:[1,2],expected:3}]});
  assert.equal(g.tasks[0].status,'draft');
  assert.deepEqual((await m4.request('status')).totals,{});
  await m4.stop();
  const second=await start();
  const current=await read();
  assert.deepEqual(current,record);
  const j=await ask(homeAir,'read',{id:g.tasks[0].id,includeBrief:true});
  assert.equal(j.baseline,code);assert.equal(j.status,'draft');
  const state=await ask(homeAir,'status');
  assert.equal(state.goals.length,1);assert.equal(state.projects[0].revision,done.revision);
  assert.equal(readFileSync(join(repo,path),'utf8'),code);
  assert.deepEqual(state.totals,{});
  await second.client.stop();await second.m4.stop();
});
