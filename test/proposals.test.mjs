import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mac } from '../src/paths.mjs';
import { lab, usage, accepted, temporary } from './lab.mjs';
import { extractProposal, suggestedCases, proposalCases } from '../src/proposals.mjs';
import { digest, proposalSource, validateProof } from '../src/evidence.mjs';
import { checkSource } from '../src/verify.mjs';
import { exportState, importState } from '../src/snapshot.mjs';
import { saveBackup } from '../bin/backup.mjs';

const fence=code=>'\x60\x60\x60js\n'+code+'\n\x60\x60\x60';
const compare=`function compareFiles(air, m4) {
  return [...new Set([...Object.keys(air), ...Object.keys(m4)])].sort().map(path => ({
    path, status: !Object.hasOwn(air,path) ? 'm4Only' :
      !Object.hasOwn(m4,path) ? 'new' : air[path] === m4[path] ? 'identical' : 'conflict'
  }));
}`;
const common=fence("'use strict';\n"+compare+'\nmodule.exports = { compareFiles };')+'\nTests\n'+fence(`
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compareFiles } = require('./compareFiles');
test('these tests must never run', () => { throw Error('stop'); });`);
const summary=`export function summarizeFiles(rows) {
  const counts = {new:0,identical:0,conflict:0,m4Only:0};
  const copyCandidates = [];
  for (const {path,status} of rows) {
    if(typeof status !== 'string' || !Object.hasOwn(counts,status)) {
      throw new Error(\`Unknown status: \${String(status)}\`);
    }
    counts[status]++;
    if(status === 'new') copyCandidates.push(path);
  }
  return {counts,copyCandidates:copyCandidates.sort()};
}`;
const esm=fence(`import { test } from 'node:test';
import assert from 'node:assert/strict';
${summary}

test('invalid inputs', () => {
  assert.throws(() => summarizeFiles([{status:'unknown'}]), /Unknown status/);
});
test('this callback must never run', () => { throw Error('stop'); });`);
const answer=source=>async()=>({answer:source,usage:usage()});
const submit=(op,j,cases=j.proposalTest.cases)=>op('testProposal',{id:j.id,sha:j.sha,cases});
const ok=[{args:[3,5],expected:8}];

test('only the reviewed declaration is included and only named examples are suggested',()=>{
  for(const [text,fn,declaration,length] of [[common,'compareFiles',compare,4],[esm,'summarizeFiles',summary,5]]){
    const p=proposalSource(text);
    assert.equal(p.fn,fn);
    assert.ok(p.source.includes(declaration));
    assert.equal(p.declarationSha,digest(declaration));
    assert.equal(p.sourceSha,digest(p.source));
    assert.doesNotMatch(p.source,/node:test|assert|require|module\.exports|callback|stop/);
    assert.equal(suggestedCases(p).length,length);
  }
  const plain=extractProposal('function sum(a,b){ return a+b; }');
  assert.equal(plain.fn,'sum');
  assert.deepEqual(suggestedCases(plain),[]);
  assert.equal(extractProposal(esm.replaceAll('\n','\r\n')).declaration,summary.replaceAll('\n','\r\n'));
});

test('extra declarations, ambiguous fences, imports and top-level behavior fail closed',()=>{
  for(const source of [
    common+'\n'+fence(compare),fence(compare)+'\n'+fence(compare),
    common.replace('module.exports','doSomething(); module.exports'),
    common.replace('module.exports = { compareFiles };','module.exports = { other };'),
    common.replace('const test','const surprise = 1; const test'),
    esm.replace("test('invalid", "surprise(); test('invalid"),
    esm.replace('node:test','node:fs'),esm.replace('throw Error(\'stop\'); });',"0; }); surprise();"),
    "export function f(){return import('node:fs')}",'function f(){return require("fs")}',
    'function f(){}; globalThis.other=1;', 'function f(){return 1;} function other(){}',
    'function f(){return "{";} hidden(); { /* unbalanced */ }',
    'function f(){ return /}/.test("x"); }', 'function f(){ return 1; /* } */ } hidden();',
    'function f(){ return 1; // }\n } hidden();', 'function f(a=run()){return a;}',
    'function f() { return true; }\nexport { f };','This is a proposal.'
  ])assert.throws(()=>extractProposal(source),undefined,source);
});

