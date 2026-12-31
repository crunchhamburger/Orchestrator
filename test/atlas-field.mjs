// Installed UI check. The browser has a short read-only session. Recording
// happens separately over the Air's control socket after all assertions.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { call } from '../src/rpc.mjs';
import { home, origin, privateDir } from '../src/paths.mjs';
import { digest } from '../src/ledger.mjs';
import { atlasFiles, atlasDependencies, atlasFonts, atlasIdentity, atlasExpected, atlasViews } from '../src/atlas.mjs';

export async function walkAtlas({read,base,id,directory}){
  const before=await read({op:'status'});
  const {air,host}=before.devices;
  assert(before.role==='host'&&air?.connected&&host.atlas&&host.atlas===air.atlas&&
    host.atlaswait===air.atlaswait&&host.atlasshares===air.atlasshares&&!before.running&&!before.probing&&!before.jobs.some(j=>j.status==='queued'),
    'Connect both Macs to the same installed workspace with an idle queue.');
  const target=before.jobs.find(j=>j.kind==='module'&&j.project==='Agent Office'&&j.status==='verified'&&
    j.integrity!==false&&[host.atlaswait,host.atlasshares].includes(j.sha)&&(!id||id===j.id));
  assert(target,'Select the verified, installed workspace assignment.');
  const other=before.jobs.find(j=>j.kind==='module'&&j.project!==target.project&&j.status==='verified');
  const goal=before.goals.find(g=>g.taskIds.at(-1)===target.id&&g.requiresDevice);
  assert(other&&goal,'A second project and the device-gated workspace goal are required.');
  const job=await read({op:'task',id:target.id}),expected=atlasExpected(job);
  assert.equal(job.review?.verdict,'accept');
  assert.equal(job.reviewSha,target.sha);assert.equal(job.checks.sha,target.sha);
  assert.equal(expected.total,expected.matched);
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[],ops=[],visits=[],screens={};
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))});
    page.on('request',r=>{
      if(!r.url().startsWith(base+'/'))errors.push('Nonlocal request.');
      if(r.method()==='POST'&&r.url()===base+'/api')ops.push(r.postDataJSON().op);
    });
    const ticket=await read({op:'ticket',id:'check'});
    const auth=await page.request.post(base+'/connect',{data:ticket,headers:{Origin:base}});
    assert.equal(auth.status(),200);
    const content=await page.goto(base+'/');assert.equal(content.status(),200);
    const $=s=>page.locator(s),click=s=>$(s).click();
    const view=async name=>{await click('[data-mode="'+name+'"]');await $('[data-mode="'+name+'"][aria-pressed=true]').waitFor()};
    const open=key=>click('.ao-nodes [data-id="'+key+'"]');
    const home=async()=>{if(await $('[data-op=home]').isVisible())await click('[data-op=home]')};
    const visit=async want=>{
      await $('#ao-workspace[data-task="'+want.id+'"] .ao-main').waitFor();
      assert.equal(await $('#ao-workspace').getAttribute('data-host'),host.build);
      assert.equal(await $('#ao-workspace').getAttribute('data-source'),want.sha.slice(0,8));
      assert.equal(await $('.ao-details h2').innerText(),want.title);
      visits.push(want.id);
    };
    const switchTask=async want=>{
      await click('.ao-project');await click('.ao-choice[data-task="'+want.id+'"]');await visit(want);
      assert.equal(page.url(),base+'/office?atlas='+want.id);
    };
    const shot=async name=>{
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))});
      assert(await $('.ao-stage canvas').evaluate(c=>c.width>=300&&c.height>=346));
      const bytes=await page.screenshot();
      if(directory)writeFileSync(join(directory,name+'.png'),bytes,{mode:0o600,flag:'wx'});
      screens[name]=digest(bytes);
    };
    const facts=()=>$('.ao-facts dd').allTextContents();
    const tokens=v=>v==null?'Not reported':v.toLocaleString('en-US')+' token'+(v===1?'':'s');
    await $('html[data-ready="1"]').waitFor();
    const assets={'atlas.html':await content.body()};
    for(const name of [...atlasFiles,...atlasDependencies,...atlasFonts]){
      if(name==='atlas.html')continue;
      const response=await page.request.get(base+(atlasFonts.includes(name)?'/':'/space/')+name);
      assert.equal(response.status(),200);assets[name]=await response.body();
    }
    const identity=atlasIdentity(name=>assets[name],digest);
    assert.equal(identity.atlas,host.atlas);
    assert.equal(identity.atlaswait,host.atlaswait);assert.equal(identity.atlasshares,host.atlasshares);
    assert([identity.atlaswait,identity.atlasshares].includes(job.sha));
    if(await $('#ao-workspace').getAttribute('data-task')!==target.id)await switchTask(target);
    else await visit(target);
    const confirmed=!!job.field;
    if(confirmed)assert.match(await $('.ao-gap-long').textContent(),/\bwait$/);
    assert.deepEqual(await facts(),[confirmed?'Verified':'Device pending','ChatGPT',tokens(expected.tokens)]);
    assert.equal(await $('.ao-details [data-id=test] .ao-flag').textContent(),expected.matched+' passed');
    assert.equal(await $('.ao-details [data-id=air] .ao-flag').textContent(),confirmed?'Confirmed':'Pending');
    assert.equal(await $('.ao-details [data-id=review] .ao-flag').textContent(),'Accepted');
    assert.equal(await $('.ao-links a').first().getAttribute('href'),'/office?evidence='+target.id);
    assert.equal(await $('.ao-actions').getAttribute('data-source'),target.id);
    const shares=async()=>{assert.deepEqual(await $('.ao-details .ao-percent').allTextContents(),expected.shares.map(v=>v+'%'))};
    await shares();await shot('atlas');
    await click('.ao-shares');await shares();await home();
    await view('team');
    assert.equal(await $('.ao-node').count(),14);
    await shot('team');
    await open('code');assert.equal((await facts())[1],'M4');
    await view('flow');
    assert.equal(await $('.ao-trail .ao-current').innerText(),'Claude Code');
    await home();
    assert.equal(await $('.ao-node[data-id=review] .ao-sub').innerText(),'Accepted');
    assert.equal(await $('.ao-node[data-id=air] .ao-sub').innerText(),confirmed?'Confirmed':'Pending');
    assert.equal(await $('.ao-node[data-id=report] .ao-sub').innerText(),confirmed?'Verified':'On hold');
    await shot('flow');
    await view('dial');
    assert.equal(await $('.ao-node[data-look=dial] .ao-title').textContent(),expected.matched+'checks passed');
    await shot('checks');await open('contract');
    assert.deepEqual(await facts(),[String(expected.matched),String(expected.total),'0']);
    assert((await $('.ao-details .ao-ref').innerText()).includes(expected.sandbox.slice(0,8)));
    await shot('examples');
    await click('[data-op=shared]');
    assert.equal((await facts())[1],target.id);
    await shot('context');await click('.ao-details [data-id=usage]');
    assert.deepEqual(await facts(),[tokens(expected.writer),tokens(expected.reviewer),expected.plans?tokens(expected.plan):'No calls',tokens(expected.tokens)]);
    assert.equal(await $('.ao-details h2').innerText(),expected.calls+' calls for this run');
    await shares();await shot('usage');await click('.ao-details [data-id=review]');
    assert.equal((await facts())[0],'Accepted');
    assert((await $('.ao-details .ao-ref').innerText()).includes(expected.review.slice(0,8)));
    await shot('review');await view('atlas');await home();await open('air');
    assert.equal((await facts())[0],confirmed?'Confirmed':'Pending');
    assert.notEqual((await facts())[2],'Unknown');
    await shot('wait');
    await click('[data-film=gap]');
    assert.equal(await $('.ao-story h2').innerText(),'Waiting for the Air');
    assert.equal(await $('.ao-node[data-id=air] .ao-sub').innerText(),'Pending');
    assert.equal(await $('[data-film=next]').isDisabled(),!confirmed);
    await shot('replay');
    await click('[data-film=exit]');await home();await switchTask(other);
    await shot('other');await switchTask(target);await open('context');
    await click('.ao-details [data-id=report]');await shot('returned');
    await home();await page.setViewportSize({width:390,height:844});await view('flow');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await $('.ao-node[data-id=test] .ao-sub').innerText(),expected.matched+' passed');
    await shot('phone');
    // Follow the existing Activity and goal links as well. The activity is
    // scoped to one task. A goal can also include a separately billed room.
    await page.setViewportSize({width:1280,height:850});
    await page.goto(base+'/office?activity='+target.id);
    await $('.desk-timeline').waitFor();
    const values=async()=>$('.desk-value').evaluateAll(rows=>rows.map(r=>[r.firstElementChild.textContent,r.lastElementChild.textContent]));
    const activity=await values();
    assert(activity.some(([k,v])=>k==='Model calls'&&v===String(expected.calls)));
    assert(activity.some(([k,v])=>k==='Recorded tokens'&&v===expected.tokens.toLocaleString()));
    assert.equal(activity.filter(([k])=>k==='Claude plan check').length,expected.plans);
    await page.goto(base+'/office?usage='+goal.id);
    await $('.desk-usage').waitFor();
    const totals=await values(),sum=goal.accounting.total;
    assert(totals.some(([k,v])=>k.startsWith('Goal total · '+sum.calls+' call')&&v.startsWith(sum.knownTokens.toLocaleString()+' tokens')));
    assert.deepEqual(errors,[]);
    assert(ops.length&&ops.every(op=>['status','task','file'].includes(op)));
    assert.equal(new Set(standaloneShots(screens)).size,atlasViews.length);
    const after=await read({op:'status'});
    assert.deepEqual(after.jobs.map(j=>[j.id,j.updated]),before.jobs.map(j=>[j.id,j.updated]));
    assert.deepEqual(after.calls,before.calls);assert.equal(after.devices.host.build,host.build);
    assert.equal(after.devices.air.build,air.build);
    return {op:'fieldResult',application:'atlas',id:target.id,goalId:goal.id,build:host.build,airBuild:air.build,
      sha:target.sha,attempt:target.attempt,atlas:identity.atlas,calls:0,created:0,since:before.at,
      visits,other:other.id,displayed:expected,screens};
  }finally{await browser.close()}
}
function standaloneShots(screens){
  return atlasViews.map(k=>{assert.match(screens[k],/^[0-9a-f]{64}$/);return screens[k]});
}
if(import.meta.main){
  const directory=privateDir(join(home,'checks','atlas-'+Date.now()));
  const input=await walkAtlas({read:call,base:origin,directory,id:process.argv.find(s=>/^[a-f0-9]{12}$/.test(s))});
  if(process.argv.includes('--record')){
    await call(input);
    const task=await call({op:'task',id:input.id});
    assert.equal(task.field?.sha,input.sha);assert.equal(task.field?.atlas,input.atlas);
    const status=await call({op:'status'});
    assert.equal(status.goals.find(g=>g.id===input.goalId).status,'verified');
    console.log('Saved the paired workspace observation.');
  }
  console.log(input.id,input.displayed.total,'checks,',input.displayed.calls,'calls,',input.displayed.tokens,'tokens.',directory);
}
