// Run on the paired Air. Read-only unless the operator requests a receipt.
// No browser action can enter the recording path or dispatch work.
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { home, origin, privateDir } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { digest } from '../src/ledger.mjs';
import { circuitFiles,chartIdentity,expectedDisplay } from '../src/circuit.mjs';

export async function walkCircuit({base,read,directory,id}){
  const before=await read({op:'status'});
  const {host,air}=before.devices;
  assert.equal(before.role,'host');
  assert(air?.connected&&host.circuit&&host.circuit===air.circuit&&!before.running&&!before.probing,
    'Connect both Macs to the same tested chart build first.');
  const target=before.jobs.find(j=>j.kind==='repository'&&j.project==='Agent Office'&&
    j.status==='verified'&&j.integrity!==false&&(!id||id===j.id));
  assert(target,'Choose the verified Office repository assignment.');
  const goal=before.goals.find(g=>g.taskIds.at(-1)===target.id&&g.requiresDevice);
  assert(goal,'No matching goal requiring this observation.');
  const task=await read({op:'task',id:target.id});
  const expected=expectedDisplay(task);
  assert.equal(expected.implementation,host.workflow);
  assert.equal(air.workflow,host.workflow);
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:864},reducedMotion:'reduce'});
    page.setDefaultTimeout(11000);
    const errors=[],ops=[],visits=[],screens={};
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,130))});
    page.on('request',r=>{
      if(!r.url().startsWith(base+'/'))errors.push('Unexpected nonlocal resource');
      if(r.url()===base+'/api'&&r.method()==='POST')ops.push(r.postDataJSON().op);
    });
    const ticket=await read({op:'ticket',id:'check'});
    const auth=await page.request.post(base+'/connect',{data:ticket,headers:{Origin:base}});
    assert.equal(auth.status(),200);
    const url=base+'/office?circuit='+target.id;
    const content=await page.goto(url);
    assert.equal(content.status(),200);
    await page.locator('body.online').waitFor();
    const assets={'circuit.html':await content.body()};
    for(const name of [...circuitFiles,'inter.woff2']){
      if(name==='circuit.html')continue;
      const r=await page.request.get(base+(name==='inter.woff2'?'/':'/space/')+name);
      assert.equal(r.status(),200,name);
      assets[name]=await r.body();
    }
    const served=chartIdentity(name=>assets[name],digest);
    assert.deepEqual(served,{workflow:host.workflow,circuit:host.circuit});
    const step=name=>page.locator('section[aria-labelledby="'+name+'"]');
    const readView=async(name,save=name)=>{
      await page.waitForFunction(key=>Math.abs(document.getElementById(key).closest('section').getBoundingClientRect().top)<2,name);
      await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
      assert(await step(name).locator('canvas').evaluate(c=>c.width>=1200&&c.height>=800));
      const shot=await page.screenshot();
      if(directory)writeFileSync(join(directory,save+'.png'),shot,{mode:0o600,flag:'wx'});
      screens[save]=digest(shot);
      return step(name).locator('.access').textContent();
    };
    const visit=async()=>{
      const id=await page.locator('#taskSelect').inputValue();
      assert.equal(await page.locator('#quickSelect').inputValue(),id);
      assert.equal(page.url(),base+'/office?circuit='+id);
      visits.push(id);
      return id;
    };
    const map=await readView('map');
    assert.equal(await visit(),target.id);
    assert.equal(await page.locator('#projectText').innerText(),expected.project);
    assert(map.includes('Codex accepted')&&map.includes(expected.counts.total+' passed')&&map.includes(task.repository.commit.slice(0,7)));
    const another=await page.locator('#projectSelect option:not(:checked)').first().getAttribute('value').catch(()=>null);
    assert(another&&another!==target.project,'A second project is needed for the switching check.');
    await page.selectOption('#projectSelect',another);
    await page.waitForFunction(name=>document.getElementById('projectText').textContent===name,another);
    await readView('map','other');
    const other=await visit();
    assert(before.jobs.some(j=>j.project===another&&j.id===other));
    await page.selectOption('#projectSelect',target.project);
    await page.waitForFunction(name=>document.getElementById('projectText').textContent===name,target.project);
    if(await page.locator('#quickSelect').inputValue()!==target.id)await page.selectOption('#quickSelect',target.id);
    await page.waitForURL(url);
    assert.equal(await visit(),target.id);
    await page.mouse.click(679,359);
    const run=await readView('run');
    for(const key of ['implementation','tests','review'])assert(run.includes(expected[key].slice(0,8)),key);
    if(expected.tokens!=null)assert(run.includes(expected.tokens.toLocaleString('en-US')+' tokens'));
    assert(run.includes(expected.calls+' calls'));
    await step('run').locator('.forward').click();
    const proof=await readView('proof');
    for(const key of ['independent','added','original']){
      const n=expected.counts[key].toLocaleString('en-US');
      assert(proof.includes(n+' / '+n+' passed'),key);
    }
    assert(proof.includes(expected.counts.total+' passed'));
    assert((await page.locator('#evidenceId').textContent()).includes(expected.source.slice(0,8)));
    await step('proof').locator('.forward').click();
    const files=await readView('files');
    for(const key of ['review','sandbox','source'])assert(files.includes(expected[key].slice(0,8)),key);
    assert((await page.locator('#fileStamp').textContent()).includes(target.id));
    assert.equal(await page.locator('#taskSelect').inputValue(),target.id);
    assert.deepEqual(errors,[]);
    assert(ops.length>0&&ops.every(op=>op==='status'||op==='task'));
    const after=await read({op:'status'});
    assert.deepEqual(after.jobs.map(j=>[j.id,j.updated]),before.jobs.map(j=>[j.id,j.updated]));
    assert.deepEqual(after.calls,before.calls);
    assert(!after.running&&!after.probing&&after.devices.air?.connected);
    assert.equal(after.devices.host.build,host.build);
    assert.equal(after.devices.air.build,air.build);
    return {op:'fieldResult',application:'circuit',id:target.id,goalId:goal.id,
      build:host.build,airBuild:air.build,sha:target.sha,attempt:target.attempt,circuit:served.circuit,
      calls:0,created:0,since:before.at,visits,other,displayed:expected,screens};
  }finally{await browser.close()}
}

if(import.meta.main){
  const directory=privateDir(join(home,'checks','circuit-'+Date.now()));
  const input=await walkCircuit({read:call,base:origin,directory});
  if(process.argv.includes('--record')){
    await call(input);
    const task=await call({op:'task',id:input.id});
    assert.equal(task.status,'verified');
    assert.equal(task.field?.sha,input.sha);
    assert.equal(task.field?.circuit,input.circuit);
    const status=await call({op:'status'});
    assert.equal(status.goals.find(g=>g.id===input.goalId).status,'verified');
    console.log('The paired Air and M4 verified this chart. The device observation was saved.');
  }else console.log('The paired walkthrough passed. No device observation was saved.');
}
