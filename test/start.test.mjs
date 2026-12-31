import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { root,node } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { temporary } from './lab.mjs';

test('a packaged release starts through the same symlink used by the desktop shortcut',{timeout:10000},async t=>{
  const dir=temporary(t);
  const active=join(dir,'active');
  symlinkSync(root,active,'dir');
  const server=spawn(node,[join(active,'src/server.mjs')],{cwd:active,env:{...process.env,OFFICE_HOME:dir,OFFICE_PORT:'0',OFFICE_TEST:'1'},stdio:['ignore','ignore','pipe']});
  let errors='';server.stderr.on('data',s=>errors+=s);
  t.after(()=>{if(server.exitCode===null)server.kill()});
  const local=op=>call({op},{socketPath:join(dir,'control.sock')},2000);
  let ready=false;
  for(let i=0;i<35;i++){
    if(server.exitCode!==null)break;
    try{if((await local('localHealth')).ready){ready=true;break}}catch{}
    await wait(50);
  }
  assert.ok(ready,'The packaged application exited before listening. '+errors);
  const status=await local('status');
  assert.equal(status.role,'local');assert.equal(status.jobs.length,0);
  assert.equal(status.devices.providers.claude,null);
  const end=once(server,'exit');
  await local('quit');
  assert.equal((await end)[0],0);
});
