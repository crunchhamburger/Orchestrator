import { join } from 'node:path';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

const [id,receipt,port]=process.argv.slice(2);
const socketPath=join(homedir(),'Library/Application Support/Orchestrator/control.sock');
const read=(op,data={})=>new Promise((resolve,reject)=>{
  const req=request({socketPath,path:'/rpc',method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000)},r=>{
    let out='';
    r.setEncoding('utf8');
    r.on('data',s=>out+=s);r.on('error',reject);
    r.on('end',()=>{try{const reply=JSON.parse(out);if(!reply.ok)throw Error(reply.error);resolve(reply.value)}catch(e){reject(e)}});
  });
  req.on('error',reject);req.end(JSON.stringify({op,id,...data}));
});
const safe=v=>String(v??'').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').slice(0,660);
const clock=at=>new Date(at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const counts=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString()+' tokens':'usage unconfirmed';
const labels={claude:'Claude Code',gpt:'GPT review',gemini:'Gemini',qwen:'Qwen',local:'Sandbox',external:'Shared report'};
const flow={queued:'Queued',writing:'Writing code',reviewing:'GPT review',checking:'Sandbox',researching:'Research',discussing:'Agent Room'};

// This file is also installed by itself in the local cmux views directory.
// Remote text is display-only. Never forward a title to a terminal command.
export function workspaceName(task){
  const g=task.group;
  const grouped=g&&Number.isInteger(g.position)&&Number.isInteger(g.total)&&g.position>0&&g.position<=g.total&&g.total<=24;
  const names={room:'Agent Room',video:'Video',research:'Research',replay:'Sandbox',advice:'Local advice',handoff:'Report'};
  const role=Object.hasOwn(names,task.kind)?names[task.kind]:Object.hasOwn(labels,task.author)?labels[task.author]:'Task';
  const at=grouped?g.first:task.created;
  const when=Number.isSafeInteger(at)&&at>0&&at<8640000000000000?' · '+clock(at):'';
  return 'Office · '+(grouped?'M4 step '+g.position+' of '+g.total:role)+when;
}
export function returnLink(task,localPort){
  if(!/^[1-9][0-9]{0,4}$/.test(localPort||'')||Number(localPort)>65535||
    !/^(?:[a-f0-9]{12}|bootstrap-(?:scope|pacing))$/.test(task.id||''))return;
  const panel=task.kind==='repository'?'circuit':task.kind==='room'?'ideas':task.status==='draft'?'task':'evidence';
  return 'http://127.0.0.1:'+localPort+'/office?'+panel+'='+task.id;
}
export function progress(task,now=Date.now()){
  if(task.integrity===false)return 'Evidence changed · results need rechecking.';
  const {status,reason,estimate}=task;
  if(status==='queued'&&estimate?.nextAt>now&&!reason?.startsWith('Waiting for step'))
    return 'Budget hold · next check '+clock(estimate.nextAt)+' · '+safe(reason);
  return (flow[status]||safe(status).toUpperCase().replaceAll('_',' '))+' · '+safe(reason);
}
export function resultLines(task){
  const lines=[];
  if(task.integrity!==false){
    if(task.review)lines.push('GPT review · '+safe(task.review.verdict)+' · '+safe(task.review.reason));
    if(task.status==='awaiting_test')lines.push('Sandbox · '+(task.checks?.pass===false?'examples failed':'waiting for independent examples')+'. Discuss the saved function in ChatGPT.');
    else if(task.checks?.match)lines.push('Sandbox · '+task.checks.match.filter(x=>x===true).length+' of '+task.checks.match.length+' examples matched.');
    if(task.status==='reported')lines.push('Report only · no independent proof of completion.');
    if(task.status==='draft')lines.push('Discuss or approve this brief in ChatGPT. No attempt has started.');
    if(task.status==='paused')lines.push('Paused · check the last attempt in ChatGPT before resuming.');
    if(task.field)lines.push('Device check · '+safe(task.field.observation));
    else if(task.status==='verified'&&task.kind!=='replay')lines.push('No device check recorded for this task.');
  }
  const workers=task.calls||[];
  const plans=(task.planChecks||[]).filter(c=>task.id&&c.checkFor===task.id);
  for(const c of workers)lines.push((labels[c.provider]||'Worker')+' · '+safe(c.model)+' · '+counts(c.totalTokens));
  for(const c of plans)lines.push('Claude plan check · '+counts(c.totalTokens));
  const calls=[...workers,...plans];
  if(calls.length){
    const total=calls.every(c=>Number.isSafeInteger(c.totalTokens)&&c.totalTokens>=0)
      ?calls.reduce((n,c)=>n+c.totalTokens,0):null;
    lines.push('Run total · '+calls.length+(calls.length===1?' call':' calls')+' · '+counts(total));
  }
  if(task.sha)lines.push('SHA-256  '+safe(task.sha));
  for(const f of task.files||[])lines.push((f.intact?'OK':'CHANGED')+'  '+safe(f.name)+'  '+safe(f.bytes)+' bytes');
  return lines;
}
export async function follow(initial,readNext,write,delay=wait){
  let current=initial,last=0,previous='',misses=0;
  for(;;){
    for(const e of current.events){
      if(e.seq<=last)continue;
      write(new Date(e.at).toLocaleTimeString('en-US',{hour12:false})+'   '+safe(e.actor).padEnd(17)+' '+safe(e.note));
      last=e.seq;
    }
    const state=progress(current);
    if(state!==previous)write(state);
    previous=state;
    if(current.integrity===false||!Object.hasOwn(flow,current.status)){
      for(const line of resultLines(current))write(line);
      return;
    }
    await delay(2200);
    try{
      const next=await readNext();
      if(misses)write('Reconnected. Showing new events.');
      misses=0;
      current=next;
    }catch(e){
      if(++misses>=30)throw e;
      if(misses===1)write('Connection lost. Rechecking the task without restarting it.');
    }
  }
}
async function view(){
  if(!/^[a-z0-9-]{1,48}$/.test(id||''))throw Error('Select a task.');
  const inApp=process.env.CMUX_WORKSPACE_ID;
  const task=await read('task');
  if(inApp){
    execFile('/Applications/cmux.app/Contents/Resources/bin/cmux',['rename-workspace','--workspace',inApp,workspaceName(task)],{timeout:4000},()=>{});
    if(receipt)await read('watchOpened',{receipt}).catch(()=>{});
  }
  console.log('\n  AGENT OFFICE     '+safe(task.project)+'  /  '+id+'\n');
  console.log('  '+safe(task.title)+'\n');
  const g=task.group;
  console.log('  '+(labels[task.author]||'Worker')+(g?' · M4 step '+safe(g.position)+' of '+safe(g.total)+' · start by '+clock(g.cutoff):'')+'\n');
  await follow(task,()=>read('task'),line=>console.log('  '+line));
  const link=returnLink(task,port);
  if(link){
    if(['module','repository','code','pacing','scope'].includes(task.kind))console.log('\n  Project atlas  '+link.split('?')[0]+'?atlas='+task.id);
    console.log('\n  Open in Agent Office  '+link);
  }
  console.log('\n  End of task view.\n');
}
if(import.meta.main)view().catch(e=>{console.error('  Could not display this task. '+safe(e.message));process.exitCode=1});
