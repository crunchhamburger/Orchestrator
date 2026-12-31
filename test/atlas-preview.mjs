// Prove the complete walk against an offline restore before installing.
// The runtime never starts its pump and adapters always fail closed.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {Ledger,digest} from '../src/ledger.mjs';
import {Control} from '../src/control.mjs';
import {home,root} from '../src/paths.mjs';
import {scratch,environment} from '../src/process.mjs';
import {importState} from '../src/snapshot.mjs';
import {Sessions,browserServer} from '../src/web.mjs';
import {officeSource} from '../bin/edition.mjs';
import {atlasIdentity,atlasFonts} from '../src/atlas.mjs';
import {walkAtlas} from './atlas-field.mjs';
const key=process.argv[2];
assert.match(key,/^[a-f0-9]{64}$/);
const raw=readFileSync(join(home,'backups',key+'.json'));
assert.equal(digest(raw),key);
const identity=atlasIdentity(n=>readFileSync(join(atlasFonts.includes(n)?join(root,'web'):join(officeSource,'connected'),n)),digest);
const meta={name:'Fixture',cpu:'Apple M4',ram:24,claude:true,review:true,gemini:true,qwen:false,harness:true,...identity};
await scratch(async dir=>{
 const db=new Ledger(dir),attempts=[];
 const disabled=async()=>{attempts.push('model');throw Error('No models')};
 const host=new Control(db,{...meta,build:'112233445566'},{claude:disabled,review:disabled,gemini:disabled,qwen:disabled},'host');
 importState(db,JSON.parse(raw));
 const sessions=new Sessions(dir);
 const read=async q=>{
   host.workers.heartbeat({...meta,build:'aabbccddeeff'});
   if(q.op==='ticket')return sessions.permit('ticket',q.id);
   if(!['status','task','file'].includes(q.op))throw Error('Unexpected operation');
   const result=await host.dispatch(q);
   if(q.op==='status')result.client={cmux:'verified',role:'air'};
   return result;
 };
 const server=await browserServer(read,sessions,0,{officeDir:officeSource,env:{...environment(),HOME:dir},atlasDefault:true});
 const base='http://127.0.0.1:'+server.address().port;
 try{
   const input=await walkAtlas({read,base});
   const record=q=>host.dispatch({...input,...q},'peer');
   const job=db.detail(input.id);
   if(!job.field){
     for(const invalid of [{airBuild:'old'},{since:input.since-100000000},{calls:1},{screens:{}},
       {displayed:{...input.displayed,tokens:0}},{displayed:{...input.displayed,shares:[100,0,0]}},{visits:[input.id]},{atlas:'0'.repeat(64)},{sha:'1'.repeat(64)}])
         await assert.rejects(()=>record(invalid));
     assert.equal(db.detail(input.id).field,undefined);
     await record({});
     assert.equal(db.detail(input.id).field.atlas,identity.atlas);
     assert.equal((await read({op:'status'})).goals.find(g=>g.id===input.goalId).status,'verified');
     await walkAtlas({read,base});
   }
   assert.deepEqual(attempts,[]);
   console.log('The restored queue passed the workspace walkthrough.',input.displayed.total,'matched checks.',input.displayed.tokens,'tokens. No worker ran.');
 }finally{server.close();server.closeAllConnections();await host.stop();db.close()}
});