test('cases are bound to one function, finite JSON values and an explicit output or throw',()=>{
  assert.deepEqual(proposalCases(ok,'sum'),[{fn:'sum',args:[3,5],expected:8}]);
  for(const input of [null,[],Array(31).fill(ok[0]),[{args:[]}],[{args:[],throws:true}],
    [{args:[],expected:1,throws:true}],[{args:[],expected:1,throws:false}],
    [{args:[],expected:undefined}],[{args:[Infinity],expected:1}], [{args:[],expected:'x'.repeat(12000)}],
    [{args:[],expected:null,fn:'foo'}],[{args:'3',expected:1}], [{args:[],expected:1,command:'no'}],
    [...ok,{args:[],throws:'yes'}]])assert.throws(()=>proposalCases(input,'sum'));
});

test('accepted CommonJS proposal is tested locally with workers disabled and immutable original evidence',{skip:!mac},async t=>{
  const {db,complete,op}=lab(t,{claude:answer(common),check:checkSource});
  const j=await complete({kind:'code'});
  assert.equal(j.status,'awaiting_test');
  assert.equal(j.checks,null);
  assert.equal(j.proposalTest.fn,'compareFiles');
  const initial=db.files(j.id);
  db.put('quota',null);
  await op('workerState',{provider:'claude',enabled:false});
  await op('workerState',{provider:'review',enabled:false});
  await op('freeze');
  const done=await submit(op,j);
  assert.equal(done.status,'verified');
  assert.equal(done.attempt,1);
  assert.equal(done.proposalRuns,1);
  assert.equal(done.sha,digest(common));
  assert.equal(done.reviewSha,done.sha);
  assert.equal(done.checks.sha,done.proposalTest.sourceSha);
  assert.deepEqual(done.checks.match,[true,true,true,true]);
  assert.deepEqual(done.calls,j.calls);
  assert.deepEqual(db.files(j.id).slice(0,initial.length),initial);
  assert.equal(db.file(j.id,'1-proposal-source.mjs').toString(),j.proposalTest.source);
  assert.ok(done.events.some(e=>e.actor==='Owner'&&e.note.includes('local test')));
  assert.ok(done.events.at(-1).note.includes('no model calls'));
  assert.equal(db.get('quota'),null);
  await assert.rejects(submit(op,j),/awaiting/);
});

test('attempt two can test mixed, empty, unknown and non-string cases without another model call',{skip:!mac},async t=>{
  let reviews=0;
  const {db,complete,op,settle,approve}=lab(t,{claude:answer(esm),check:checkSource,
    review:async()=>++reviews===1?{verdict:{verdict:'revise',reason:'Incorrect status check',critical:['status']},usage:usage()}:accepted()});
  const first=await complete({kind:'code'});
  await approve(first,'Check non-string inputs.');
  const j=await settle(first.id);
  assert.equal(j.attempt,2);
  assert.equal(j.status,'awaiting_test');
  const done=await submit(op,j);
  assert.equal(done.status,'verified');
  assert.equal(done.attempt,2);
  assert.equal(done.calls.length,4);
  assert.deepEqual(done.checks.match,[true,true,true,true,true]);
  assert.deepEqual(done.checks.results[3],{ok:false,threw:true});
  assert.equal(db.file(j.id,'2-proposal.txt').toString(),esm);
  validateProof(done,name=>db.file(j.id,name).toString());
});

test('an incorrect example leaves a failed receipt, then a corrected set verifies and restores',{skip:!mac},async t=>{
  const {db,op,complete,task,draft}=lab(t,{check:checkSource});
  const j=await complete({kind:'code',nonce:'existing-draft'});
  await assert.rejects(submit(op,{...j,sha:'0'.repeat(64)},ok),/revision/);
  await assert.rejects(submit(op,j,[]),/examples/);
  const bad=await submit(op,j,[{args:[3,5],expected:7}]);
  assert.equal(bad.status,'awaiting_test');
  assert.equal(bad.checks.pass,false);
  assert.equal(bad.checks.results[0].value,8);
  assert.deepEqual(bad.proposalTest.cases,bad.cases);
  await assert.rejects(submit(op,bad),/Change/);
  await assert.rejects(op('start',{id:j.id}),/approval|verification/i);
  const done=await submit(op,bad,ok);
  assert.equal(done.status,'verified');
  assert.equal((await draft({kind:'code',nonce:'existing-draft'})).id,j.id);
  assert.equal(done.proposalRuns,2);
  assert.deepEqual(done.calls,j.calls);
  assert.deepEqual(JSON.parse(db.file(j.id,'1-proposal-test-1.json')).checks,bad.checks);
  assert.deepEqual(JSON.parse(db.file(j.id,'1-proposal-test-2.json')).checks,done.checks);
  const data=exportState(db);
  const saved=await saveBackup(data,temporary(t));
  assert.equal(saved.calls,j.calls.length);
  const missing=structuredClone(data);
  missing.files=missing.files.filter(f=>f.name!=='1-proposal-test-1.json');
  assert.throws(()=>importState(lab(t).db,missing),/Verification/);
  const forged=structuredClone(data);
  forged.jobs[0].cases[0].expected=7;
  assert.throws(()=>importState(lab(t).db,forged),/Verification/);
  writeFileSync(join(db.base,'artifacts',j.id,'1-proposal-source.mjs'),'edited');
  assert.equal((await task(j.id)).integrity,false);
  assert.throws(()=>exportState(db),/changed/);
});

