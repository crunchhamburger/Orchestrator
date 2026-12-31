// Runs the real connected Office on the Air in a read-only browser. The host
// only receives a receipt after the displayed values match, the worker routes
// are unchanged and neither tasks nor model calls were created.
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { readFileSync,writeFileSync } from 'node:fs';
import { home,origin,privateDir } from '../src/paths.mjs';
import { call } from '../src/rpc.mjs';
import { digest } from '../src/ledger.mjs';
import { briefing,officeUrl } from '../src/brief.mjs';
const before=await call({op:'status'});
const {host,air,providers}=before.devices;
assert.equal(before.role,'host');
assert.ok(before.version>=4&&host.decision&&air?.connected&&!before.running&&!before.probing);
const job=before.jobs.find(j=>j.kind==='module'&&j.status==='verified'&&j.sha===host.decision);
assert.ok(job,'Verify and ship the action module first.');
const goal=before.goals.find(g=>g.roomId&&g.taskIds.includes(job.id));
assert.ok(goal,'The next step needs its recorded origin.');
const visibility=process.argv.includes('--visibility');
let usageReceipt;
const dir=privateDir(join(home,'checks','office-'+host.build+'-'+Date.now()));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
page.setDefaultTimeout(7500);
const errors=[],operations=[];
page.on('pageerror',err=>errors.push(err.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
page.on('request',r=>{if(r.url()===origin+'/api'&&r.method()==='POST')operations.push(r.postDataJSON().op)});
const capture=async name=>{
  const f=join(dir,name+'.png');
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.screenshot({path:f});
  return digest(readFileSync(f));
};
try{
  const {ticket}=await call({op:'ticket',id:'check'});
  await page.goto(origin+'/#'+ticket);
  await page.locator('#desk-goals .desk-count').filter({hasText:String(before.goals.length)}).waitFor();
  assert.equal(await page.locator('#text').isVisible(),false);
  assert.equal(new URL(page.url()).hash,'');
  const served=await page.request.get(origin+'/space/decision.js');
  assert.equal(digest(await served.body()),host.decision);
  const label=async(id,expected)=>{
    const row=page.locator('#list [data-key="s/work-'+id+'"]');
    await row.click();await page.locator('#list [data-key="s/work-'+id+'"][aria-current=true]').waitFor();
    await page.locator('#desk-details').filter({hasText:expected}).waitFor();
    return page.locator('#desk-details').innerText();
  };
  const first=await label(job.id,'View evidence');
  const visibleBoxes=await page.locator('#list .tree button span').allTextContents();
  const boxes=visibleBoxes.slice(0,5);
  assert.deepEqual(boxes,['Goal','ChatGPT','Claude Code','GPT review','Sandbox']);
  assert.deepEqual(visibleBoxes.slice(5),job.deviceTest?['Device check']:[]);
  assert.equal(await page.locator('.desk-focus strong').innerText(),goal.title);
  const screenshot=await capture('space');
  await page.locator('#desk-details').click();
  const dialog=page.locator('#desk-sheet');
  if(before.version>=5){
    await dialog.locator('.desk-tabs [aria-pressed=true]').filter({hasText:'Evidence'}).waitFor();
    if(job.deviceTest)await dialog.getByText('Device tested',{exact:true}).first().waitFor();
  }else await dialog.getByRole('button',{name:'Evidence',exact:true}).click();
  await dialog.getByText('GPT review · Accepted',{exact:true}).waitFor();
  await dialog.getByText('24 of 24 cases matched',{exact:true}).last().waitFor();
  await capture('evidence');
  await page.locator('#desk-close').click();
  const labels=[first,await label(goal.roomId,'Read creative discussion')];
  await page.locator('#desk-details').click();
  await dialog.getByText('Claude · Counterpoint',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:/Recorded goal/}).click();
  await dialog.getByText(goal.title,{exact:true}).waitFor();
  await page.locator('#desk-close').click();
  if(before.projects?.length){
    await page.locator('#desk-goals').click();
    await dialog.getByText('Staged on the M4',{exact:true}).waitFor();
    await capture('goals');
    const staged=before.projects[0];
    await dialog.locator('button').filter({hasText:'Received'}).filter({hasText:staged.project}).first().click();
    await dialog.getByText('Files rechecked',{exact:true}).waitFor();
    assert.equal(await dialog.locator('details').count(),staged.count+1);
    assert.ok((await dialog.textContent()).includes(staged.revision));
    await capture('files');
    await page.locator('#desk-close').click();
  }
  if(visibility){
    const preview=before.client.preview;
    assert.ok(before.version>=6&&preview?.action==='unchanged','Refresh the file comparison on the Air first.');
    const steps=[host.summarizeCalls,host.explainPreview].map(sha=>before.jobs.find(j=>
      j.kind==='module'&&j.status==='verified'&&j.project===preview.project&&j.sha===sha));
    const target=before.goals.find(g=>g.requiresDevice&&g.taskIds.length===2&&
      steps.every((j,i)=>j?.id===g.taskIds[i]));
    assert.ok(target&&steps[0].group?.id===steps[1].group?.id,'No verified example group.');
    const project=before.projects.find(p=>p.project===target.project);
    // Add raw fields independently of both application counters.
    const calls=[];
    for(const step of steps)calls.push(...(await call({op:'task',id:step.id})).calls);
    assert.equal(calls.length,4);
    const usage=['claude','gpt'].map(provider=>{
      const rows=calls.filter(c=>c.provider===provider);
      assert.equal(rows.length,2);
      let knownTokens=0;
      for(const c of rows){
        const n=c.inputTokens+c.outputTokens+(c.cacheRead??0)+(c.cacheWrite??0);
        assert.equal(n,c.totalTokens);assert.ok(Number.isSafeInteger(n));
        knownTokens+=n;
      }
      return {provider,calls:rows.length,knownTokens,unknown:0};
    });
    assert.deepEqual(target.usage,usage);
    await page.locator('#desk-goals').click();
    const shown=dialog.locator('.desk-preview');
    await shown.getByText('No new files. Existing M4 files stay unchanged.',{exact:true}).waitFor();
    assert.equal(await shown.locator('button').count(),0);
    await shown.locator('summary').click();
    const names=await shown.locator('.desk-value .desk-note').allInnerTexts();
    assert.deepEqual(names,preview.rows.map(row=>row.path));
    assert.ok(names.length===project.count&&preview.rows.every(r=>r.status==='identical'));
    await shown.scrollIntoViewIfNeeded();
    const previewScreenshot=await capture('preview');
    await dialog.getByRole('button').filter({hasText:target.title}).click();
    const panel=dialog.locator('.desk-usage');
    await panel.getByText('Model usage',{exact:true}).waitFor();
    assert.equal(await panel.locator('.desk-value').count(),usage.length);
    const locale=await page.evaluate(()=>Intl.NumberFormat().resolvedOptions().locale);
    for(const entry of usage){
      const label=before.labels[entry.provider]+' · 2 calls';
      const row=panel.locator('.desk-value').filter({hasText:label});
      assert.equal(await row.locator('strong').innerText(),entry.knownTokens.toLocaleString(locale)+' tokens');
    }
    await panel.scrollIntoViewIfNeeded();
    const screenshot=await capture('usage');
    if(before.version>=7){
      const group=target.groups.find(g=>g.id===steps[0].group.id);
      const last=Math.max(...calls.map(c=>c.at));
      const probes=before.calls.filter(c=>c.job==null&&c.provider==='claude'&&c.at>=group.first&&c.at<=last);
      // Independently match both older account checks to the scheduling log.
      assert.equal(probes.length,2);
      for(const step of steps){
        const task=await call({op:'task',id:step.id});
        const event=task.events.find(e=>e.actor==='Scheduler'&&e.note==='One usage check before the approved task.');
        assert.ok(event&&probes.filter(c=>c.at>=event.at&&c.at-event.at<1000).length===1);
      }
      const plan=probes.reduce((n,c)=>n+c.inputTokens+c.outputTokens+(c.cacheRead??0)+(c.cacheWrite??0),0);
      const claude=plan+usage[0].knownTokens;
      const total=claude+usage[1].knownTokens;
      assert.deepEqual(group.total,{calls:6,knownTokens:total,unknown:0});
      assert.equal(group.byTime,2);
      const ledger=dialog.locator('.desk-account');
      for(const [label,n] of [['Claude plan checks · 2 calls',plan],['Claude including checks',claude],
        ['Approved Claude budget',steps[0].group.claudeBudget],['Group total · 6 calls',total]]){
        assert.equal(await ledger.locator('.desk-value').filter({hasText:label}).locator('strong').innerText(),n.toLocaleString(locale)+' tokens');
      }
      await ledger.scrollIntoViewIfNeeded();
      await capture('group-usage');
      console.log('Matched six usage receipts, including both scheduled plan checks.',total,'tokens.');
    }
    usageReceipt={op:'fieldResult',application:'visibility',id:steps[1].id,goalId:target.id,
      build:host.build,airBuild:air.build,sha:host.explainPreview,revision:project.revision,
      message:preview.message,names,usage,screenshot,previewScreenshot,created:0,calls:0};
    await page.locator('#desk-close').click();
  }
  await page.locator('#desk-team').click();
  await dialog.locator('.desk-chief').waitFor();
  const workers={};
  const route={'M4 desktop':'host','Windows PC':'windows','MacBook Air':'air','Offline':null,'Paused':null};
  for(const key of Object.keys(providers)){
    const shown=await dialog.locator('.desk-member-'+key+' .desk-signal').innerText();
    assert.ok(Object.hasOwn(route,shown)); workers[key]=route[shown];
  }
  assert.deepEqual(workers,providers);
  const teamScreenshot=await capture('team');
  if(before.version>=6){
    assert.ok(before.sandbox?.pass&&before.sandbox.isolation&&before.sandbox.correctAccepted&&before.sandbox.incorrectRejected);
    await dialog.getByRole('button',{name:/^Sandbox/}).click();
    await dialog.getByText('Self-check passed',{exact:true}).waitFor();
    assert.equal(await dialog.locator('.desk-sandbox .desk-value strong').filter({hasText:/^Passed$/}).count(),3);
    await capture('sandbox');
    await page.locator('#desk-back').click();
    await dialog.locator('.desk-member-qwen').click();
    assert.equal(await dialog.getByRole('link',{name:'Windows connection'}).getAttribute('href'),'/console?view=devices');
    await capture('qwen');
  }
  await page.locator('#desk-close').click();
  await page.locator('#map').click();
  await page.locator('#map[aria-pressed=true]').waitFor();
  await capture('map');
  await page.locator('#space').click();
  await page.locator('#astext').click();
  await page.locator('#text').getByText('Task details',{exact:true}).first().waitFor();
  await page.locator('#shut').click();
  if(before.version>=7){
    const links=briefing(before);
    const open=async url=>{
      assert.ok(url.startsWith(origin+'/office?'));
      await page.goto(url);
      await dialog.waitFor();
      assert.equal(page.url(),url);
    };
    const linkedGoal=links.goals.find(g=>g.id===goal.id);
    await open(linkedGoal.discussionUrl);
    await dialog.getByText('Claude · Counterpoint',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:/Recorded goal/}).click();
    await dialog.getByText(goal.title,{exact:true}).waitFor();
    assert.equal(page.url(),linkedGoal.officeUrl);
    await open(links.views.sandbox);
    await dialog.getByText('Self-check passed',{exact:true}).waitFor();
    await open(links.views.settings);
    await dialog.getByText('Claude pacing',{exact:true}).waitFor();
    await open(links.views.team);
    await dialog.locator('.desk-chief').waitFor();
    if(usageReceipt){
      const item=links.goals.find(g=>g.id===usageReceipt.goalId);
      await open(item.officeUrl);
      await dialog.getByText(item.title,{exact:true}).waitFor();
      await dialog.locator('.desk-usage').waitFor();
      await dialog.locator('.desk-cost-link').filter({hasText:'6 calls'}).click();
      await page.waitForURL(item.usageUrl);
      await page.reload();
      await dialog.locator('.desk-account').waitFor();
      assert.ok(await dialog.locator('.desk-page').evaluate(el=>el.scrollTop>0));
      await capture('linked-usage');
      await open(officeUrl('evidence',usageReceipt.id));
      await dialog.getByText('GPT review · Accepted',{exact:true}).waitFor();
      await dialog.locator('.desk-tabs [aria-pressed=true]').filter({hasText:'Evidence'}).waitFor();
      await dialog.locator('summary').filter({hasText:'Test examples · 20'}).waitFor();
      await page.locator('#list [data-key="s/work-'+usageReceipt.id+'"][aria-current=true]').waitFor();
      await capture('linked-evidence');
    }
    console.log('Live goal, discussion, team, settings, sandbox and evidence links passed.');
  }
  const after=await call({op:'status'});
  assert.deepEqual(after.totals,before.totals);
  assert.deepEqual(after.jobs.map(j=>[j.id,j.updated]),before.jobs.map(j=>[j.id,j.updated]));
  assert.deepEqual(after.devices.providers,providers);
  assert.equal(after.devices.host.build,host.build);assert.equal(after.devices.air.build,air.build);
  assert.equal(after.started,before.started);assert.deepEqual(errors,[]);
  assert.ok(operations.every(op=>['task','status','file','checkStaged'].includes(op)));
  const receipt={op:'fieldResult',application:'office',id:job.id,goalId:goal.id,build:host.build,airBuild:air.build,
    sha:job.sha,screenshot,teamScreenshot,created:0,calls:0,labels,boxes,workers};
  writeFileSync(join(dir,'observed.json'),JSON.stringify(receipt,null,2),{mode:0o600});
  if(usageReceipt)writeFileSync(join(dir,'usage.json'),JSON.stringify(usageReceipt,null,2),{mode:0o600});
  if(process.argv.includes('--attach')){
    const stored=await call(receipt);
    assert.equal(stored.application,'Agent Office');
    const result=await call({op:'task',id:job.id});
    assert.equal(result.status,'verified');assert.equal(result.field.build,host.build);
    assert.equal(result.field.sha,job.sha);
    console.log('Device result saved on the host.');
    if(usageReceipt){
      const entry=await call(usageReceipt);
      assert.equal(entry.application,'Goal usage and transfer preview');
      assert.deepEqual(entry.usage,usageReceipt.usage);
      const updated=await call({op:'status'});
      const done=updated.goals.find(g=>g.id===usageReceipt.goalId);
      assert.equal(done.status,'verified');assert.equal(done.devicePending,false);
      assert.deepEqual(updated.totals,before.totals);
      console.log('M4 confirmed both usage totals and all the files shown on the Air.');
    }
  }
  console.log('Live Office passed. Space, Map, List, Team, goals, room, evidence, unchanged usage.');
  console.log(dir);
}finally{await browser.close()}
