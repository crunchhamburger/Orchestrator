import { isDeepStrictEqual } from 'node:util';
import { invariant } from './paths.mjs';

// Exactly two new tracked paths. The candidate never chooses a destination,
// a test command or the runner's independent expectations.
export const sourcePath='connected/workflow.js';
export const testPath='test/workflow.test.mjs';
export const fingerprint='047e1bb3dde75aee3dfffd92164e533bd605ee59a6cd3b8f5100ee2804d08192';
export const originalTests=387;
export const contractTests=14;
export function splitCandidate(raw){
  const body=raw.trim().replace(/^\x60\x60\x60(?:javascript|js)?\s*\n/i,'').replace(/\n\x60\x60\x60$/,'');
  const parts=body.split(/^\/\/ FILE: ([\w./-]+) *\r?$/m);
  invariant(parts.length===5&&!parts[0].trim()&&parts[1]===sourcePath&&parts[3]===testPath&&parts[2].trim()&&parts[4].trim(),
    'Expected exactly the workflow module and its test, with the two approved file headers.');
  const implementation=parts[2].trim()+'\n',tests=parts[4].trim()+'\n';
  invariant(implementation.length+tests.length<28000,'The patch exceeded the review limit.');
  return {[sourcePath]:implementation,[testPath]:tests};
}
export function repoProof(job,checks,sha,digest){
  const suite=(row,min)=>row&&Number.isSafeInteger(row.pass)&&row.pass>=min&&row.total===row.pass&&
    row.exit===0&&typeof row.log==='string'&&/^[a-f0-9]{64}$/.test(row.log);
  try{
    const files=splitCandidate(sha);
    return job.project==='Agent Office'&&job.kind==='repository'&&job.author==='claude'&&job.repository?.tree===fingerprint&&
      job.sha===digest(sha)&&checks?.sha===job.sha&&checks.pass===true&&checks.checkout===job.repository.id&&checks.tree===fingerprint&&
      checks.commit===job.repository.commit&&checks.isolation===true&&checks.contract?.length===contractTests&&
      checks.contract.every(v=>v===true)&&suite(checks.regression,originalTests)&&suite(checks.contributed,4)&&
      isDeepStrictEqual(checks.files,Object.fromEntries(Object.entries(files).map(([name,text])=>[name,digest(text)])));
  }catch{return false}
}
