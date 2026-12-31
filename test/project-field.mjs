// Exercise the owner's installed, private connector. Only the three reviewed
// transfer modules in this repository may leave the Air in this field test.
import assert from 'node:assert/strict';
import { join,resolve } from 'node:path';
import { readFileSync,writeFileSync } from 'node:fs';
import { root,home,privateDir } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { run } from '../src/process.mjs';
import { digest } from '../src/ledger.mjs';
const connector=join(home,'active/bin/mcp.mjs');
const ask=async(method,args={})=>{
  const input=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{method:'notifications/initialized'},
    {id:2,method:'tools/call',params:{name:'office_'+method,arguments:args}}]
    .map(q=>JSON.stringify({jsonrpc:'2.0',...q})+'\n').join('');
  const {code,output}=await run(process.execPath,[connector],{input,timeout:65000});
  assert.equal(code,0);
  const response=JSON.parse(output.trim().split('\n').at(-1));
  assert.equal(response.id,2);
  if(response.error||response.result?.isError)throw Error(response.error?.message||response.result.content[0].text);
  return JSON.parse(response.result.content[0].text);
};
const start=await call({op:'status'});
const {host,air}=start.devices;
const repo=resolve(root),project='Orchestrator';
assert.ok(start.role==='host'&&start.version>=5&&air.connected&&start.client.role==='air');
assert.ok(!start.running&&!start.probing&&!start.jobs.some(j=>j.status==='queued'));
if(start.version>=6){
  const health=await ask('check_sandbox');
  assert.ok(health.pass&&health.isolation&&health.correctAccepted&&health.incorrectRejected);
  assert.deepEqual((await ask('briefing')).sandbox,health);
  const rules=await ask('instructions');
  assert.ok(rules.every(r=>!r.revoked&&(!r.expiresAt||r.expiresAt>Date.now())));
  console.log('M4 passed the fixed isolation and example checks. Active instructions are scoped.');
}
const job=start.jobs.find(j=>j.project===project&&j.kind==='module'&&j.sha===host.stageDecision&&j.status==='verified');
assert.ok(job);
const selected=[];
for(const name of ['compareFiles','stageDecision','summarizeFiles']){
  const path='src/'+name+'.mjs',source=readFileSync(join(repo,path)),sha=digest(source);
  assert.equal(host[name],sha);assert.equal(air[name],sha);
  if(name!=='stageDecision'){
    const jobs=start.jobs.filter(j=>j.project===project&&j.kind==='code'&&j.status==='verified');
    const evidence=await Promise.all(jobs.map(j=>ask('read',{id:j.id})));
    assert.ok(evidence.some(j=>j.proposalTest?.sourceSha===sha));
  }
  selected.push({path,sha,bytes:source.length});
}
const files=selected.map(f=>f.path);
const preview=()=>ask('project_preview',{project,repo,files});
const initial=await preview();
assert.deepEqual(initial.files,selected);
console.log('Preview ·',initial.action,'·',initial.files.length,'files ·',initial.bytes,'bytes');
for(const row of initial.rows)console.log(row.path,'·',row.status);
assert.ok(['stage','unchanged'].includes(initial.action));
let result;
if(initial.action==='stage'){
  assert.deepEqual(initial.summary.copyCandidates,files);
  assert.equal(initial.base,null);
  if(!process.argv.includes('--stage')){
    console.log('Preview only. No source transferred.');process.exit(0);
  }
  result=await ask('stage_project',{ticket:initial.ticket});
  assert.deepEqual(result.files,selected);assert.deepEqual(result.added,files);
  assert.ok(result.verified&&!result.executed);
}
const remote=await ask('project_files',{project});
const again=await preview();
assert.equal(again.action,'unchanged');assert.ok(!again.ticket);
assert.equal(again.base,remote.revision);
if(result)assert.equal(result.revision,remote.revision);
assert.deepEqual(remote.files,selected);
assert.deepEqual(again.summary,{counts:{new:0,identical:files.length,conflict:0,m4Only:0},copyCandidates:[]});
const after=await call({op:'status'});
assert.deepEqual(after.jobs.map(j=>[j.id,j.updated]),start.jobs.map(j=>[j.id,j.updated]));
assert.deepEqual(after.totals,start.totals);assert.equal(after.started,start.started);
assert.equal(after.devices.host.build,host.build);assert.equal(after.devices.air.build,air.build);
assert.deepEqual(after.devices.providers,start.devices.providers);
const listed=after.projects.find(p=>p.project===project);
assert.equal(listed.revision,remote.revision);
assert.deepEqual((await ask('briefing',{project})).projects.find(p=>p.project===project),listed);
if(start.version>=6){
  const brief=await ask('briefing',{project});
  assert.equal(brief.transferPreview.message,'No new files. Existing M4 files stay unchanged.');
  assert.deepEqual(brief.transferPreview.counts,again.summary.counts);
  assert.deepEqual(after.client.preview.rows,again.rows);
  assert.ok(!JSON.stringify(after.client.preview).includes(repo));
  assert.ok(!Object.hasOwn(after.client.preview,'ticket'));
  const priced=after.goals.find(g=>g.tasks.some(t=>t.id===after.jobs.find(j=>j.sha===host.summarizeCalls)?.id));
  assert.ok(priced&&priced.usage.length);
  assert.deepEqual((await ask('status',{goalId:priced.id})).usage,priced.usage);
  assert.deepEqual(brief.goals.find(g=>g.id===priced.id)?.usage,priced.usage);
  console.log('The Air connector matched the host goal totals and the repeat preview.');
}
const receipt={op:'fieldResult',application:'handoff',id:job.id,sha:job.sha,project,build:host.build,airBuild:air.build,
  revision:remote.revision,files:selected,added:result?.added||[],again:again.summary,created:0,calls:0};
if(result&&process.argv.includes('--attach')){
  const record=await call(receipt);
  assert.equal(record.application,'Project handoff');assert.equal(record.revision,receipt.revision);
  const saved=await ask('read',{id:job.id});
  assert.equal(saved.status,'verified');assert.equal(saved.field.revision,receipt.revision);
  console.log('Host has saved the cross-device observation.');
}
const dir=privateDir(join(home,'checks','project-'+host.build+'-'+Date.now()));
writeFileSync(join(dir,'observed.json'),JSON.stringify(receipt,null,2),{mode:0o600,flag:'wx'});
console.log('M4 readback matched the Air. Repeat preview unchanged. Tasks and model usage unchanged.');
console.log(dir);
