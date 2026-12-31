import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { invariant } from './paths.mjs';

// Both endpoints attest to the complete workspace. Include the workflow logic
// shared with the old chart, plus the exact module reviewed by the M4.
export const atlasFiles=['atlas.html','atlas.css','atlas.js','atlasmodel.js','atlaslive.js','atlasdraw.js','atlaswait.js','atlasshares.js'];
export const atlasDependencies=['circuitdata.js','workflow.js','decision.js'];
export const atlasFonts=['funnel-sans.woff2','funnel-display.woff2','dm-mono.woff2'];
export function atlasIdentity(read,digest){
  const files=[...atlasFiles,...atlasDependencies,...atlasFonts];
  const hashes=Object.fromEntries(files.map(n=>[n,digest(read(n))]));
  return {atlas:digest(JSON.stringify(hashes)),atlaswait:hashes['atlaswait.js'],atlasshares:hashes['atlasshares.js']};
}
export function installedAtlas(folder,digest){
  const connected=join(folder,'space','connected');
  if(!existsSync(join(connected,'atlas.html')))return {};
  return atlasIdentity(n=>readFileSync(join(atlasFonts.includes(n)?join(folder,'web'):connected,n)),digest);
}

const checksum=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
export const atlasViews=['atlas','team','flow','checks','context','usage','review','examples','wait','replay','other','returned','phone'];
// Recompute independently on the host. Never execute a submission or trust
// browser arithmetic to sign off on its own device evidence.
export function expectedShares(counts){
  if(!counts.every(v=>Number.isSafeInteger(v)&&v>=0))return null;
  const total=counts.reduce((n,v)=>n+v,0);
  if(total<=0||total>Math.floor(Number.MAX_SAFE_INTEGER/100))return null;
  const parts=counts.map(v=>Math.floor(100*v/total));
  const rest=counts.map((v,i)=>100*v-parts[i]*total);
  let missing=100-parts.reduce((n,v)=>n+v,0);
  while(missing-->0){const k=rest.indexOf(Math.max(...rest));parts[k]++;rest[k]=-1}
  return parts;
}
export function atlasExpected(job){
  const receipt=name=>job.files.find(f=>f.intact&&f.name===job.attempt+'-'+name+'.json')?.sha;
  const sum=calls=>calls.every(c=>Number.isSafeInteger(c.totalTokens)&&c.totalTokens>=0)
    ?calls.reduce((n,c)=>n+c.totalTokens,0):null;
  const writer=job.calls.filter(c=>c.provider==='claude'),review=job.calls.filter(c=>c.provider==='gpt');
  return {id:job.id,title:job.title,source:job.sha,review:receipt('review'),sandbox:receipt('sandbox'),
    total:job.cases.length,matched:job.checks.match.filter(v=>v===true).length,
    calls:job.calls.length+job.planChecks.length,tokens:sum([...job.calls,...job.planChecks]),
    writer:sum(writer),reviewer:sum(review),plan:sum(job.planChecks),plans:job.planChecks.length,
    shares:expectedShares([sum(writer),sum(review),sum(job.planChecks)])};
}
// A generic "the page opened" can never close a device gate. Only the exact
// reviewed workspace module, installed on both Macs and matched to the DOM,
// is eligible. The signed-in browser cannot invoke fieldResult.
export function atlasObservation(db,job,host,air,input){
  invariant(job.kind==='module'&&job.project==='Agent Office'&&job.status==='verified'&&job.integrity!==false&&
    job.author==='claude'&&job.attempt===input.attempt&&job.sha===input.sha&&
    job.reviewSha===job.sha&&job.review?.verdict==='accept'&&job.checks?.sha===job.sha&&job.checks.pass===true&&
    job.checks.match.length===job.cases?.length&&job.cases.length>0&&job.checks.match.every(v=>v===true)&&
    ['claude','gpt'].every(p=>job.calls.some(c=>c.job===job.id&&c.provider===p&&c.status==='received')),
    'This assignment needs its own intact submission, independent review and isolated checks.');
  invariant(air?.connected&&input.build===host.build&&input.airBuild===air.build&&checksum(host.atlas)&&
    host.atlas===air.atlas&&host.atlas===input.atlas&&checksum(host.atlaswait)&&
    host.atlaswait===air.atlaswait&&checksum(host.atlasshares)&&host.atlasshares===air.atlasshares&&
    [host.atlaswait,host.atlasshares].includes(job.sha),
    'The tested module must be installed in matching workspaces on both Macs.');
  const goal=(db.get('goals')||[]).find(g=>g.id===input.goalId);
  invariant(goal?.project===job.project&&goal.requiresDevice===true&&goal.taskIds.at(-1)===job.id,
    'Choose the final implementation of its device-gated goal.');
  const other=db.jobs().find(j=>j.id===input.other);
  invariant(other&&other.project!==job.project&&['module','repository','code','scope','pacing'].includes(other.kind)&&
    isDeepStrictEqual(input.visits,[job.id,other.id,job.id]),'Switch projects and return to this assignment.');
  const now=Date.now();
  invariant(input.created===0&&input.calls===0&&Number.isSafeInteger(input.since)&&input.since>=job.updated&&
    input.since<=now&&now-input.since<180000&&!db.calls(input.since).length&&
    !db.jobs().some(j=>j.created>=input.since),'Repeat the workspace check without dispatching work.');
  const displayed=atlasExpected(job);
  invariant(checksum(displayed.review)&&checksum(displayed.sandbox)&&displayed.shares&&isDeepStrictEqual(input.displayed,displayed),
    'The visible review, sandbox, calls, or token counts differ from the M4.');
  const shots=atlasViews.map(n=>input.screens?.[n]);
  invariant(shots.every(checksum)&&new Set(shots).size===shots.length,
    'Capture each distinct workspace view and the project round trip.');
  return {build:host.build,airBuild:air.build,at:now,sha:job.sha,application:'Agent Office · Atlas',
    observation:'The Air opened the matching M4 workspace. Atlas, Team, Flow and Checks agreed on the source, review, '+displayed.total+' examples and token shares ('+displayed.shares.join('% / ')+'%). The replay and project switch preserved the assignment. No model ran during the walkthrough.',
    goalId:goal.id,atlas:host.atlas,visits:input.visits,displayed,
    screens:Object.fromEntries(atlasViews.map((name,i)=>[name,shots[i]]))};
}
