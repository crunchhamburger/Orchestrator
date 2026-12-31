#!/usr/bin/env node
import { call } from '../src/rpc.mjs';
import { origin, invariant, clean } from '../src/paths.mjs';
import { run } from '../src/process.mjs';
import { Ledger, digest } from '../src/ledger.mjs';
import { briefing } from '../src/brief.mjs';
import { exportState } from '../src/snapshot.mjs';
import { config } from '../src/link.mjs';
import { readFileSync } from 'node:fs';

const [cmd='status',id,...rest]=process.argv.slice(2);
const print=(v)=>console.log(JSON.stringify(v,null,2));
const raw=(op,data={},timeout)=>call({op,...data},undefined,timeout);
const safe=v=>clean(v,600).replace(/[\r\n\u001b]/g,' ');
function timestamp(ms){return new Date(ms).toLocaleTimeString('en-US',{hour12:false})}
async function watch(task) {
  const current=await raw('task',{id:task});
  if(rest[0]&&process.env.CMUX_WORKSPACE_ID)await raw('watchOpened',{id:task,receipt:rest[0]}).catch(()=>{});
  console.log('\n'+safe(current.project)+'  /  '+safe(current.title)+'\n');
  let last=0;
  for(;;){
    const events=await raw('history',{id:task,after:last});
    for(const e of events){
      console.log(timestamp(e.at)+'  '+safe(e.actor).padEnd(15)+'  '+safe(e.note));
      last=e.seq;
    }
    const j=await raw('task',{id:task});
    if(['stopped','superseded','needs_brief','verified','reported','blocked','awaiting_test'].includes(j.status)){
      console.log('\n'+j.status.toUpperCase()+'  '+safe(j.reason));
      if(j.review)console.log('GPT review  '+safe(j.review.reason));
      for(const c of j.calls)console.log('  '+safe(c.model)+'  '+(c.totalTokens==null?'usage unconfirmed':c.totalTokens.toLocaleString()+' tokens'));
      if(j.sha)console.log('SHA-256  '+j.sha);
      for(const f of j.files)console.log('  '+(f.intact?'ok':'CHANGED')+'  '+safe(f.name)+'  '+f.bytes+' bytes');
      if(process.stdin.isTTY&&rest[0]){
        console.log('\nPress Return to close the task view.');
        process.stdin.once('data',()=>process.exit(0));
        process.stdin.resume();
      }
      break;
    }
    await new Promise(r=>setTimeout(r,1800));
  }
}
async function main(){
  if(['open','circuit','atlas'].includes(cmd)){
    if(cmd!=='open')invariant(!id||/^(?:[a-f0-9]{12}|bootstrap-(?:scope|pacing))$/.test(id),'Choose an Office assignment.');
    const path=cmd==='open'?'/':(id?'/office?'+cmd+'='+id:'/office?view='+cmd);
    const {ticket}=await raw('ticket');
    const result=await run('/usr/bin/open',[origin+path+'#'+ticket],{timeout:6500});
    invariant(result.code===0,'Open the local console and pair using the code shown there.');
    return;
  }
  if(cmd==='brief')return print(briefing(await raw('status'),{project:id}));
  if(cmd==='watch')return watch(id);
  if(cmd==='export')return print(await raw('exportModule',{id,sha:rest[0]}));
  if(cmd==='transfer'){
    invariant(config().role==='air','Pair your Air with the host first.');
    const db=new Ledger();
    try {
      const data=exportState(db);
      const receipt=await raw('transfer',{data},30000);
      invariant(receipt.sha===digest(JSON.stringify(data)),'The receipt did not match the local copy.');
      return print(receipt);
    }finally{db.close()}
  }
  if(cmd==='draft'||cmd==='rule'){
    const parsed=JSON.parse(readFileSync(0,'utf8'));
    return print(await raw(cmd,cmd==='draft'?{task:parsed}:{rule:parsed}));
  }
  if(cmd==='find')return print(await raw('find',{query:[id,...rest].join(' ')}));
  if(cmd==='file')return print(await raw('file',{id,name:rest[0]}));
  if(cmd==='start'){
    const brief=await raw('task',{id});
    invariant(brief.forecast,'No attempt available for this task.');
    const result=await raw('start',{id,expected:brief.updated,approval:brief.forecast.approval,value:rest.join(' ')});
    return print({id:result.id,status:result.status,reason:result.reason});
  }
  if(cmd==='help'){
    console.log('office brief [project] | status | task ID | file ID NAME | export ID SHA | find WORDS | watch ID | open | atlas [ID] | circuit [ID] | pair CODE | connections | refresh | signout');
    console.log('office draft < task.json | start ID [next test] | pause ID | stop ID | reassign ID claude|qwen | freeze | resume | rule < rule.json | revoke ID');
    return;
  }
  invariant(!['ticket','workerPoll','workerReply','bootstrap'].includes(cmd),'Internal operation.');
  const value=rest.length?rest.join(' '):undefined;
  const result=await raw(cmd,{id,value},cmd==='refresh'?125000:23000);
  if(cmd==='status'&&id!=='--json'){
    console.log(result.devices.host.name+' · '+(result.paused?'queue paused':'online')+' · '+result.jobs.length+' tasks');
    console.log(Object.entries(result.devices.providers).map(([name,where])=>name+' '+(where||'offline')).join('   '));
    console.log('Claude  '+result.budget.reason);
    for(const j of result.jobs)console.log(j.id.padEnd(19)+' '+j.status.padEnd(14)+' '+safe(j.title));
  }else print(result);
}
main().catch(e=>{console.error(['ENOENT','ECONNREFUSED'].includes(e.code)?'Start Orchestrator on this Mac, then try again.':safe(e.message));process.exitCode=1});
