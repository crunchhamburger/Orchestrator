import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { temporary } from './lab.mjs';
import { obtain, serveArgs, weights, packages, checkSpace } from '../windows/assets.mjs';
import { localClient,modelName } from '../src/qwen.mjs';
import { digest } from '../src/ledger.mjs';

test('Windows kit pins three exact weight shards and two runtime archives with memory headroom',async t=>{
  assert.equal(weights.reduce((total,item)=>total+item.size,0),32897838496);
  for(const asset of [...weights,...packages]){
    assert.match(asset.sha,/^[0-9a-f]{64}$/);
    assert.match(asset.url,/^https:\/\/(?:github.com|huggingface.co)\/ggml-org\//);
  }
  const args=serveArgs(weights[0].name,'api.key',49330),value=flag=>args[args.indexOf(flag)+1];
  assert.equal(value('--host'),'127.0.0.1');assert.equal(value('--parallel'),'1');
  assert.equal(value('--ctx-size'),'8192');assert.equal(value('--fit-target'),'1280');
  assert.ok(args.includes('--offline')&&args.includes('--no-ui'));
  const stats=await checkSpace(temporary(t),weights);
  assert.equal(stats.remaining,32897838496);
});
test('resumed download checks its range and exact hash before installation',async t=>{
  const dir=temporary(t),name='test.gguf';
  const asset={name,sha:digest('abc123'),size:6,url:'https://example.invalid/test'};
  writeFileSync(join(dir,name+'.part'),'abc');
  const partial=async (url,opts)=>{
    assert.equal(opts.headers.Range,'bytes=3-');
    return new Response('123',{status:206,headers:{'content-range':'bytes 3-5/6'}});
  };
  const path=await obtain(dir,asset,undefined,partial);
  assert.equal(readFileSync(path,'utf8'),'abc123');
  const changed={...asset,name:'wrong.gguf'};
  await assert.rejects(obtain(dir,changed,undefined,async()=>new Response('bad123')),/Checksum mismatch/);
  assert.equal(existsSync(join(dir,changed.name)),false);
  await assert.rejects(obtain(dir,{...asset,name:'../bad'},undefined,partial),/asset location/);
});
test('the Qwen endpoint stays loopback-only and rejects oversized or truncated answers',async t=>{
  let mode='good',calls=0,external=false;
  const server=createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer example')return res.writeHead(401).end();
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
    const send=x=>res.end(JSON.stringify(x));
    if(req.url==='/v1/models')return send({data:[{id:mode==='other'?'other':modelName}]});
    if(req.url==='/tokenize')return send({tokens:mode==='large'?Array(6000).fill(9):[1,2]});
    if(req.url==='/v1/chat/completions'){
      calls++;
      assert.equal(body.model,modelName);assert.equal(body.messages.length,1);
      if(mode==='redirect')return res.writeHead(302,{location:'/other'}).end();
      return send({choices:[{message:{content:'A small alternative'},finish_reason:mode==='truncated'?'length':'stop'}],usage:{prompt_tokens:8,completion_tokens:12}});
    }
    external=true;res.writeHead(400).end();
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const client=localClient({port:server.address().port,model:modelName,token:'example',context:8192,url:'https://example.invalid'});
  assert.throws(()=>localClient({port:443,model:modelName}),/port/);
  assert.throws(()=>localClient({port:49330,model:'other'}),/Qwen/);
  const ask=()=>client.answer('What else could we try?',AbortSignal.timeout(2500));
  assert.equal((await ask()).usage.outputTokens,12);
  mode='other';assert.equal(await client.probe(),false);
  mode='large';await assert.rejects(ask(),/context window/);assert.equal(calls,1);
  mode='truncated';await assert.rejects(ask(),/truncated/);
  mode='redirect';await assert.rejects(ask());
  assert.equal(external,false);
});
