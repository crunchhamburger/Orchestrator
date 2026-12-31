import { readFileSync,statSync } from 'node:fs';
import { join } from 'node:path';
import { Ledger,digest } from '../src/ledger.mjs';
import { claudeResult,reviewResult } from '../src/models.mjs';
import { root,home,invariant } from '../src/paths.mjs';
import { checkSource } from '../src/verify.mjs';

const ledger=new Ledger();
for(const [kind,dir,title,goal] of [
 ['scope','bootstrap','Keep temporary instructions in scope','Keep the mockup API ban through a restart and exclude expired, unrelated and untrusted rules.'],
 ['pacing','pacing','Pace Claude jobs within Max limits','Estimate the next task and stop before session or weekly usage reaches the reserve.']
]){
  const path=f=>join(home,dir,f);
  const get=f=>readFileSync(path(f),'utf8');
  const at=f=>Math.round(statSync(path(f)).mtimeMs);
  const nonce='bootstrap-'+kind;
  if(ledger.byNonce(nonce))continue;
  const accepted=readFileSync(join(root,'src',kind+'.mjs'),'utf8');
  const rejected=get(kind==='scope'?'rejected.mjs':'proposal.mjs');
  const first=claudeResult(get('writer.jsonl'));
  const second=claudeResult(get('writer2.jsonl'));
  const review1=reviewResult(get('review.jsonl'));
  const review2=reviewResult(get('review2.jsonl'));
  invariant(first.answer.trim()===rejected.trim()&&second.answer.trim()===accepted.trim(),'Builder output mismatch.');
  invariant(review1.verdict.verdict==='revise'&&review2.verdict.verdict==='accept'&&!review2.verdict.critical.length,'Review outcome mismatch.');
  const before=await checkSource(rejected,kind);
  const after=await checkSource(accepted,kind);
  invariant(!before.pass&&after.pass,'Regression test must fail before the correction and pass after it.');
  const created=at(kind==='scope'?'assignment.txt':'task.txt');
  const job={id:nonce,nonce,title,goal,project:'Orchestrator',phase:'foundation',author:'claude',kind,
    created,updated:Date.now(),attempt:2,status:'verified',reason:after.note,sha:after.sha,sourceName:'2-source.mjs',
    checks:after,review:review2.verdict,reviewSha:after.sha,brief:get(kind==='scope'?'assignment.txt':'task.txt')};
  ledger.atomic(()=>{
    ledger.insert(job);
    ledger.event(nonce,'ChatGPT','Assigned a single file to Claude Code',created);
    if(kind==='scope'){
      const probe=claudeResult(get('claude.jsonl'));
      ledger.call(null,'claude',probe.usage,at('claude.jsonl'),'initial-check');
      ledger.save(nonce,'baseline-failure.txt',get('baseline.txt'));
    }
    for(const [index,source,writer,review,proof] of [[1,rejected,first,review1,before],[2,accepted,second,review2,after]]){
      const suffix=index===2?'2':'';
      const writeTime=at('writer'+suffix+'.jsonl');
      const reviewTime=at('review'+suffix+'.jsonl');
      ledger.call(nonce,'claude',writer.usage,writeTime,nonce+index+'w');
      ledger.call(nonce,'gpt',review.usage,reviewTime,nonce+index+'r');
      const sha=ledger.save(nonce,index+'-source.mjs',source);
      ledger.save(nonce,index+'-review.json',{sha,...review.verdict});
      ledger.save(nonce,index+'-sandbox.json',proof);
      ledger.event(nonce,'Claude Code','Returned candidate '+index+' · '+sha.slice(0,10),writeTime);
      ledger.event(nonce,'GPT review',review.verdict.reason,reviewTime);
      ledger.event(nonce,'Sandbox',index===1?'Reproduced the defect and added a regression test':proof.note,at(index===2?'accepted.txt':kind==='scope'?'regression.txt':'before.txt'));
    }
    ledger.event(nonce,'Office','Replayed both versions and checked the accepted file against the installed source.');
  });
  console.log(job.title,job.status,job.sha);
}
ledger.close();
