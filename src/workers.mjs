import { installedAtlas } from './atlas.mjs';
import { installedChart } from './circuit.mjs';
import { pullWorker } from './pull.mjs';
import { hostname, totalmem, cpus } from 'node:os';
import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { authenticatedClaude, authenticatedGPT, writeWithClaude, reviewWithGPT } from './models.mjs';
import { googleCLI,authenticatedGemini, probeQwen, askGemini, askQwen } from './specialists.mjs';
import { clean, invariant, root, claude, codex } from './paths.mjs';
import { id, digest } from './ledger.mjs';

const local={claude:writeWithClaude,review:reviewWithGPT,gemini:askGemini,qwen:askQwen};
const decisionPath=join(root,'space/connected/decision.js');
const sharedModules=['compareFiles','summarizeFiles','stageDecision','summarizeCalls','explainPreview'];
export const identityInfo=()=>({
  build:/^[0-9a-f]{12}$/.test(basename(root))?basename(root):'workspace',
  harness:['scope.check.mjs','pacing.check.mjs','review.schema.json','cases.mjs'].every(f=>existsSync(join(root,'harness',f))),
  name:hostname().split('.')[0],cpu:cpus()[0]?.model||process.arch,ram:Math.round(totalmem()/1024**3),node:process.versions.node,
  installed:{claude:existsSync(claude),review:existsSync(codex),gemini:existsSync(googleCLI())},
  ...installedChart(root,digest),...installedAtlas(root,digest),
  ...(existsSync(decisionPath)?{decision:digest(readFileSync(decisionPath))}:{}),
  ...Object.fromEntries(sharedModules.map(k=>[k,digest(readFileSync(join(root,'src',k+'.mjs')))])),
  scope:digest(readFileSync(join(root,'src/scope.mjs'))),pacing:digest(readFileSync(join(root,'src/pacing.mjs'))),
  batches:digest(readFileSync(join(root,'src/batches.mjs'))),usage:digest(readFileSync(join(root,'src/usage.mjs')))
});
export async function inspect() {
  const [claude,review,gemini,qwen]=await Promise.all([authenticatedClaude(),authenticatedGPT(),authenticatedGemini(),probeQwen().catch(()=>false)]);
  return {...identityInfo(),claude,review,gemini,qwen,checkedAt:Date.now()};
}
export const live=p=>!!p&&Date.now()-p.at<12000;
export class Workers {
  disabled=new Set();
  constructor(info,{adapters=local}={}){this.here=info;this.adapters=adapters;this.other=null;this.windows=null;this.pending=null}
  get remote(){return live(this.other)?this.other:null}
  route(who){
    if(this.disabled.has(who))return null;
    return who==='qwen'&&live(this.windows)&&this.windows.qwen?'windows':this.here?.[who]?'host':this.remote?.[who]?'air':null;
  }
  snapshot(){
    const providers=Object.fromEntries(Object.keys(local).map(who=>[who,this.route(who)]));
    return {host:this.here,air:this.other?{...this.other,connected:!!this.remote}:null,
      windows:this.windows?{...this.windows,connected:live(this.windows)}:null,providers,disabled:[...this.disabled]};
  }
  async ask(who,input,signal,onQuota,progress=()=>{}) {
    invariant(Object.hasOwn(this.adapters,who),'Unknown role.');
    const route=this.route(who);
    invariant(route,'No signed-in '+({claude:'Claude Max',review:'ChatGPT',gemini:'Gemini',qwen:'Qwen4'})[who]+' worker. Check Devices and retry explicitly.');
    progress((route==='host'?this.here.name:route==='air'?this.remote.name:this.windows.name)+' · '+(who==='review'?'independent reviewer':who));
    if(route==='host')return this.adapters[who](input,signal,onQuota,progress);
    invariant(!this.pending,'Only one remote handoff can run at a time.');
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const packet={id:id(),who,input};
      const timeout=setTimeout(()=>finish(null,'Remote worker timed out. No automatic retry.'),who==='qwen'?200000:120000);
      const abort=()=>finish(null,'Cancelled.');
      const finish=(output,error)=>{
        clearTimeout(timeout);
        signal.removeEventListener('abort',abort);
        this.pending=null;
        if(error)reject(new Error(clean(error,350)));
        else resolve(output);
      };
      signal.addEventListener('abort',abort,{once:true});
      this.pending={packet,finish,claimed:false,onQuota,route};
    });
  }
  functions(){
    return Object.fromEntries(Object.keys(local).map(who=>[who,(...args)=>this.ask(who,...args)]));
  }
  heartbeat(info,active,route='air'){
    invariant(info&&typeof info.name==='string','No worker identity.');
    const {name,ram,cpu,checkedAt,node}=info;
    const basic={at:Date.now(),name:clean(name,45),cpu:clean(cpu,60),ram:Number.isFinite(ram)?ram:null,
      checkedAt:Number.isSafeInteger(checkedAt)?checkedAt:null,node:clean(node,20),build:clean(info.build,24)};
    if(route==='windows'){
      const number=x=>Number.isFinite(x)&&x>=0&&x<1e9?x:null;
      this.windows={...basic,qwen:info.qwen===true&&info.model==='Qwen4-35B-A3B',model:clean(info.model,45),gpu:clean(info.gpu,64),
        benchmark:{tokensPerSecond:number(info.benchmark?.tokensPerSecond),availableGB:number(info.benchmark?.availableGB),
          latencyMs:number(info.benchmark?.latencyMs),gpuFreeMB:number(info.benchmark?.gpuFreeMB)}};
    }else{
      const verifiedFiles=[...sharedModules,'decision','workflow','circuit','atlas','atlaswait','atlasshares'].filter(k=>
        typeof info[k]==='string'&&/^[a-f0-9]{64}$/.test(info[k]));
      this.other={...basic,...Object.fromEntries(Object.keys(local).map(k=>[k,info[k]===true])),
        ...Object.fromEntries(verifiedFiles.map(k=>[k,info[k]]))};
    }
    const p=this.pending;
    if(!p||p.route!==route)return active?{abort:true}:{};
    if(active)return {abort:!p||p.packet.id!==active};
    if(p.claimed)return {};
    p.claimed=true;
    return {packet:p.packet};
  }
  receive({id,result,error},route='air') {
    const p=this.pending;
    invariant(p&&p.route===route&&p.claimed&&p.packet.id===id,'This assignment is no longer active.');
    if(route==='windows'&&!error){
      invariant(p.packet.who==='qwen'&&typeof result?.answer==='string'&&result.answer.length<=28000&&
        result.usage?.model==='Qwen4-35B-A3B','Invalid Qwen response.');
      const {model,durationMs,inputTokens,outputTokens}=result.usage;
      invariant([durationMs,inputTokens,outputTokens].every(n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<=1000000),'Invalid Qwen measurements.');
      result={answer:result.answer,usage:{model,durationMs,inputTokens,outputTokens}};
    }
    if(result?.usage?.windows&&p.packet.who==='claude')p.onQuota?.(result.usage.windows);
    p.finish(result,error||(!result?.usage?'No worker receipt.':null));
  }
}

export const airWorker=(send,info,adapters=local)=>pullWorker(send,info,adapters);
