import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { privateDir } from '../src/paths.mjs';
import { Sessions,browserServer } from '../src/web.mjs';
import { lab } from './lab.mjs';

const office='http://127.0.0.1:49321';
async function fixture(t,standalone=false){
  const {base,draft,op}=lab(t);
  const {id}=await draft({reference:'private reference'});
  // Exercise the connected routes without a copy of Office or a real local log reader.
  writeFileSync(join(privateDir(join(base,'connected')),'desk.js'),'');
  writeFileSync(join(privateDir(join(base,'public')),'index.html'),'<style></style><script src="live.js" defer></script>');
  const sessions=standalone?{authenticated:req=>req.headers['x-fleet-key']==='test'}:new Sessions(base);
  const requests=[];
  const server=await browserServer(async q=>{
    requests.push(q);
    if(q.op==='cmux')return {opened:true,id:q.id};
    if(q.op==='status')return {...await op('status'),client:{cmux:'installed'}};
    if(q.op==='task')return op('task',q);
    throw Error('Unexpected dispatch.');
  },sessions,0,{officeDir:base,fleetOnly:standalone?office:undefined});
  t.after(()=>{server.close();server.closeAllConnections()});
  const origin='http://127.0.0.1:'+server.address().port;
  const get=(url,headers)=>fetch(origin+url,{headers});
  const post=(data,headers,url='/api')=>fetch(origin+url,{method:'POST',body:JSON.stringify(data),
    headers:{origin,'Content-Type':'application/json',...headers}});
  const login=async type=>{
    const r=await post(sessions.permit('ticket',type),{},'/connect');
    assert.equal((await r.json()).ready,true);
    return {cookie:r.headers.get('set-cookie').split(';')[0]};
  };
  return {get,post,login,requests,id};
}

test('fleet requires pairing and short tickets can inspect assignments without local sessions or cmux',async t=>{
  const {get,post,login,requests,id}=await fixture(t);
  assert.match(await (await get('/fleet')).text(),/id="entry"/);
  assert.equal((await post({op:'fleet'})).status,401);
  const check=await login('check');
  const overview=(await (await post({op:'fleet'},check)).json()).value;
  assert.equal(overview.jobs[0].id,id);
  assert.equal(overview.local,false);
  assert.equal(overview.cmux,false);
  assert.equal((await post({op:'cmux',id},check)).status,403);
  assert.deepEqual((await (await get('/api/state',check)).json()).agents,[]);
  const owner=await login();
  const live=(await (await post({op:'fleet'},owner)).json()).value;
  assert.deepEqual(live,{...overview,at:live.at,local:true,cmux:true,office:''});
  const detail=(await (await post({op:'fleet',id},owner)).json()).value;
  assert.equal(detail.id,id);
  assert.doesNotMatch(JSON.stringify(detail),/private reference|forecast|approval/);
  assert.deepEqual(requests,[{op:'status'},{op:'status'},{op:'task',id}]);
  assert.match(await (await get('/fleet',owner)).text(),/id="fleet"/);
});

test('standalone fleet only proxies authenticated inspection and an explicit scoped terminal request',async t=>{
  const {get,post,requests,id}=await fixture(t,true);
  const auth={'x-fleet-key':'test'};
  assert.equal((await post({op:'fleet'})).status,401);
  assert.equal((await post({op:'cmux',id},{'x-fleet-key':'invalid'})).status,401);
  assert.equal((await post({op:'fleet'},{...auth,origin:office})).status,403);
  assert.equal((await get('/api/state')).status,401);
  assert.equal((await get('/api/state',{...auth,'sec-fetch-site':'cross-site'})).status,403);
  for(const url of ['/','/console','/office','/healthz','/api/health','/api/shot?id='+id,'/space/desk.js','/app.js']){
    assert.equal((await get(url,auth)).status,404,url);
  }
  for(const url of ['/connect','/api/review','/api/state']){
    assert.equal((await post({id},{...auth,'x-office':'1'},url)).status,404,url);
  }
  for(const op of ['task','status','file','history','draft','start','stop','pause','goal','workerState','chat']){
    assert.equal((await post({op,id},auth)).status,403,op);
  }
  for(const bad of [null,'',id+';ls',id+'&action=start',[id]]){
    assert.equal((await post({op:'cmux',id:bad},auth)).status,403);
    assert.equal((await post({op:'fleet',id:bad},auth)).status,400);
  }
  assert.deepEqual(requests,[]);
  const overview=(await (await post({op:'fleet'},auth)).json()).value;
  assert.equal(overview.office,office);
  assert.equal(overview.cmux,true);
  assert.equal(overview.local,true);
  assert.equal((await (await post({op:'fleet',id},auth)).json()).value.id,id);
  const terminal=await post({op:'cmux',id,command:'ignored'},auth);
  assert.deepEqual((await terminal.json()).value,{opened:true,id});
  assert.deepEqual(requests,[{op:'status'},{op:'task',id},{op:'cmux',id}]);
  assert.match(await (await get('/fleet')).text(),/id="fleet"/);
});
