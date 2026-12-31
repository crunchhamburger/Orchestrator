import { lstatSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { digest,matched,reviewPassed } from './evidence.mjs';
import { invariant } from './paths.mjs';
import { reviewProfile } from './reviewer.mjs';

const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
// Only the local, owner-only socket can submit a field check. Supply the
// installed hashes here, never take arbitrary file names from the renderer.
export function installedGravity(input) {
  const folder=input.location==='personal'?join(homedir(),'Applications','Planner Gravity.app'):'/Applications/Planner.app';
  const root=join(folder,'Contents/Resources');
  const read=name=>{
    const file=join(root,name),stat=lstatSync(file);
    invariant(stat.isFile()&&stat.size>0&&stat.size<=4*1024*1024,'Incomplete Planner release.');
    return digest(readFileSync(file));
  };
  return {...input,installed:{module:read('web/js/gravity-slot.js'),bridge:read('app.asar'),desk:read('web/js/gravity.js')}};
}
export function gravityObservation(db,job,host,air,input){
  const {installed,observed,screens}=input;
  const goal=(db.get('goals')||[]).find(g=>g.id===input.goalId);
  invariant(goal?.taskIds.at(-1)===job.id&&goal.requiresDevice&&job.project==='Gravity Desk'&&
    job.kind==='module'&&job.author==='claude'&&job.status==='verified'&&job.integrity!==false&&
    job.sha===job.reviewSha&&job.sha===job.checks?.sha&&reviewPassed(job.review)&&matched(job.cases,job.checks)&&
    job.cases.length>=20&&job.cases.every(c=>c.fn==='gravitySlot'),'Choose the independently verified Gravity Desk assignment.');
  invariant(job.calls.some(c=>c.provider==='gpt'&&c.status==='received'&&c.reviewProfile===reviewProfile&&c.at>=job.assignedAt)
    &&job.calls.some(c=>c.provider==='claude'&&c.status==='received'&&c.at>=job.assignedAt),'Both model receipts are required.');
  invariant(hash(job.sha)&&job.sha===input.sha&&job.sha===installed?.module&&hash(installed?.bridge)&&hash(installed?.desk)
    &&input.airBuild===air.build&&input.build===host.build&&input.calls===0&&input.created===0,
    'Test the reviewed module in the installed Planner on this pair of Macs.');
  // Fixed 09:30–11:00 event, 30 minutes of work targeted at 10:00. Both
  // 09:00 and 11:00 are an hour away, so the earlier start must win.
  invariant(isDeepStrictEqual(observed,{before:[[570,660]],preview:[540,570],saved:[[540,570],[570,660]],
    undone:[[570,660]],office:job.id})&&isDeepStrictEqual(input.results,job.cases.map(c=>c.expected)),
    'Recheck the app’s preview, saved blocks, undo and all public examples.');
  invariant(Array.isArray(screens)&&screens.length===3&&screens.every(hash)&&new Set(screens).size===3,
    'Capture separate views of the preview, saved plan and Office record.');
  return {build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Gravity Desk',
    observation:'Planner on the Air used the M4-reviewed module. All '+job.cases.length+' examples matched. The desktop preview respected a fixed event, saved the earlier tied slot, undid the change and displayed this Office assignment. No additional model calls.',
    installed,observed,screens,goalId:goal.id};
}
