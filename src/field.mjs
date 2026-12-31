import { gravityObservation } from './gravity.mjs';
import { atlasObservation } from './atlas.mjs';
import { circuitObservation } from './circuit.mjs';
import { invariant } from './paths.mjs';
import { solve as tokens } from './usage.mjs';
import { projectPlan } from './planner.mjs';
import { isDeepStrictEqual } from 'node:util';
import { verifyHandoff } from './projects.mjs';
import { summarizeCalls } from './summarizeCalls.mjs';
import { explainPreview } from './explainPreview.mjs';

export const scenario={
  project:'Office checks',
  goal:'Ship a settings page that remembers the chosen theme after restart.',
  steps:['Load the saved settings.','Save a new theme choice.','Reopen and verify the selected theme.'].map(goal=>({goal,title:goal,kind:'code'}))
};
const hash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
export function plannerInput(db) {
  const preview=projectPlan(db,scenario);
  const [a,b,c]=preview.jobs.map(j=>j.estimates.claude);
  return {...scenario,capacity:Math.max(a+b,c)};
}
function attach(db,job,entry){
  if(job.field?.build===entry.build)return job.field;
  const file=job.attempt+'-device-'+entry.build+'.json';
  db.save(job.id,file,entry);
  db.change(job.id,{field:{...entry,file}},'Device test','MacBook Air and M4 host · '+entry.observation);
  return entry;
}
export function recordField(db,workers,input){
  const job=db.detail(input.id);
  const {host,air}=workers.snapshot();
  invariant(air?.connected&&host.build===input.build,'The device connection changed. Repeat the field check.');
  if(input.application==='gravity')return attach(db,job,gravityObservation(db,job,host,air,input));
  if(input.application==='atlas')return attach(db,job,atlasObservation(db,job,host,air,input));
  if(input.application==='circuit')return attach(db,job,circuitObservation(db,job,host,air,input));
  if(input.application==='visibility'){
    invariant(job.status==='verified'&&job.kind==='module'&&job.sha===host.explainPreview&&job.sha===input.sha&&
      air.build===input.airBuild&&input.created===0&&input.calls===0&&hash(input.screenshot)&&hash(input.previewScreenshot)&&
      input.screenshot!==input.previewScreenshot&&['summarizeCalls','explainPreview'].every(k=>hash(host[k])&&host[k]===air[k]),
      'Check the installed preview and usage code on both Macs.');
    const goal=(db.get('goals')||[]).find(g=>g.id===input.goalId);
    invariant(goal?.taskIds?.length===2&&!goal.roomId&&goal.taskIds[1]===job.id&&goal.project===job.project&&goal.requiresDevice,
      'Check the selected goal and its final step.');
    const first=db.detail(goal.taskIds[0]);
    invariant(first.status==='verified'&&first.kind==='module'&&first.sha===host.summarizeCalls&&
      first.group?.id&&first.group.id===job.group?.id&&job.group.goalId===goal.id&&
      first.group.position===1&&job.group.position===2&&job.group.total===2&&isDeepStrictEqual(job.group.previous,[first.id]),
      'The two steps must belong to the same reviewed group.');
    invariant(job.phase==='reference'&&!!job.reference,'This receipt needs the staged reference step.');
    const {files,again}=verifyHandoff(db,goal.project,input.revision,job.reference);
    const usage=summarizeCalls([first,job].flatMap(j=>j.calls.map(c=>({provider:c.provider,totalTokens:tokens(c)}))));
    const message=explainPreview('unchanged',again.counts);
    invariant(isDeepStrictEqual(usage,input.usage)&&usage.length===2&&usage.every(u=>u.calls===2&&!u.unknown&&u.knownTokens!=null)&&
      isDeepStrictEqual(input.names,files.map(f=>f.path))&&message===input.message,
      'The displayed totals, file names or preview differed from the M4 records.');
    return attach(db,job,{build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Goal usage and transfer preview',
      observation:'The Air showed the same Claude and GPT totals as the M4 across four calls. All '+files.length+' staged files matched the preview. No additional worker ran.',
      goalId:goal.id,revision:input.revision,names:input.names,message,usage,screenshot:input.screenshot,previewScreenshot:input.previewScreenshot});
  }
  if(input.application==='handoff'){
    invariant(job.status==='verified'&&job.kind==='module'&&job.sha===host.stageDecision&&job.sha===input.sha&&
      air.build===input.airBuild&&input.created===0&&input.calls===0&&input.project===job.project,
      'Check the installed transfer decision on the current paired Macs.');
    const {files,added,again,at}=verifyHandoff(db,job.project,input.revision);
    const required=['compareFiles','summarizeFiles','stageDecision'];
    invariant(required.every(name=>hash(host[name])&&host[name]===air[name]&&
      files.some(f=>f.path==='src/'+name+'.mjs'&&f.sha===host[name]))&&
      isDeepStrictEqual(input.files,files)&&isDeepStrictEqual(input.added,added)&&isDeepStrictEqual(input.again,again),
      'The installed code, received files and repeat preview must match.');
    return attach(db,job,{build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Project handoff',
      observation:'The M4 received '+added.length+' new files. All '+files.length+' hashes matched the Air. A second preview found no changes. No model was called.',
      project:job.project,revision:input.revision,stagedAt:at,added,files,again});
  }
  if(input.application==='office'){
    invariant(job.status==='verified'&&job.kind==='module'&&job.sha===host.decision&&job.sha===input.sha&&
      input.airBuild===air.build&&hash(input.screenshot)&&hash(input.teamScreenshot)&&
      input.created===0&&input.calls===0,'Check the installed Office on the current pair of Macs.');
    const goal=(db.get('goals')||[]).find(g=>g.id===input.goalId);
    invariant(goal?.taskIds?.includes(job.id)&&goal.roomId&&db.detail(goal.roomId).status==='reported'&&
      db.job(goal.roomId).kind==='room','Choose a verified next-action task connected to its creative discussion.');
    invariant(isDeepStrictEqual(input.labels,['View evidence','Read creative discussion'])&&
      isDeepStrictEqual(input.boxes,['Goal','ChatGPT','Claude Code','GPT review','Sandbox'])&&
      isDeepStrictEqual(input.workers,workers.snapshot().providers),'The displayed assignments or next actions do not match the host.');
    return attach(db,job,{build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Agent Office',
      observation:'The Air displayed the M4 goal, creative discussion, worker routes and the correct next actions for a report and a verified task. No new task or model call was made.',
      labels:input.labels,boxes:input.boxes,workers:input.workers,goalId:goal.id,screenshot:input.screenshot,teamScreenshot:input.teamScreenshot});
  }
  if(input.application==='receipts'){
    invariant(job.status==='verified'&&job.kind==='module'&&job.sha===host.usage&&job.sha===input.sha&&
      hash(input.screenshot)&&input.created===0&&input.calls===0,'Use the installed token counter on a verified task.');
    const observed=job.calls.map(c=>({provider:c.provider,total:tokens(c)}));
    const failed=job.baselineCheck?.match?.filter(v=>v===false).length;
    invariant(observed.some(c=>c.provider==='claude')&&observed.some(c=>c.provider==='gpt')&&
      observed.every(c=>Number.isSafeInteger(c.total))&&isDeepStrictEqual(observed,input.observed)&&failed>0&&input.failed===failed,
      'The displayed token totals or reproduction did not match the host.');
    return attach(db,job,{build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Usage by call',
      observation:'The Air matched the M4’s worker totals and showed all '+failed+' original failures. No additional model call was made.',
      observed,failed,screenshot:input.screenshot});
  }
  invariant(job.status==='verified'&&job.kind==='module'&&job.sha===host.batches&&job.sha===input.sha,
    'A field check needs the reviewed, installed planner.');
  const plan=projectPlan(db,plannerInput(db));
  const groups=plan.batches.map(b=>b.steps);
  invariant(isDeepStrictEqual(groups,[[1,2],[3]])&&isDeepStrictEqual(input.groups,groups)
    &&input.capacity===plan.capacity&&input.oversized===3&&input.created===0&&input.calls===0&&
    hash(input.screenshot)&&hash(input.oversizeScreenshot),'Reproduce the complete field scenario before recording a result.');
  invariant(projectPlan(db,{...scenario,capacity:1}).over.length===3,'Oversized steps were not detected.');
  const entry={build:host.build,airBuild:air.build,at:Date.now(),sha:job.sha,application:'Session planner',
    observation:'The Air displayed two ordered groups from the M4 and flagged all three oversized steps. No task or model call was created.',
    capacity:plan.capacity,groups,screenshot:input.screenshot,oversizeScreenshot:input.oversizeScreenshot};
  return attach(db,job,entry);
}
