import { digest, active } from './ledger.mjs';
import { invariant } from './paths.mjs';
import { restoreGoals } from './goals.mjs';

export function exportState(db) {
  const jobs=db.jobs(null,101);
  const events=db.events(null,10001);
  invariant(events.length<=10000&&jobs.length<=100,'Archive too large for a single transfer. No data was truncated.');
  invariant(!jobs.some(j=>active.includes(j.status)||j.status==='queued'),'Finish active work first.');
  const records=jobs.map(j=>db.checked(j));
  invariant(!records.some(j=>j.integrity===false),'Review the changed evidence before making a backup.');
  const settings={paused:!!db.get('paused'),disabledWorkers:db.get('disabledWorkers')||[],lastProbe:db.get('lastProbe')||0};
  return {version:1,settings,jobs:records,goals:db.get('goals')||[],files:jobs.flatMap(j=>db.files(j.id).map(f=>({
    ...f,job:j.id,body:db.file(j.id,f.name).toString('base64')
  }))),calls:db.calls(),events,rules:db.rules(),quota:db.get('quota')};
}
export function importState(db,data) {
  invariant(!db.get('imported')&&!db.get('goals')?.length&&db.jobs().length===0&&db.rules().length===0,'The host already has records.');
  invariant(data?.version===1&&data.jobs.length>0&&data.jobs.length<=100,'Expected a small initial archive.');
  return db.atomic(()=>{
    for(const j of data.jobs) {
      invariant(/^[a-z0-9-]{1,48}$/.test(j.id)&&!active.includes(j.status)&&j.status!=='queued'&&j.integrity!==false,'Unsafe migration state.');
      db.insert(j);
    }
    for(const f of data.files) {
      db.job(f.job);
      const bytes=Buffer.from(f.body,'base64');
      invariant(bytes.length===f.bytes&&digest(bytes)===f.sha,'Damaged file.');
      db.save(f.job,f.name,bytes);
    }
    for(const r of data.rules)db.setRule(r,false);
    if(data.settings){
      const {paused,disabledWorkers,lastProbe}=data.settings;
      invariant(typeof paused==='boolean'&&Array.isArray(disabledWorkers)&&disabledWorkers.every(k=>['claude','gemini','review','qwen'].includes(k))&&Number.isSafeInteger(lastProbe),'Invalid dispatch settings.');
      db.put('paused',paused);
      db.put('disabledWorkers',disabledWorkers);
      db.put('lastProbe',lastProbe);
    }
    for(const {at,job,provider,id,...usage} of data.calls)db.call(job,provider,usage,at,id);
    if(data.quota)db.put('quota',data.quota);
    for(const e of data.events)db.event(e.job,e.actor,e.note,e.at);
    for(const j of db.jobs())invariant(db.checked(j).integrity!==false,'Verification does not match this release.');
    const {goals=[]}=data;
    restoreGoals(db,goals);
    const summary={at:Date.now(),tasks:data.jobs.length,files:data.files.length,goals:goals.length,sha:digest(JSON.stringify(data))};
    db.event(null,'Office','Imported '+summary.tasks+' tasks and checked '+summary.files+' evidence files.');
    return db.put('imported',summary);
  });
}
