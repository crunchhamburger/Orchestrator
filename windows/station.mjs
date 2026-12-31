import { readFileSync, existsSync } from 'node:fs';
import { cpus, freemem, totalmem, hostname } from 'node:os';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { invariant,privateDir,root } from '../src/paths.mjs';
import { pullWorker } from '../src/pull.mjs';
import { localClient,modelName } from '../src/qwen.mjs';
import { call } from '../src/rpc.mjs';
import { peerRequest,writePrivate } from '../src/link.mjs';
import { gpu,install,windowsIdentity } from './native.mjs';
import { checkSpace,obtain,packages,weights,serveArgs } from './assets.mjs';

const gb=n=>Math.round(n/(1024**3)*10)/10;
const load=path=>JSON.parse(readFileSync(path,'utf8'));
let stopWorker,server,health,closing=false;
function shutdown(){
  if(closing)return;
  closing=true;
  clearInterval(health);
  stopWorker?.();
  if(server&&server.exitCode===null)server.kill();
}
async function main(){
  invariant(process.platform==='win32'&&process.arch==='x64'&&process.env.LOCALAPPDATA,'This kit is for your x64 Windows PC.');
  const base=privateDir(join(process.env.LOCALAPPDATA,'Agent Office'));
  const config=load(join(root,'office-host.json'));
  const pc=windowsIdentity(base);
  const options=peerRequest(pc,config.peer,config.address,config.port);
  const publicFile=join(root,'office-pc.pem');
  writePrivate(publicFile,pc.cert);
  const hardware=gpu();
  console.log('\nAgent Office   |   Qwen4 35B A3B   |   Windows\n');
  console.log(cpus()[0].model,' · ',gb(totalmem()),'GiB RAM');
  console.log(hardware.name||'NVIDIA details unavailable',hardware.driver||'');
  console.log('\nFor the first pairing, bring only office-pc.pem from this folder to the Air.');
  console.log('Agent Office > Team > Qwen > Windows connection > Pair Windows. Compare this public fingerprint.');
  console.log(pc.fingerprint.match(/.{8}/g).join(' '));
  const info={name:hostname(),ram:Math.round(totalmem()/1024**3),cpu:cpus()[0].model,gpu:hardware.name,
    node:process.versions.node,model:modelName,qwen:false,build:'b13368',checkedAt:Date.now()};
  const port=49330;
  const keyFile=join(base,'model.key');
  if(!existsSync(keyFile))writePrivate(keyFile,randomBytes(32).toString('base64url'));
  const client=localClient({model:modelName,port,token:readFileSync(keyFile,'utf8').trim(),context:8192});
  stopWorker=pullWorker((request,timeout)=>call(request,options,timeout),()=>info,
    {qwen:(input,signal)=>client.answer(input,signal)},connected=>{
      console.log(connected?'M4 has accepted this PC.':'Waiting for the paired M4. The server remains private.');
    });
  const files=privateDir(join(base,'downloads'));
  const space=await checkSpace(files,[...packages,...weights]);
  console.log('\nAvailable',gb(space.available),'GiB · Remaining download',gb(space.remaining),'GiB.');
  invariant(space.sufficient,'Make room for all model files and 5 GiB for the runtime.');
  if(space.remaining){
    const prompt=createInterface({input:process.stdin,output:process.stdout});
    const yes=await prompt.question('Download checked llama.cpp and Qwen4 files, then benchmark locally? [y/N] ');
    prompt.close();
    if(!/^y(es)?$/i.test(yes.trim())){shutdown();return}
  }
  const progress=(name,ratio)=>console.log(name,ratio===1?'verifying SHA-256':(ratio*100).toFixed(1)+'%');
  const archives=[];
  for(const item of packages)archives.push(await obtain(files,item,progress));
  const executable=await install(base,archives);
  const parts=[];
  for(const item of weights)parts.push(await obtain(files,item,progress));
  invariant(!await client.probe().catch(()=>false),'This Qwen server is already running.');
  const args=serveArgs(parts[0],keyFile,port);
  console.log('Starting loopback-only inference. Leave this window open to accept work.');
  const env={...process.env};
  for(const key of Object.keys(env))if(/^LLAMA_|^HF_|TOKEN$|API_KEY$/i.test(key))delete env[key];
  server=spawn(executable,args,{cwd:dirname(executable),env,stdio:['ignore','inherit','inherit'],windowsHide:true});
  server.on('error',()=>{console.error('Could not start llama-server.');process.exitCode=1;shutdown()});
  server.on('exit',()=>{if(!closing){console.error('llama-server stopped. Check the GPU driver and available memory.');process.exitCode=1;shutdown()}});
  let ready=false;
  for(let i=0;i<210&&!closing;i++){
    if(await client.probe().catch(()=>false)){ready=true;break}
    await wait(1600);
  }
  invariant(ready,'The model was unavailable. Check the GPU driver and free memory before retrying.');
  const start=Date.now();
  const warmup=await client.answer('Return only the word READY.',AbortSignal.timeout(120000),64);
  invariant(/READY/i.test(warmup.answer),'The local readiness sample did not match.');
  const sample=await client.answer('Write the numbers 1 through 40 in order separated by spaces. Return only those numbers.',AbortSignal.timeout(180000),200);
  invariant(sample.answer.trim().split(/\s+/).join(' ')===Array.from({length:40},(_,i)=>i+1).join(' '),'Benchmark check failed. Inspect the selected model.');
  const gpuNow=gpu();
  const rate=sample.usage.tokensPerSecond??(sample.usage.outputTokens?sample.usage.outputTokens*1000/Math.max(1,sample.usage.durationMs):null);
  info.benchmark={availableGB:gb(freemem()),latencyMs:sample.usage.durationMs,tokensPerSecond:rate?Math.round(rate*100)/100:null,gpuFreeMB:gpuNow.gpuFreeMB??null};
  info.qwen=true;info.checkedAt=Date.now();
  writePrivate(join(base,'benchmark.json'),JSON.stringify({started:start,at:info.checkedAt,model:info.model,hardware:gpuNow,
    memoryGB:info.ram,context:8192,quantization:'Q4_K_M',...info.benchmark},null,2));
  console.log('Benchmark passed.',info.benchmark,'\nQwen4 is ready. Press Ctrl+C to disconnect.');
  health=setInterval(async()=>{info.qwen=await client.probe().catch(()=>false);info.checkedAt=Date.now()},15000);
}
process.once('SIGINT',()=>{shutdown();process.exit(0)});
process.once('SIGTERM',()=>{shutdown();process.exit(0)});
main().catch(e=>{console.error(e.message);process.exitCode=1;shutdown()});
