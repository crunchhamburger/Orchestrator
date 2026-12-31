import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { home,root,privateDir,origin } from '../src/paths.mjs';
import { environment } from '../src/process.mjs';

const config=readFileSync(join(root,'.codex/config.toml'),'utf8');
const value=k=>JSON.parse(config.split('\n').find(l=>l.startsWith(k+' = ')).slice(k.length+3));
const proc=spawn(value('command'),value('args'),{cwd:value('cwd'),env:environment(),stdio:['pipe','pipe','pipe']});
const stream=createInterface({input:proc.stdout});
let id=0,errors='';
proc.stderr.setEncoding('utf8');proc.stderr.on('data',m=>errors+=m);
const send=fields=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...fields})+'\n');
const inbox=stream[Symbol.asyncIterator]();
async function ask(method,params){
  send({id:++id,method,params});
  for(;;){
    const item=await inbox.next();
    assert.ok(!item.done,errors.slice(-420));
    const reply=JSON.parse(item.value);
    if(reply.id!==id)continue;
    assert.ok(!reply.error,reply.error?.message);
    assert.ok(!reply.result?.isError,reply.result?.content?.[0]?.text?.slice(0,250));
    return reply.result;
  }
}
const tool=(name,args={})=>ask('tools/call',{name,arguments:args});
const timer=setTimeout(()=>proc.kill(),24000);
try{
  const hello=await ask('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'office-diagnostics',version:'1'},capabilities:{}});
  send({method:'notifications/initialized'});
  const available=(await ask('tools/list',{})).tools.map(t=>t.name);
  const enabled=value('enabled_tools');
  assert.deepEqual(enabled.filter(name=>!available.includes(name)),[]);
  await tool('browser_navigate',{url:origin+'/healthz'});
  const snap=await tool('browser_snapshot');
  assert.match(snap.content.map(c=>c.text).join('\n'),/ok.*true/);
  await tool('browser_close');
  const result={at:Date.now(),server:hello.serverInfo,allowedTools:enabled,health:true,endpoint:origin};
  writeFileSync(join(privateDir(join(home,'checks')),'playwright-mcp.json'),JSON.stringify(result,null,2),{mode:0o600});
  console.log(hello.serverInfo.name,hello.serverInfo.version,enabled.length+' selected tools, loopback health check passed.');
}finally{clearTimeout(timer);proc.stdin.end();stream.close();proc.kill()}
