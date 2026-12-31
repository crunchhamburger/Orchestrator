import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, mac, node } from '../src/paths.mjs';
import { isolated, checkSource, verifyRelease } from '../src/verify.mjs';
import { run, environment } from '../src/process.mjs';
import { lab } from './lab.mjs';

test('the real sandbox self-check accepts and rejects fixed examples without task receipts or usage', {skip:!mac},async t=>{
  const {op,db,control}=lab(t);
  const [a,b]=await Promise.all([op('checkSandbox'),op('checkSandbox')]);
  assert.equal(a,b);
  assert.ok(a.pass&&a.isolation&&a.correctAccepted&&a.incorrectRejected);
  assert.deepEqual((await op('status')).sandbox,a);
  assert.equal(db.calls().length+db.jobs().length+db.events().length,0);
  control.sandbox={...a,pass:false};
  const task=await op('draft',{task:{kind:'module',title:'A fixed check',goal:'Add inputs',cases:[{args:[1,4],expected:5}]}});
  await op('start',{id:task.id,expected:task.updated,approval:task.forecast.approval});
  await control.engine.pump();
  const paused=await op('task',{id:task.id});
  assert.equal(paused.status,'paused');assert.equal(paused.attempt,0);
  assert.match(paused.reason,/sandbox check failed/);
  assert.equal((await op('checkSandbox')).pass,true);
  assert.equal((await op('task',{id:task.id})).status,'paused');
  assert.equal(db.calls().length,0);
});

test('both actual core modules pass all 28 original cases on macOS',{skip:!mac},async()=>{
  const checks=await verifyRelease();
  assert.deepEqual(checks.map(c=>c.pass),[true,true]);
});
test('OS process is denied file changes, out-of-directory reads, child processes and listening sockets',{skip:!mac},async()=>{
  const r=await isolated('','capability.check.mjs');
  assert.equal(r.code,0,r.errors);
  assert.match(r.output,/network checks passed/);
});
test('a clean JS context for every example with simple typed results',{skip:!mac},async()=>{
  const cases=[{args:[['a',3,true]],expected:[['a',3,true],1]},{args:[{x:2}],expected:[{x:2},1]}];
  const result=await checkSource('let i=0;export function solve(v){return [v,++i]}','module',cases);
  assert.deepEqual(result.match,[true,true]);
  const source=readFileSync(join(root,'src/batches.mjs'),'utf8');
  const planner=await checkSource(source,'module',[{args:[[4,1,2],5],expected:[[0,1],[2]]}]);
  assert.equal(planner.pass,true);
});
test('an import, extra export, thrown error, missing answer or nonfinite value cannot count as passing',{skip:!mac},async()=>{
  for(const source of ["import {sep} from 'node:path';export function solve(){return null}",'export const other=1;export function solve(){return null}',
    'export function solve(){throw Error()}','export function solve(){}','export function solve(){return NaN}','export function solve(){return Infinity}']){
    const r=await checkSource(source,'module',[{args:[],expected:null}]);
    assert.equal(r.pass,false);
    assert.doesNotMatch(r.note,/\/Users\/|\/private\//);
  }
});
test('only JSON values cross the standalone function boundary',{skip:!mac},async()=>{
  const r=await checkSource('export function solve(){return [typeof process,typeof require,typeof fetch,typeof Buffer]}','module',[{args:[],expected:Array(4).fill('undefined')}]);
  assert.ok(r.pass);
});
test('worker timeouts and output caps stop the process instead of repeating work',async()=>{
  await assert.rejects(run(node,['-e','setInterval(()=>{},999)'],{timeout:180}),/Time limit/);
  await assert.rejects(run(node,['-e','console.log("x".repeat(12000))'],{maxBytes:100}),/output limit/);
  for(const name of ['ANTHROPIC_API_KEY','OPENAI_API_KEY','GEMINI_API_KEY','OFFICE_HOME'])assert.ok(!(name in environment()));
});

test('bug fixes must reproduce on supplied code before a model is called, including when usage is stale',{skip:!mac},async t=>{
  const {lab}=await import('./lab.mjs');
  for(const baseline of ['export function solve(a,b){return a+b}', 'export function unexpected(){}']){
    const {db,control,complete,task}=lab(t,{check:checkSource});
    db.put('quota',null);
    const j=await complete({baseline});
    await control.tick();
    const final=await task(j.id);
    assert.equal(final.status,'needs_brief');
    assert.equal(final.attempt,0);
    assert.equal(db.calls().length,0);
    assert.ok(final.files.some(f=>f.name==='baseline.json'));
  }
});
test('exact baseline failures are rerun on the reviewed repair, with both sources preserved',{skip:!mac},async t=>{
  const {lab,author}=await import('./lab.mjs');
  const baseline='export function solve(a,b){return a-b}';
  const {db,complete}=lab(t,{check:checkSource,claude:async input=>{
    assert.match(input,/return a-b/);
    assert.deepEqual(JSON.parse(input.split('\n').at(-1)).originalFailures,[{example:1,observed:'-1'}]);
    assert.equal(db.jobs()[0].baselineCheck.match[0],false);
    return author();
  }});
  const task=await complete({baseline,cases:[{args:[2,3],expected:5},{args:[4,0],expected:4}]});
  assert.equal(task.status,'verified');
  assert.deepEqual(task.baselineCheck.match,[false,true]);
  assert.deepEqual(task.checks.match,[true,true]);
  assert.equal(db.file(task.id,'original.mjs').toString(),baseline);
  assert.equal(task.calls.length,2);
});
test('named exports run with individual cases and no untested exports',{skip:!mac},async t=>{
  const {lab,usage}=await import('./lab.mjs');
  const source='export const add=(a,b)=>a+b;export const subtract=(a,b)=>a-b;';
  const cases=[{fn:'add',args:[8,2],expected:10},{fn:'subtract',args:[8,2],expected:6},{fn:'add',args:[-2,2],expected:0}];
  assert.ok((await checkSource(source,'module',cases)).pass);
  assert.equal((await checkSource(source,'module',cases.slice(0,1))).pass,false);
  const {complete,draft}=lab(t,{check:checkSource,claude:async()=>({answer:source,usage:usage()})});
  await assert.rejects(draft({cases:[{...cases[0],fn:'one.two'}]}),/function name/);
  const j=await complete({cases});
  assert.equal(j.status,'verified');
  assert.deepEqual(j.checks.match,[true,true,true]);
});
test('runtime evidence outranks a mistaken positive review on retry',{skip:!mac},async t=>{
  const {lab,usage,author}=await import('./lab.mjs');
  const writes=[];
  const {complete,approve,settle}=lab(t,{check:checkSource,claude:async input=>{
    writes.push(JSON.parse(input.split('\n').at(-1)));
    if(writes.length===1)return {answer:'export const solve=(a,b)=>a-b',usage:usage()};
    return author();
  }});
  const first=await complete({cases:[{args:[1,0],expected:1},{args:[2,3],expected:5}]});
  assert.equal(first.status,'blocked');
  assert.equal(first.review.verdict,'accept');
  assert.match(first.reason,/example 2/);
  await approve(first,'Compare addition and subtraction with a nonzero second operand.');
  const end=await settle(first.id);
  assert.equal(end.status,'verified');
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1].previousEvidence.failedExamples,[{example:2,observed:'-1'}]);
  assert.match(writes[1].previousEvidence.reason,/First failure in solve/);
  assert.ok(!writes[1].previousEvidence.reason.includes('Adds both numbers'));
});
