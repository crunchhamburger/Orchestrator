import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { invariant } from './paths.mjs';
import { extractProposal, proposalCases } from './proposals.mjs';
import { repoProof } from './repoProof.mjs';

export const digest = data => createHash('sha256').update(data).digest('hex');
export const reviewPassed=v=>v?.verdict==='accept'&&typeof v.reason==='string'&&v.reason.trim().length>0&&Array.isArray(v.critical)&&v.critical.length===0;
export const exampleMatches=(c,result,proposal=false)=>proposal&&c.throws===true
  ?isDeepStrictEqual(result,{ok:false,threw:true})
  :Object.hasOwn(c,'expected')&&result?.ok===true&&isDeepStrictEqual(result.value,c.expected);
export function matched(cases,checks,proposal=false) {
  return Array.isArray(cases)&&cases.length>0&&Array.isArray(checks?.match)&&Array.isArray(checks.results)
    &&checks.match.length===cases.length&&checks.results.length===cases.length
    &&cases.every((c,i)=>checks.match[i]===true&&exampleMatches(c,checks.results[i],proposal));
}
export function acceptedProposal(job,read,calls=job.calls){
  const {sha,review,attempt}=job;
  invariant(job.kind==='code'&&[1,2].includes(attempt)&&job.sourceName===attempt+'-proposal.txt'&&
    ['claude','qwen'].includes(job.author)&&reviewPassed(review)&&job.reviewSha===sha&&
    isDeepStrictEqual(JSON.parse(read(attempt+'-review.json').toString()),{...review,sha})&&
    Number.isSafeInteger(job.assignedAt)&&calls?.some(c=>c.job===job.id&&c.provider==='gpt'&&c.at>=job.assignedAt&&
      ['received','unconfirmed'].includes(c.status)),'An independent GPT acceptance for this exact proposal is required.');
  const bytes=read(job.sourceName);
  invariant(sha===digest(bytes)&&sha===digest(bytes.toString()),'The reviewed proposal has changed.');
  return bytes.toString();
}
export function proposalSource(text){
  const {block,declaration,...proposal}=extractProposal(text);
  return {...proposal,blockSha:digest(block),declarationSha:digest(declaration),sourceSha:digest(proposal.source)};
}
export const proposalReceipt=(job,proposal,run,cases,checks)=>({
  run,proposalSha:job.sha,blockSha:proposal.blockSha,declarationSha:proposal.declarationSha,
  sourceSha:proposal.sourceSha,fn:proposal.fn,format:proposal.format,cases,checks
});
export function proposalResults(cases,checks,sourceSha){
  if(checks?.sha!==sourceSha||typeof checks.note!=='string')return false;
  const {match,results,pass}=checks;
  if(match===undefined&&results===undefined)return pass===false;
  return Array.isArray(match)&&Array.isArray(results)&&match.length===cases.length&&results.length===cases.length&&
    cases.every((c,i)=>{
      const r=results[i];
      const valid=r?.ok===true?Object.hasOwn(r,'value')&&isDeepStrictEqual(r,{ok:true,value:r.value}):
        isDeepStrictEqual(r,{ok:false})||isDeepStrictEqual(r,{ok:false,threw:true});
      return valid&&match[i]===exampleMatches(c,r,true);
    })&&pass===matched(cases,checks,true);
}
export function validateProof(job,read,installed,foundation,calls) {
  const load=name=>JSON.parse(read(job.attempt+'-'+name).toString('utf8'));
  const requireProof=ok=>invariant(ok,'The recorded review and test evidence do not match. Verification withdrawn.');
  const {sha,kind,review,checks}=job;
  if(kind==='code'){
    const text=acceptedProposal(job,read,calls);
    if(!job.proposalRuns){
      requireProof(job.status==='awaiting_test'&&!checks&&!job.cases);
      return;
    }
    const p=proposalSource(text);
    requireProof(Number.isSafeInteger(job.proposalRuns)&&job.proposalRuns>0&&
      digest(read(job.attempt+'-proposal-source.mjs'))===p.sourceSha);
    for(let run=1;run<=job.proposalRuns;run++){
      const receipt=load('proposal-test-'+run+'.json');
      const cases=proposalCases(receipt.cases,p.fn);
      const result=receipt.checks;
      const passed=run===job.proposalRuns&&job.status==='verified';
      requireProof(isDeepStrictEqual(receipt,proposalReceipt(job,p,run,cases,result))&&
        proposalResults(cases,result,p.sourceSha)&&result.pass===passed);
      if(run===job.proposalRuns)requireProof(isDeepStrictEqual(cases,job.cases)&&isDeepStrictEqual(result,checks));
    }
    return;
  }
  if(kind==='replay'){
    requireProof(Array.isArray(checks)&&checks.length===2&&isDeepStrictEqual(checks,load('replay.json')));
    for(const [i,name] of ['scope','pacing'].entries()){
      const original=foundation(name);
      const check=checks[i];
      requireProof(check?.name===name&&check.pass===true&&check.sha===installed(name)&&
        original?.status==='verified'&&original.kind===name&&original.sha===check.sha);
    }
    return;
  }
  if(kind==='repository'){
    requireProof(job.sourceName===job.attempt+'-patch.txt'&&repoProof(job,checks,read(job.sourceName).toString(),digest));
    const verdicts=calls?.filter(c=>c.job===job.id&&['received','unconfirmed'].includes(c.status))||[];
    requireProof(verdicts.some(c=>c.provider==='claude')&&verdicts.some(c=>c.provider==='gpt'));
    requireProof(isDeepStrictEqual(load('brief.json').repository,job.repository));
    requireProof(['regression','contributed'].every(key=>digest(read(job.attempt+'-'+key+'.tap'))===checks[key].log));
    const contract=load('contract.json');
    requireProof(contract.expected?.length===checks.contract.length&&isDeepStrictEqual(contract.expected,contract.actual));
  }else requireProof(['module','scope','pacing'].includes(kind)&&job.sourceName===job.attempt+'-source.mjs');
  requireProof(typeof sha==='string'&&sha===job.reviewSha&&reviewPassed(review)&&isDeepStrictEqual(load('review.json'),{...review,sha}));
  requireProof(checks?.pass===true&&checks.sha===sha&&isDeepStrictEqual(checks,load('sandbox.json')));
  if(kind==='module')requireProof(matched(job.cases,checks));
  else if(kind!=='repository')requireProof(installed(kind)===sha);
  if(job.field) {
    const {file,...saved}=job.field;
    const key='device-'+saved.build+'.json';
    requireProof(file===job.attempt+'-'+key&&sha===saved.sha&&isDeepStrictEqual(load(key),saved));
  }
}
