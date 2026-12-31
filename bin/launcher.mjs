import { openSync, closeSync, existsSync,realpathSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { home, root, privateDir, node, origin, invariant } from '../src/paths.mjs';
import { config } from '../src/link.mjs';
import { environment, run } from '../src/process.mjs';
import { call } from '../src/rpc.mjs';

process.umask(0o077);
const release=join(home,'active');
const app=existsSync(join(release,'src/server.mjs'))?realpathSync(release):root;
const ping=async()=>call({op:'localHealth'},undefined,4500);
let online=false;
try{online=(await ping()).ready}catch(e){
  if(!['ECONNREFUSED','ENOENT'].includes(e.code))online=!!(await call({op:'ping'})).ok;
}
if(!online){
  const log=openSync(join(privateDir(home),'service.log'),'a',0o600);
  const host=config().role==='host';
  const args=[join(app,'src/server.mjs')];
  if(host)args.unshift('-i',node);
  const processInfo=spawn(host?'/usr/bin/caffeinate':node,args,{cwd:app,detached:true,env:environment(),stdio:['ignore',log,log]});
  closeSync(log);processInfo.unref();
  for(let i=0;i<70;i++){
    await wait(200);
    try{if((await ping()).ready){online=true;break}}catch{}
    if(processInfo.exitCode!==null)break;
  }
}
invariant(online,'Service unavailable. Check the M4 and the Orchestrator service log.');
if(process.argv.includes('--headless'))console.log('Orchestrator is ready.');
else{
  const {ticket}=await call({op:'ticket'});
  const path=config().role==='local'||!existsSync(join(app,'space/connected/atlas.html'))?'/':'/office?view=atlas';
  const result=await run('/usr/bin/open',[origin+path+'#'+ticket],{timeout:6500});
  invariant(result.code===0,'Open '+origin+' and pair with the displayed code.');
}
