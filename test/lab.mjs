import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { Ledger,digest } from '../src/ledger.mjs';
import { Control } from '../src/control.mjs';

export const minute=60000;
export const nowQuota=(now=Date.now())=>({observedAt:now,windows:{
  five_hour:{status:'allowed',utilization:0.12,resetsAt:now+154*minute},
  seven_day:{status:'allowed',utilization:0.3,resetsAt:now+6600*minute}
}});
export const fakeInfo={name:'Lab',ram:24,cpu:'Test CPU',node:process.versions.node,build:'lab',harness:true,claude:true,gemini:true,review:true,qwen:true};
export const usage=(model='Test')=>({model,inputTokens:110,cacheWrite:15,cacheRead:30,outputTokens:50,durationMs:3000});
export const author=async()=>({answer:'export function solve(a,b){return a+b}',usage:{...usage('Lab writer'),windows:nowQuota().windows}});
export const accepted=async()=>({verdict:{verdict:'accept',reason:'Adds both numbers.',critical:[]},usage:usage('Lab reviewer')});
export const request=(over={})=>({title:'Add two numbers',kind:'module',project:'Lab',phase:'build',goal:'Add integers exactly.',cases:[{args:[1,4],expected:5}],...over});
export const idle=async work=>{
  await wait(0);
  for(let i=0;i<500&&work();i++)await wait(10);
  assert.equal(!!work(),false,'Fixture did not settle');
};
export const sandbox=async source=>({sha:digest(source),pass:true,match:[true],results:[{ok:true,value:5}],note:'1 of 1 cases matched'});
export function temporary(t) {
  const path=mkdtempSync('/tmp/office-lab-');
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}
export function lab(t,adapters={},info={},base=temporary(t)) {
  const db=new Ledger(base);db.put('quota',nowQuota());
  const control=new Control(db,{...fakeInfo,...info},{claude:author,review:accepted,qwen:author,gemini:async()=>({answer:'Finding',usage:usage('Lab research')}),check:sandbox,...adapters});
  const op=(op,args={})=>control.dispatch({op,...args});
  const draft=over=>op('draft',{task:request(over)});
  const approve=(j,value)=>op('start',{id:j.id,expected:j.updated,approval:j.forecast.approval,value});
  const task=id=>op('task',{id});
  const settle=async id=>{await idle(()=>control.engine.running||control.engine.probing);return task(id)};
  const complete=async over=>{const j=await draft(over);await approve(j);return settle(j.id)};
  t.after(async()=>{await control.stop();db.close()});
  return {control,db,base,op,draft,approve,task,settle,complete};
}
