import { join } from 'node:path';
import { readFileSync, lstatSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { home, privateDir, invariant } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { scratch } from '../src/process.mjs';
import { Ledger,digest } from '../src/ledger.mjs';
import { importState,exportState } from '../src/snapshot.mjs';

export async function checkBackup(path,sha){
  const stat=lstatSync(path);
  invariant(stat.isFile()&&!(stat.mode&0o077),'Backup must be a private, regular file.');
  const bytes=readFileSync(path);
  invariant(digest(bytes)===sha,'Backup no longer matches the original receipt.');
  const input=JSON.parse(bytes);
  return scratch(async dir=>{
    const db=new Ledger(dir);
    try{
      const receipt=importState(db,input);
      assert.equal(receipt.sha,sha);
      const restored=JSON.parse(JSON.stringify(exportState(db)));
      assert.equal(restored.events.length,input.events.length+1);
      restored.events.pop(); // Restore adds one event of its own.
      for(const key of ['jobs','files','rules','calls','events','settings','quota'])
        invariant(isSame(restored[key],input[key]),'Restore did not reproduce '+key+'.');
      invariant(isSame(restored.goals||[],input.goals||[]),'Restore did not reproduce goals.');
      for(const j of restored.jobs)invariant(db.detail(j.id).status===j.status,'Task status changed on restore.');
      return {...receipt,path,events:restored.events.length,calls:restored.calls.length};
    }finally{db.close()}
  });
}
function isSame(a,b){return JSON.stringify(a)===JSON.stringify(b)}
export async function saveBackup(data,base=home){
  const dir=privateDir(join(base,'backups'));
  const info=lstatSync(dir);
  invariant(info.isDirectory()&&!(info.mode&0o077),'Expected a private directory.');
  const bytes=JSON.stringify(data);
  const sha=digest(bytes);
  const path=join(dir,sha+'.json');
  try{writeFileSync(path,bytes,{flag:'wx',mode:0o600})}
  catch(e){if(e.code!=='EEXIST')throw e}
  return checkBackup(path,sha);
}
if(import.meta.main){
  process.umask(0o077);
  const [mode='save',sha]=process.argv.slice(2);
  invariant(mode==='save'||mode==='verify'&&typeof sha==='string'&&/^[a-f0-9]{64}$/.test(sha),'Use backup or backup verify SHA256.');
  const summary=mode==='verify'?await checkBackup(join(home,'backups',sha+'.json'),sha):await saveBackup(await call({op:'snapshot'},undefined,30000));
  console.log('Verified an offline restore of',summary.tasks,'tasks,',summary.files,'artifacts,',summary.events,'events and',summary.calls,'usage records.');
  console.log(summary.path);
}
