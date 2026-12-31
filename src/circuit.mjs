// The map must show the reviewed workflow implementation, not merely share
// its version label. Use the same ordered manifest on the Air and the host.
import { readFileSync,existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { invariant } from './paths.mjs';
import { sourcePath,testPath } from './repoProof.mjs';

export const circuitFiles=['decision.js','workflow.js','circuit.html','circuit.css','circuitdata.js',
  'circuitdraw.js','circuitmap.js','circuitloop.js','circuitcamera.js','circuitview.js'];
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function chartIdentity(read,digest){
  const hashes=Object.fromEntries([...circuitFiles,'inter.woff2'].map(f=>[f,digest(read(f))]));
  return {workflow:hashes['workflow.js'],circuit:digest(JSON.stringify(hashes))};
}
export function installedChart(folder,digest){
  const connected=join(folder,'space','connected');
  if(!existsSync(join(connected,'circuit.html')))return {};
  return chartIdentity(name=>readFileSync(join(name==='inter.woff2'?join(folder,'web'):connected,name)),digest);
}
export const deviceViews=['map','other','run','proof','files'];
function counters(job){
  const {contract,contributed,regression}=job.checks;
  const independent=contract.length,added=contributed.pass,original=regression.pass;
  return {independent,added,original,total:independent+added+original};
}
export function expectedDisplay(job){
  const file=suffix=>job.files.find(f=>f.intact&&f.name===job.attempt+'-'+suffix)?.sha;
  const calls=[...job.calls,...job.planChecks];
  const tokens=calls.every(c=>Number.isSafeInteger(c.totalTokens)&&c.totalTokens>=0)?calls.reduce((s,c)=>s+c.totalTokens,0):null;
  return {id:job.id,project:job.project,attempt:job.attempt,source:job.sha,
    implementation:job.checks.files[sourcePath],tests:job.checks.files[testPath],
    review:file('review.json'),sandbox:file('sandbox.json'),counts:counters(job),calls:calls.length,tokens};
}
export function circuitObservation(db,job,host,air,input){
  invariant(job.kind==='repository'&&job.project==='Agent Office'&&job.status==='verified'&&job.integrity!==false&&
    job.sha===input.sha&&job.reviewSha===job.sha&&job.review?.verdict==='accept'&&job.checks?.pass===true&&
    job.checks?.isolation===true&&job.attempt===input.attempt,'The reviewed repository assignment has changed.');
  invariant(air.connected&&input.build===host.build&&input.airBuild===air.build&&
    hex(host.workflow)&&host.workflow===job.checks.files[sourcePath]&&host.workflow===air.workflow&&
    hex(host.circuit)&&host.circuit===air.circuit&&host.circuit===input.circuit,
    'The connected charts and reviewed workflow must match on the Air and M4.');
  const goal=(db.get('goals')||[]).find(g=>g.id===input.goalId);
  invariant(goal?.project===job.project&&goal.requiresDevice===true&&goal.taskIds.at(-1)===job.id,
    'Choose the final step of its device-gated goal.');
  const other=db.jobs().find(j=>j.id===input.other);
  invariant(other&&other.project!==job.project&&['module','repository','code','scope','pacing'].includes(other.kind)&&
    isDeepStrictEqual(input.visits,[job.id,other.id,job.id]),'Check another project and return to the same assignment.');
  const now=Date.now();
  invariant(input.created===0&&input.calls===0&&Number.isSafeInteger(input.since)&&input.since>=job.updated&&
    input.since<=now&&now-input.since<180000&&!db.calls(input.since).length&&
    !db.jobs().some(j=>j.created>=input.since),'Repeat the walkthrough without running work.');
  const displayed=expectedDisplay(job);
  invariant(hex(displayed.review)&&hex(displayed.sandbox)&&isDeepStrictEqual(input.displayed,displayed),
    'The displayed files, usage or checks differ from the reviewed assignment.');
  const shots=deviceViews.map(name=>input.screens?.[name]);
  invariant(shots.every(hex)&&new Set(shots).size===shots.length,'Capture each distinct project, run and evidence view.');
  return {build:host.build,airBuild:air.build,at:now,sha:job.sha,application:'Return Circuit',
    observation:'The Air switched projects and returned to the same M4 assignment. The patch, review, usage and all '+displayed.counts.total+' checks matched. No model ran.',
    goalId:goal.id,circuit:host.circuit,visits:input.visits,displayed,
    screens:Object.fromEntries(deviceViews.map((n,i)=>[n,shots[i]]))};
}
