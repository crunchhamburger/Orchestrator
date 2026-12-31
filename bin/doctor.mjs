import { readFileSync,statSync,appendFileSync,existsSync } from 'node:fs';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { call } from '../src/rpc.mjs';
import { digest } from '../src/ledger.mjs';
import { checkSource } from '../src/verify.mjs';
import { validateProof } from '../src/evidence.mjs';
import { home,root,socket,origin,privateDir } from '../src/paths.mjs';
import { config,writePrivate } from '../src/link.mjs';

const cfg=config();
const read=(op,args={})=>call({op,...args},undefined,15000);
const dir=privateDir(join(home,'checks'));
const receipt={at:Date.now(),ready:false,role:cfg.role,verified:[],missing:[]};
const short=name=>digest(readFileSync(join(root,'src',name+'.mjs')));
async function verify(){
  const ping=await read('ping');
  assert.ok(ping.ok);
  assert.ok(statSync(socket).isSocket()&&(statSync(socket).mode&0o077)===0,'Check the owner-only control socket.');
  const web=await fetch(origin+'/healthz',{signal:AbortSignal.timeout(4500)});
  assert.ok((await web.json()).ok,'Unavailable web service.');
  const unauthorized=await fetch(origin+'/api',{method:'POST',headers:{'Content-Type':'application/json',origin},body:'{"op":"status"}'});
  assert.equal(unauthorized.status,401,'Pairing required.');
  const other=await fetch(origin+'/api',{method:'POST',headers:{'Content-Type':'application/json',origin:'https://example.invalid'},body:'{}'});
  assert.equal(other.status,403,'Unexpected origin accepted.');
  const s=await read('status');
  const {host,air,providers}=s.devices;
  assert.equal(s.started,ping.started);
  if(cfg.role==='air'){
    assert.equal(s.role,'host');
    assert.ok(air?.connected,'The Air worker is offline.');
    assert.ok(host.harness,'The M4 is missing a required runtime check.');
    receipt.airAgeMs=s.at-air.at;
  }
  const installed=new Set();
  for(const name of ['scope','pacing','batches','usage']){
    if(name==='batches'&&s.version<2||name==='usage'&&s.version<3)continue;
    assert.equal(host[name],short(name),'M4 and Air disagree on '+name);
    installed.add(host[name]);
  }
  if(s.version>=4){
    const installedPath=join(home,'active/space/connected/decision.js');
    const original=join(process.env.OFFICE_SOURCE??join(root,'agent-office'),'connected/decision.js');
    const path=existsSync(installedPath)?installedPath:original;
    assert.equal(host.decision,digest(readFileSync(path)),'M4 and Air disagree on the next task action.');
    assert.ok(s.jobs.some(j=>j.status==='verified'&&j.kind==='module'&&j.sha===host.decision),'Missing review and sandbox proof for installed actions.');
    installed.add(host.decision);
    receipt.goals=s.goals.map(g=>({id:g.id,status:g.status,total:g.total,verified:g.verified}));
  }
  if(s.version>=5){
    for(const name of ['stageDecision','compareFiles','summarizeFiles']){
      assert.equal(host[name],short(name),'M4 and Air disagree on '+name);
      if(air?.connected)assert.equal(air[name],host[name],'Paired computers disagree on '+name);
    }
    installed.add(host.stageDecision);
    receipt.staged=[];
    for(const project of s.projects){
      const {files,revision}=await read('projectFiles',{project:project.project});
      assert.equal(revision,project.revision);
      assert.equal(files.length,project.count);
      assert.equal(files.reduce((n,f)=>n+f.bytes,0),project.bytes);
      receipt.staged.push({revision,files:files.length});
    }
  }
  if(s.version>=6){
    assert.ok(s.sandbox?.pass&&s.sandbox.isolation&&s.sandbox.correctAccepted&&s.sandbox.incorrectRejected,
      'Run the fixed sandbox check on the host.');
    receipt.sandbox=s.sandbox;
    for(const name of ['summarizeCalls','explainPreview']){
      assert.equal(host[name],short(name),'M4 and Air disagree on '+name);
      if(air?.connected)assert.equal(air[name],host[name],'Paired computers disagree on '+name);
      assert.ok(s.jobs.some(j=>j.status==='verified'&&j.kind==='module'&&j.sha===host[name]),'Missing sandbox receipt for '+name);
      installed.add(host[name]);
    }
  }
  const wait=s.jobs.filter(j=>j.status==='queued').length;
  receipt.build=host.build;
  receipt.airBuild=air?.build||null;
  receipt.started=s.started;
  receipt.idle=!s.running&&!s.probing&&!wait;
  receipt.jobs=s.jobs.length;
  receipt.providers=providers;
  receipt.usage=s.totals;
  receipt.paused=s.paused;
  receipt.budget={stale:s.budget.stale,allowed:s.budget.allowed,reason:s.budget.reason,reset:s.budget.quota?.windows?.five_hour?.resetsAt};
  receipt.missing=Object.entries(providers).filter(([_,v])=>!v).map(([k])=>k);
  receipt.attention=s.jobs.filter(j=>['blocked','awaiting_test','paused','needs_brief'].includes(j.status)).map(j=>j.id);
  const foundation={};
  for(const summary of s.jobs){
    assert.notEqual(summary.integrity,false,'Evidence changed for '+summary.id);
    if(['scope','pacing'].includes(summary.kind))foundation[summary.kind]=summary;
  }
  for(const info of s.jobs.filter(j=>j.status==='verified'&&(j.kind!=='replay'||foundation.scope&&foundation.pacing))){
    const j=await read('task',{id:info.id});
    assert.equal(j.status,'verified');
    const files=new Map();
    for(const file of j.files){
      if(!file.name.startsWith(j.attempt+'-')&&!(j.baseline&&['baseline.json','original.mjs'].includes(file.name)))continue;
      const result=await read('file',{id:j.id,name:file.name});
      assert.ok(file.intact&&digest(result.text)===file.sha,'Unexpected revision '+file.name);
      files.set(file.name,result.text);
    }
    if(j.kind!=='replay')assert.equal(digest(files.get(j.sourceName)),j.sha);
    if(j.baseline){
      assert.equal(files.get('original.mjs'),j.baseline);
      assert.deepEqual(JSON.parse(files.get('baseline.json')),j.baselineCheck);
      assert.equal(j.baselineCheck.sha,digest(j.baseline));
      assert.ok(j.baselineCheck.match.some(v=>v===false));
    }
    validateProof(j,name=>files.get(name),short,key=>foundation[key]);
    const examples=j.kind==='replay'?28:j.checks.match?.length||14;
    receipt.verified.push({id:j.id,kind:j.kind,sha:j.sha,tests:examples,device:j.field?.build,sourceSha:j.proposalTest?.sourceSha});
    if(process.argv.includes('--replay')&&j.kind==='code'){
      const after=await checkSource(files.get(j.attempt+'-proposal-source.mjs'),'proposal',j.cases);
      assert.equal(after.sha,j.checks.sha);
      assert.ok(after.pass,'Failed independent proposal replay for '+j.id);
      assert.deepEqual(after.results,j.checks.results,'Proposal results changed on replay.');
      (receipt.proposalReplays||=[]).push({id:j.id,sha:after.sha,examples});
    }
    if(process.argv.includes('--replay')&&['module','scope','pacing'].includes(j.kind)&&installed.has(j.sha)){
      if(j.baseline){
        const before=await checkSource(j.baseline,j.kind,j.cases);
        assert.deepEqual(before.match,j.baselineCheck.match,'The original failure changed on replay.');
      }
      const after=await checkSource(files.get(j.sourceName),j.kind,j.cases);
      assert.equal(after.sha,j.sha);
      assert.ok(after.pass,'Failed independent replay for '+j.id);
      (receipt.replayed||=[]).push({sha:after.sha,id:j.id,examples});
    }
  }
  if(s.version>=5){
    for(const name of ['compareFiles','summarizeFiles'])
      assert.ok(receipt.verified.some(r=>r.kind==='code'&&r.sourceSha===host[name]),'Missing sandbox receipt for '+name);
    console.log('Transfer evidence checked · '+receipt.staged.length+' staged projects rechecked.');
  }
  if(process.argv.includes('--replay')){
    assert.deepEqual(new Set((receipt.replayed||[]).map(r=>r.sha)),installed,'Missing review for a live release module.');
    console.log('Fresh replay on this Mac · '+receipt.replayed.reduce((n,r)=>n+r.examples,0)+' cases matched '+installed.size+' distinct reviewed revisions.');
    if(receipt.proposalReplays?.length)console.log('Proposal replay · '+receipt.proposalReplays.reduce((n,r)=>n+r.examples,0)+' examples matched on '+receipt.proposalReplays.length+' reviewed functions.');
  }
  receipt.ready=true;
  console.log('M4 build '+host.build+' · '+receipt.verified.length+' verified tasks · '+(receipt.idle?'idle':'work in progress'));
  console.log('Routing  '+Object.entries(providers).map(([k,v])=>k+' → '+(v||'offline')).join('   '));
  console.log('Pairing checks and local evidence comparison passed.  Claude  '+s.budget.reason);
  if(receipt.attention.length)console.log('Review needed  '+receipt.attention.join(', '));
}
try{await verify()}catch(e){
  receipt.error=(e.message||'Check failed').split('\n')[0].slice(0,260);
  console.error(receipt.error);process.exitCode=1;
}finally{
  writePrivate(join(dir,'health.json'),JSON.stringify(receipt,null,2));
  appendFileSync(join(dir,'health-history.jsonl'),JSON.stringify(receipt)+'\n',{mode:0o600});
}
