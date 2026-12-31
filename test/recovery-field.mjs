// Rehearse recovery of the Office's own three reviewed sources, offline.
// A task archive is not a project backup. Other staged files need their originals.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home, root, privateDir } from '../src/paths.mjs';
import { digest, Ledger } from '../src/ledger.mjs';
import { goalSummaries } from '../src/goals.mjs';
import { importState } from '../src/snapshot.mjs';
import { scratch } from '../src/process.mjs';
import { changes, projectIndex, receiveProject, verifyHandoff } from '../src/projects.mjs';
import { checkBackup } from '../bin/backup.mjs';

const sha=process.argv[2];
assert.match(sha,/^[a-f0-9]{64}$/);
const file=join(home,'backups',sha+'.json');
const verified=await checkBackup(file,sha);
const bytes=readFileSync(file);
assert.equal(digest(bytes),sha);
const saved=JSON.parse(bytes);
const result=await scratch(async dir=>{
  let db=new Ledger(dir);
  try{
    importState(db,saved);
    const project='Orchestrator',source=digest(realpathSync(root));
    const handoff=db.jobs().find(j=>j.project===project&&j.field?.application==='Project handoff');
    assert.ok(handoff&&db.detail(handoff.id).status==='verified');
    const {revision,files}=handoff.field;
    assert.deepEqual(files.map(f=>f.path),['src/compareFiles.mjs','src/stageDecision.mjs','src/summarizeFiles.mjs']);
    const read=()=>projectIndex(db,{project,source});
    assert.equal(read().revision,null);
    const sources=db.jobs().filter(j=>j.project===project&&['code','module'].includes(j.kind))
      .map(j=>db.detail(j.id)).filter(j=>j.status==='verified'&&j.integrity!==false);
    const additions=files.map(({path,sha,bytes})=>{
      const candidate=sources.find(j=>j.files.some(f=>f.intact&&f.sha===sha&&f.name.endsWith('-source.mjs')));
      assert.ok(candidate,'Missing reviewed copy for '+path);
      const name=candidate.kind==='code'?candidate.attempt+'-proposal-source.mjs':candidate.sourceName;
      const body=db.file(candidate.id,name);
      assert.equal(body.length,bytes);
      assert.equal(digest(body),sha);
      return {path,body:body.toString('base64')};
    });
    const copy=receiveProject(db,{project,source,base:null,files,additions});
    assert.equal(copy.revision,revision);
    db.close();db=new Ledger(dir);
    assert.deepEqual(read(),{project,revision,files});
    const from=verifyHandoff(db,project,revision);
    assert.deepEqual(from.again,handoff.field.again);
    const extra=Buffer.from('export const example = 1;');
    const next={path:'src/unrelated.mjs',bytes:extra.length,sha:digest(extra)};
    const mixed=[{...files[0],sha:digest('different')},...files.slice(1),next];
    assert.equal(changes(mixed,files).action,'conflict');
    assert.throws(()=>receiveProject(db,{project,source,base:revision,files:mixed,
      additions:[{path:next.path,body:extra.toString('base64')}]}),/conflict-free/);
    assert.deepEqual(read(),{project,revision,files});
    const goals=goalSummaries(db);
    const rebuilt=goals.find(g=>g.taskIds.includes(handoff.id));
    assert.equal(rebuilt.status,'verified');
    // Only the restored copy is altered. The check must stop trusting both
    // the step and its parent goal without depending on a model response.
    writeFileSync(join(db.dir(handoff.id),handoff.sourceName),'modified in scratch');
    assert.equal(db.detail(handoff.id).integrity,false);
    assert.equal(goalSummaries(db).find(g=>g.id===rebuilt.id).status,'attention');
    assert.equal(db.calls().length,verified.calls);
    return {at:Date.now(),scope:'Offline copy of the three reviewed Agent Office modules only',
      tasks:verified.tasks,artifacts:verified.files,goals:goals.length,archive:sha,project,revision,
      files:files.map(f=>f.path),readbackAfterRestart:true,conflictBlockedEntireBatch:true,
      proofWithdrawnAfterSourceChange:true,modelCallsAdded:0};
  }finally{db.close()}
});
const folder=privateDir(join(home,'checks','recovery-'+result.at));
writeFileSync(join(folder,'observed.json'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
console.log('Restored the staged revision from three tested artifacts. Restart, mixed conflict rejection and proof withdrawal passed.');
console.log(folder);