test('forged sandbox results and mid-test artifact changes cannot promote the job',async t=>{
  for(const fault of ['revision','empty','forged','changed']){
    let alter;
    const {db,op,complete}=lab(t,{check:async source=>{
      const result={sha:digest(source),pass:true,note:'Matched',match:[true],results:[{ok:true,value:8}]};
      if(fault==='revision')result.sha='0'.repeat(64);
      if(fault==='empty')result.results=[];
      if(fault==='forged')result.results[0].threw=true;
      if(fault==='changed')alter();
      return result;
    }});
    const j=await complete({kind:'code'});
    alter=()=>writeFileSync(join(db.base,'artifacts',j.id,j.sourceName),'changed');
    await assert.rejects(submit(op,j,ok),/changed|consistent evidence/);
    assert.equal(db.job(j.id).status,'awaiting_test');
    assert.equal(db.job(j.id).checks,null);
    assert.equal(db.files(j.id).length,j.files.length);
    assert.equal(db.calls().length,j.calls.length);
  }
});

test('only an accepted recorded review may unlock testing, unsupported proposals stay pending',async t=>{
  let runs=0;
  for(const fault of ['review','calls','source','unsupported','status','wrong kind']){
    const {db,op,complete,task}=lab(t,{claude:fault==='unsupported'?answer('not standalone'):answer('export function solve(a,b){return a+b}'),
      check:async()=>{runs++;throw Error('Unexpected execution')}});
    const j=await complete({kind:'code'});
    if(fault==='review')db.change(j.id,{review:{...j.review,reason:'Not the saved verdict'}});
    if(fault==='calls')db.db.prepare("DELETE FROM calls WHERE job=? AND provider='gpt'").run(j.id);
    if(fault==='source')writeFileSync(join(db.base,'artifacts',j.id,'1-proposal.txt'),'changed');
    if(fault==='status')db.change(j.id,{status:'paused'});
    if(fault==='wrong kind')db.change(j.id,{kind:'module'});
    const state=await task(j.id);
    if(fault==='unsupported'){
      assert.equal(state.status,'awaiting_test');
      assert.match(state.proposalTest.error,/standalone/);
    }
    await assert.rejects(submit(op,j,ok));
    assert.equal(runs,0);
  }
});
test('a stop or concurrent request cannot commit late results or change attempts',async t=>{
  const gate=Promise.withResolvers();
  const {op,complete,task,control}=lab(t,{check:async source=>{
    await gate.promise;
    return {sha:digest(source),pass:true,match:[true],results:[{ok:true,value:8}],note:'1 of 1 cases matched'};
  }});
  const j=await complete({kind:'code'});
  const pending=submit(op,j,ok);
  await assert.rejects(submit(op,j,ok),/busy/);
  await op('stop',{id:j.id});
  gate.resolve();
  await assert.rejects(pending,/aborted/i);
  const stopped=await task(j.id);
  assert.equal(stopped.status,'stopped');
  assert.equal(stopped.attempt,1);
  assert.deepEqual(stopped.calls,j.calls);
  assert.deepEqual(stopped.files,j.files);
  assert.equal(control.engine.running,null);
});

test('proposal sandbox distinguishes throws from invalid output or timeouts, with no host capabilities',{skip:!mac},async()=>{
  const source=`export function probe(value) {
    if(value===1)throw Error('invalid');
    if(value===2)return NaN;
    if(value===3)return {get value(){throw Error('invalid')}};
    if(value===4)return Promise.resolve(1);
    if(value===5)while(true){}
    return [typeof process,typeof require,typeof fetch,typeof Buffer];
  }`;
  const cases=[{args:[0],expected:Array(4).fill('undefined')},...[1,2,3,4,5].map(n=>({args:[n],throws:true}))];
  const r=await checkSource(source,'proposal',proposalCases(cases,'probe'));
  assert.deepEqual(r.match,[true,true,false,false,false,false]);
  assert.deepEqual(r.results[1],{ok:false,threw:true});
  assert.equal(r.pass,false);
});
