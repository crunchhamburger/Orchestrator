import test from 'node:test';
import assert from 'node:assert/strict';
import { identity,serverForPeer,peerRequest,privateAddress,pcCertificate } from '../src/link.mjs';
import { call, listen, responder } from '../src/rpc.mjs';
import { lab,temporary,usage } from './lab.mjs';
import { Workers } from '../src/workers.mjs';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { localClient,modelName } from '../src/qwen.mjs';
import { pullWorker } from '../src/pull.mjs';
import { checkSource } from '../src/verify.mjs';

test('the Air and PC have separate privileges over client-authenticated TLS',{timeout:30000},async t=>{
  const folder=temporary(t);
  const [host,air,pc]=await Promise.all(['host','air','windows'].map(k=>identity(k,folder)));
  const {db,control}=lab(t,{}, {claude:false,qwen:false});
  control.role='host';
  control.engine.io.qwen=control.workers.functions().qwen;
  const handler=role=>responder(input=>control.dispatch(input,role));
  const server=serverForPeer(host,air.cert,handler('peer'),handler('windows'));
  control.trustDesktop=server.trustDesktop;
  await listen(server,0,'127.0.0.1');
  t.after(()=>server.close());
  const remote=(identity,cert=host.cert)=>input=>call(input,peerRequest(identity,cert,'127.0.0.1',server.address().port),3500);
  const talk=remote(air),worker=remote(pc);
  assert.equal((await talk({op:'ping'})).role,'host');
  await assert.rejects(worker({op:'workerPoll',info:{name:'Desktop'}}));
  await assert.rejects(remote(air,pc.cert)({op:'status'}));
  await assert.rejects(talk({op:'pairDesktop',cert:air.cert}),/identity/);
  await assert.rejects(talk({op:'pairDesktop',cert:pc.cert+pc.cert}),/office-pc/);
  const binding=await talk({op:'pairDesktop',cert:pc.cert});
  assert.equal(binding.fingerprint,pc.fingerprint);
  assert.equal(pcCertificate(pc.cert).fingerprint,pc.fingerprint);
  const info={name:'PC',model:'Qwen4-35B-A3B',qwen:true,claude:true,review:true,gemini:true};
  for(const op of ['start','task','status','draft','rule','bootstrap','pairDesktop','unpairDesktop','snapshot','fieldResult','exportModule','runPreview','runOnce','pauseRun','projectIndex','projectSend','projectDraft','projectFiles','projectStage','projectPreview','projectStep','quit']){
    await assert.rejects(worker({op}),/their own assignment/);
  }
  assert.deepEqual(await worker({op:'workerPoll',info}),{});
  let status=await talk({op:'status'});
  assert.equal(status.devices.providers.claude,null);
  assert.equal(status.devices.providers.qwen,'windows');
  await talk({op:'workerPoll',info:{name:'Air',claude:true}});
  const c=new AbortController();
  const written=control.workers.ask('claude','Small change',c.signal);
  assert.deepEqual(await worker({op:'workerPoll',info}),{});
  const lease=(await talk({op:'workerPoll',info:{name:'Air',claude:true}})).packet;
  await assert.rejects(worker({op:'workerReply',id:lease.id,result:{answer:'forged',usage:usage()}}),/no longer active/);
  await talk({op:'workerReply',id:lease.id,result:{answer:'from Air',usage:usage()}});
  assert.equal((await written).answer,'from Air');
  const draft=await talk({op:'draft',task:{kind:'advice',title:'Consider alternatives',goal:'Two ways to test input.'}});
  await talk({op:'start',id:draft.id,approval:draft.forecast.approval});
  assert.deepEqual(await talk({op:'workerPoll',info:{name:'Air',claude:true}}),{});
  const {packet}=await worker({op:'workerPoll',info});
  assert.equal(packet.who,'qwen');
  assert.match(packet.input,/Two ways to test input/);
  assert.deepEqual(await worker({op:'workerPoll',info}),{});
  const result={answer:'Try a local fixture.',usage:{...usage(info.model),windows:{unrelated:true}}};
  await worker({op:'workerReply',id:packet.id,result});
  await assert.rejects(worker({op:'workerReply',id:packet.id,result}),/no longer active/);
  const task=await talk({op:'task',id:draft.id});
  assert.equal(task.status,'reported');
  assert.ok(!task.calls[0].windows);
  assert.ok(db.get('quota').windows.five_hour);
  await talk({op:'unpairDesktop',fingerprint:binding.fingerprint});
  await assert.rejects(worker({op:'workerPoll',info}));
  status=await talk({op:'status'});
  assert.equal(status.devices.providers.qwen,null);
});
test('stale worker is unavailable, cancellation invalidates its only assignment',async()=>{
  const workers=new Workers({name:'host'});
  const info={name:'Air',gemini:true};
  workers.heartbeat(info);assert.equal(workers.route('gemini'),'air');
  const c=new AbortController(),waiting=workers.ask('gemini','Plain research',c.signal);
  const {packet}=workers.heartbeat(info);
  assert.ok(packet.id);
  c.abort();
  await assert.rejects(waiting,/cancel/i);
  assert.equal(workers.heartbeat(info,packet.id).abort,true);
  assert.throws(()=>workers.receive({id:packet.id,result:{usage:usage()}}),/no longer/);
  workers.other.at-=14000;
  assert.equal(workers.route('gemini'),null);
});
test('remote configuration accepts private IPv4 addresses only',()=>{
  for(const address of ['127.0.0.1','10.4.3.2','192.168.1.2','172.16.0.1','172.31.255.255'])assert.equal(privateAddress(address),true);
  for(const address of ['1.1.1.1','0.0.0.0','10.5.6.400','some.host','192.168.1.2/x','172.32.4.5','127.0.0.2','::'])assert.equal(privateAddress(address),false);
});
test('the Windows relay carries a local fixture through review and actual Mac sandbox checks',
  {skip:process.platform!=='darwin',timeout:30000},async t=>{
  const folder=temporary(t);
  const [host,air,pc]=await Promise.all(['host','air','windows'].map(k=>identity(k,folder)));
  const {control,db}=lab(t,{check:checkSource},{qwen:false,claude:false});
  control.role='host';
  control.engine.io.qwen=control.workers.functions().qwen;
  const handler=role=>responder(input=>control.dispatch(input,role));
  const server=serverForPeer(host,air.cert,handler('peer'),handler('windows'));
  control.trustDesktop=server.trustDesktop;
  await listen(server,0,'127.0.0.1');
  t.after(()=>server.close());
  const remote=peer=>packet=>call(packet,peerRequest(peer,host.cert,'127.0.0.1',server.address().port),4000);
  const owner=remote(air);
  const {fingerprint}=await owner({op:'pairDesktop',cert:pc.cert});
  const requests=[];
  const endpoint=createServer(async(req,res)=>{
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    const send=body=>res.end(JSON.stringify(body));
    if(req.headers.authorization!=='Bearer fixture')return res.writeHead(401).end();
    if(req.url==='/v1/models')return send({data:[{id:modelName}]});
    if(req.url==='/tokenize')return send({tokens:[1,2,3]});
    if(req.url!=='/v1/chat/completions')return res.writeHead(404).end();
    requests.push(JSON.parse(Buffer.concat(chunks)));
    const content=requests.length===1?'export function solve(a,b){return a+b}':'export function solve(a,b){return a-b}';
    send({choices:[{message:{content},finish_reason:'stop'}],usage:{prompt_tokens:12,completion_tokens:8}});
  });
  await listen(endpoint,0,'127.0.0.1');
  t.after(()=>{endpoint.close();endpoint.closeAllConnections()});
  const client=localClient({port:endpoint.address().port,token:'fixture',context:8192,model:modelName});
  const info={name:'PC fixture',model:modelName,qwen:await client.probe()};
  const ready=Promise.withResolvers();
  const stop=pullWorker(remote(pc),()=>info,{qwen:(input,signal)=>client.answer(input,signal)},
    online=>online?ready.resolve():ready.reject(Error('No fixture connection')));
  t.after(stop);
  await ready.promise;
  assert.equal((await owner({op:'status'})).devices.providers.qwen,'windows');
  for(const expected of ['verified','blocked']){
    const task={kind:'module',author:'qwen',goal:'Add the two inputs.',title:'Add numbers '+expected,
      cases:[{args:[1,4],expected:5},{args:[-2,6],expected:4}]};
    const draft=await owner({op:'draft',task});
    await owner({op:'start',id:draft.id,approval:draft.forecast.approval});
    for(let i=0;i<180&&!['verified','blocked'].includes(db.job(draft.id).status);i++)await wait(50);
    const job=await owner({op:'task',id:draft.id});
    assert.equal(job.status,expected,job.reason);
    assert.equal(job.attempt,1);
    assert.equal(job.review.verdict,'accept'); // A permissive reviewer fixture must not override the real examples.
    assert.equal(job.checks.pass,expected==='verified');
    assert.deepEqual(job.calls.map(c=>c.provider).sort(),['gpt','qwen']);
    assert.equal(job.calls.find(c=>c.provider==='qwen').totalTokens,20);
  }
  assert.equal(requests.length,2);
  assert.ok(requests.every(r=>r.model===modelName&&r.messages.length===1&&r.messages[0].content.includes('Add the two inputs.')));
  stop();
  await owner({op:'unpairDesktop',fingerprint});
  assert.equal((await owner({op:'status'})).devices.providers.qwen,null);
});
