import { join } from 'node:path';
import { readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { home, privateDir, invariant } from './paths.mjs';
import { digest } from './ledger.mjs';
import { validateProof } from './evidence.mjs';

// Before returning code or a patch, check the M4 receipts against the bytes
// actually received. A standalone "verified" flag is insufficient.
export async function verifiedModule(read,id,sha) {
  invariant(typeof id==='string'&&/^[a-z0-9-]{1,48}$/.test(id)&&typeof sha==='string'&&/^[a-f0-9]{64}$/.test(sha),'Select the verified revision.');
  const job=await read({op:'task',id});
  invariant(job.id===id&&job.kind==='module'&&job.status==='verified'&&job.integrity!==false&&job.sha===sha,'Only a verified module with a matching revision can be saved.');
  const files=new Map();
  const copy=async name=>{
    const expected=job.files.find(f=>f.name===name);
    invariant(expected?.intact,'Evidence is unavailable.');
    const result=await read({op:'file',id,name});
    invariant(typeof result.text==='string'&&digest(result.text)===expected.sha&&result.sha===expected.sha,'Evidence changed during export.');
    files.set(name,result.text);
  };
  await copy(job.sourceName);
  for(const name of ['review','sandbox'])await copy(job.attempt+'-'+name+'.json');
  if(job.field)await copy(job.field.file);
  if(job.baseline){
    await copy('original.mjs');
    await copy('baseline.json');
    invariant(files.get('original.mjs')===job.baseline&&digest(job.baseline)===job.baselineCheck?.sha&&
      job.baselineCheck.match?.some(v=>v===false)&&isDeepStrictEqual(JSON.parse(files.get('baseline.json')),job.baselineCheck),'Original failing example is missing.');
  }
  validateProof(job,name=>files.get(name));
  const bytes=files.get(job.sourceName);
  invariant(digest(bytes)===sha,'The content differs from the verified source.');
  return {job,bytes};
}
// Export only to a fixed, local, user-private destination. Nothing here runs the file.
function save(job,name,bytes,base) {
  const {id,sha}=job;
  let folder=base;
  for(const part of ['exports',id,sha]){
    folder=privateDir(join(folder,part));
    const st=lstatSync(folder);
    invariant(st.isDirectory()&&!(st.mode&0o077),'Select an owner-only export directory.');
  }
  const path=join(folder,name);
  try{writeFileSync(path,bytes,{flag:'wx',mode:0o600})}
  catch(e){if(e.code!=='EEXIST')throw e}
  const st=lstatSync(path);
  invariant(st.isFile()&&st.nlink===1&&!(st.mode&0o077)&&digest(readFileSync(path))===digest(bytes),'The exported copy was modified. Existing file left untouched.');
  return {path,sha,id,bytes:st.size,examples:job.cases.length};
}
export async function exportModule(read,id,sha,base=home){
  const {job,bytes}=await verifiedModule(read,id,sha);
  return save(job,job.cases.some(c=>c.fn&&c.fn!=='solve')?'module.mjs':'solve.mjs',bytes,base);
}
// The path has already been validated against the tracked selection and M4
// manifest. A single whole-file hunk needs no external diff, filters or hooks.
export function saveRepair(job,name,bytes,base=home){
  invariant(job.phase==='repair'&&job.baseline&&job.baseline!==bytes&&job.sha===digest(bytes)&&
    /^(?:[A-Za-z0-9_][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_][A-Za-z0-9_.-]*\.m?js$/i.test(name),
    'Choose the matching staged JavaScript repair.');
  const block=(s,prefix)=>{
    const lines=s.split('\n'),ended=lines.at(-1)==='';
    if(ended)lines.pop();
    return {count:lines.length,body:lines.map(x=>prefix+x+'\n').join('')+(ended?'':'\\ No newline at end of file\n')};
  };
  const before=block(job.baseline,'-'),after=block(bytes,'+');
  const patch='diff --git a/'+name+' b/'+name+'\n--- a/'+name+'\n+++ b/'+name+
    '\n@@ -1,'+before.count+' +1,'+after.count+' @@\n'+before.body+after.body;
  return {...save(job,'repair.patch',patch,base),target:name,originalSha:digest(job.baseline),patchSha:digest(patch),applied:false};
}
